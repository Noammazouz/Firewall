"""
Which use case applies which command - and nothing else.

No rule behaviour lives here (brief, "Command Routing"): the match picks the use case for a
trusted command and hands it over. It is exhaustive, so a fourth command added to `RuleCommand`
without a case is a mypy error at `assert_never`, not a silent fall-through.
"""

from collections.abc import Callable
from dataclasses import dataclass
from typing import assert_never

from option import Result
from sqlalchemy.orm import Session

from application.use_cases.apply_create_rules_command_use_case import (
    ApplyCreateRulesCommandUseCase,
    CommandResult,
)
from application.use_cases.apply_delete_rules_command_use_case import ApplyDeleteRulesCommandUseCase
from application.use_cases.apply_set_rule_status_command_use_case import ApplySetRuleStatusCommandUseCase
from application.use_cases.rule_ids_result import RuleIdsResult
from domain.commands import CreateRulesCommand, DeleteRulesCommand, RuleCommand, SetRuleStatusCommand
from domain.errors import ApplicationError

CommandOutcome = Result[CommandResult, ApplicationError] | Result[RuleIdsResult, ApplicationError]


@dataclass(frozen=True)
class CommandUseCases:
    """
    One factory per command family, each building its use case around the message's one Session
    (main/app.py's `command_use_cases()`), so every repository shares the one transaction. Injected
    so this adapter never imports the composition root or a concrete repository.
    """

    create_rules: Callable[[Session], ApplyCreateRulesCommandUseCase]
    delete_rules: Callable[[Session], ApplyDeleteRulesCommandUseCase]
    set_rule_status: Callable[[Session], ApplySetRuleStatusCommandUseCase]


def dispatch(command: RuleCommand, session: Session, use_cases: CommandUseCases) -> CommandOutcome:
    """Run the one use case that owns this command inside the caller's transaction."""
    match command:
        case CreateRulesCommand():
            return use_cases.create_rules(session).execute(command)
        case DeleteRulesCommand():
            return use_cases.delete_rules(session).execute(command)
        case SetRuleStatusCommand():
            return use_cases.set_rule_status(session).execute(command)
        case _:
            assert_never(command)
