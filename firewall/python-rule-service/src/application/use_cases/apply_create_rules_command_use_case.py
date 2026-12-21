from dataclasses import dataclass
from typing import Literal

from option import Ok, Result

from application.ports.processed_operation_repository_port import ProcessedOperationRepositoryPort
from application.use_cases.add_rules_use_case import AddRulesUseCase
from domain.commands import CreateRulesCommand
from domain.errors import ApplicationError


@dataclass(frozen=True)
class CommandResult:
    status: Literal["applied", "duplicate"]
    rules_saved: int


class ApplyCreateRulesCommandUseCase:
    """
    Applies one create_rules command (ip, domain or port) at most once per operation_id.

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
        add_rules: AddRulesUseCase,
    ) -> None:
        self._processed_operations = processed_operations
        self._add_rules = add_rules

    def execute(self, command: CreateRulesCommand) -> Result[CommandResult, ApplicationError]:
        if not self._processed_operations.record_if_new(command.operation_id, command.command_type):
            return Ok(CommandResult(status="duplicate", rules_saved=0))

        saved = self._add_rules.execute(command.values, command.mode, command.user_id, command.direction)
        return Ok(CommandResult(status="applied", rules_saved=len(saved)))
