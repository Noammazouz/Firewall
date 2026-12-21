from dataclasses import dataclass
from datetime import datetime

from domain.enums import RuleDirection, RuleMode, RuleType


@dataclass
class FirewallRule:
    # None before persistence - a rule that has not been saved has no id, which is a
    # different state from having id 0. Postgres assigns the real value on insert.
    id: int | None
    user_id: int
    type: RuleType
    mode: RuleMode
    value: str | int
    active: bool
    expires_at: datetime | None
    # Last, with a default, so every existing construction keeps its meaning (spec 31, ruling 4).
    direction: RuleDirection = RuleDirection.ANY
