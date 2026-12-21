import pytest

from domain.errors import ApplicationError
from domain.value_objects.ip_address import IPv4Address


@pytest.mark.parametrize(
    "value",
    ["0.0.0.0", "255.255.255.255", "192.168.1.1", "10.0.0.1", "127.0.0.1"],
)
def test_ipv4_address_accepts_valid_addresses(value: str) -> None:
    address = IPv4Address(value)
    assert str(address) == value


@pytest.mark.parametrize(
    "value",
    ["192.168.001.1", "01.2.3.4", "1.2.3.04", "256.1.1.1", "1.2.3", "1.2.3.4.5", "abc.def.gh.i"],
)
def test_ipv4_address_rejects_invalid_addresses_with_invalid_ipv4_code(value: str) -> None:
    with pytest.raises(ApplicationError) as excinfo:
        IPv4Address(value)
    # The brief says codes are what callers and tests depend on - the message
    # is free to change without breaking anything that inspects .code.
    assert excinfo.value.code == "INVALID_IPV4"


@pytest.mark.parametrize(
    "value",
    ["1.1.1.1\n", "1.1.1.1\n\n", "\n1.1.1.1", "1.1.1.1\r\n", " 1.1.1.1", "1.1.1.1 "],
)
def test_ipv4_address_rejects_surrounding_whitespace_and_newlines(value: str) -> None:
    # Regression, found by the spec 11 audit: the pattern ends in `$`, which in Python also
    # matches just BEFORE a trailing newline, so "1.1.1.1\n" was accepted - while Node's
    # identical-looking regex rejects it. This service validates queue input, which anyone
    # holding broker credentials can publish to without passing through Node, so a value
    # that Node would refuse must be refused here too. Otherwise "9.9.9.9\n" is stored as a
    # distinct rule from "9.9.9.9", slipping past the unique constraint.
    assert IPv4Address.is_valid(value) is False
    with pytest.raises(ApplicationError) as excinfo:
        IPv4Address(value)
    assert excinfo.value.code == "INVALID_IPV4"
