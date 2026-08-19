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
