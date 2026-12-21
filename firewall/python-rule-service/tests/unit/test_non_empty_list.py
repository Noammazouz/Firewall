from dataclasses import FrozenInstanceError

import pytest

from domain.errors import ApplicationError, ErrorCode
from domain.non_empty_list import NonEmptyList

_EMPTY = ApplicationError(code=ErrorCode.EMPTY_IDS, message="empty")


def test_an_empty_sequence_is_an_err_carrying_the_callers_error() -> None:
    result = NonEmptyList.from_sequence([], _EMPTY)
    assert result.is_err
    assert result.unwrap_err() is _EMPTY
    assert result.unwrap_err().code == "EMPTY_IDS"


def test_one_item() -> None:
    items = NonEmptyList.from_sequence([7], _EMPTY).unwrap()
    assert items.head == 7
    assert items.tail == ()
    assert len(items) == 1
    assert items.to_list() == [7]


def test_many_items_keep_their_order() -> None:
    items = NonEmptyList.from_sequence([3, 1, 2, 1], _EMPTY).unwrap()
    assert items.head == 3
    assert items.tail == (1, 2, 1)
    assert list(items) == [3, 1, 2, 1]
    assert items.to_list() == [3, 1, 2, 1]
    assert len(items) == 4


def test_it_is_frozen() -> None:
    items = NonEmptyList.from_sequence([1, 2], _EMPTY).unwrap()
    with pytest.raises(FrozenInstanceError):
        items.head = 9  # type: ignore[misc]  # the point of the test: assigning to a frozen field
    with pytest.raises(FrozenInstanceError):
        items.tail = ()  # type: ignore[misc]  # the point of the test: assigning to a frozen field


def test_the_tail_is_a_tuple_so_the_source_list_cannot_change_it() -> None:
    source = [1, 2, 3]
    items = NonEmptyList.from_sequence(source, _EMPTY).unwrap()
    source.append(4)
    assert items.to_list() == [1, 2, 3]


def test_deduplicated_drops_repeats_keeps_first_occurrence_and_order() -> None:
    items = NonEmptyList(5, (6, 5, 7, 6, 5))

    assert items.deduplicated().to_list() == [5, 6, 7]


def test_deduplicated_never_empties_the_list() -> None:
    assert NonEmptyList(3, (3, 3)).deduplicated() == NonEmptyList(3)
