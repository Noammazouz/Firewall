from application.ports.rule_repository_port import RuleRepositoryPort
from domain.entities import FirewallRule
from domain.enums import RuleMode, RuleType
from domain.errors import ApplicationError, ErrorCode
from domain.value_objects.ip_address import IPv4Address


class AddIpRulesUseCase:
    def __init__(self, repository: RuleRepositoryPort) -> None:
        self._repository = repository

    def execute(
        self, values: list[IPv4Address], mode: RuleMode, user_id: int
    ) -> list[FirewallRule]:
        if not values:
            raise ApplicationError(code=ErrorCode.EMPTY_VALUES, message="At least one IP value is required.")

        rules: list[FirewallRule] = []
        processed_values: set[str] = set()

        for ip in values:
            value = str(ip)  # already validated by the caller's boundary conversion

            if value in processed_values:
                continue  # duplicate within the same request batch

            existing = self._repository.find_duplicate(RuleType.IP, value, user_id)
            if existing is not None:
                continue  # duplicate already in storage

            rules.append(
                FirewallRule(
                    id=None,  # not persisted yet - Postgres assigns the real id on insert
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
