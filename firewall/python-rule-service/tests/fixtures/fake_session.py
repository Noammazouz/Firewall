from dataclasses import dataclass
from types import TracebackType
from typing import Any, cast

from sqlalchemy.orm import Session


class _FakeTransaction:
    """Class-based, not @contextmanager: that re-raises through generator machinery which
    tries to assign __traceback__, and ApplicationError is a frozen dataclass."""

    def __init__(self, owner: "FakeSession") -> None:
        self._owner = owner

    def __enter__(self) -> "_FakeTransaction":
        self._owner.begin_calls += 1
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        if exc_type is None:
            self._owner.commits += 1
        else:
            self._owner.rollbacks += 1


@dataclass
class FakeSession:
    """
    Just enough of a Session for the handler: it is a context manager (like the real one) and
    `with session.begin():` records whether the block committed (clean exit) or rolled back
    (an exception left it).
    """

    begin_calls: int = 0
    commits: int = 0
    rollbacks: int = 0

    def __enter__(self) -> "FakeSession":
        return self

    def __exit__(self, *exc_info: object) -> None:
        return None

    def begin(self) -> _FakeTransaction:
        return _FakeTransaction(self)


def as_session(fake: FakeSession) -> Session:
    return cast(Session, cast(Any, fake))
