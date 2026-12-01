from dataclasses import dataclass, field

from option import NONE, Option, Some

from domain.entities import FirewallRule
from domain.enums import RuleType
from domain.non_empty_list import NonEmptyList
from domain.value_objects.rule_id import RuleId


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

    def find_duplicate(self, rule_type: RuleType, value: str, user_id: int) -> Option[FirewallRule]:
        for rule in self.stored:
            if rule.type == rule_type and rule.value == value and rule.user_id == user_id:
                return Some(rule)
        return NONE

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

    def delete_owned(self, ids: NonEmptyList[RuleId], user_id: int) -> list[int]:
        wanted = {rule_id.value for rule_id in ids}
        deleted = [rule.id for rule in self.stored if rule.id in wanted and rule.user_id == user_id]
        self.stored = [rule for rule in self.stored if rule.id not in deleted]
        return [rule_id for rule_id in deleted if rule_id is not None]

    def set_status_owned(self, ids: NonEmptyList[RuleId], active: bool, user_id: int) -> list[int]:
        wanted = {rule_id.value for rule_id in ids}
        matched = [rule for rule in self.stored if rule.id in wanted and rule.user_id == user_id]
        for rule in matched:
            rule.active = active
        return [rule.id for rule in matched if rule.id is not None]
