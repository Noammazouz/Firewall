from typing import Protocol

from option import Option

from domain.entities import FirewallRule
from domain.enums import RuleType
from domain.non_empty_list import NonEmptyList
from domain.value_objects.rule_id import RuleId


class RuleRepositoryPort(Protocol):
    """
    Every method runs inside the caller's transaction: none of them commits or rolls back, so the
    processed_operations row and the rule change become permanent together or not at all.
    """

    def find_duplicate(self, rule_type: RuleType, value: str, user_id: int) -> Option[FirewallRule]:
        """Some(rule) when this user already has a rule of this type and value; NONE otherwise."""
        ...

    def save_many(self, rules: list[FirewallRule]) -> list[FirewallRule]: ...

    def delete_owned(self, ids: NonEmptyList[RuleId], user_id: int) -> list[int]:
        """
        Deletes the rules whose id is in `ids` AND that belong to `user_id`; returns the ids actually
        deleted. A foreign id and a missing id are indistinguishable (plan ruling 2).
        """
        ...

    def set_status_owned(self, ids: NonEmptyList[RuleId], active: bool, user_id: int) -> list[int]:
        """
        Sets `active` on the rules whose id is in `ids` AND that belong to `user_id`; returns the ids
        matched - a rule already in the requested state still counts as matched.
        """
        ...
