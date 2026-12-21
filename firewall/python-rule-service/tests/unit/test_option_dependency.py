"""
Proves the `option` package (pinned 2.1.0, last released 2022) works on the Python we run (3.14).

Exercises exactly the API this phase uses, each found in the installed source
(venv/Lib/site-packages/option/):

- `Ok` / `Err` ........... result.py:425 / result.py:430 (shortcuts for Result.Ok :62 / Result.Err :82)
- `Result.is_ok`/`is_err` . result.py:105 / result.py:118 (properties, not methods)
- `Result.unwrap` ........ result.py:230 (raises ValueError carrying the error value on an Err)
- `Result.unwrap_err` .... result.py:326 (raises ValueError on an Ok)
- `Result.map` ........... result.py:162
- `Some` / `NONE` ........ option_.py:443 / option_.py:453; `Option.is_some` :121, `is_none` :134,
                           `unwrap` :172, `map` :242
- `py.typed` ............. present, so mypy sees real types rather than Any (plan ruling 19)
"""

from pathlib import Path

import option
import pytest
from option import NONE, Err, Ok, Some


def test_ok_is_ok_and_unwraps() -> None:
    result = Ok(5)
    assert result.is_ok is True
    assert result.is_err is False
    assert result.unwrap() == 5


def test_err_is_err_and_unwrap_err_returns_the_error() -> None:
    result = Err("boom")
    assert result.is_err is True
    assert result.is_ok is False
    assert result.unwrap_err() == "boom"


def test_unwrap_on_an_err_raises_and_unwrap_err_on_an_ok_raises() -> None:
    with pytest.raises(ValueError):
        Err("boom").unwrap()
    with pytest.raises(ValueError):
        Ok(1).unwrap_err()


def test_map_transforms_ok_and_leaves_err_alone() -> None:
    assert Ok(2).map(lambda value: value * 10).unwrap() == 20
    assert Err("boom").map(lambda value: value * 10).unwrap_err() == "boom"


def test_some_and_none() -> None:
    assert Some(3).is_some is True
    assert Some(3).is_none is False
    assert Some(3).unwrap() == 3
    assert Some(3).map(lambda value: value + 1).unwrap() == 4
    assert NONE.is_none is True
    assert NONE.is_some is False
    with pytest.raises(ValueError):
        NONE.unwrap()


def test_the_package_is_the_pinned_version_and_ships_type_information() -> None:
    assert option.__version__ == "2.1.0"
    assert (Path(option.__file__).parent / "py.typed").is_file()
