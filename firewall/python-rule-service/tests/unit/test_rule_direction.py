"""
Spec 31 (plan rulings 4, 5, 17): `direction` on the IP create contract, through conversion, the
command and the use case. Shape only here; the real-database side is
tests/integration/test_rule_direction_integration.py.
"""

import asyncio
import json
from pathlib import Path
from typing import Any
from uuid import UUID

import pytest
from pydantic import ValidationError

from adapters.inbound.rabbitmq.conversion import to_trusted_command
from adapters.inbound.rabbitmq.dispatch import CommandUseCases
from adapters.inbound.rabbitmq.handler import handle_message
from adapters.inbound.rabbitmq.outcomes import MessageOutcome
from adapters.inbound.rabbitmq.messages import CreateIpRulesPayload, CreateRulesMessage, parse_rule_command_message
from application.use_cases.add_rules_use_case import AddRulesUseCase
from application.use_cases.apply_create_rules_command_use_case import ApplyCreateRulesCommandUseCase
from application.use_cases.apply_delete_rules_command_use_case import ApplyDeleteRulesCommandUseCase
from application.use_cases.apply_set_rule_status_command_use_case import ApplySetRuleStatusCommandUseCase
from domain.commands import CreateRulesCommand
from domain.enums import RuleDirection, RuleMode
from domain.errors import ApplicationError, ErrorCode
from domain.non_empty_list import NonEmptyList
from domain.value_objects.domain import Domain
from domain.value_objects.ip_address import IPv4Address
from domain.value_objects.port import Port
from fixtures.fake_processed_operation_repository import FakeProcessedOperationRepository
from fixtures.fake_rule_repository import FakeRuleRepository
from fixtures.fake_session import FakeSession, as_session

_OP = "7d9c1c1e-4f0b-4b8e-9a52-0f6f3f7a1b01"
_ERR = ApplicationError(code=ErrorCode.EMPTY_VALUES, message="empty")


def _body(payload: dict[str, Any], command_type: str = "create_rules") -> bytes:
    return json.dumps({"operation_id": _OP, "command_type": command_type, "payload": payload}).encode()


def _ip(**extra: Any) -> bytes:
    return _body({"type": "ip", "mode": "blacklist", "values": ["203.0.113.90"], "user_id": 1, **extra})


# --- the message contract ---------------------------------------------------------------


def test_an_ip_payload_without_direction_defaults_to_any() -> None:
    message = parse_rule_command_message(_ip())
    assert isinstance(message, CreateRulesMessage)
    assert isinstance(message.payload, CreateIpRulesPayload)
    assert message.payload.direction == "any"


@pytest.mark.parametrize("direction", ["src", "dst", "any"])
def test_an_ip_payload_accepts_each_direction(direction: str) -> None:
    message = parse_rule_command_message(_ip(direction=direction))
    assert isinstance(message, CreateRulesMessage)
    assert isinstance(message.payload, CreateIpRulesPayload)
    assert message.payload.direction == direction


@pytest.mark.parametrize("direction", ["up", "SRC", "", None, 1, True, ["src"]], ids=repr)
def test_an_ip_payload_rejects_any_other_direction(direction: Any) -> None:
    with pytest.raises(ValidationError):
        parse_rule_command_message(_ip(direction=direction))


@pytest.mark.parametrize(
    "body",
    [
        _body({"type": "domain", "mode": "blacklist", "values": ["closeout-a.example.test"], "user_id": 1, "direction": "src"}),
        _body({"type": "port", "mode": "blacklist", "values": [59100], "user_id": 1, "direction": "src"}),
        _body({"ids": [5], "user_id": 1, "direction": "src"}, "delete_rules"),
        _body({"ids": [5], "active": True, "user_id": 1, "direction": "src"}, "set_rule_status"),
    ],
    ids=["domain", "port", "delete", "status"],
)
def test_only_the_ip_create_payload_has_a_direction(body: bytes) -> None:
    with pytest.raises(ValidationError):
        parse_rule_command_message(body)


# --- conversion -------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("extra", "expected"),
    [({"direction": "src"}, RuleDirection.SRC), ({"direction": "dst"}, RuleDirection.DST), ({}, RuleDirection.ANY)],
    ids=["src", "dst", "omitted"],
)
def test_an_ip_message_converts_to_a_command_with_its_direction(extra: dict[str, Any], expected: RuleDirection) -> None:
    result = to_trusted_command(parse_rule_command_message(_ip(**extra)))
    command = result.unwrap()
    assert isinstance(command, CreateRulesCommand)
    assert command.direction is expected


@pytest.mark.parametrize(
    "payload",
    [
        {"type": "domain", "mode": "blacklist", "values": ["closeout-a.example.test"], "user_id": 1},
        {"type": "port", "mode": "blacklist", "values": [59100], "user_id": 1},
    ],
    ids=["domain", "port"],
)
def test_domain_and_port_messages_convert_to_any(payload: dict[str, Any]) -> None:
    command = to_trusted_command(parse_rule_command_message(_body(payload))).unwrap()
    assert isinstance(command, CreateRulesCommand)
    assert command.direction is RuleDirection.ANY


# --- the command invariant --------------------------------------------------------------


@pytest.mark.parametrize("direction", [RuleDirection.SRC, RuleDirection.DST])
def test_a_non_ip_create_command_cannot_carry_a_direction(direction: RuleDirection) -> None:
    domains = NonEmptyList.from_sequence([Domain.parse_trimmed("closeout-a.example.test").unwrap()], _ERR).unwrap()
    ports = NonEmptyList.from_sequence([Port(59100)], _ERR).unwrap()
    with pytest.raises(ValueError, match="direction"):
        CreateRulesCommand(UUID(_OP), 1, RuleMode.BLACKLIST, domains, direction)
    with pytest.raises(ValueError, match="direction"):
        CreateRulesCommand(UUID(_OP), 1, RuleMode.BLACKLIST, ports, direction)


def test_an_ip_create_command_may_carry_any_direction_and_non_ip_may_carry_any() -> None:
    ips = NonEmptyList.from_sequence([IPv4Address("203.0.113.90")], _ERR).unwrap()
    ports = NonEmptyList.from_sequence([Port(59100)], _ERR).unwrap()
    assert CreateRulesCommand(UUID(_OP), 1, RuleMode.BLACKLIST, ips, RuleDirection.DST).direction is RuleDirection.DST
    assert CreateRulesCommand(UUID(_OP), 1, RuleMode.BLACKLIST, ports).direction is RuleDirection.ANY


# --- the use case -----------------------------------------------------------------------


@pytest.mark.parametrize("direction", list(RuleDirection))
def test_every_rule_the_use_case_builds_carries_the_commands_direction(direction: RuleDirection) -> None:
    repository = FakeRuleRepository()
    ips = NonEmptyList(IPv4Address("203.0.113.90"), (IPv4Address("203.0.113.91"),))
    command = CreateRulesCommand(UUID(_OP), 1, RuleMode.BLACKLIST, ips, direction)

    ApplyCreateRulesCommandUseCase(FakeProcessedOperationRepository(), AddRulesUseCase(repository)).execute(command)

    # received_batches is what the use case constructed, before the fake persists anything.
    built = [rule for batch in repository.received_batches for rule in batch]
    assert [rule.direction for rule in built] == [direction, direction]


def test_the_use_case_defaults_to_any() -> None:
    repository = FakeRuleRepository()
    AddRulesUseCase(repository).execute(NonEmptyList(Port(59100), ()), RuleMode.BLACKLIST, 1)
    assert [rule.direction for rule in repository.received_batches[0]] == [RuleDirection.ANY]


# --- an old producer (spec 31 criterion 6) ----------------------------------------------


class _Message:
    def __init__(self, body: bytes) -> None:
        self.body = body
        self.routing_key: str | None = "test.create_rules"
        self.redelivered = False
        self.ack_calls = 0

    async def ack(self) -> None:
        self.ack_calls += 1

    async def nack(self, requeue: bool = True) -> None:
        raise AssertionError("an old producer's create_ip.json must not be nacked")


def test_the_existing_create_ip_contract_file_is_applied_with_direction_any() -> None:
    path = Path(__file__).resolve().parents[3] / "contracts" / "commands" / "valid" / "create_ip.json"
    repository = FakeRuleRepository()
    ledger = FakeProcessedOperationRepository()
    use_cases = CommandUseCases(
        create_rules=lambda session: ApplyCreateRulesCommandUseCase(ledger, AddRulesUseCase(repository)),
        delete_rules=lambda session: ApplyDeleteRulesCommandUseCase(ledger, repository),
        set_rule_status=lambda session: ApplySetRuleStatusCommandUseCase(ledger, repository),
    )
    # Spec 32 gave the file a "direction" (Node always sends it); an older producer's message is the
    # same file without that key, so strip it here and keep proving "absent still means any".
    document = json.loads(path.read_bytes())
    del document["payload"]["direction"]
    body = json.dumps(document).encode()
    assert b"direction" not in body  # the pre-direction producer's shape

    outcome = asyncio.run(
        handle_message(_Message(body), lambda: as_session(FakeSession()), use_cases, lambda t: f"test.{t.value}")
    )

    assert outcome is MessageOutcome.APPLIED
    # received_batches is what the use case built; the fake's `stored` copy does not carry direction.
    assert [rule.direction for batch in repository.received_batches for rule in batch] == [RuleDirection.ANY]
