"""routing_key_for (one mapping, three keys) and check_routing_key (the 3x3 table)."""

import json
from typing import Any

import pytest

from adapters.inbound.rabbitmq.messages import RuleCommandMessage, parse_rule_command_message
from adapters.inbound.rabbitmq.routing import check_routing_key
from domain.enums import CommandType
from main.settings import ROUTING_SUFFIXES, Settings

_OP = "7d9c1c1e-4f0b-4b8e-9a52-0f6f3f7a1b01"

_MESSAGES: dict[CommandType, dict[str, Any]] = {
    CommandType.CREATE_RULES: {
        "operation_id": _OP,
        "command_type": "create_rules",
        "payload": {"type": "port", "mode": "blacklist", "values": [59001], "user_id": 1},
    },
    CommandType.DELETE_RULES: {
        "operation_id": _OP,
        "command_type": "delete_rules",
        "payload": {"ids": [5], "user_id": 1},
    },
    CommandType.SET_RULE_STATUS: {
        "operation_id": _OP,
        "command_type": "set_rule_status",
        "payload": {"ids": [5], "active": True, "user_id": 1},
    },
}


def _message(command_type: CommandType) -> RuleCommandMessage:
    return parse_rule_command_message(json.dumps(_MESSAGES[command_type]).encode())


def _expected(command_type: CommandType) -> str:
    return f"p.{ROUTING_SUFFIXES[command_type]}"


def test_every_command_type_has_a_routing_suffix() -> None:
    for command_type in CommandType:
        assert command_type in ROUTING_SUFFIXES


def test_the_three_suffixes() -> None:
    assert ROUTING_SUFFIXES == {
        CommandType.CREATE_RULES: "rule.create",
        CommandType.DELETE_RULES: "rule.delete",
        CommandType.SET_RULE_STATUS: "rule.status",
    }


def test_routing_key_for_uses_the_prefix() -> None:
    settings = Settings.model_construct(RABBITMQ_ROUTING_PREFIX="noammazouz")
    assert settings.routing_key_for(CommandType.CREATE_RULES) == "noammazouz.rule.create"
    assert settings.routing_key_for(CommandType.DELETE_RULES) == "noammazouz.rule.delete"
    assert settings.routing_key_for(CommandType.SET_RULE_STATUS) == "noammazouz.rule.status"


@pytest.mark.parametrize("message_type", list(CommandType))
@pytest.mark.parametrize("key_type", list(CommandType))
def test_check_routing_key_table(message_type: CommandType, key_type: CommandType) -> None:
    result = check_routing_key(_message(message_type), _expected(key_type), _expected)
    assert result is (message_type is key_type)


def test_check_routing_key_rejects_a_key_that_merely_contains_the_expected_one() -> None:
    assert check_routing_key(_message(CommandType.DELETE_RULES), "p.rule.delete.extra", _expected) is False
