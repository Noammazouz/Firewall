from application.ports.rule_repository_port import RuleRepositoryPort
from application.use_cases.add_rules_use_case import AddRulesUseCase
from domain.entities import FirewallRule
from domain.enums import RuleMode
from domain.errors import ApplicationError, ErrorCode
from domain.non_empty_list import NonEmptyList
from domain.value_objects.ip_address import IPv4Address


class AddIpRulesUseCase:
    """The IP-only entry point (scripts/verify_task4.py); the work is AddRulesUseCase's."""

    def __init__(self, repository: RuleRepositoryPort) -> None:
        self._add_rules = AddRulesUseCase(repository)

    def execute(
        self, values: list[IPv4Address], mode: RuleMode, user_id: int
    ) -> list[FirewallRule]:
        non_empty = NonEmptyList.from_sequence(
            values, ApplicationError(code=ErrorCode.EMPTY_VALUES, message="At least one IP value is required.")
        )
        if non_empty.is_err:
            raise non_empty.unwrap_err()
        return self._add_rules.execute(non_empty.unwrap(), mode, user_id)
