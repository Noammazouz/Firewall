from dataclasses import dataclass
from enum import StrEnum


class ErrorCode(StrEnum):
    """
    Every code the Python service puts on an ApplicationError - one definition, no string literals
    at raise sites. A StrEnum *is* a str, so `error.code == "INVALID_IPV4"` still holds and
    ApplicationError.code can stay a plain `str`.
    """

    # Message and value validation.
    INVALID_MESSAGE = "INVALID_MESSAGE"
    INVALID_IPV4 = "INVALID_IPV4"
    INVALID_DOMAIN = "INVALID_DOMAIN"
    INVALID_PORT = "INVALID_PORT"
    INVALID_RULE_ID = "INVALID_RULE_ID"
    EMPTY_VALUES = "EMPTY_VALUES"
    EMPTY_IDS = "EMPTY_IDS"
    # Persistence outcomes.
    USER_NOT_FOUND = "USER_NOT_FOUND"
    DUPLICATE_RULE = "DUPLICATE_RULE"
    DATABASE_ERROR = "DATABASE_ERROR"
    # Used from spec 21: a delete / status command none of whose ids belong to the user.
    RULES_NOT_FOUND = "RULES_NOT_FOUND"
    # Start-up and infrastructure.
    BROKER_UNAVAILABLE = "BROKER_UNAVAILABLE"
    DATABASE_UNREACHABLE = "DATABASE_UNREACHABLE"
    DATABASE_SCHEMA_OUTDATED = "DATABASE_SCHEMA_OUTDATED"


@dataclass(frozen=True)
class ApplicationError(Exception):
    code: str
    message: str

    def __str__(self) -> str:
        return f"[{self.code}] {self.message}"
