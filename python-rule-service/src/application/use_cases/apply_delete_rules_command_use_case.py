from option import Err, Ok, Result

from application.ports.processed_operation_repository_port import ProcessedOperationRepositoryPort
from application.ports.rule_repository_port import RuleRepositoryPort
from application.use_cases.rule_ids_result import RuleIdsResult
from domain.commands import DeleteRulesCommand
from domain.errors import ApplicationError, ErrorCode


class ApplyDeleteRulesCommandUseCase:
    """
    Applies one delete_rules command at most once per operation_id.

    Ledger row first, then one user-scoped DELETE. When none of the ids belonged to the user the result
    is Err(RULES_NOT_FOUND); the caller raises it inside the transaction, so the ledger row rolls back
    with it - nothing happened, so nothing is recorded. The transaction belongs to the caller.
    """

    def __init__(
        self, processed_operations: ProcessedOperationRepositoryPort, repository: RuleRepositoryPort
    ) -> None:
        self._processed_operations = processed_operations
        self._repository = repository

    def execute(self, command: DeleteRulesCommand) -> Result[RuleIdsResult, ApplicationError]:
        if not self._processed_operations.record_if_new(command.operation_id, command.command_type):
            return Ok(RuleIdsResult(status="duplicate", rules_affected=0, not_found_ids=()))

        # Set semantics: [5, 5] is one rule, so it is neither "found twice" nor "not found".
        ids = command.ids.deduplicated()
        deleted = set(self._repository.delete_owned(ids, command.user_id))
        if not deleted:
            return Err(ApplicationError(code=ErrorCode.RULES_NOT_FOUND, message="No matching rules were found."))
        not_found = tuple(rule_id.value for rule_id in ids if rule_id.value not in deleted)
        return Ok(RuleIdsResult(status="applied", rules_affected=len(deleted), not_found_ids=not_found))
