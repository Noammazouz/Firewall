"""
Trusted commands: what the use cases will receive once a raw queue message has been
validated (spec 19's Pydantic models) and converted (adapters/.../conversion.py).

Plain frozen dataclasses - no Pydantic, no I/O. Every field is already a precise type, so
a use case never re-validates: values are value objects, id lists are NonEmptyList.
"""

from dataclasses import dataclass
from typing import ClassVar
from uuid import UUID

from domain.enums import CommandType, RuleMode, RuleType
from domain.non_empty_list import NonEmptyList
from domain.value_objects.domain import Domain
from domain.value_objects.ip_address import IPv4Address
from domain.value_objects.port import Port
from domain.value_objects.rule_id import RuleId


@dataclass(frozen=True)
class CreateRulesCommand:
    """
    Create rules of one type.

    The rule type is *derived from the values* (`rule_type` below), not stored beside them.
    A stored `rule_type` next to free-typed values would let a "port" command carry IPv4
    values; with the union below, `values` can only be a NonEmptyList of one value class,
    so the type and the values cannot disagree - mypy rejects the mismatch.
    """

    command_type: ClassVar[CommandType] = CommandType.CREATE_RULES

    operation_id: UUID
    user_id: int
    mode: RuleMode
    values: NonEmptyList[IPv4Address] | NonEmptyList[Domain] | NonEmptyList[Port]

    @property
    def rule_type(self) -> RuleType:
        return self.values.head.rule_type


@dataclass(frozen=True)
class DeleteRulesCommand:
    """Delete rules by id. Duplicate ids are kept as sent; spec 21 decides how they count."""

    command_type: ClassVar[CommandType] = CommandType.DELETE_RULES

    operation_id: UUID
    user_id: int
    ids: NonEmptyList[RuleId]


@dataclass(frozen=True)
class SetRuleStatusCommand:
    """Activate or deactivate rules by id. Duplicate ids are kept as sent."""

    command_type: ClassVar[CommandType] = CommandType.SET_RULE_STATUS

    operation_id: UUID
    user_id: int
    ids: NonEmptyList[RuleId]
    active: bool


RuleCommand = CreateRulesCommand | DeleteRulesCommand | SetRuleStatusCommand
