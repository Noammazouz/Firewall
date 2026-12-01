from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from typing import Generic, TypeVar

from option import Err, Ok, Result

from domain.errors import ApplicationError

T = TypeVar("T")


@dataclass(frozen=True)
class NonEmptyList(Generic[T]):
    """
    A sequence that cannot be empty - the type makes the empty state unrepresentable.

    `head` always exists, which is the point: there is deliberately no `__getitem__`, so
    code that holds a NonEmptyList never has to ask "what if it is empty?". `tail` is a
    tuple because a `list` inside a frozen dataclass would still be mutable.
    """

    head: T
    tail: tuple[T, ...] = ()

    @classmethod
    def from_sequence(
        cls, items: Sequence[T], empty_error: ApplicationError
    ) -> "Result[NonEmptyList[T], ApplicationError]":
        """
        The only way to build one from external data. The caller supplies the error so the
        code says what was empty (EMPTY_VALUES for a create, EMPTY_IDS for delete / status).
        """
        if len(items) == 0:
            return Err(empty_error)
        return Ok(cls(head=items[0], tail=tuple(items[1:])))

    def __iter__(self) -> Iterator[T]:
        yield self.head
        yield from self.tail

    def __len__(self) -> int:
        return 1 + len(self.tail)

    def deduplicated(self) -> "NonEmptyList[T]":
        """The same items with repeats dropped, first occurrence kept, order kept. Never empty: `head` stays."""
        unique = list(dict.fromkeys(self))
        return NonEmptyList(head=unique[0], tail=tuple(unique[1:]))

    def to_list(self) -> list[T]:
        return [self.head, *self.tail]
