from uuid import UUID, uuid4

from option import Option

from application.use_cases.add_rules_use_case import AddRulesUseCase
from application.use_cases.apply_create_rules_command_use_case import (
    ApplyCreateRulesCommandUseCase,
    CommandResult,
)
from domain.commands import CreateRulesCommand
from domain.entities import FirewallRule
from domain.enums import CommandType, RuleMode, RuleType
from domain.non_empty_list import NonEmptyList
from domain.value_objects.ip_address import IPv4Address
from fixtures.fake_processed_operation_repository import FakeProcessedOperationRepository
from fixtures.fake_rule_repository import FakeRuleRepository


class _OrderedProcessedRepository(FakeProcessedOperationRepository):
    def __init__(self, events: list[str]) -> None:
        super().__init__()
        self._events = events

    def record_if_new(self, operation_id: UUID, command_type: CommandType) -> bool:
        self._events.append("record_if_new")
        return super().record_if_new(operation_id, command_type)


class _OrderedRuleRepository(FakeRuleRepository):
    def __init__(self, events: list[str]) -> None:
        super().__init__()
        self._events = events

    def find_duplicate(self, rule_type: RuleType, value: str, user_id: int) -> Option[FirewallRule]:
        self._events.append("find_duplicate")
        return super().find_duplicate(rule_type, value, user_id)

    def save_many(self, rules: list[FirewallRule]) -> list[FirewallRule]:
        self._events.append("save_many")
        return super().save_many(rules)


def _command(operation_id: UUID) -> CreateRulesCommand:
    values = NonEmptyList(IPv4Address("203.0.113.50"), (IPv4Address("203.0.113.51"),))
    return CreateRulesCommand(operation_id, 1, RuleMode.BLACKLIST, values)


def test_first_delivery_is_applied_and_calls_the_rule_use_case_once() -> None:
    rules = FakeRuleRepository()
    processed = FakeProcessedOperationRepository()
    use_case = ApplyCreateRulesCommandUseCase(processed, AddRulesUseCase(rules))
    operation_id = uuid4()

    result = use_case.execute(_command(operation_id)).unwrap()

    assert result == CommandResult(status="applied", rules_saved=2)
    assert len(rules.received_batches) == 1
    assert processed.calls == [(operation_id, CommandType.CREATE_RULES)]


def test_a_redelivered_operation_id_is_a_duplicate_and_never_reaches_the_rule_use_case() -> None:
    rules = FakeRuleRepository()
    use_case = ApplyCreateRulesCommandUseCase(
        FakeProcessedOperationRepository(), AddRulesUseCase(rules)
    )
    operation_id = uuid4()

    first = use_case.execute(_command(operation_id)).unwrap()
    second = use_case.execute(_command(operation_id)).unwrap()

    assert first.status == "applied"
    assert second == CommandResult(status="duplicate", rules_saved=0)
    assert len(rules.received_batches) == 1  # only the first delivery reached save_many
    assert len(rules.stored) == 2


def test_a_different_operation_id_with_the_same_values_is_not_a_duplicate_operation() -> None:
    rules = FakeRuleRepository()
    use_case = ApplyCreateRulesCommandUseCase(
        FakeProcessedOperationRepository(), AddRulesUseCase(rules)
    )

    use_case.execute(_command(uuid4())).unwrap()
    second = use_case.execute(_command(uuid4())).unwrap()

    # The operation is new, so the rule use case ran; it found the rules already stored.
    assert second == CommandResult(status="applied", rules_saved=0)


def test_record_if_new_is_called_before_any_rule_repository_call() -> None:
    events: list[str] = []
    use_case = ApplyCreateRulesCommandUseCase(
        _OrderedProcessedRepository(events), AddRulesUseCase(_OrderedRuleRepository(events))
    )

    use_case.execute(_command(uuid4())).unwrap()

    assert events[0] == "record_if_new"
    assert events == ["record_if_new", "find_duplicate", "find_duplicate", "save_many"]
