from dataclasses import dataclass
from typing import Self, TypeGuard

from option import Err, Ok, Result

from domain.errors import ApplicationError, ErrorCode
from domain.value_objects._bounded import bounded_repr

# rules.id is a Postgres `serial` (int4): ids start at 1 and stop at 2**31 - 1 (plan ruling 6).
_MIN_ID = 1
_MAX_ID = 2_147_483_647


def _is_valid(raw: object) -> TypeGuard[int]:
    # Not bool: `isinstance(True, int)` is True in Python.
    return isinstance(raw, int) and not isinstance(raw, bool) and _MIN_ID <= raw <= _MAX_ID


@dataclass(frozen=True)
class RuleId:
    """The id of a stored rule, as sent by delete / status commands."""

    value: int

    def __post_init__(self) -> None:
        if not _is_valid(self.value):
            raise ApplicationError(code=ErrorCode.INVALID_RULE_ID, message="Invalid rule id.")

    @classmethod
    def parse(cls, raw: object) -> Result[Self, ApplicationError]:
        """Raw JSON value -> a RuleId, or an Err. Never raises."""
        if not _is_valid(raw):
            return Err(
                ApplicationError(
                    code=ErrorCode.INVALID_RULE_ID,
                    message=(
                        f"Invalid rule id: {bounded_repr(raw)}. "
                        f"Ids are integers between {_MIN_ID} and {_MAX_ID}."
                    ),
                )
            )
        return Ok(cls(raw))
