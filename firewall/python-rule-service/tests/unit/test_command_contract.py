"""
Runs every whole-message example in contracts/commands/ through the Python contract.

Node runs the same files in spec 22, so the two services cannot drift apart unnoticed.
"""

import json
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from adapters.inbound.rabbitmq.conversion import to_trusted_command
from adapters.inbound.rabbitmq.messages import (
    CreateRulesMessage,
    DeleteRulesMessage,
    SetRuleStatusMessage,
    parse_rule_command_message,
)

from domain.commands import CreateRulesCommand, DeleteRulesCommand, SetRuleStatusCommand

_ROOT = Path(__file__).resolve().parents[3] / "contracts" / "commands"
_VALID = sorted((_ROOT / "valid").glob("*.json"))
_INVALID = sorted((_ROOT / "invalid").glob("*.json"))

_CLASS_BY_COMMAND_TYPE: dict[str, type] = {
    "create_rules": CreateRulesMessage,
    "delete_rules": DeleteRulesMessage,
    "set_rule_status": SetRuleStatusMessage,
}


def test_the_example_files_are_found() -> None:
    assert len(_VALID) >= 6
    assert len(_INVALID) >= 25


@pytest.mark.parametrize("path", _VALID, ids=lambda p: p.stem)
def test_valid_example_parses_to_its_message_class(path: Path) -> None:
    raw = path.read_bytes()
    parsed = parse_rule_command_message(raw)
    assert type(parsed) is _CLASS_BY_COMMAND_TYPE[json.loads(raw)["command_type"]]


_COMMAND_BY_COMMAND_TYPE: dict[str, type] = {
    "create_rules": CreateRulesCommand,
    "delete_rules": DeleteRulesCommand,
    "set_rule_status": SetRuleStatusCommand,
}


@pytest.mark.parametrize("path", _VALID, ids=lambda p: p.stem)
def test_valid_example_converts_to_its_trusted_command_class(path: Path) -> None:
    raw = path.read_bytes()
    result = to_trusted_command(parse_rule_command_message(raw))
    assert result.is_ok
    assert type(result.unwrap()) is _COMMAND_BY_COMMAND_TYPE[json.loads(raw)["command_type"]]


@pytest.mark.parametrize("path", _INVALID, ids=lambda p: p.stem)
def test_invalid_example_is_rejected_where_it_says(path: Path) -> None:
    example: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    body = json.dumps(example["message"]).encode()
    if example["rejected_by"] == "contract":
        assert example["expected_code"] == "INVALID_MESSAGE"
        with pytest.raises(ValidationError):
            parse_rule_command_message(body)
    else:
        # Rejected by the domain value objects: they pass the contract (Pydantic), then the
        # conversion to a trusted command returns the Err with the expected code (spec 20).
        assert example["rejected_by"] == "domain"
        result = to_trusted_command(parse_rule_command_message(body))
        assert result.is_err
        assert result.unwrap_err().code == example["expected_code"]


# --- spec 21: every example through the whole handler (fakes, no database) -----------------------

import asyncio  # noqa: E402 - kept with the spec 21 block it serves

from structlog.testing import capture_logs  # noqa: E402

from adapters.inbound.rabbitmq.dispatch import CommandUseCases  # noqa: E402
from adapters.inbound.rabbitmq.handler import handle_message  # noqa: E402
from adapters.inbound.rabbitmq.outcomes import MessageOutcome  # noqa: E402
from application.use_cases.add_rules_use_case import AddRulesUseCase  # noqa: E402
from application.use_cases.apply_create_rules_command_use_case import ApplyCreateRulesCommandUseCase  # noqa: E402
from application.use_cases.apply_delete_rules_command_use_case import ApplyDeleteRulesCommandUseCase  # noqa: E402
from application.use_cases.apply_set_rule_status_command_use_case import (  # noqa: E402
    ApplySetRuleStatusCommandUseCase,
)
from domain.entities import FirewallRule  # noqa: E402
from domain.enums import RuleMode, RuleType  # noqa: E402
from fixtures.fake_processed_operation_repository import FakeProcessedOperationRepository  # noqa: E402
from fixtures.fake_rule_repository import FakeRuleRepository  # noqa: E402
from fixtures.fake_session import FakeSession, as_session  # noqa: E402


class _Message:
    def __init__(self, body: bytes, routing_key: str) -> None:
        self.body = body
        self.routing_key = routing_key
        self.redelivered = False
        self.ack_calls = 0
        self.nack_calls: list[bool] = []

    async def ack(self) -> None:
        self.ack_calls += 1

    async def nack(self, multiple: bool = False, requeue: bool = True) -> None:
        self.nack_calls.append(requeue)


def _through_handler(message: dict[str, Any]) -> tuple[MessageOutcome, _Message, list[dict[str, Any]]]:
    # Rules 5 and 6 of user 1 exist, so the delete / status examples (ids 5 and 6) have something to find.
    repository = FakeRuleRepository(
        stored=[
            FirewallRule(rule_id, 1, RuleType.IP, RuleMode.BLACKLIST, f"203.0.113.{rule_id}", True, None)
            for rule_id in (5, 6)
        ]
    )
    ledger = FakeProcessedOperationRepository()
    use_cases = CommandUseCases(
        create_rules=lambda session: ApplyCreateRulesCommandUseCase(ledger, AddRulesUseCase(repository)),
        delete_rules=lambda session: ApplyDeleteRulesCommandUseCase(ledger, repository),
        set_rule_status=lambda session: ApplySetRuleStatusCommandUseCase(ledger, repository),
    )
    wire = _Message(json.dumps(message).encode(), f"test.{message.get('command_type')}")
    with capture_logs() as logs:
        outcome = asyncio.run(
            handle_message(wire, lambda: as_session(FakeSession()), use_cases, lambda t: f"test.{t.value}")
        )
    return outcome, wire, logs


@pytest.mark.parametrize("path", _VALID, ids=lambda p: p.stem)
def test_valid_example_through_handle_message_is_applied(path: Path) -> None:
    outcome, wire, _ = _through_handler(json.loads(path.read_text(encoding="utf-8")))

    assert outcome is MessageOutcome.APPLIED
    assert (wire.ack_calls, wire.nack_calls) == (1, [])


@pytest.mark.parametrize("path", _INVALID, ids=lambda p: p.stem)
def test_invalid_example_through_handle_message_is_rejected_with_its_expected_code(path: Path) -> None:
    example: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))

    outcome, wire, logs = _through_handler(example["message"])

    assert outcome is MessageOutcome.REJECTED
    assert (wire.ack_calls, wire.nack_calls) == (0, [False])
    assert [entry["code"] for entry in logs if "code" in entry] == [example["expected_code"]]
