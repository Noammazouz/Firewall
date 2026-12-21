"""
Routing-key consistency check, kept pure so it is testable without a broker.

The validated `command_type` is what dispatch follows (plan ruling 7); the routing key the
message arrived under must agree with it. A disagreement is a producer bug or a spoofed
message, so the handler turns a False here into INVALID_MESSAGE with fixed text - the received key
is broker-controlled and is never echoed.
"""

from collections.abc import Callable
from typing import assert_never

from adapters.inbound.rabbitmq.messages import (
    CreateRulesMessage,
    DeleteRulesMessage,
    RuleCommandMessage,
    SetRuleStatusMessage,
)
from domain.enums import CommandType


def command_type_of(message: RuleCommandMessage) -> CommandType:
    """The domain CommandType a validated message carries. Exhaustive: a new message class is a mypy error."""
    match message:
        case CreateRulesMessage():
            return CommandType.CREATE_RULES
        case DeleteRulesMessage():
            return CommandType.DELETE_RULES
        case SetRuleStatusMessage():
            return CommandType.SET_RULE_STATUS
        case _:
            assert_never(message)


def check_routing_key(
    message: RuleCommandMessage,
    routing_key: str,
    expected: Callable[[CommandType], str],
) -> bool:
    """True when `routing_key` is exactly the key `expected` names for the message's command type."""
    return routing_key == expected(command_type_of(message))
