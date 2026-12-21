import pytest

from domain.errors import ApplicationError
from domain.value_objects.ip_address import IPv4Address
from main.boundary import parse_ip_values


def test_parse_ip_values_converts_raw_strings_into_trusted_domain_objects() -> None:
    result = parse_ip_values(["203.0.113.10", "203.0.113.11"])

    assert result == [IPv4Address("203.0.113.10"), IPv4Address("203.0.113.11")]
    assert all(isinstance(value, IPv4Address) for value in result)


def test_parse_ip_values_raises_on_an_invalid_address_with_invalid_ipv4_code() -> None:
    with pytest.raises(ApplicationError) as excinfo:
        parse_ip_values(["not-an-ip"])

    assert excinfo.value.code == "INVALID_IPV4"


def test_parse_ip_values_of_an_empty_list_returns_an_empty_list() -> None:
    # Emptiness is the use case's concern (AddIpRulesUseCase.execute), not the
    # boundary's - this conversion step has nothing to reject about "no values".
    assert parse_ip_values([]) == []
