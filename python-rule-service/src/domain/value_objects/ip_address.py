import re
from dataclasses import dataclass

from domain.errors import ApplicationError

# Same rule as the Node service's IPv4Address: each octet is 0-255 with no
# leading zeros (rejects octal-injection-style inputs like "192.168.001.1").
_OCTET = r"(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])"
_IPV4_PATTERN = re.compile(rf"^{_OCTET}\.{_OCTET}\.{_OCTET}\.{_OCTET}$")


@dataclass(frozen=True)
class IPv4Address:
    value: str

    def __post_init__(self) -> None:
        if not IPv4Address.is_valid(self.value):
            raise ApplicationError(code="INVALID_IPV4", message=f"Invalid IPv4 address: {self.value}")

    @staticmethod
    def is_valid(ip: str) -> bool:
        # fullmatch, not match: the pattern's `$` also matches just before a trailing
        # newline in Python (not in JS), so match() would accept "1.1.1.1\n".
        return bool(_IPV4_PATTERN.fullmatch(ip))

    def __str__(self) -> str:
        return self.value
