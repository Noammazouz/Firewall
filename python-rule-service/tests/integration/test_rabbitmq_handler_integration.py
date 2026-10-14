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
from uuid import uuid4

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from adapters.inbound.rabbitmq.handler import handle_message
from adapters.outbound.persistence.models import RuleRow
from main.app import bootstrap

# RFC 5737 TEST-NET-3, like every other integration fixture. Taken by other tests:
# 203.0.113.21 - .25. Unique per test under UniqueConstraint("user_id", "type", "value").
_IP_HANDLER_HAPPY_PATH = "203.0.113.31"


class _RecordingMessage:
    """A broker message that records how it was settled; satisfies IncomingMessage."""

    def __init__(self, body: bytes) -> None:
        self.body = body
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
    body = json.dumps(
        {
            "operation_id": str(uuid4()),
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
        asyncio.run(handle_message(message, app.session_factory, app.add_ip_rules_use_case))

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
        for leftover in _rows_for(db_session, seeded_user_id, _IP_HANDLER_HAPPY_PATH):
            db_session.execute(delete(RuleRow).where(RuleRow.id == leftover.id))
        db_session.commit()
