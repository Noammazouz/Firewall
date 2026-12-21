"""
Raw, shape-checked message -> trusted command (plan ruling 5).

Spec 19's Pydantic models check JSON types and non-emptiness; the domain value objects own
every business rule. This module joins them: it calls only `parse` and
`NonEmptyList.from_sequence`, which return a Result, so an expected failure is a value, not
a raised error - nothing here needs error handling around a call. Pure: no logging, no
database, no aio-pika. The handler does not call it yet (spec 21 wires dispatch).
"""

from collections.abc import Callable, Sequence
from typing import assert_never

from option import Err, Ok, Result

from adapters.inbound.rabbitmq.messages import (
    CreateDomainRulesPayload,
    CreateIpRulesPayload,
    CreatePortRulesPayload,
    CreateRulesMessage,
    DeleteRulesMessage,
    RuleCommandMessage,
    SetRuleStatusMessage,
)
from domain.commands import CreateRulesCommand, DeleteRulesCommand, RuleCommand, SetRuleStatusCommand
from domain.enums import RuleDirection
from domain.errors import ApplicationError, ErrorCode
from domain.non_empty_list import NonEmptyList
from domain.value_objects.domain import Domain
from domain.value_objects.ip_address import IPv4Address
from domain.value_objects.port import Port
from domain.value_objects.rule_id import RuleId


def _parse_all[Raw, Parsed](
    raws: Sequence[Raw],
    parse: Callable[[Raw], Result[Parsed, ApplicationError]],
) -> Result[list[Parsed], ApplicationError]:
    """Parse every value; the first invalid one short-circuits to its Err (as Node's first throw)."""
    parsed: list[Parsed] = []
    for raw in raws:
        result = parse(raw)
        if result.is_err:
            return Err(result.unwrap_err())
        parsed.append(result.unwrap())
    return Ok(parsed)


def _non_empty[Item](
    items: list[Item], empty_code: ErrorCode, empty_message: str
) -> Result[NonEmptyList[Item], ApplicationError]:
    # Defensive branch: spec 19's Pydantic `min_length=1` has already rejected an empty list
    # before conversion runs. It stays because NonEmptyList.from_sequence is the only way to
    # build one, and it is tested directly rather than through a message.
    return NonEmptyList.from_sequence(items, ApplicationError(code=empty_code, message=empty_message))


def _create[Raw, Value: (IPv4Address, Domain, Port)](
    message: CreateRulesMessage,
    raw_values: Sequence[Raw],
    parse: Callable[[Raw], Result[Value, ApplicationError]],
    direction: RuleDirection = RuleDirection.ANY,
) -> Result[RuleCommand, ApplicationError]:
    """One create conversion for all three rule types - only the value parser (and, for IP, the direction) differs."""
    parsed = _parse_all(raw_values, parse)
    if parsed.is_err:
        return Err(parsed.unwrap_err())
    values = _non_empty(parsed.unwrap(), ErrorCode.EMPTY_VALUES, "At least one value is required.")
    if values.is_err:
        return Err(values.unwrap_err())
    payload = message.payload
    return Ok(CreateRulesCommand(message.operation_id, payload.user_id, payload.mode, values.unwrap(), direction))


def _convert_create(message: CreateRulesMessage) -> Result[RuleCommand, ApplicationError]:
    payload = message.payload
    match payload:
        case CreateIpRulesPayload():
            return _create(message, payload.values, IPv4Address.parse, RuleDirection(payload.direction))
        case CreateDomainRulesPayload():
            return _create(message, payload.values, Domain.parse_trimmed)
        case CreatePortRulesPayload():
            return _create(message, payload.values, Port.parse)
        case _:
            assert_never(payload)


def _parse_ids(raw_ids: Sequence[int]) -> Result[NonEmptyList[RuleId], ApplicationError]:
    ids = _parse_all(raw_ids, RuleId.parse)
    if ids.is_err:
        return Err(ids.unwrap_err())
    return _non_empty(ids.unwrap(), ErrorCode.EMPTY_IDS, "At least one rule id is required.")


def to_trusted_command(message: RuleCommandMessage) -> Result[RuleCommand, ApplicationError]:
    """
    Convert a validated message into a trusted command, or the first domain error.

    The `match` is exhaustive: adding a fourth message class to `RuleCommandMessage` without
    a case here is a mypy error at `assert_never`, not a silent fall-through.
    """
    match message:
        case CreateRulesMessage():
            return _convert_create(message)
        case DeleteRulesMessage():
            ids = _parse_ids(message.payload.ids)
            if ids.is_err:
                return Err(ids.unwrap_err())
            return Ok(DeleteRulesCommand(message.operation_id, message.payload.user_id, ids.unwrap()))
        case SetRuleStatusMessage():
            status_ids = _parse_ids(message.payload.ids)
            if status_ids.is_err:
                return Err(status_ids.unwrap_err())
            return Ok(
                SetRuleStatusCommand(
                    message.operation_id, message.payload.user_id, status_ids.unwrap(), message.payload.active
                )
            )
        case _:
            assert_never(message)
