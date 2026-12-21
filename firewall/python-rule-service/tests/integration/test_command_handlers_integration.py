"""
Spec 21 against a real Postgres: every command family through handle_message, with the real
repositories, the real transaction and the real ownership SQL. No broker.

Values this file uses (reserved in ralph/PROMPT.md): IPs 203.0.113.61-.69, domains p9-*.example.test,
ports 59001-59003, a second user id 999_999_101. Every test asserts absence first and removes only what
it created, so a second run in a row is green (that is the proof the cleanup works).
"""

import asyncio
import json
from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any
from uuid import UUID, uuid4

import pytest
from sqlalchemy import delete, func, select, text
from sqlalchemy.orm import Session
from structlog.testing import capture_logs

from adapters.inbound.rabbitmq.dispatch import CommandUseCases
from adapters.inbound.rabbitmq.handler import handle_message
from adapters.inbound.rabbitmq.outcomes import MessageOutcome
from adapters.outbound.persistence.models import ProcessedOperationRow, RuleRow
from adapters.outbound.persistence.postgres_processed_operation_repository import (
    PostgresProcessedOperationRepository,
)
from adapters.outbound.persistence.postgres_rule_repository import PostgresRuleRepository
from application.use_cases.apply_delete_rules_command_use_case import ApplyDeleteRulesCommandUseCase
from domain.enums import CommandType
from domain.non_empty_list import NonEmptyList
from domain.value_objects.rule_id import RuleId
from main.app import App, bootstrap

_IP_DELETE = "203.0.113.61"
_IP_STATUS = "203.0.113.62"
_IP_FOREIGN = "203.0.113.63"
_IP_MIXED = "203.0.113.64"
_IP_DUPLICATE_DELETE = "203.0.113.65"
_IP_DUPLICATE_STATUS = "203.0.113.66"
_IP_ATOMIC = "203.0.113.67"
_IP_SURVIVES = "203.0.113.68"
_IP_ACTIVATE = "203.0.113.70"
_DOMAIN_TYPED = "P9-Create.Example.TEST"
_DOMAIN_STORED = "p9-create.example.test"
_PORT = 59001
_OTHER_USER_ID = 999_999_101
# An id no rule can have: the serial would need 2 billion inserts to reach it.
_ABSENT_RULE_ID = 2_147_000_001


class _Message:
    """A broker message that records how it was settled; satisfies IncomingMessage."""

    def __init__(self, body: bytes, routing_key: str) -> None:
        self.body = body
        self.routing_key: str | None = routing_key
        self.redelivered = False
        self.ack_calls = 0
        self.nack_calls: list[bool] = []

    async def ack(self) -> None:
        self.ack_calls += 1

    async def nack(self, requeue: bool = True) -> None:
        self.nack_calls.append(requeue)


@dataclass
class _Created:
    """What one test inserted, so teardown removes exactly that and nothing else."""

    operation_ids: list[UUID] = field(default_factory=list)
    rules: list[tuple[int, str, str]] = field(default_factory=list)  # (user_id, type, value)

    def operation(self) -> UUID:
        operation_id = uuid4()
        self.operation_ids.append(operation_id)
        return operation_id


@pytest.fixture
def created(db_session: Session) -> Iterator[_Created]:
    record = _Created()
    yield record
    db_session.rollback()
    if record.operation_ids:
        db_session.execute(
            delete(ProcessedOperationRow).where(ProcessedOperationRow.operation_id.in_(record.operation_ids))
        )
    for user_id, rule_type, value in record.rules:
        db_session.execute(
            delete(RuleRow).where(RuleRow.user_id == user_id, RuleRow.type == rule_type, RuleRow.value == value)
        )
    db_session.commit()


@pytest.fixture
def other_user_id(db_session: Session) -> Iterator[int]:
    """A second user, made with raw SQL (users is node-service's table); removed with its rules."""
    existing = db_session.scalar(text("SELECT count(*) FROM users WHERE id = :id"), {"id": _OTHER_USER_ID})
    assert existing == 0, "the second test user already exists - not created by this run, refusing to touch it"
    # "password" is NOT NULL; '!' is not a valid hash of anything, so this user can never log in.
    db_session.execute(
        text("INSERT INTO users (id, name, password) VALUES (:id, 'p9-ownership-test', '!')"),
        {"id": _OTHER_USER_ID},
    )
    db_session.commit()
    try:
        yield _OTHER_USER_ID
    finally:
        db_session.rollback()
        db_session.execute(delete(RuleRow).where(RuleRow.user_id == _OTHER_USER_ID))
        db_session.execute(text("DELETE FROM users WHERE id = :id"), {"id": _OTHER_USER_ID})
        db_session.commit()


def _insert_rule(
    session: Session, created: _Created, user_id: int, rule_type: str, value: str, active: bool = True
) -> int:
    """Insert one rule as the test's own fixture (asserting absence first); returns its id."""
    session.expire_all()
    present = session.scalar(
        select(func.count()).select_from(RuleRow).where(
            RuleRow.user_id == user_id, RuleRow.type == rule_type, RuleRow.value == value
        )
    )
    assert present == 0, f"{rule_type} {value} already exists - not created by this test, refusing to touch it"
    created.rules.append((user_id, rule_type, value))
    row = RuleRow(user_id=user_id, type=rule_type, mode="blacklist", value=value, active=active)
    session.add(row)
    session.commit()
    return row.id


def _rows(session: Session, user_id: int, rule_type: str, value: str) -> list[RuleRow]:
    session.expire_all()  # the handler committed through another session: read what is really there
    return list(
        session.scalars(
            select(RuleRow).where(RuleRow.user_id == user_id, RuleRow.type == rule_type, RuleRow.value == value)
        )
    )


def _ledger_count(session: Session, operation_id: UUID) -> int:
    session.expire_all()
    return int(
        session.scalar(
            select(func.count()).select_from(ProcessedOperationRow).where(
                ProcessedOperationRow.operation_id == operation_id
            )
        )
        or 0
    )


def _create_body(operation_id: UUID, rule_type: str, values: list[Any], user_id: int) -> bytes:
    return json.dumps(
        {
            "operation_id": str(operation_id),
            "command_type": "create_rules",
            "payload": {"type": rule_type, "mode": "blacklist", "values": values, "user_id": user_id},
        }
    ).encode()


def _delete_body(operation_id: UUID, ids: list[int], user_id: int) -> bytes:
    return json.dumps(
        {"operation_id": str(operation_id), "command_type": "delete_rules", "payload": {"ids": ids, "user_id": user_id}}
    ).encode()


def _status_body(operation_id: UUID, ids: list[int], active: bool, user_id: int) -> bytes:
    return json.dumps(
        {
            "operation_id": str(operation_id),
            "command_type": "set_rule_status",
            "payload": {"ids": ids, "active": active, "user_id": user_id},
        }
    ).encode()


def _deliver(
    app: App, body: bytes, command_type: CommandType, use_cases: CommandUseCases | None = None
) -> tuple[MessageOutcome, _Message, list[dict[str, Any]]]:
    message = _Message(body, app.settings.routing_key_for(command_type))
    with capture_logs() as logs:
        outcome = asyncio.run(
            handle_message(
                message, app.session_factory, use_cases or app.command_use_cases(), app.settings.routing_key_for
            )
        )
    return outcome, message, logs


def _codes(logs: list[dict[str, Any]]) -> list[str]:
    return [entry["code"] for entry in logs if "code" in entry]


# 1 ------------------------------------------------------------------------------------------------


def test_create_domain_and_port_store_one_row_each_and_a_second_operation_adds_no_second_row(
    db_session: Session, seeded_user_id: int, created: _Created
) -> None:
    for rule_type, value in (("domain", _DOMAIN_STORED), ("port", str(_PORT))):
        created.rules.append((seeded_user_id, rule_type, value))
        assert _rows(db_session, seeded_user_id, rule_type, value) == []
    app = bootstrap()

    for _ in range(2):  # the second round is a NEW operation_id with the same values
        for rule_type, values in (("domain", [_DOMAIN_TYPED]), ("port", [_PORT])):
            operation_id = created.operation()
            outcome, message, _ = _deliver(
                app, _create_body(operation_id, rule_type, values, seeded_user_id), CommandType.CREATE_RULES
            )
            assert outcome is MessageOutcome.APPLIED
            assert (message.ack_calls, message.nack_calls) == (1, [])
            assert _ledger_count(db_session, operation_id) == 1

    domain_rows = _rows(db_session, seeded_user_id, "domain", _DOMAIN_STORED)
    port_rows = _rows(db_session, seeded_user_id, "port", str(_PORT))
    assert [row.value for row in domain_rows] == [_DOMAIN_STORED]  # stored lower-cased
    assert [row.value for row in port_rows] == ["59001"]  # decimal text
    assert _rows(db_session, seeded_user_id, "domain", _DOMAIN_TYPED) == []


# 2 ------------------------------------------------------------------------------------------------


def test_delete_owned_removes_the_row_and_records_the_operation_in_one_commit(
    db_session: Session, seeded_user_id: int, created: _Created
) -> None:
    rule_id = _insert_rule(db_session, created, seeded_user_id, "ip", _IP_DELETE)
    operation_id = created.operation()
    assert _ledger_count(db_session, operation_id) == 0

    outcome, message, logs = _deliver(
        bootstrap(), _delete_body(operation_id, [rule_id], seeded_user_id), CommandType.DELETE_RULES
    )

    assert outcome is MessageOutcome.APPLIED
    assert (message.ack_calls, message.nack_calls) == (1, [])
    # Read through the test's own session, i.e. a second connection: both facts are committed.
    assert _rows(db_session, seeded_user_id, "ip", _IP_DELETE) == []
    assert _ledger_count(db_session, operation_id) == 1
    persisted = next(entry for entry in logs if entry["event"] == "message.persisted")
    assert (persisted["rules_affected"], persisted["not_found_count"]) == (1, 0)


# 3 ------------------------------------------------------------------------------------------------


def test_set_status_flips_active_and_records_the_operation(
    db_session: Session, seeded_user_id: int, created: _Created
) -> None:
    rule_id = _insert_rule(db_session, created, seeded_user_id, "ip", _IP_STATUS, active=True)
    operation_id = created.operation()

    outcome, message, _ = _deliver(
        bootstrap(), _status_body(operation_id, [rule_id], False, seeded_user_id), CommandType.SET_RULE_STATUS
    )

    assert outcome is MessageOutcome.APPLIED
    assert (message.ack_calls, message.nack_calls) == (1, [])
    assert [row.active for row in _rows(db_session, seeded_user_id, "ip", _IP_STATUS)] == [False]
    assert _ledger_count(db_session, operation_id) == 1


# 4 ------------------------------------------------------------------------------------------------


def test_another_users_rule_cannot_be_deleted_or_changed_and_leaves_no_ledger_row(
    db_session: Session, seeded_user_id: int, other_user_id: int, created: _Created
) -> None:
    foreign_id = _insert_rule(db_session, created, other_user_id, "ip", _IP_FOREIGN, active=True)
    app = bootstrap()

    delete_op, status_op = created.operation(), created.operation()
    cases = [
        (_delete_body(delete_op, [foreign_id], seeded_user_id), CommandType.DELETE_RULES, delete_op),
        (_status_body(status_op, [foreign_id], False, seeded_user_id), CommandType.SET_RULE_STATUS, status_op),
    ]
    for body, command_type, operation_id in cases:
        outcome, message, logs = _deliver(app, body, command_type)

        assert outcome is MessageOutcome.REJECTED
        assert (message.ack_calls, message.nack_calls) == (0, [False])
        assert _codes(logs) == ["RULES_NOT_FOUND"]
        assert _ledger_count(db_session, operation_id) == 0  # rolled back with the failed command

    survivors = _rows(db_session, other_user_id, "ip", _IP_FOREIGN)
    assert [(row.id, row.active) for row in survivors] == [(foreign_id, True)]  # unchanged


# 5 ------------------------------------------------------------------------------------------------


def test_a_delete_naming_an_owned_and_a_missing_id_deletes_the_owned_one_and_logs_the_missing_one(
    db_session: Session, seeded_user_id: int, created: _Created
) -> None:
    owned_id = _insert_rule(db_session, created, seeded_user_id, "ip", _IP_MIXED)
    assert db_session.scalar(select(func.count()).select_from(RuleRow).where(RuleRow.id == _ABSENT_RULE_ID)) == 0
    operation_id = created.operation()

    outcome, message, logs = _deliver(
        bootstrap(),
        _delete_body(operation_id, [owned_id, _ABSENT_RULE_ID, owned_id], seeded_user_id),  # [5, x, 5]: set semantics
        CommandType.DELETE_RULES,
    )

    assert outcome is MessageOutcome.APPLIED
    assert (message.ack_calls, message.nack_calls) == (1, [])
    assert _rows(db_session, seeded_user_id, "ip", _IP_MIXED) == []
    persisted = next(entry for entry in logs if entry["event"] == "message.persisted")
    assert persisted["rules_affected"] == 1
    assert persisted["not_found_ids"] == [_ABSENT_RULE_ID]


# 6 ------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("family", ["delete", "status"])
def test_a_redelivered_delete_or_status_is_a_duplicate_acked_without_error(
    db_session: Session, seeded_user_id: int, created: _Created, family: str
) -> None:
    value = _IP_DUPLICATE_DELETE if family == "delete" else _IP_DUPLICATE_STATUS
    rule_id = _insert_rule(db_session, created, seeded_user_id, "ip", value)
    operation_id = created.operation()
    app = bootstrap()
    if family == "delete":
        body, command_type = _delete_body(operation_id, [rule_id], seeded_user_id), CommandType.DELETE_RULES
    else:
        body, command_type = (
            _status_body(operation_id, [rule_id], False, seeded_user_id),
            CommandType.SET_RULE_STATUS,
        )

    first, _, _ = _deliver(app, body, command_type)
    second_outcome, second, logs = _deliver(app, body, command_type)

    assert first is MessageOutcome.APPLIED
    # The rows are already gone / already flipped, yet the redelivery is no RULES_NOT_FOUND.
    assert second_outcome is MessageOutcome.DUPLICATE
    assert (second.ack_calls, second.nack_calls) == (1, [])
    assert _codes(logs) == []
    assert _ledger_count(db_session, operation_id) == 1


# 7 ------------------------------------------------------------------------------------------------


class _DeleteThenFail(PostgresRuleRepository):
    """Runs the real DELETE inside the transaction, then fails: the worst moment for atomicity."""

    def delete_owned(self, ids: NonEmptyList[RuleId], user_id: int) -> list[int]:
        super().delete_owned(ids, user_id)
        raise RuntimeError("simulated failure after the DELETE statement ran")


def test_a_delete_that_fails_after_the_ledger_insert_and_the_delete_persists_neither(
    db_session: Session, seeded_user_id: int, created: _Created
) -> None:
    rule_id = _insert_rule(db_session, created, seeded_user_id, "ip", _IP_ATOMIC)
    operation_id = created.operation()
    app = bootstrap()
    healthy = app.command_use_cases()
    use_cases = CommandUseCases(
        create_rules=healthy.create_rules,
        delete_rules=lambda session: ApplyDeleteRulesCommandUseCase(
            PostgresProcessedOperationRepository(session), _DeleteThenFail(session)
        ),
        set_rule_status=healthy.set_rule_status,
    )

    outcome, message, _ = _deliver(
        app, _delete_body(operation_id, [rule_id], seeded_user_id), CommandType.DELETE_RULES, use_cases
    )

    assert outcome is MessageOutcome.REQUEUED_UNEXPECTED  # an unexpected bug: requeued once, never acked
    assert (message.ack_calls, message.nack_calls) == (0, [True])
    assert len(_rows(db_session, seeded_user_id, "ip", _IP_ATOMIC)) == 1  # the DELETE rolled back
    assert _ledger_count(db_session, operation_id) == 0  # and so did the ledger row


# 8 ------------------------------------------------------------------------------------------------


def test_a_semantic_failure_does_not_stop_the_consumer_path_the_next_message_is_applied(
    db_session: Session, seeded_user_id: int, created: _Created
) -> None:
    rule_id = _insert_rule(db_session, created, seeded_user_id, "ip", _IP_SURVIVES)
    app = bootstrap()
    bad_op, good_op = created.operation(), created.operation()

    bad_outcome, bad, _ = _deliver(
        app, _delete_body(bad_op, [_ABSENT_RULE_ID], seeded_user_id), CommandType.DELETE_RULES
    )
    good_outcome, good, _ = _deliver(
        app, _delete_body(good_op, [rule_id], seeded_user_id), CommandType.DELETE_RULES
    )

    assert bad_outcome is MessageOutcome.REJECTED
    assert (bad.ack_calls, bad.nack_calls) == (0, [False])
    assert good_outcome is MessageOutcome.APPLIED
    assert (good.ack_calls, good.nack_calls) == (1, [])
    assert _rows(db_session, seeded_user_id, "ip", _IP_SURVIVES) == []
    assert (_ledger_count(db_session, bad_op), _ledger_count(db_session, good_op)) == (0, 1)


# the repository's ownership SQL, directly ---------------------------------------------------------


def test_the_repository_methods_never_commit_and_only_touch_owned_rows(
    db_session: Session, seeded_user_id: int, other_user_id: int, created: _Created
) -> None:
    own_id = _insert_rule(db_session, created, seeded_user_id, "ip", "203.0.113.69")
    foreign_id = _insert_rule(db_session, created, other_user_id, "ip", "203.0.113.69")
    ids = NonEmptyList(RuleId(own_id), (RuleId(foreign_id),))
    repository = PostgresRuleRepository(db_session)

    assert repository.set_status_owned(ids, False, seeded_user_id) == [own_id]
    assert repository.set_status_owned(ids, False, seeded_user_id) == [own_id]  # already inactive: still matched
    db_session.rollback()  # nothing was committed by the repository
    assert [row.active for row in _rows(db_session, seeded_user_id, "ip", "203.0.113.69")] == [True]

    assert repository.delete_owned(ids, seeded_user_id) == [own_id]
    db_session.rollback()
    assert len(_rows(db_session, seeded_user_id, "ip", "203.0.113.69")) == 1
    assert [row.active for row in _rows(db_session, other_user_id, "ip", "203.0.113.69")] == [True]


# 3b (spec 21 review finding 3, N2) - the "activate" half of the status family ---------------------------


def test_set_status_activates_an_inactive_rule_in_real_sql(
    db_session: Session, seeded_user_id: int, created: _Created
) -> None:
    rule_id = _insert_rule(db_session, created, seeded_user_id, "ip", _IP_ACTIVATE, active=False)
    operation_id = created.operation()

    outcome, message, _ = _deliver(
        bootstrap(), _status_body(operation_id, [rule_id], True, seeded_user_id), CommandType.SET_RULE_STATUS
    )

    assert outcome is MessageOutcome.APPLIED
    assert (message.ack_calls, message.nack_calls) == (1, [])
    assert [row.active for row in _rows(db_session, seeded_user_id, "ip", _IP_ACTIVATE)] == [True]
    assert _ledger_count(db_session, operation_id) == 1


# spec 24, brief Task 5 bullet 5 -------------------------------------------------------------------


@pytest.mark.parametrize("family", ["create_ip", "create_domain", "create_port", "delete", "status"])
def test_the_same_bytes_delivered_twice_apply_once_for_every_command_family(
    db_session: Session, seeded_user_id: int, created: _Created, family: str
) -> None:
    """Redelivery (the broker's at-least-once guarantee) is a no-op in every family: APPLIED, then DUPLICATE."""
    operation_id = created.operation()
    app = bootstrap()
    if family == "create_ip":
        created.rules.append((seeded_user_id, "ip", "203.0.113.71"))
        assert _rows(db_session, seeded_user_id, "ip", "203.0.113.71") == []
        body = _create_body(operation_id, "ip", ["203.0.113.71"], seeded_user_id)
        command_type = CommandType.CREATE_RULES

        def effect_count() -> int:
            return len(_rows(db_session, seeded_user_id, "ip", "203.0.113.71"))

        effect_after_first = 1
    elif family == "create_domain":
        created.rules.append((seeded_user_id, "domain", "p9-idem.example.test"))
        assert _rows(db_session, seeded_user_id, "domain", "p9-idem.example.test") == []
        body = _create_body(operation_id, "domain", ["p9-idem.example.test"], seeded_user_id)
        command_type = CommandType.CREATE_RULES

        def effect_count() -> int:
            return len(_rows(db_session, seeded_user_id, "domain", "p9-idem.example.test"))

        effect_after_first = 1
    elif family == "create_port":
        created.rules.append((seeded_user_id, "port", "59002"))
        assert _rows(db_session, seeded_user_id, "port", "59002") == []
        body = _create_body(operation_id, "port", [59002], seeded_user_id)
        command_type = CommandType.CREATE_RULES

        def effect_count() -> int:
            return len(_rows(db_session, seeded_user_id, "port", "59002"))

        effect_after_first = 1
    elif family == "delete":
        rule_id = _insert_rule(db_session, created, seeded_user_id, "ip", "203.0.113.72")
        body = _delete_body(operation_id, [rule_id], seeded_user_id)
        command_type = CommandType.DELETE_RULES

        def effect_count() -> int:
            return len(_rows(db_session, seeded_user_id, "ip", "203.0.113.72"))

        effect_after_first = 0  # the one row is gone
    else:
        rule_id = _insert_rule(db_session, created, seeded_user_id, "ip", "203.0.113.73")
        body = _status_body(operation_id, [rule_id], False, seeded_user_id)
        command_type = CommandType.SET_RULE_STATUS

        def effect_count() -> int:
            # Rows still active: the status command deactivates the single rule.
            return sum(1 for row in _rows(db_session, seeded_user_id, "ip", "203.0.113.73") if row.active)

        effect_after_first = 0

    first_outcome, first, _ = _deliver(app, body, command_type)
    after_first = effect_count()
    second_outcome, second, second_logs = _deliver(app, body, command_type)

    assert first_outcome is MessageOutcome.APPLIED
    assert second_outcome is MessageOutcome.DUPLICATE
    assert (first.ack_calls, first.nack_calls) == (1, [])
    assert (second.ack_calls, second.nack_calls) == (1, [])
    assert after_first == effect_after_first
    assert effect_count() == effect_after_first  # the redelivery changed nothing
    assert _ledger_count(db_session, operation_id) == 1
    assert _codes(second_logs) == []


# spec 24 review finding 1 - a replay whose second application would be VISIBLE ----------------------


def test_a_replayed_deactivate_does_not_undo_a_later_activate(
    db_session: Session, seeded_user_id: int, created: _Created
) -> None:
    """
    Deactivate (op A) -> activate under a new id (op B) -> redeliver op A's same bytes. Re-applying A would
    flip the rule back to inactive; only the ledger can stop that, so the rule must stay active.
    """
    rule_id = _insert_rule(db_session, created, seeded_user_id, "ip", "203.0.113.74")
    op_a = created.operation()
    op_b = created.operation()
    app = bootstrap()
    body_a = _status_body(op_a, [rule_id], False, seeded_user_id)
    body_b = _status_body(op_b, [rule_id], True, seeded_user_id)

    first_outcome, _, _ = _deliver(app, body_a, CommandType.SET_RULE_STATUS)
    assert first_outcome is MessageOutcome.APPLIED
    assert [row.active for row in _rows(db_session, seeded_user_id, "ip", "203.0.113.74")] == [False]

    second_outcome, _, _ = _deliver(app, body_b, CommandType.SET_RULE_STATUS)
    assert second_outcome is MessageOutcome.APPLIED
    assert [row.active for row in _rows(db_session, seeded_user_id, "ip", "203.0.113.74")] == [True]

    replay_outcome, replay, replay_logs = _deliver(app, body_a, CommandType.SET_RULE_STATUS)

    assert replay_outcome is MessageOutcome.DUPLICATE
    assert (replay.ack_calls, replay.nack_calls) == (1, [])
    assert _codes(replay_logs) == []
    assert [row.active for row in _rows(db_session, seeded_user_id, "ip", "203.0.113.74")] == [True]
    assert _ledger_count(db_session, op_a) == 1
    assert _ledger_count(db_session, op_b) == 1
