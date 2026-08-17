from application.ports.rule_repository_port import RuleRepositoryPort
from domain.entities import FirewallRule
from domain.enums import RuleMode, RuleType
from domain.value_objects.ip_address import IPv4Address


class AddIpRulesUseCase:
    def __init__(self, repository: RuleRepositoryPort) -> None:
        self._repository = repository

    def execute(self, values: list[str], mode: RuleMode, user_id: int) -> list[FirewallRule]:
        rules: list[FirewallRule] = []
        processed_values: set[str] = set()

        for value in values:
            IPv4Address(value)  # raises ApplicationError(code="INVALID_IPV4", ...) if invalid

            if value in processed_values:
                continue  # duplicate within the same request batch

            existing = self._repository.find_duplicate(RuleType.IP, value, user_id)
            if existing is not None:
                continue  # duplicate already in storage

            rules.append(
                FirewallRule(
                    id=0,  # Postgres auto-generates this
                    user_id=user_id,
                    type=RuleType.IP,
                    mode=mode,
                    value=value,
                    active=True,
                    expires_at=None,
                )
            )
            processed_values.add(value)

        return self._repository.save_many(rules)
