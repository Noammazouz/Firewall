"""
Integration test for the queue consumer's work: a valid message becomes a real database row.

Real Postgres, no broker. spec 09 kept handle_message separate from the aio-pika plumbing so
this can feed a message body straight into it - this tests the code that does the work
(validate -> parse IPs -> use case -> commit -> ack), not aio-pika's ability to deliver bytes.
Everything below the fake message is the production wiring: bootstrap()'s real session factory
and its real use-case factory over PostgresRuleRepository.
"""

import asyncio
import json
from uuid import UUID, uuid4

from sqlalchemy import delete, func, select
from structlog.testing import capture_logs
from sqlalchemy.orm import Session

from adapters.inbound.rabbitmq.handler import handle_message
from adapters.outbound.persistence.models import ProcessedOperationRow, RuleRow
from domain.enums import CommandType
from main.app import bootstrap
from main.settings import load_settings

# RFC 5737 TEST-NET-3, like every other integration fixture. Taken by other tests:
# 203.0.113.21 - .25. Unique per test under UniqueConstraint("user_id", "type", "value").
_IP_HANDLER_HAPPY_PATH = "203.0.113.31"
# This spec's fixtures (spec 13): .41 twice-delivered, .42 FK failure, .43 pre-existing + .44 new.
_IP_REDELIVERED = "203.0.113.41"
_IP_ATOMICITY = "203.0.113.42"
_IP_RACE_EXISTING = "203.0.113.43"
_IP_RACE_NEW = "203.0.113.44"


class _RecordingMessage:
    """A broker message that records how it was settled; satisfies IncomingMessage."""

    def __init__(self, body: bytes) -> None:
        self.body = body
        self.redelivered = False  # a first delivery; part of the IncomingMessage protocol
        # The producer's create_rules key, derived from the same settings the service runs on.
        self.routing_key: str | None = load_settings().routing_key_for(CommandType.CREATE_RULES)
        self.ack_calls = 0
        self.nack_calls: list[bool] = []

    async def ack(self) -> None:
        self.ack_calls += 1

    async def nack(self, requeue: bool = True) -> None:
        self.nack_calls.append(requeue)


def _rows_for(session: Session, user_id: int, value: str) -> list[RuleRow]:
    # expire_all: this session may have loaded rows earlier; the handler committed through
    # a different session, so always read what is really in the database.
    session.expire_all()
    return list(
        session.scalars(
            select(RuleRow).where(
                RuleRow.user_id == user_id, RuleRow.type == "ip", RuleRow.value == value
            )
        )
    )


def test_a_valid_message_consumed_creates_the_expected_database_row(
    db_session: Session, seeded_user_id: int
) -> None:
    # Refuse to run against a row we did not create: if it already existed the handler would
    # nack DUPLICATE_RULE, and the cleanup below would then delete somebody else's data.
    assert _rows_for(db_session, seeded_user_id, _IP_HANDLER_HAPPY_PATH) == []

    app = bootstrap()
    operation_id = uuid4()
    assert _ledger_count(db_session, operation_id) == 0
    body = json.dumps(
        {
            "operation_id": str(operation_id),
            "command_type": "create_rules",
            "payload": {
                "type": "ip",
                "mode": "blacklist",
                "values": [_IP_HANDLER_HAPPY_PATH],
                "user_id": seeded_user_id,
            },
        }
    ).encode()
    message = _RecordingMessage(body)

    try:
        asyncio.run(handle_message(message, app.session_factory, app.command_use_cases(), app.settings.routing_key_for))

        rows = _rows_for(db_session, seeded_user_id, _IP_HANDLER_HAPPY_PATH)

        assert len(rows) == 1
        row = rows[0]
        assert row.user_id == seeded_user_id
        assert row.type == "ip"
        assert row.mode == "blacklist"
        assert row.value == _IP_HANDLER_HAPPY_PATH
        assert row.active is True
        # Acked only after the commit above is visible, and never nacked.
        assert message.ack_calls == 1
        assert message.nack_calls == []
    finally:
        # Deleted by id, re-read here rather than captured above so that a failed assertion
        # cannot leak the row. Safe only because the row was proven absent before the run.
        # The ledger row is this test's too: leaving it would change the table the next run counts.
        _cleanup(db_session, operation_id, seeded_user_id, [_IP_HANDLER_HAPPY_PATH])


def _body_for(operation_id: UUID, values: list[str], user_id: int) -> bytes:
    return json.dumps(
        {
            "operation_id": str(operation_id),
            "command_type": "create_rules",
            "payload": {"type": "ip", "mode": "blacklist", "values": values, "user_id": user_id},
        }
    ).encode()


def _ledger_count(session: Session, operation_id: UUID) -> int:
    session.expire_all()
    return int(
        session.scalar(
            select(func.count())
            .select_from(ProcessedOperationRow)
            .where(ProcessedOperationRow.operation_id == operation_id)
        )
        or 0
    )


def _cleanup(session: Session, operation_id: UUID, user_id: int, values: list[str]) -> None:
    # Safe only because every caller proved the rows absent before the run.
    for value in values:
        for leftover in _rows_for(session, user_id, value):
            session.execute(delete(RuleRow).where(RuleRow.id == leftover.id))
    session.execute(
        delete(ProcessedOperationRow).where(ProcessedOperationRow.operation_id == operation_id)
    )
    session.commit()


def test_the_same_message_delivered_twice_creates_one_rule_and_one_ledger_row(
    db_session: Session, seeded_user_id: int
) -> None:
    operation_id = uuid4()
    assert _rows_for(db_session, seeded_user_id, _IP_REDELIVERED) == []
    assert _ledger_count(db_session, operation_id) == 0

    app = bootstrap()
    body = _body_for(operation_id, [_IP_REDELIVERED], seeded_user_id)
    first, second = _RecordingMessage(body), _RecordingMessage(body)

    try:
        with capture_logs() as logs:
            asyncio.run(handle_message(first, app.session_factory, app.command_use_cases(), app.settings.routing_key_for))
            asyncio.run(handle_message(second, app.session_factory, app.command_use_cases(), app.settings.routing_key_for))

        assert len(_rows_for(db_session, seeded_user_id, _IP_REDELIVERED)) == 1
        assert _ledger_count(db_session, operation_id) == 1
        assert (first.ack_calls, first.nack_calls) == (1, [])
        assert (second.ack_calls, second.nack_calls) == (1, [])
        persisted = [entry for entry in logs if entry["event"] == "message.persisted"]
        assert [entry["status"] for entry in persisted] == ["applied", "duplicate"]
    finally:
        _cleanup(db_session, operation_id, seeded_user_id, [_IP_REDELIVERED])


def test_a_failed_rule_insert_rolls_back_the_ledger_row_too(nonexistent_user_id: int) -> None:
    # The insert-first ledger row is written BEFORE the FK failure; atomicity means it must
    # not survive it. Without the transaction the ledger row would commit on its own and the
    # redelivery would be wrongly treated as a duplicate of an operation that never happened.
    operation_id = uuid4()
    app = bootstrap()
    message = _RecordingMessage(_body_for(operation_id, [_IP_ATOMICITY], nonexistent_user_id))

    with app.session_factory() as session:
        assert _ledger_count(session, operation_id) == 0

        try:
            asyncio.run(handle_message(message, app.session_factory, app.command_use_cases(), app.settings.routing_key_for))

            assert message.ack_calls == 0
            assert message.nack_calls == [False]
            assert _ledger_count(session, operation_id) == 0
        finally:
            session.rollback()
            session.execute(
                delete(ProcessedOperationRow).where(
                    ProcessedOperationRow.operation_id == operation_id
                )
            )
            session.commit()


def test_a_batch_with_one_existing_rule_still_inserts_the_new_one(
    db_session: Session, seeded_user_id: int
) -> None:
    operation_id = uuid4()
    assert _rows_for(db_session, seeded_user_id, _IP_RACE_EXISTING) == []
    assert _rows_for(db_session, seeded_user_id, _IP_RACE_NEW) == []
    assert _ledger_count(db_session, operation_id) == 0

    app = bootstrap()
    # The rival writer: a rule for .43 committed by someone else before our message lands.
    db_session.add(
        RuleRow(user_id=seeded_user_id, type="ip", mode="blacklist", value=_IP_RACE_EXISTING, active=True)
    )
    db_session.commit()
    message = _RecordingMessage(
        _body_for(operation_id, [_IP_RACE_EXISTING, _IP_RACE_NEW], seeded_user_id)
    )

    try:
        asyncio.run(handle_message(message, app.session_factory, app.command_use_cases(), app.settings.routing_key_for))

        assert len(_rows_for(db_session, seeded_user_id, _IP_RACE_EXISTING)) == 1
        assert len(_rows_for(db_session, seeded_user_id, _IP_RACE_NEW)) == 1
        assert (message.ack_calls, message.nack_calls) == (1, [])
    finally:
        _cleanup(db_session, operation_id, seeded_user_id, [_IP_RACE_EXISTING, _IP_RACE_NEW])
