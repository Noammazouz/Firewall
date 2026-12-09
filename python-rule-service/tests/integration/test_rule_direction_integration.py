"""
Spec 31 against a real Postgres: `rules.direction` (alembic 0003) through the repository and through
handle_message. Fixture values (ralph/PROMPT.md, this phase): IPs 203.0.113.92-.95. Every test asserts
absence first and removes only the rows it created.
"""

import asyncio
import json
from collections.abc import Iterator
from uuid import UUID, uuid4

import pytest
from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from adapters.inbound.rabbitmq.handler import handle_message
from adapters.inbound.rabbitmq.outcomes import MessageOutcome
from adapters.outbound.persistence.models import ProcessedOperationRow, RuleRow
from adapters.outbound.persistence.postgres_rule_repository import PostgresRuleRepository
from domain.entities import FirewallRule
from domain.enums import CommandType, RuleDirection, RuleMode, RuleType
from main.app import bootstrap

_IP_SRC = "203.0.113.92"
_IP_DEFAULT = "203.0.113.93"
_IP_CONFLICT = "203.0.113.94"
_IP_HANDLER = "203.0.113.95"
_VALUES = (_IP_SRC, _IP_DEFAULT, _IP_CONFLICT, _IP_HANDLER)


@pytest.fixture
def clean(db_session: Session, seeded_user_id: int) -> Iterator[list[UUID]]:
    """Asserts this file's IPs are absent, and removes them (and the ledger rows it made) afterwards."""
    present = db_session.scalars(
        select(RuleRow.value).where(RuleRow.user_id == seeded_user_id, RuleRow.value.in_(_VALUES))
    ).all()
    assert present == [], f"{present} already exist - not created by this test, refusing to touch them"
    operation_ids: list[UUID] = []
    yield operation_ids
    db_session.rollback()
    if operation_ids:
        db_session.execute(delete(ProcessedOperationRow).where(ProcessedOperationRow.operation_id.in_(operation_ids)))
    db_session.execute(delete(RuleRow).where(RuleRow.user_id == seeded_user_id, RuleRow.value.in_(_VALUES)))
    db_session.commit()


def _rule(value: str, user_id: int, direction: RuleDirection) -> FirewallRule:
    return FirewallRule(None, user_id, RuleType.IP, RuleMode.BLACKLIST, value, True, None, direction)


def _stored_direction(session: Session, user_id: int, value: str) -> str:
    session.expire_all()
    return str(session.scalar(select(RuleRow.direction).where(RuleRow.user_id == user_id, RuleRow.value == value)))


def test_save_many_stores_the_direction_and_to_domain_reads_it_back(
    db_session: Session, repository: PostgresRuleRepository, seeded_user_id: int, clean: list[UUID]
) -> None:
    saved = repository.save_many([_rule(_IP_SRC, seeded_user_id, RuleDirection.SRC)])
    db_session.commit()

    assert [rule.direction for rule in saved] == [RuleDirection.SRC]
    assert _stored_direction(db_session, seeded_user_id, _IP_SRC) == "src"
    found = repository.find_duplicate(RuleType.IP, _IP_SRC, seeded_user_id)
    assert found.unwrap().direction is RuleDirection.SRC


def test_an_insert_that_omits_the_column_stores_any(
    db_session: Session, repository: PostgresRuleRepository, seeded_user_id: int, clean: list[UUID]
) -> None:
    # What 0002-era code did: no `direction` in the INSERT, so the server default applies.
    db_session.execute(
        text("INSERT INTO rules (user_id, type, mode, value, active) VALUES (:u, 'ip', 'blacklist', :v, true)"),
        {"u": seeded_user_id, "v": _IP_DEFAULT},
    )
    db_session.commit()

    assert _stored_direction(db_session, seeded_user_id, _IP_DEFAULT) == "any"
    assert repository.find_duplicate(RuleType.IP, _IP_DEFAULT, seeded_user_id).unwrap().direction is RuleDirection.ANY


def test_the_same_ip_again_with_another_direction_changes_nothing(
    db_session: Session, repository: PostgresRuleRepository, seeded_user_id: int, clean: list[UUID]
) -> None:
    repository.save_many([_rule(_IP_CONFLICT, seeded_user_id, RuleDirection.SRC)])
    db_session.commit()

    second = repository.save_many([_rule(_IP_CONFLICT, seeded_user_id, RuleDirection.DST)])
    db_session.commit()

    assert second == []  # ON CONFLICT DO NOTHING: the unique key is (user_id, type, value) (ruling 6)
    assert _stored_direction(db_session, seeded_user_id, _IP_CONFLICT) == "src"


class _Message:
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


def test_an_ip_create_with_direction_dst_through_handle_message_stores_dst(
    db_session: Session, seeded_user_id: int, clean: list[UUID]
) -> None:
    app = bootstrap()
    operation_id = uuid4()
    clean.append(operation_id)
    body = json.dumps(
        {
            "operation_id": str(operation_id),
            "command_type": "create_rules",
            "payload": {
                "type": "ip",
                "mode": "blacklist",
                "values": [_IP_HANDLER],
                "user_id": seeded_user_id,
                "direction": "dst",
            },
        }
    ).encode()
    message = _Message(body, app.settings.routing_key_for(CommandType.CREATE_RULES))

    outcome = asyncio.run(
        handle_message(message, app.session_factory, app.command_use_cases(), app.settings.routing_key_for)
    )

    assert outcome is MessageOutcome.APPLIED
    assert (message.ack_calls, message.nack_calls) == (1, [])
    assert _stored_direction(db_session, seeded_user_id, _IP_HANDLER) == "dst"
