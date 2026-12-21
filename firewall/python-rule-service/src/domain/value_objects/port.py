from dataclasses import dataclass
from typing import ClassVar, Self, TypeGuard

from option import Err, Ok, Result

from domain.enums import RuleType
from domain.errors import ApplicationError, ErrorCode
from domain.value_objects._bounded import bounded_repr

# Same range as the Node service's Port (node-service/src/domain/value-objects/Port.ts).
_MIN_PORT = 1
_MAX_PORT = 65535


def _is_valid(raw: object) -> TypeGuard[int]:
    # bool is a subclass of int in Python (`isinstance(True, int)` is True); JSON `true`
    # is not a port, and Node's Number.isInteger(true) is false.
    return isinstance(raw, int) and not isinstance(raw, bool) and _MIN_PORT <= raw <= _MAX_PORT


@dataclass(frozen=True)
class Port:
    """A TCP/UDP port, 1-65535."""

    rule_type: ClassVar[RuleType] = RuleType.PORT

    value: int

    def __post_init__(self) -> None:
        if not _is_valid(self.value):
            raise ApplicationError(code=ErrorCode.INVALID_PORT, message="Invalid port.")

    @classmethod
    def parse(cls, raw: object) -> Result[Self, ApplicationError]:
        """
        Raw JSON value -> a Port, or an Err. Never raises. `raw` is `object`, not `int`:
        the cases that must be rejected (`"80"`, `8080.5`, `true`) are not ints.
        """
        if not _is_valid(raw):
            return Err(
                ApplicationError(
                    code=ErrorCode.INVALID_PORT,
                    message=(
                        f"Invalid port: {bounded_repr(raw)}. "
                        f"Ports must be integers between {_MIN_PORT} and {_MAX_PORT}."
                    ),
                )
            )
        return Ok(cls(raw))

    def __str__(self) -> str:
        # The decimal text that is stored in rules.value.
        return str(self.value)
