"""to_trusted_command: every Ok class and every Err code, built from real parsed messages."""

import json
from typing import Any
from uuid import UUID

import pytest

from adapters.inbound.rabbitmq.conversion import _non_empty, to_trusted_command
from adapters.inbound.rabbitmq.messages import RuleCommandMessage, parse_rule_command_message
from domain.commands import CreateRulesCommand, DeleteRulesCommand, SetRuleStatusCommand
from domain.enums import RuleMode, RuleType
from domain.errors import ErrorCode

_OP = "7d9c1c1e-4f0b-4b8e-9a52-0f6f3f7a1b01"
# Not 1: tests/integration/conftest.py seeds user 1, so a conversion that hard-coded 1 would
# pass there. Every Ok test below asserts the id and operation id actually sent (review 2026-11-23).
_USER_ID = 4


def _create(kind: str, values: list[Any]) -> bytes:
    return json.dumps(
        {
            "operation_id": _OP,
            "command_type": "create_rules",
            "payload": {"type": kind, "mode": "whitelist", "values": values, "user_id": 4},
        }
    ).encode()


def _ids_message(command_type: str, ids: list[Any], **extra: Any) -> bytes:
    return json.dumps(
        {"operation_id": _OP, "command_type": command_type, "payload": {"ids": ids, "user_id": 4, **extra}}
    ).encode()


# ---- Ok -------------------------------------------------------------------------------
def test_create_ip_converts_to_a_create_command_of_type_ip() -> None:
    command = to_trusted_command(parse_rule_command_message(_create("ip", ["1.1.1.1", "2.2.2.2"]))).unwrap()
    assert isinstance(command, CreateRulesCommand)
    assert command.rule_type is RuleType.IP
    assert command.mode is RuleMode.WHITELIST
    assert command.user_id == 4
    assert [str(value) for value in command.values] == ["1.1.1.1", "2.2.2.2"]
    assert command.operation_id == UUID(_OP)


def test_create_domain_converts_and_lower_cases() -> None:
    command = to_trusted_command(parse_rule_command_message(_create("domain", ["Example.COM"]))).unwrap()
    assert isinstance(command, CreateRulesCommand)
    assert command.rule_type is RuleType.DOMAIN
    assert [str(value) for value in command.values] == ["example.com"]
    assert command.operation_id == UUID(_OP)
    assert command.user_id == _USER_ID
    assert command.mode is RuleMode.WHITELIST


def test_create_port_converts_to_a_port_command() -> None:
    command = to_trusted_command(parse_rule_command_message(_create("port", [80, 443]))).unwrap()
    assert isinstance(command, CreateRulesCommand)
    assert command.rule_type is RuleType.PORT
    assert [str(value) for value in command.values] == ["80", "443"]
    assert command.operation_id == UUID(_OP)
    assert command.user_id == _USER_ID
    assert command.mode is RuleMode.WHITELIST


def test_delete_converts_and_keeps_duplicate_ids_as_sent() -> None:
    command = to_trusted_command(parse_rule_command_message(_ids_message("delete_rules", [5, 5, 9]))).unwrap()
    assert isinstance(command, DeleteRulesCommand)
    assert [rule_id.value for rule_id in command.ids] == [5, 5, 9]
    assert command.operation_id == UUID(_OP)
    assert command.user_id == _USER_ID


def test_set_rule_status_converts() -> None:
    message = _ids_message("set_rule_status", [1], active=False)
    command = to_trusted_command(parse_rule_command_message(message)).unwrap()
    assert isinstance(command, SetRuleStatusCommand)
    assert command.active is False
    assert [rule_id.value for rule_id in command.ids] == [1]
    assert command.operation_id == UUID(_OP)
    assert command.user_id == _USER_ID


# ---- Err ------------------------------------------------------------------------------
@pytest.mark.parametrize(
    ("body", "code"),
    [
        (_create("ip", ["256.1.1.1"]), ErrorCode.INVALID_IPV4),
        (_create("domain", ["http://a.com"]), ErrorCode.INVALID_DOMAIN),
        (_create("domain", ["a.com\n"]), ErrorCode.INVALID_DOMAIN),
        (_create("port", [0]), ErrorCode.INVALID_PORT),
        (_create("port", [65536]), ErrorCode.INVALID_PORT),
        (_ids_message("delete_rules", [0]), ErrorCode.INVALID_RULE_ID),
        (_ids_message("delete_rules", [2_147_483_648]), ErrorCode.INVALID_RULE_ID),
        (_ids_message("set_rule_status", [-1], active=True), ErrorCode.INVALID_RULE_ID),
    ],
)
def test_a_domain_violation_is_an_err_with_its_code(body: bytes, code: ErrorCode) -> None:
    result = to_trusted_command(parse_rule_command_message(body))
    assert result.is_err
    assert result.unwrap_err().code == code


def test_the_first_invalid_value_short_circuits() -> None:
    result = to_trusted_command(parse_rule_command_message(_create("ip", ["1.1.1.1", "bad", "worse"])))
    assert result.unwrap_err().code == ErrorCode.INVALID_IPV4
    assert "bad" in result.unwrap_err().message
    assert "worse" not in result.unwrap_err().message


def _emptied(body: bytes, field: str) -> RuleCommandMessage:
    """
    A valid message whose `values` / `ids` list is emptied *after* validation.

    Pydantic's `min_length=1` rejects an empty list at parse time, so the defensive
    NonEmptyList branch in `to_trusted_command` is unreachable through a message; `model_copy`
    does not validate, which is the way to drive that branch through the real entry point.
    """
    message = parse_rule_command_message(body)
    return message.model_copy(update={"payload": message.payload.model_copy(update={field: []})})


@pytest.mark.parametrize(
    ("body", "field", "code"),
    [
        (_create("ip", ["1.1.1.1"]), "values", ErrorCode.EMPTY_VALUES),
        (_create("domain", ["a.com"]), "values", ErrorCode.EMPTY_VALUES),
        (_create("port", [80]), "values", ErrorCode.EMPTY_VALUES),
        (_ids_message("delete_rules", [1]), "ids", ErrorCode.EMPTY_IDS),
        (_ids_message("set_rule_status", [1], active=True), "ids", ErrorCode.EMPTY_IDS),
    ],
)
def test_to_trusted_command_reports_the_empty_code_of_its_own_message_kind(
    body: bytes, field: str, code: ErrorCode
) -> None:
    result = to_trusted_command(_emptied(body, field))
    assert result.is_err
    assert result.unwrap_err().code == code


def test_the_empty_branch_of_non_empty_uses_the_callers_code() -> None:
    # Defensive: Pydantic's min_length=1 rejects an empty list before conversion, so this
    # branch cannot be reached through a message - it is tested directly.
    result = _non_empty([], ErrorCode.EMPTY_IDS, "empty")
    assert result.is_err
    assert result.unwrap_err().code == ErrorCode.EMPTY_IDS
    assert _non_empty([], ErrorCode.EMPTY_VALUES, "empty").unwrap_err().code == ErrorCode.EMPTY_VALUES
