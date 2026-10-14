"""
Unit tests for the RabbitMQ message models - the shape check at the queue boundary.

No database, no broker: these only ever build Pydantic models. Every case goes through
model_validate_json, the same entry point the handler uses, because strict mode behaves
differently for JSON and Python input (a JSON string is a valid UUID; a Python str is not,
in strict mode) - testing a different path than production would test nothing.
"""

import json
from typing import Any
from uuid import UUID

import pytest
from pydantic import ValidationError

from adapters.inbound.rabbitmq.messages import CreateRulesCommand
from domain.enums import RuleMode

_OPERATION_ID = "0b5f7b8e-3c0e-4c53-9d2a-6a1f2b7c9d10"


def _valid_message() -> dict[str, Any]:
    # Exactly what node-service's RabbitMqCommandPublisher serializes.
    return {
        "operation_id": _OPERATION_ID,
        "command_type": "create_rules",
        "payload": {
            "type": "ip",
            "mode": "blacklist",
            "values": ["203.0.113.50", "203.0.113.51"],
            "user_id": 1,
        },
    }


def _parse(message: dict[str, Any]) -> CreateRulesCommand:
    return CreateRulesCommand.model_validate_json(json.dumps(message))


def test_a_valid_message_becomes_a_typed_command() -> None:
    command = _parse(_valid_message())

    assert command.operation_id == UUID(_OPERATION_ID)
    assert command.command_type == "create_rules"
    assert command.payload.mode is RuleMode.BLACKLIST
    assert command.payload.values == ["203.0.113.50", "203.0.113.51"]
    assert command.payload.user_id == 1


def test_whitelist_mode_is_accepted() -> None:
    message = _valid_message()
    message["payload"]["mode"] = "whitelist"

    assert _parse(message).payload.mode is RuleMode.WHITELIST


def test_rejects_an_unknown_command_type() -> None:
    message = _valid_message()
    message["command_type"] = "delete_rules"

    with pytest.raises(ValidationError):
        _parse(message)


def test_rejects_an_unknown_payload_type() -> None:
    message = _valid_message()
    message["payload"]["type"] = "domain"

    with pytest.raises(ValidationError):
        _parse(message)


def test_rejects_the_greylist_mode() -> None:
    message = _valid_message()
    message["payload"]["mode"] = "greylist"

    with pytest.raises(ValidationError):
        _parse(message)


def test_rejects_an_empty_values_list() -> None:
    message = _valid_message()
    message["payload"]["values"] = []

    with pytest.raises(ValidationError):
        _parse(message)


def test_rejects_a_missing_user_id() -> None:
    message = _valid_message()
    del message["payload"]["user_id"]

    with pytest.raises(ValidationError):
        _parse(message)


def test_rejects_an_unexpected_field_at_the_top_level() -> None:
    message = _valid_message()
    message["priority"] = "high"

    with pytest.raises(ValidationError) as excinfo:
        _parse(message)

    assert excinfo.value.errors()[0]["type"] == "extra_forbidden"


def test_rejects_an_unexpected_field_inside_the_payload() -> None:
    message = _valid_message()
    message["payload"]["expires_at"] = "2030-01-01"

    with pytest.raises(ValidationError) as excinfo:
        _parse(message)

    assert excinfo.value.errors()[0]["type"] == "extra_forbidden"


def test_rejects_a_malformed_operation_id() -> None:
    message = _valid_message()
    message["operation_id"] = "not-a-uuid"

    with pytest.raises(ValidationError):
        _parse(message)


@pytest.mark.parametrize("user_id", [0, -1])
def test_rejects_a_non_positive_user_id(user_id: int) -> None:
    message = _valid_message()
    message["payload"]["user_id"] = user_id

    with pytest.raises(ValidationError):
        _parse(message)


@pytest.mark.parametrize("user_id", ["1", 1.5, True])
def test_rejects_a_user_id_that_is_not_an_integer(user_id: Any) -> None:
    # Strict mode: nothing is coerced into a user_id.
    message = _valid_message()
    message["payload"]["user_id"] = user_id

    with pytest.raises(ValidationError):
        _parse(message)


def test_rejects_a_non_string_value_in_the_list() -> None:
    message = _valid_message()
    message["payload"]["values"] = ["203.0.113.50", 3232235777]

    with pytest.raises(ValidationError):
        _parse(message)


def test_rejects_a_body_that_is_not_json() -> None:
    with pytest.raises(ValidationError):
        CreateRulesCommand.model_validate_json(b"\xff\xfenot json")
