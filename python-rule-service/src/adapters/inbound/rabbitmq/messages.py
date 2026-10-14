from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, conlist

from domain.enums import RuleMode

# One config for both models, applied explicitly to each (pydantic does not inherit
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


class IpRulePayload(BaseModel):
    """The `payload` of a create_rules command, for IP rules - the only type this phase."""

    model_config = _STRICT_CONTRACT

    # Literal, not str: an unknown type must be a validation failure, not a message that
    # is accepted and then silently skipped by an `if type == "ip"` further in.
    type: Literal["ip"]
    # The domain enum, so the set of valid modes has one definition. An adapter importing
    # from domain/ is the permitted direction; the reverse is what the layering forbids.
    mode: RuleMode
    # Strings, not IPv4Address: this model only checks the message's *shape*. Turning a
    # string into a trusted domain object is main/boundary.py's job, done once, after.
    values: conlist(str, min_length=1)  # type: ignore[valid-type]
    user_id: int = Field(gt=0)


class CreateRulesCommand(BaseModel):
    """
    The create_rules command exactly as node-service publishes it.

    Mirrors CreateRulesCommand in node-service/src/application/ports/out/
    CommandPublisherPort.ts - change one and the other must change with it.
    """

    model_config = _STRICT_CONTRACT

    operation_id: UUID
    command_type: Literal["create_rules"]
    payload: IpRulePayload
