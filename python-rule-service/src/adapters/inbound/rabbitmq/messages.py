from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, conlist

from domain.enums import RuleMode

# One config for every model, applied explicitly to each (pydantic does not inherit
# `extra` into nested models any other way that reads as obviously).
#
# extra="forbid": an unexpected field means the producer and consumer disagree about the
# contract. Finding that out loudly at the boundary - as a rejected message - is the whole
# point of validating here; silently dropping the field would hide the disagreement until
# the day the dropped field mattered.
#
# strict=True: no coercion. "5" is not a user_id, 1 is not a boolean, and a number is not
# a UUID. Node serializes exact JSON types, so anything that needs coercing to fit was not
# produced by our publisher. Strictness applies to JSON input too - the handler always
# validates with model_validate_json, where a JSON string is still accepted for UUID and
# for the RuleMode enum (those have no JSON-native form).
_STRICT_CONTRACT = ConfigDict(extra="forbid", strict=True, frozen=True)

# The most `values` (a create) or `ids` (a delete / status change) one command may carry, counted as
# sent - before any de-duplication. Plan ruling (user, 2026-12-01): a statement with more than 65 535
# bind parameters fails with OperationalError, which the P8 table requeues as "temporary" forever, so
# an oversized command must be rejected at the contract and never reach SQL. 100 also bounds the
# per-value duplicate lookups a create performs. Node's Zod schemas carry the same number (spec 22).
MAX_ITEMS_PER_COMMAND = 100

# Shape here, rules in the domain: these models check JSON types and non-emptiness only.
# Port range, ID range, IPv4 and domain syntax belong to the value objects (spec 20), so each
# rule has exactly one home and nothing is validated twice. min_length=1 stays here because
# an empty `values` / `ids` is a malformed message, not a domain question.


class CreateIpRulesPayload(BaseModel):
    """The `payload` of a create_rules command for IP rules."""

    model_config = _STRICT_CONTRACT

    # Literal, not str: an unknown type must be a validation failure, not a message that
    # is accepted and then silently skipped by an `if type == "ip"` further in.
    type: Literal["ip"]
    # The domain enum, so the set of valid modes has one definition. An adapter importing
    # from domain/ is the permitted direction; the reverse is what the layering forbids.
    mode: RuleMode
    # Strings, not IPv4Address: turning a string into a trusted domain object is the
    # boundary's job (spec 20), done once, after this shape check.
    values: conlist(str, min_length=1, max_length=MAX_ITEMS_PER_COMMAND)  # type: ignore[valid-type]  # conlist() is a runtime type factory mypy cannot read as a type
    user_id: int = Field(gt=0)
    # Optional, default "any" (a pre-direction producer omits it). A Literal, like `type`: strict mode
    # rejects a plain str for an enum field. Mirrors CommandPublisherPort.ts - Node starts sending it in
    # spec 32. Only the IP payload has it; domain / port / delete / status still reject it (extra="forbid").
    direction: Literal["src", "dst", "any"] = "any"


class CreateDomainRulesPayload(BaseModel):
    """The `payload` of a create_rules command for domain rules."""

    model_config = _STRICT_CONTRACT

    type: Literal["domain"]
    mode: RuleMode
    values: conlist(str, min_length=1, max_length=MAX_ITEMS_PER_COMMAND)  # type: ignore[valid-type]  # conlist() is a runtime type factory mypy cannot read as a type
    user_id: int = Field(gt=0)


class CreatePortRulesPayload(BaseModel):
    """The `payload` of a create_rules command for port rules - integers, not strings."""

    model_config = _STRICT_CONTRACT

    type: Literal["port"]
    mode: RuleMode
    values: conlist(int, min_length=1, max_length=MAX_ITEMS_PER_COMMAND)  # type: ignore[valid-type]  # conlist() is a runtime type factory mypy cannot read as a type
    user_id: int = Field(gt=0)


CreateRulesPayload = Annotated[
    CreateIpRulesPayload | CreateDomainRulesPayload | CreatePortRulesPayload,
    Field(discriminator="type"),
]


class CreateRulesMessage(BaseModel):
    """
    The create_rules command exactly as node-service publishes it.

    Mirrors CreateRulesCommand in node-service/src/application/ports/out/
    CommandPublisherPort.ts - change one and the other must change with it.
    """

    model_config = _STRICT_CONTRACT

    operation_id: UUID
    command_type: Literal["create_rules"]
    payload: CreateRulesPayload


class DeleteRulesPayload(BaseModel):
    """The `payload` of a delete_rules command."""

    model_config = _STRICT_CONTRACT

    ids: conlist(int, min_length=1, max_length=MAX_ITEMS_PER_COMMAND)  # type: ignore[valid-type]  # conlist() is a runtime type factory mypy cannot read as a type
    user_id: int = Field(gt=0)


class DeleteRulesMessage(BaseModel):
    """
    The delete_rules command exactly as node-service publishes it.

    Mirrors DeleteRulesCommand in node-service/src/application/ports/out/
    CommandPublisherPort.ts (spec 22 changes Node) - change one and the other must change
    with it.
    """

    model_config = _STRICT_CONTRACT

    operation_id: UUID
    command_type: Literal["delete_rules"]
    payload: DeleteRulesPayload


class SetRuleStatusPayload(BaseModel):
    """The `payload` of a set_rule_status command."""

    model_config = _STRICT_CONTRACT

    ids: conlist(int, min_length=1, max_length=MAX_ITEMS_PER_COMMAND)  # type: ignore[valid-type]  # conlist() is a runtime type factory mypy cannot read as a type
    active: bool
    user_id: int = Field(gt=0)


class SetRuleStatusMessage(BaseModel):
    """
    The set_rule_status command exactly as node-service publishes it.

    Mirrors SetRuleStatusCommand in node-service/src/application/ports/out/
    CommandPublisherPort.ts (spec 22 changes Node) - change one and the other must change
    with it.
    """

    model_config = _STRICT_CONTRACT

    operation_id: UUID
    command_type: Literal["set_rule_status"]
    payload: SetRuleStatusPayload


RuleCommandMessage = Annotated[
    CreateRulesMessage | DeleteRulesMessage | SetRuleStatusMessage,
    Field(discriminator="command_type"),
]

# Built once: constructing a TypeAdapter compiles a validator, which is not free per message.
_RULE_COMMAND_ADAPTER: TypeAdapter[RuleCommandMessage] = TypeAdapter(RuleCommandMessage)


def parse_rule_command_message(body: bytes) -> RuleCommandMessage:
    """
    Raw broker bytes -> the one message class its `command_type` names.

    Raises pydantic's ValidationError; the handler maps it to INVALID_MESSAGE (spec 21).
    """
    return _RULE_COMMAND_ADAPTER.validate_json(body)
