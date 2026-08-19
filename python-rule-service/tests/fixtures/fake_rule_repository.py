from dataclasses import dataclass, field

from domain.entities import FirewallRule
from domain.enums import RuleType


@dataclass
class FakeRuleRepository:
    """
    In-memory stand-in for RuleRepositoryPort.

    RuleRepositoryPort is a structural Protocol, not an ABC, so matching method
    signatures is enough - no inheritance needed. Seed `stored` with rules that
    should already exist to exercise "duplicate already in storage" behavior.
    """

    stored: list[FirewallRule] = field(default_factory=list)
    # Every save_many() call, exactly as received - before ids are assigned - so a
    # test can assert what the use case constructed, not what the fake persisted.
    received_batches: list[list[FirewallRule]] = field(default_factory=list)
    _next_id: int = 1

    def find_duplicate(self, rule_type: RuleType, value: str, user_id: int) -> FirewallRule | None:
        for rule in self.stored:
            if rule.type == rule_type and rule.value == value and rule.user_id == user_id:
                return rule
        return None

    def save_many(self, rules: list[FirewallRule]) -> list[FirewallRule]:
        self.received_batches.append(list(rules))
        saved: list[FirewallRule] = []
        for rule in rules:
            persisted = FirewallRule(
                id=self._next_id,
                user_id=rule.user_id,
                type=rule.type,
                mode=rule.mode,
                value=rule.value,
                active=rule.active,
                expires_at=rule.expires_at,
            )
            self._next_id += 1
            self.stored.append(persisted)
            saved.append(persisted)
        return saved
