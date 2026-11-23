from dataclasses import FrozenInstanceError
from uuid import UUID

import pytest

from domain.commands import CreateRulesCommand, DeleteRulesCommand, SetRuleStatusCommand
from domain.enums import CommandType, RuleMode, RuleType
from domain.errors import ApplicationError, ErrorCode
from domain.non_empty_list import NonEmptyList
from domain.value_objects.ip_address import IPv4Address
from domain.value_objects.port import Port
from domain.value_objects.rule_id import RuleId

_OP = UUID("7d9c1c1e-4f0b-4b8e-9a52-0f6f3f7a1b01")
_ERR = ApplicationError(code=ErrorCode.EMPTY_VALUES, message="empty")


def test_a_create_command_derives_its_rule_type_from_its_values() -> None:
    ips = NonEmptyList.from_sequence([IPv4Address("1.1.1.1")], _ERR).unwrap()
    ports = NonEmptyList.from_sequence([Port(80)], _ERR).unwrap()
    assert CreateRulesCommand(_OP, 1, RuleMode.BLACKLIST, ips).rule_type is RuleType.IP
    assert CreateRulesCommand(_OP, 1, RuleMode.BLACKLIST, ports).rule_type is RuleType.PORT


def test_commands_are_frozen() -> None:
    ids = NonEmptyList.from_sequence([RuleId(1)], _ERR).unwrap()
    command = DeleteRulesCommand(_OP, 1, ids)
    with pytest.raises(FrozenInstanceError):
        command.user_id = 2  # type: ignore[misc]  # the point of the test: assigning to a frozen field


_IDS = NonEmptyList.from_sequence([RuleId(1)], _ERR).unwrap()
_IPS = NonEmptyList.from_sequence([IPv4Address("1.1.1.1")], _ERR).unwrap()


@pytest.mark.parametrize(
    "command",
    [
        CreateRulesCommand(_OP, 1, RuleMode.BLACKLIST, _IPS),
        DeleteRulesCommand(_OP, 1, _IDS),
        SetRuleStatusCommand(_OP, 1, _IDS, True),
    ],
    ids=["create", "delete", "status"],
)
def test_every_command_class_is_frozen(
    command: CreateRulesCommand | DeleteRulesCommand | SetRuleStatusCommand,
) -> None:
    # One case per class: a use case must not be able to rewrite the user it acts for.
    with pytest.raises(FrozenInstanceError):
        command.user_id = 2  # type: ignore[misc]  # the point of the test: assigning to a frozen field


def test_each_command_class_names_its_command_type() -> None:
    assert CreateRulesCommand.command_type is CommandType.CREATE_RULES
    assert DeleteRulesCommand.command_type is CommandType.DELETE_RULES
    assert SetRuleStatusCommand.command_type is CommandType.SET_RULE_STATUS
