"""
Trusted commands: what the use cases will receive once a raw queue message has been
validated (spec 19's Pydantic models) and converted (adapters/.../conversion.py).

Plain frozen dataclasses - no Pydantic, no I/O. Every field is already a precise type, so
a use case never re-validates: values are value objects, id lists are NonEmptyList.
"""

from dataclasses import dataclass
from typing import ClassVar
from uuid import UUID

from domain.enums import CommandType, RuleDirection, RuleMode, RuleType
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
    # Only an IP create may name a side (spec 31, ruling 4); every other create stays ANY.
    direction: RuleDirection = RuleDirection.ANY

    def __post_init__(self) -> None:
        # A programming error, not an expected failure: conversion never builds a non-IP command
        # with a direction, so this makes that illegal state unrepresentable instead of storing it.
        if self.direction is not RuleDirection.ANY and not isinstance(self.values.head, IPv4Address):
            raise ValueError("Only an IP create command may carry a direction other than 'any'.")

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
