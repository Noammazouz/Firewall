import time
from collections.abc import Callable

import pytest

from domain.enums import RuleType
from domain.errors import ApplicationError, ErrorCode
from domain.value_objects.domain import Domain, _js_trim
from domain.value_objects.ip_address import IPv4Address
from domain.value_objects.port import Port
from domain.value_objects.rule_id import RuleId


# ---- IPv4Address ----------------------------------------------------------------------
def test_ipv4_parse_ok() -> None:
    result = IPv4Address.parse("10.0.0.1")
    assert result.is_ok
    assert str(result.unwrap()) == "10.0.0.1"
    assert IPv4Address.rule_type is RuleType.IP


@pytest.mark.parametrize("raw", ["256.1.1.1", "1.1.1.1\n", " 1.1.1.1", "", "01.1.1.1"])
def test_ipv4_parse_err(raw: str) -> None:
    result = IPv4Address.parse(raw)
    assert result.is_err
    assert result.unwrap_err().code == ErrorCode.INVALID_IPV4


# ---- Domain ---------------------------------------------------------------------------
def test_domain_parse_ok_trims_and_lower_cases() -> None:
    result = Domain.parse("  Example.COM\n")
    assert result.is_ok
    assert str(result.unwrap()) == "example.com"
    assert Domain.rule_type is RuleType.DOMAIN


@pytest.mark.parametrize(
    "raw",
    ["", "   ", "http://a.com", "a.com/x", "a.com:80", "-a.com", "a-.com", "localhost", "a..com", "\x1ca.com"],
)
def test_domain_parse_err(raw: str) -> None:
    result = Domain.parse(raw)
    assert result.is_err
    assert result.unwrap_err().code == ErrorCode.INVALID_DOMAIN


def test_domain_parse_trimmed_rejects_surrounding_whitespace_but_accepts_the_rest() -> None:
    assert Domain.parse_trimmed("a.com\n").unwrap_err().code == ErrorCode.INVALID_DOMAIN
    assert Domain.parse_trimmed(" a.com").unwrap_err().code == ErrorCode.INVALID_DOMAIN
    assert str(Domain.parse_trimmed("A.com").unwrap()) == "a.com"
    assert Domain.parse_trimmed("http://a.com").unwrap_err().code == ErrorCode.INVALID_DOMAIN


def test_domain_constructor_guards_against_unnormalised_values() -> None:
    with pytest.raises(ApplicationError):
        Domain("EXAMPLE.com")
    with pytest.raises(ApplicationError):
        Domain(" example.com")


def test_domain_error_message_is_bounded_and_escaped() -> None:
    message = Domain.parse("a\nb" * 1000).unwrap_err().message
    assert "\n" not in message  # repr-escaped: a newline cannot forge a log line
    assert len(message) < 200


# ---- _js_trim (the trim trap) ---------------------------------------------------------
@pytest.mark.parametrize("char", ["﻿", " ", " ", " "])
def test_js_trim_strips_what_javascript_strips(char: str) -> None:
    assert _js_trim(f"{char}a.com{char}") == "a.com"


@pytest.mark.parametrize("char", ["\x1c", "\x85"])
def test_js_trim_does_not_strip_what_only_python_strips(char: str) -> None:
    assert f"{char}a.com{char}".strip() == "a.com"  # Python would strip it...
    assert _js_trim(f"{char}a.com{char}") == f"{char}a.com{char}"  # ...JavaScript does not


# ---- Port -----------------------------------------------------------------------------
@pytest.mark.parametrize("raw", [1, 80, 65535])
def test_port_parse_ok(raw: int) -> None:
    result = Port.parse(raw)
    assert result.is_ok
    assert str(result.unwrap()) == str(raw)
    assert Port.rule_type is RuleType.PORT


@pytest.mark.parametrize("raw", [0, 65536, -1, 8080.5, "80", None, [80]])
def test_port_parse_err(raw: object) -> None:
    result = Port.parse(raw)
    assert result.is_err
    assert result.unwrap_err().code == ErrorCode.INVALID_PORT


@pytest.mark.parametrize("raw", [True, False])
def test_port_rejects_bool(raw: bool) -> None:
    assert Port.parse(raw).unwrap_err().code == ErrorCode.INVALID_PORT


# ---- RuleId ---------------------------------------------------------------------------
@pytest.mark.parametrize("raw", [1, 5, 2_147_483_647])
def test_rule_id_parse_ok(raw: int) -> None:
    assert RuleId.parse(raw).unwrap().value == raw


@pytest.mark.parametrize("raw", [0, -1, 2_147_483_648, 1.5, "5", None])
def test_rule_id_parse_err(raw: object) -> None:
    result = RuleId.parse(raw)
    assert result.is_err
    assert result.unwrap_err().code == ErrorCode.INVALID_RULE_ID


@pytest.mark.parametrize("raw", [True, False])
def test_rule_id_rejects_bool(raw: bool) -> None:
    assert RuleId.parse(raw).unwrap_err().code == ErrorCode.INVALID_RULE_ID


# ---- a huge int must not make `parse` raise (CPython refuses int->str above 4300 digits) ----
_HUGE = 10**5000


def test_port_parse_of_a_huge_int_is_an_err_with_a_bounded_message() -> None:
    error = Port.parse(_HUGE).unwrap_err()
    assert error.code == ErrorCode.INVALID_PORT
    assert len(error.message) < 200


@pytest.mark.parametrize("raw", [_HUGE, -_HUGE], ids=["huge_positive", "huge_negative"])  # ids: pytest str()s ints
def test_rule_id_parse_of_a_huge_int_is_an_err_with_a_bounded_message(raw: int) -> None:
    error = RuleId.parse(raw).unwrap_err()
    assert error.code == ErrorCode.INVALID_RULE_ID
    assert len(error.message) < 200


# ---- the constructor guards: building one directly with a bad value is a bug, so it raises ----
@pytest.mark.parametrize("raw", [0, True], ids=["zero", "bool"])
def test_port_constructor_guards_against_an_invalid_value(raw: int) -> None:
    with pytest.raises(ApplicationError) as raised:
        Port(raw)
    assert raised.value.code == ErrorCode.INVALID_PORT


@pytest.mark.parametrize("raw", [0, True], ids=["zero", "bool"])
def test_rule_id_constructor_guards_against_an_invalid_value(raw: int) -> None:
    with pytest.raises(ApplicationError) as raised:
        RuleId(raw)
    assert raised.value.code == ErrorCode.INVALID_RULE_ID


# ---- ReDoS ----------------------------------------------------------------------------
def _too_long_label(_scale: int) -> str:
    # No repeated part and far too short to time: only its result is checked.
    return "a" * 64 + ".com"


# Each shape builds its input with the repeated part `scale` times as long and the same ending. Doubling
# the whole input would put a bad ending in the middle, where the check stops early.
_HOSTILE: list[Callable[[int], str]] = [
    lambda scale: "a" * (100_000 * scale),
    lambda scale: "a-" * (50_000 * scale),
    lambda scale: "a." * (50_000 * scale) + "-",
    lambda scale: "a." * (50_000 * scale),
    lambda scale: "-" * (100_000 * scale),
    lambda scale: ("a" * 63 + ".") * (1500 * scale) + "-",
    _too_long_label,
    lambda scale: ".".join(["a"] * (40_000 * scale)),
    lambda scale: "a" * (99_990 * scale) + ".com\x1c",
    lambda scale: "a" * (50_000 * scale) + "." + "b" * (50_000 * scale) + "!",
]


def _seconds_to_parse(*inputs: str) -> float:
    started = time.perf_counter()
    for raw in inputs:
        Domain.parse(raw)
    return time.perf_counter() - started


_MOST_GROWTH = 3.0
_FEWEST_RUNS = 9
_MOST_RUNS = 60


def _growth(short: str, long: str) -> float:
    # The two are timed alternately and the fastest run of each counts: catastrophic backtracking is slow
    # on *every* run, a scheduler or GC pause is not. The short input is parsed twice in one run, so both
    # runs last about as long: a shorter one more often fits into a moment on a fast, idle core, which made
    # linear work look quadratic on a busy machine. For the same reason it goes on until the ratio is within
    # the limit or the runs are used up. Quadratic work stays near 4 however often it is timed.
    best_short_twice = best_long = float("inf")
    for run in range(1, _MOST_RUNS + 1):
        best_short_twice = min(best_short_twice, _seconds_to_parse(short, short))
        best_long = min(best_long, _seconds_to_parse(long))
        ratio = best_long / (best_short_twice / 2)
        if run >= _FEWEST_RUNS and ratio <= _MOST_GROWTH:
            break
    return ratio


def test_the_domain_pattern_is_fast_on_hostile_input() -> None:
    # A ratio, not a limit in milliseconds, so the machine's speed and load do not matter. Linear work
    # takes about 2 times as long for an input twice as long, quadratic work about 4.
    ratios: list[float] = []
    for shape in _HOSTILE:
        if shape is _too_long_label:
            assert Domain.parse(shape(1)).is_err
            continue
        ratios.append(_growth(shape(1), shape(2)))
    print(f"highest ratio: {max(ratios):.2f}")
    assert max(ratios) <= _MOST_GROWTH
