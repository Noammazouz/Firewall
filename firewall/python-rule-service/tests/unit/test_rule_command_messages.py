"""
The three command messages: discrimination, strict JSON types, and hostile inputs.

Shape only - port/ID range and IPv4/domain syntax are the domain's job (spec 20).
"""

import json
import time
from typing import Any

import pytest
from pydantic import ValidationError

from adapters.inbound.rabbitmq.messages import (
    CreateDomainRulesPayload,
    CreateIpRulesPayload,
    CreatePortRulesPayload,
    CreateRulesMessage,
    DeleteRulesMessage,
    SetRuleStatusMessage,
    parse_rule_command_message,
)

_OP = "7d9c1c1e-4f0b-4b8e-9a52-0f6f3f7a1b01"


def _msg(command_type: str, payload: dict[str, Any]) -> dict[str, Any]:
    return {"operation_id": _OP, "command_type": command_type, "payload": payload}


def _create(type_: str, values: list[Any]) -> dict[str, Any]:
    return _msg("create_rules", {"type": type_, "mode": "blacklist", "values": values, "user_id": 1})


def _delete(ids: list[Any]) -> dict[str, Any]:
    return _msg("delete_rules", {"ids": ids, "user_id": 1})


def _status(active: Any = True) -> dict[str, Any]:
    return _msg("set_rule_status", {"ids": [5], "active": active, "user_id": 1})


def _parse(message: dict[str, Any]) -> Any:
    return parse_rule_command_message(json.dumps(message).encode())


# --- discrimination, per branch ---------------------------------------------------------


def test_command_type_selects_the_message_class() -> None:
    assert isinstance(_parse(_create("ip", ["203.0.113.61"])), CreateRulesMessage)
    assert isinstance(_parse(_delete([5])), DeleteRulesMessage)
    assert isinstance(_parse(_status()), SetRuleStatusMessage)


@pytest.mark.parametrize(
    ("type_", "values", "payload_class"),
    [
        ("ip", ["203.0.113.61"], CreateIpRulesPayload),
        ("domain", ["p9-a.example.test"], CreateDomainRulesPayload),
        ("port", [59001], CreatePortRulesPayload),
    ],
)
def test_create_type_selects_the_payload_class(type_: str, values: list[Any], payload_class: type) -> None:
    parsed = _parse(_create(type_, values))
    assert type(parsed.payload) is payload_class


def test_create_type_discrimination_rejects_a_payload_of_another_shape() -> None:
    # Port values are ints; under type=ip they must not be accepted, and vice versa.
    with pytest.raises(ValidationError):
        _parse(_create("ip", [59001]))
    with pytest.raises(ValidationError):
        _parse(_create("port", ["203.0.113.61"]))


def test_a_discriminated_error_names_the_branch_and_not_its_siblings() -> None:
    # The discriminator is what makes the error point at the one branch the tag selected.
    # Without it a union reports a failure per branch (three locations), not one.
    message = _create("port", [59001])
    message["payload"]["mode"] = "greylist"
    with pytest.raises(ValidationError) as excinfo:
        _parse(message)
    locations = {tuple(error["loc"]) for error in excinfo.value.errors()}
    assert locations == {("create_rules", "payload", "port", "mode")}


def test_a_delete_payload_under_create_rules_is_rejected() -> None:
    with pytest.raises(ValidationError):
        _parse(_msg("create_rules", {"ids": [5], "user_id": 1}))


# --- strict mode -----------------------------------------------------------------------


@pytest.mark.parametrize(
    "message",
    [
        _delete([True]),  # true is not an int
        _status(1),  # 1 is not a bool
        _delete([80.0]),  # 80.0 is not an int
        _delete(["80"]),  # "80" is not an int
        _create("port", [True]),
        _create("port", ["80"]),
        _create("port", [80.0]),
    ],
)
def test_strict_mode_rejects_coercible_values(message: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        _parse(message)


def test_extra_field_is_rejected() -> None:
    message = _delete([5])
    message["payload"]["extra"] = 1
    with pytest.raises(ValidationError):
        _parse(message)


def test_missing_field_is_rejected() -> None:
    message = _status()
    del message["payload"]["active"]
    with pytest.raises(ValidationError):
        _parse(message)


def test_empty_ids_and_values_are_rejected() -> None:
    with pytest.raises(ValidationError):
        _parse(_delete([]))
    with pytest.raises(ValidationError):
        _parse(_create("domain", []))


def test_messages_are_frozen() -> None:
    parsed = _parse(_delete([5]))
    with pytest.raises(ValidationError):
        parsed.operation_id = parsed.operation_id


# --- hostile inputs ---------------------------------------------------------------------


def test_deeply_nested_json_is_a_validation_error_not_a_recursion_error() -> None:
    body = json.dumps(_create("ip", ["x"])).replace('["x"]', "[" * 5000 + "]" * 5000).encode()
    with pytest.raises(ValidationError):
        parse_rule_command_message(body)


def test_a_huge_ids_list_is_rejected_by_the_cap_without_a_slowdown() -> None:
    # Was "parses_without_a_cap" (a measurement for the carried unbounded-sizes note). The user's ruling of
    # 2026-12-01 bounds ids at 100, so the same 100 000-id body is now a ValidationError; the number is
    # still printed with -s and the assertion still only guards against a pathological slowdown.
    body = json.dumps(_delete(list(range(1, 100_001)))).encode()
    started = time.perf_counter()
    with pytest.raises(ValidationError):
        parse_rule_command_message(body)
    elapsed_ms = (time.perf_counter() - started) * 1000
    print(f"100000 ids rejected in {elapsed_ms:.1f} ms")
    assert elapsed_ms < 5000


def test_duplicate_json_keys_last_one_wins() -> None:
    # Same as JavaScript's JSON.parse, which node-service uses: the later duplicate wins.
    body = (
        b'{"operation_id": "' + _OP.encode() + b'", "command_type": "set_rule_status", '
        b'"payload": {"ids": [5], "active": true, "active": false, "user_id": 1}}'
    )
    parsed = parse_rule_command_message(body)
    assert parsed.payload.active is False
