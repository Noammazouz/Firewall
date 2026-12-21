from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True)
class RuleIdsResult:
    """
    What a delete / set-status command did.

    `not_found_ids` are the requested ids (repeats removed) that were not changed - missing and
    owned-by-someone-else are indistinguishable by design (plan ruling 2).
    """

    status: Literal["applied", "duplicate"]
    rules_affected: int
    not_found_ids: tuple[int, ...]
