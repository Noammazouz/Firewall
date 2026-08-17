from typing import Protocol

from domain.entities import FirewallRule
from domain.enums import RuleType


class RuleRepositoryPort(Protocol):
    def find_duplicate(self, rule_type: RuleType, value: str, user_id: int) -> FirewallRule | None: ...

    def save_many(self, rules: list[FirewallRule]) -> list[FirewallRule]: ...
