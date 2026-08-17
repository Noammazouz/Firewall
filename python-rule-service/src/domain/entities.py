from dataclasses import dataclass
from datetime import datetime

from domain.enums import RuleMode, RuleType


@dataclass
class FirewallRule:
    id: int
    user_id: int
    type: RuleType
    mode: RuleMode
    value: str | int
    active: bool
    expires_at: datetime | None
