"""
Project 8, Task 5 - the reliability suite, Python half. One named file, real dev database, no broker.

Each test below is one bullet of the brief's Task 5 (mapped in docs/TESTING.md):

1. A message is acknowledged only after successful persistence.
2. The same operation_id processed twice creates one effect.
3. Malformed queue input creates no database effect.
5. A temporary database failure does not silently lose the command.
(Bullet 4, "publication failure is surfaced as 503", is Node's and lives in node-service/tests.)

Messages go straight into handle_message with bootstrap()'s real session factory and real
use-case factory; only the message object is a fake, and it only records how it was settled.
Fixture IPs 203.0.113.51 - .59 (other tests own .21 - .25, .31, .41 - .46).
"""

import asyncio
import json
from collections.abc import Callable
from dataclasses import dataclass
from uuid import UUID, uuid4

import pytest
from sqlalchemy import create_engine, delete, func, select
from sqlalchemy.orm import Session, sessionmaker

from adapters.inbound.rabbitmq.handler import handle_message
from adapters.inbound.rabbitmq.outcomes import MessageOutcome
from adapters.outbound.persistence.models import ProcessedOperationRow, RuleRow
from domain.enums import CommandType
from main.app import App, bootstrap
from main.db import build_session_factory
from main.settings import load_settings

_IP_ACK_AFTER_COMMIT = "203.0.113.51"
_IP_NOT_ACKED_ON_FAILURE = "203.0.113.52"
_IP_TWICE = "203.0.113.53"
_IP_REDELIVERED_AFTER_OUTAGE = "203.0.113.54"
_IP_MALFORMED_NEVER_WRITTEN = "203.0.113.55"
_IP_DB_DOWN = "203.0.113.56"
# Not an address: the second value of the INVALID_IPV4 batch. Listed so cleanup removes it
# if a regression ever lets it through.
_INVALID_IPV4 = "999.1.1.1"

# Nothing listens on port 1 of the loopback, so the connection never succeeds. It is not
# instant: Windows retries after the RST and refuses after ~2 s (Linux refuses at once), and
# libpq may report it as "timeout expired" instead of "refused". Either way it is an
# OperationalError - the same class a database that went away produces.
_UNREACHABLE_HOST = "127.0.0.1"
_UNREACHABLE_PORT = 1
# libpq's floor is 2 s; build_engine's 5 s would make each outage test take 5 s for nothing.
_OUTAGE_CONNECT_TIMEOUT_SECONDS = 2


class _RecordingMessage:
    """A broker message that records how it was settled; satisfies IncomingMessage."""

    def __init__(
        self,
        body: bytes,
        *,
        redelivered: bool = False,
        on_ack: Callable[[], None] | None = None,
    ) -> None:
        self.body = body
        self.redelivered = redelivered
        # The producer's create_rules key, derived from the same settings the service runs on.
        self.routing_key: str | None = load_settings().routing_key_for(CommandType.CREATE_RULES)
        self.ack_calls = 0
        self.nack_calls: list[bool] = []
        self._on_ack = on_ack

    async def ack(self) -> None:
        # Runs at the moment of acknowledgement, so a test can look at the database *inside* the
        # ack - the only way to prove the commit came first.
        if self._on_ack is not None:
            self._on_ack()
        self.ack_calls += 1

    async def nack(self, requeue: bool = True) -> None:
        self.nack_calls.append(requeue)


@dataclass(frozen=True)
class _Counts:
    rules: int
    operations: int


def _counts(session_factory: sessionmaker[Session]) -> _Counts:
    # A brand-new session every call: it sees only what is committed.
    with session_factory() as session:
        rules = session.scalar(select(func.count()).select_from(RuleRow)) or 0
        operations = session.scalar(select(func.count()).select_from(ProcessedOperationRow)) or 0
    return _Counts(rules=int(rules), operations=int(operations))


def _rule_ids(session_factory: sessionmaker[Session], user_id: int, value: str) -> list[int]:
    with session_factory() as session:
        return list(
            session.scalars(
                select(RuleRow.id).where(
                    RuleRow.user_id == user_id, RuleRow.type == "ip", RuleRow.value == value
                )
            )
        )


def _ledger_count(session_factory: sessionmaker[Session], operation_id: UUID) -> int:
    with session_factory() as session:
        return int(
            session.scalar(
                select(func.count())
                .select_from(ProcessedOperationRow)
                .where(ProcessedOperationRow.operation_id == operation_id)
            )
            or 0
        )


def _body(operation_id: UUID, values: list[str], user_id: int) -> bytes:
    return json.dumps(
        {
            "operation_id": str(operation_id),
            "command_type": "create_rules",
            "payload": {"type": "ip", "mode": "blacklist", "values": values, "user_id": user_id},
        }
    ).encode()


def _handle(app: App, message: _RecordingMessage) -> MessageOutcome:
    return asyncio.run(
        handle_message(message, app.session_factory, app.command_use_cases(), app.settings.routing_key_for)
    )


def _handle_with_unreachable_database(app: App, message: _RecordingMessage) -> MessageOutcome:
    # Derived from the real settings with only host and port replaced, so no URL (and no
    # password) is written in this file; nothing is logged.
    dead_settings = app.settings.model_copy(
        update={"DB_HOST": _UNREACHABLE_HOST, "DB_PORT": _UNREACHABLE_PORT}
    )
    dead_engine = create_engine(
        dead_settings.DATABASE_URI,
        connect_args={"connect_timeout": _OUTAGE_CONNECT_TIMEOUT_SECONDS},
        pool_pre_ping=True,
    )
    try:
        return asyncio.run(
            handle_message(
                message, build_session_factory(dead_engine), app.command_use_cases(), app.settings.routing_key_for
            )
        )
    finally:
        dead_engine.dispose()


def _cleanup(app: App, operation_ids: list[UUID], user_id: int, values: list[str]) -> None:
    # Safe only because every caller proved the rows absent before the run.
    with app.session_factory() as session:
        for value in values:
            for rule_id in _rule_ids(app.session_factory, user_id, value):
                session.execute(delete(RuleRow).where(RuleRow.id == rule_id))
        for operation_id in operation_ids:
            session.execute(
                delete(ProcessedOperationRow).where(
                    ProcessedOperationRow.operation_id == operation_id
                )
            )
        session.commit()


@pytest.fixture
def app() -> App:
    return bootstrap()


# --------------------------------------------------------------------------------------------
# Bullet 1 - acknowledged only after successful persistence
# --------------------------------------------------------------------------------------------


def test_bullet1_the_ack_happens_after_the_row_is_committed_and_visible_to_another_session(
    app: App, seeded_user_id: int
) -> None:
    operation_id = uuid4()
    assert _rule_ids(app.session_factory, seeded_user_id, _IP_ACK_AFTER_COMMIT) == []
    assert _ledger_count(app.session_factory, operation_id) == 0

    seen_at_ack: list[tuple[int, int]] = []

    def observe_database_inside_ack() -> None:
        seen_at_ack.append(
            (
                len(_rule_ids(app.session_factory, seeded_user_id, _IP_ACK_AFTER_COMMIT)),
                _ledger_count(app.session_factory, operation_id),
            )
        )

    message = _RecordingMessage(
        _body(operation_id, [_IP_ACK_AFTER_COMMIT], seeded_user_id), on_ack=observe_database_inside_ack
    )

    try:
        outcome = _handle(app, message)

        assert outcome is MessageOutcome.APPLIED
        # One ack, and at that instant a *different* session already saw the rule and the ledger row.
        assert message.ack_calls == 1
        assert seen_at_ack == [(1, 1)]
        assert message.nack_calls == []
    finally:
        _cleanup(app, [operation_id], seeded_user_id, [_IP_ACK_AFTER_COMMIT])


def test_bullet1_a_persistence_failure_is_never_acked(
    app: App, nonexistent_user_id: int
) -> None:
    # The foreign key to users fails inside the transaction: nothing commits, so nothing may be acked.
    operation_id = uuid4()
    before = _counts(app.session_factory)
    message = _RecordingMessage(_body(operation_id, [_IP_NOT_ACKED_ON_FAILURE], nonexistent_user_id))

    try:
        outcome = _handle(app, message)

        assert outcome is MessageOutcome.REJECTED
        assert message.ack_calls == 0
        assert message.nack_calls == [False]
        assert _counts(app.session_factory) == before
    finally:
        _cleanup(app, [operation_id], nonexistent_user_id, [_IP_NOT_ACKED_ON_FAILURE])


# --------------------------------------------------------------------------------------------
# Bullet 2 - the same operation_id twice creates one effect
# --------------------------------------------------------------------------------------------


def test_bullet2_the_same_operation_id_twice_creates_one_rule_and_one_ledger_row(
    app: App, seeded_user_id: int
) -> None:
    operation_id = uuid4()
    assert _rule_ids(app.session_factory, seeded_user_id, _IP_TWICE) == []
    assert _ledger_count(app.session_factory, operation_id) == 0
    body = _body(operation_id, [_IP_TWICE], seeded_user_id)
    first, second = _RecordingMessage(body), _RecordingMessage(body)

    try:
        outcomes = [_handle(app, first), _handle(app, second)]

        assert outcomes == [MessageOutcome.APPLIED, MessageOutcome.DUPLICATE]
        assert len(_rule_ids(app.session_factory, seeded_user_id, _IP_TWICE)) == 1
        assert _ledger_count(app.session_factory, operation_id) == 1
        assert (first.ack_calls, first.nack_calls) == (1, [])
        assert (second.ack_calls, second.nack_calls) == (1, [])
    finally:
        _cleanup(app, [operation_id], seeded_user_id, [_IP_TWICE])


def test_bullet2b_a_command_redelivered_after_a_temporary_failure_is_applied_once_then_a_duplicate(
    app: App, seeded_user_id: int
) -> None:
    operation_id = uuid4()
    assert _rule_ids(app.session_factory, seeded_user_id, _IP_REDELIVERED_AFTER_OUTAGE) == []
    assert _ledger_count(app.session_factory, operation_id) == 0
    body = _body(operation_id, [_IP_REDELIVERED_AFTER_OUTAGE], seeded_user_id)
    outage = _RecordingMessage(body)
    retry = _RecordingMessage(body, redelivered=True)
    late_copy = _RecordingMessage(body, redelivered=True)

    try:
        outcomes = [
            _handle_with_unreachable_database(app, outage),
            _handle(app, retry),
            _handle(app, late_copy),
        ]

        assert outcomes == [
            MessageOutcome.REQUEUED_TEMPORARY,
            MessageOutcome.APPLIED,
            MessageOutcome.DUPLICATE,
        ]
        assert (outage.ack_calls, outage.nack_calls) == (0, [True])
        assert (retry.ack_calls, retry.nack_calls) == (1, [])
        assert (late_copy.ack_calls, late_copy.nack_calls) == (1, [])
        assert len(_rule_ids(app.session_factory, seeded_user_id, _IP_REDELIVERED_AFTER_OUTAGE)) == 1
        assert _ledger_count(app.session_factory, operation_id) == 1
    finally:
        _cleanup(app, [operation_id], seeded_user_id, [_IP_REDELIVERED_AFTER_OUTAGE])


# --------------------------------------------------------------------------------------------
# Bullet 3 - malformed queue input creates no database effect
# --------------------------------------------------------------------------------------------


def _malformed_bodies(operation_id: UUID, seeded_user_id: int) -> list[tuple[str, bytes]]:
    return [
        ("malformed JSON", b"{not json at all"),
        (
            "schema-invalid (no values)",
            json.dumps(
                {
                    "operation_id": str(operation_id),
                    "command_type": "create_rules",
                    "payload": {"type": "ip", "mode": "blacklist", "user_id": seeded_user_id},
                }
            ).encode(),
        ),
        # A valid envelope whose second address is not an IPv4: the valid first one must not
        # be written either - the whole batch is refused before any statement runs.
        (
            "INVALID_IPV4 in a batch",
            _body(operation_id, [_IP_MALFORMED_NEVER_WRITTEN, _INVALID_IPV4], seeded_user_id),
        ),
    ]


@pytest.mark.parametrize("index", [0, 1, 2], ids=["malformed-json", "schema-invalid", "invalid-ipv4"])
def test_bullet3_malformed_input_is_rejected_and_writes_nothing_to_either_table(
    app: App, seeded_user_id: int, index: int
) -> None:
    operation_id = uuid4()
    label, body = _malformed_bodies(operation_id, seeded_user_id)[index]
    for value in (_IP_MALFORMED_NEVER_WRITTEN, _INVALID_IPV4):
        assert _rule_ids(app.session_factory, seeded_user_id, value) == [], label
    assert _ledger_count(app.session_factory, operation_id) == 0, label
    before = _counts(app.session_factory)
    message = _RecordingMessage(body)

    try:
        outcome = _handle(app, message)

        assert outcome is MessageOutcome.REJECTED, label
        assert message.nack_calls == [False], label
        assert message.ack_calls == 0, label
        assert _counts(app.session_factory) == before, label
        assert _rule_ids(app.session_factory, seeded_user_id, _IP_MALFORMED_NEVER_WRITTEN) == [], label
    finally:
        _cleanup(app, [operation_id], seeded_user_id, [_IP_MALFORMED_NEVER_WRITTEN, _INVALID_IPV4])


# --------------------------------------------------------------------------------------------
# Bullet 5 - a temporary database failure does not silently lose the command
# --------------------------------------------------------------------------------------------


def test_bullet5_an_unreachable_database_requeues_the_command_and_the_same_bytes_apply_later(
    app: App, seeded_user_id: int
) -> None:
    operation_id = uuid4()
    assert _rule_ids(app.session_factory, seeded_user_id, _IP_DB_DOWN) == []
    assert _ledger_count(app.session_factory, operation_id) == 0
    body = _body(operation_id, [_IP_DB_DOWN], seeded_user_id)
    during_outage = _RecordingMessage(body)
    after_recovery = _RecordingMessage(body, redelivered=True)

    try:
        first = _handle_with_unreachable_database(app, during_outage)

        # Not acked, not dropped: handed back to the broker, and nothing was written.
        assert first is MessageOutcome.REQUEUED_TEMPORARY
        assert during_outage.ack_calls == 0
        assert during_outage.nack_calls == [True]
        assert _rule_ids(app.session_factory, seeded_user_id, _IP_DB_DOWN) == []
        assert _ledger_count(app.session_factory, operation_id) == 0

        second = _handle(app, after_recovery)

        assert second is MessageOutcome.APPLIED
        assert (after_recovery.ack_calls, after_recovery.nack_calls) == (1, [])
        assert len(_rule_ids(app.session_factory, seeded_user_id, _IP_DB_DOWN)) == 1
        assert _ledger_count(app.session_factory, operation_id) == 1
    finally:
        _cleanup(app, [operation_id], seeded_user_id, [_IP_DB_DOWN])
