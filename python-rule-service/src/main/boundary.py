from domain.value_objects.ip_address import IPv4Address


def parse_ip_values(raw_values: list[str]) -> list[IPv4Address]:
    """
    Converts raw external strings into trusted IPv4Address domain objects.

    This is the Python service's validation boundary for IP values - the same role
    spec 01 gave main/settings.py for configuration. Node still owns HTTP
    request-format validation until Phase 7; this only converts already-received
    strings into domain objects once, at the service entry, so application code
    never revalidates the same data. Raises ApplicationError(code="INVALID_IPV4")
    for any malformed value - see IPv4Address.
    """
    return [IPv4Address(value) for value in raw_values]
