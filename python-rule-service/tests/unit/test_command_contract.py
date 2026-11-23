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
