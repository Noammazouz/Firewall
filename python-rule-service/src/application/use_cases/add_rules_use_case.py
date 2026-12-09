from application.ports.rule_repository_port import RuleRepositoryPort
from domain.entities import FirewallRule
from domain.enums import RuleDirection, RuleMode
from domain.non_empty_list import NonEmptyList
from domain.value_objects.domain import Domain
from domain.value_objects.ip_address import IPv4Address
from domain.value_objects.port import Port

RuleValues = NonEmptyList[IPv4Address] | NonEmptyList[Domain] | NonEmptyList[Port]


class AddRulesUseCase:
    """
    Stores new rules of one type (ip, domain or port) for one user, skipping values already present.

    The values are already trusted value objects, so nothing is re-validated here; the rule type is the
    one the values carry (`head.rule_type`), so it cannot disagree with them. Adds statements to the
    caller's transaction and never commits.
    """

    def __init__(self, repository: RuleRepositoryPort) -> None:
        self._repository = repository

    def execute(
        self, values: RuleValues, mode: RuleMode, user_id: int, direction: RuleDirection = RuleDirection.ANY
    ) -> list[FirewallRule]:
        rule_type = values.head.rule_type
        rules: list[FirewallRule] = []
        processed_values: set[str] = set()

        for item in values:
            value = str(item)  # the normalised text: a Domain is lower-cased, a Port is decimal text

            if value in processed_values:
                continue  # duplicate within the same request batch

            if self._repository.find_duplicate(rule_type, value, user_id).is_some:
                continue  # duplicate already in storage

            rules.append(
                FirewallRule(
                    id=None,  # not persisted yet - Postgres assigns the real id on insert
                    user_id=user_id,
                    type=rule_type,
                    mode=mode,
                    value=value,
                    active=True,
                    expires_at=None,
                    direction=direction,
                )
            )
            processed_values.add(value)

        return self._repository.save_many(rules)
