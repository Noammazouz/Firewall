"""
Routing-key consistency check, kept pure so it is testable without a broker.

The validated `command_type` is what dispatch follows (plan ruling 7); the routing key the
message arrived under must agree with it. A disagreement is a producer bug or a spoofed
message, so spec 21 turns a False here into INVALID_MESSAGE with fixed text - the received key
is broker-controlled and is never echoed.
"""

from collections.abc import Callable

from adapters.inbound.rabbitmq.messages import CreateRulesMessage, DeleteRulesMessage, RuleCommandMessage
from domain.enums import CommandType


def command_type_of(message: RuleCommandMessage) -> CommandType:
    """The domain CommandType a validated message carries."""
    if isinstance(message, CreateRulesMessage):
        return CommandType.CREATE_RULES
    if isinstance(message, DeleteRulesMessage):
        return CommandType.DELETE_RULES
    return CommandType.SET_RULE_STATUS


def check_routing_key(
    message: RuleCommandMessage,
    routing_key: str,
    expected: Callable[[CommandType], str],
) -> bool:
    """True when `routing_key` is exactly the key `expected` names for the message's command type."""
    return routing_key == expected(command_type_of(message))
