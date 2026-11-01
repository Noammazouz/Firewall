from dataclasses import dataclass
from typing import Literal
from uuid import UUID

from application.ports.processed_operation_repository_port import ProcessedOperationRepositoryPort
from application.use_cases.add_ip_rules_use_case import AddIpRulesUseCase
from domain.enums import CommandType, RuleMode
from domain.value_objects.ip_address import IPv4Address


@dataclass(frozen=True)
class CommandResult:
    status: Literal["applied", "duplicate"]
    rules_saved: int


class ApplyCreateRulesCommandUseCase:
    """
    Applies one create_rules command at most once per operation_id.

    The operation_id is recorded FIRST, then the rules are written (plan ruling 6). With
    select-first, two concurrent deliveries can both see "not processed yet" and both
    insert the rules; with insert-first the primary key makes the second delivery wait on
    the first's uncommitted row, so exactly one of them sees True from record_if_new.

    The transaction belongs to the caller (handler.persist_command): this use case and both
    repositories only add statements to it, so the ledger row and the rules commit - or roll
    back - together.
    """

    def __init__(
        self,
        processed_operations: ProcessedOperationRepositoryPort,
        add_ip_rules: AddIpRulesUseCase,
    ) -> None:
        self._processed_operations = processed_operations
        self._add_ip_rules = add_ip_rules

    def execute(
        self, operation_id: UUID, values: list[IPv4Address], mode: RuleMode, user_id: int
    ) -> CommandResult:
        if not self._processed_operations.record_if_new(operation_id, CommandType.CREATE_RULES):
            return CommandResult(status="duplicate", rules_saved=0)

        saved = self._add_ip_rules.execute(values, mode, user_id)
        return CommandResult(status="applied", rules_saved=len(saved))
