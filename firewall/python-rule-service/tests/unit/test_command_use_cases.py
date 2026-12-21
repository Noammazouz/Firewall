"""
Unit tests for the delete / set-status use cases, AddRulesUseCase and dispatch (spec 21 §2-§3).

Fakes only. The ownership SQL and the transaction are proved against a real database in
tests/integration/test_command_handlers_integration.py.
"""

from dataclasses import dataclass, field
from uuid import UUID, uuid4

import pytest
from option import Option

from adapters.inbound.rabbitmq.dispatch import CommandUseCases, dispatch
from application.use_cases.add_rules_use_case import AddRulesUseCase
from application.use_cases.apply_create_rules_command_use_case import (
    ApplyCreateRulesCommandUseCase,
    CommandResult,
)
from application.use_cases.apply_delete_rules_command_use_case import ApplyDeleteRulesCommandUseCase
from application.use_cases.apply_set_rule_status_command_use_case import ApplySetRuleStatusCommandUseCase
from application.use_cases.rule_ids_result import RuleIdsResult
from domain.commands import CreateRulesCommand, DeleteRulesCommand, RuleCommand, SetRuleStatusCommand
from domain.entities import FirewallRule
from domain.enums import CommandType, RuleMode, RuleType
from domain.errors import ErrorCode
from domain.non_empty_list import NonEmptyList
from domain.value_objects.domain import Domain
from domain.value_objects.ip_address import IPv4Address
from domain.value_objects.port import Port
from domain.value_objects.rule_id import RuleId
from fixtures.fake_processed_operation_repository import FakeProcessedOperationRepository
from fixtures.fake_rule_repository import FakeRuleRepository
from fixtures.fake_session import FakeSession, as_session

_USER = 4  # not 1: a hard-coded seeded user would pass a test that used 1


def _rule(rule_id: int, user_id: int = _USER, active: bool = True) -> FirewallRule:
    return FirewallRule(
        id=rule_id,
        user_id=user_id,
        type=RuleType.IP,
        mode=RuleMode.BLACKLIST,
        value=f"203.0.113.{rule_id}",
        active=active,
        expires_at=None,
    )


def _ids(*numbers: int) -> NonEmptyList[RuleId]:
    return NonEmptyList(RuleId(numbers[0]), tuple(RuleId(n) for n in numbers[1:]))


@dataclass
class _OrderedRuleRepository(FakeRuleRepository):
    """Records every call, in order, into a shared event list."""

    events: list[str] = field(default_factory=list)

    def delete_owned(self, ids: NonEmptyList[RuleId], user_id: int) -> list[int]:
        self.events.append("delete_owned")
        return super().delete_owned(ids, user_id)

    def set_status_owned(self, ids: NonEmptyList[RuleId], active: bool, user_id: int) -> list[int]:
        self.events.append("set_status_owned")
        return super().set_status_owned(ids, active, user_id)


class _OrderedLedger(FakeProcessedOperationRepository):
    def __init__(self, events: list[str]) -> None:
        super().__init__()
        self._events = events

    def record_if_new(self, operation_id: UUID, command_type: CommandType) -> bool:
        self._events.append("record_if_new")
        return super().record_if_new(operation_id, command_type)


def _delete(*numbers: int, operation_id: UUID | None = None, user_id: int = _USER) -> DeleteRulesCommand:
    return DeleteRulesCommand(operation_id or uuid4(), user_id, _ids(*numbers))


def _status(*numbers: int, active: bool = False, operation_id: UUID | None = None) -> SetRuleStatusCommand:
    return SetRuleStatusCommand(operation_id or uuid4(), _USER, _ids(*numbers), active)


# --- delete ------------------------------------------------------------------------------------


def test_delete_applies_and_records_the_operation() -> None:
    repository = FakeRuleRepository(stored=[_rule(5), _rule(6)])
    ledger = FakeProcessedOperationRepository()
    command = _delete(5, 6)

    result = ApplyDeleteRulesCommandUseCase(ledger, repository).execute(command).unwrap()

    assert result == RuleIdsResult(status="applied", rules_affected=2, not_found_ids=())
    assert repository.stored == []
    assert ledger.calls == [(command.operation_id, CommandType.DELETE_RULES)]


def test_delete_with_no_owned_id_is_rules_not_found() -> None:
    repository = FakeRuleRepository(stored=[_rule(5)])

    result = ApplyDeleteRulesCommandUseCase(FakeProcessedOperationRepository(), repository).execute(_delete(99))

    assert result.is_err
    assert result.unwrap_err().code == ErrorCode.RULES_NOT_FOUND
    assert "99" not in result.unwrap_err().message  # fixed text; the ids go in the log line
    assert [rule.id for rule in repository.stored] == [5]


def test_delete_of_a_rule_another_user_owns_is_indistinguishable_from_a_missing_one() -> None:
    repository = FakeRuleRepository(stored=[_rule(5, user_id=_USER + 1)])

    result = ApplyDeleteRulesCommandUseCase(FakeProcessedOperationRepository(), repository).execute(_delete(5))

    assert result.unwrap_err().code == ErrorCode.RULES_NOT_FOUND
    assert [rule.id for rule in repository.stored] == [5]


def test_delete_with_some_missing_ids_reports_them_and_still_applies() -> None:
    repository = FakeRuleRepository(stored=[_rule(5), _rule(6)])

    result = ApplyDeleteRulesCommandUseCase(FakeProcessedOperationRepository(), repository).execute(
        _delete(5, 77, 6, 78)
    )

    assert result.unwrap() == RuleIdsResult(status="applied", rules_affected=2, not_found_ids=(77, 78))
    assert repository.stored == []


def test_delete_of_duplicate_ids_is_set_semantics() -> None:
    # [5, 5]: one rule deleted, no "not found" - Node answered 207 with an empty notFound for this.
    repository = FakeRuleRepository(stored=[_rule(5)])

    result = ApplyDeleteRulesCommandUseCase(FakeProcessedOperationRepository(), repository).execute(_delete(5, 5))

    assert result.unwrap() == RuleIdsResult(status="applied", rules_affected=1, not_found_ids=())


def test_delete_duplicate_ids_are_deduplicated_before_the_statement() -> None:
    seen: list[list[int]] = []

    class _Spy(FakeRuleRepository):
        def delete_owned(self, ids: NonEmptyList[RuleId], user_id: int) -> list[int]:
            seen.append([rule_id.value for rule_id in ids])
            return super().delete_owned(ids, user_id)

    ApplyDeleteRulesCommandUseCase(FakeProcessedOperationRepository(), _Spy(stored=[_rule(5), _rule(6)])).execute(
        _delete(5, 6, 5, 6, 5)
    )

    assert seen == [[5, 6]]


def test_a_duplicate_delete_operation_is_a_no_op_and_never_reaches_the_rules_repository() -> None:
    events: list[str] = []
    repository = _OrderedRuleRepository(stored=[_rule(5)], events=events)
    use_case = ApplyDeleteRulesCommandUseCase(_OrderedLedger(events), repository)
    operation_id = uuid4()

    first = use_case.execute(_delete(5, operation_id=operation_id)).unwrap()
    second = use_case.execute(_delete(5, operation_id=operation_id)).unwrap()

    assert first.status == "applied"
    # The rule is already gone, yet the second delivery is not RULES_NOT_FOUND: it is a recognised duplicate.
    assert second == RuleIdsResult(status="duplicate", rules_affected=0, not_found_ids=())
    assert events == ["record_if_new", "delete_owned", "record_if_new"]


def test_delete_records_the_operation_before_it_touches_the_rules() -> None:
    events: list[str] = []
    use_case = ApplyDeleteRulesCommandUseCase(
        _OrderedLedger(events), _OrderedRuleRepository(stored=[_rule(5)], events=events)
    )

    use_case.execute(_delete(5))

    assert events == ["record_if_new", "delete_owned"]


# --- set status --------------------------------------------------------------------------------


def test_set_status_applies_and_records_the_operation() -> None:
    repository = FakeRuleRepository(stored=[_rule(5), _rule(6)])
    ledger = FakeProcessedOperationRepository()
    command = _status(5, 6, active=False)

    result = ApplySetRuleStatusCommandUseCase(ledger, repository).execute(command).unwrap()

    assert result == RuleIdsResult(status="applied", rules_affected=2, not_found_ids=())
    assert [rule.active for rule in repository.stored] == [False, False]
    assert ledger.calls == [(command.operation_id, CommandType.SET_RULE_STATUS)]


def test_set_status_to_the_state_a_rule_already_has_counts_as_matched() -> None:
    repository = FakeRuleRepository(stored=[_rule(5, active=True)])

    result = ApplySetRuleStatusCommandUseCase(FakeProcessedOperationRepository(), repository).execute(
        _status(5, active=True)
    )

    assert result.unwrap() == RuleIdsResult(status="applied", rules_affected=1, not_found_ids=())


def test_set_status_with_no_owned_id_is_rules_not_found_and_changes_nothing() -> None:
    repository = FakeRuleRepository(stored=[_rule(5, user_id=_USER + 1)])

    result = ApplySetRuleStatusCommandUseCase(FakeProcessedOperationRepository(), repository).execute(
        _status(5, active=False)
    )

    assert result.unwrap_err().code == ErrorCode.RULES_NOT_FOUND
    assert repository.stored[0].active is True


def test_set_status_with_some_missing_ids_reports_them() -> None:
    repository = FakeRuleRepository(stored=[_rule(5)])

    result = ApplySetRuleStatusCommandUseCase(FakeProcessedOperationRepository(), repository).execute(
        _status(5, 77, active=False)
    )

    assert result.unwrap() == RuleIdsResult(status="applied", rules_affected=1, not_found_ids=(77,))


def test_set_status_of_duplicate_ids_is_set_semantics() -> None:
    repository = FakeRuleRepository(stored=[_rule(5)])

    result = ApplySetRuleStatusCommandUseCase(FakeProcessedOperationRepository(), repository).execute(
        _status(5, 5, active=False)
    )

    assert result.unwrap() == RuleIdsResult(status="applied", rules_affected=1, not_found_ids=())


def test_a_duplicate_set_status_operation_is_a_no_op_and_never_reaches_the_rules_repository() -> None:
    events: list[str] = []
    use_case = ApplySetRuleStatusCommandUseCase(
        _OrderedLedger(events), _OrderedRuleRepository(stored=[_rule(5)], events=events)
    )
    operation_id = uuid4()

    use_case.execute(_status(5, operation_id=operation_id))
    second = use_case.execute(_status(5, operation_id=operation_id)).unwrap()

    assert second == RuleIdsResult(status="duplicate", rules_affected=0, not_found_ids=())
    assert events == ["record_if_new", "set_status_owned", "record_if_new"]


def test_set_status_records_the_operation_before_it_touches_the_rules() -> None:
    events: list[str] = []
    use_case = ApplySetRuleStatusCommandUseCase(
        _OrderedLedger(events), _OrderedRuleRepository(stored=[_rule(5)], events=events)
    )

    use_case.execute(_status(5))

    assert events == ["record_if_new", "set_status_owned"]


# --- AddRulesUseCase: one path for all three types ----------------------------------------------


def _domains(*names: str) -> NonEmptyList[Domain]:
    parsed = [Domain.parse(name).unwrap() for name in names]
    return NonEmptyList(parsed[0], tuple(parsed[1:]))


def test_add_rules_stores_domains_normalised_with_the_domain_type() -> None:
    repository = FakeRuleRepository()

    saved = AddRulesUseCase(repository).execute(_domains("Example.COM"), RuleMode.WHITELIST, _USER)

    assert [(rule.type, rule.value, rule.mode, rule.user_id) for rule in saved] == [
        (RuleType.DOMAIN, "example.com", RuleMode.WHITELIST, _USER)
    ]


def test_add_rules_stores_ports_as_decimal_text_with_the_port_type() -> None:
    repository = FakeRuleRepository()
    ports = NonEmptyList(Port(8080), (Port(443),))

    saved = AddRulesUseCase(repository).execute(ports, RuleMode.BLACKLIST, _USER)

    assert [(rule.type, rule.value) for rule in saved] == [(RuleType.PORT, "8080"), (RuleType.PORT, "443")]


def test_add_rules_does_not_store_a_value_twice_in_one_batch_or_again_from_storage() -> None:
    repository = FakeRuleRepository()
    use_case = AddRulesUseCase(repository)
    values = NonEmptyList(IPv4Address("203.0.113.70"), (IPv4Address("203.0.113.70"),))

    first = use_case.execute(values, RuleMode.BLACKLIST, _USER)
    second = use_case.execute(values, RuleMode.BLACKLIST, _USER)

    assert len(first) == 1
    assert second == []
    assert len(repository.stored) == 1


def test_find_duplicate_answers_with_an_option() -> None:
    repository = FakeRuleRepository(stored=[_rule(5)])

    found: Option[FirewallRule] = repository.find_duplicate(RuleType.IP, "203.0.113.5", _USER)
    missing: Option[FirewallRule] = repository.find_duplicate(RuleType.IP, "203.0.113.99", _USER)

    assert found.is_some
    assert missing.is_none


def test_the_same_value_under_another_type_is_not_a_duplicate() -> None:
    repository = FakeRuleRepository(stored=[_rule(5)])
    domains = _domains("example.com")

    saved = AddRulesUseCase(repository).execute(domains, RuleMode.BLACKLIST, _USER)

    assert len(saved) == 1


# --- dispatch --------------------------------------------------------------------------------


class _Marker:
    """Stands in for one use case and records the command it was handed."""

    def __init__(self, name: str, calls: list[str]) -> None:
        self._name = name
        self._calls = calls

    def execute(self, command: RuleCommand) -> object:
        self._calls.append(f"{self._name}:{type(command).__name__}")
        return self._name


def _marker_use_cases(calls: list[str]) -> CommandUseCases:
    def build(name: str):  # type: ignore[no-untyped-def]  # a test double: only the call record matters
        return lambda session: _Marker(name, calls)

    return CommandUseCases(
        create_rules=build("create"),
        delete_rules=build("delete"),
        set_rule_status=build("status"),
    )


def _create_command() -> CreateRulesCommand:
    return CreateRulesCommand(uuid4(), _USER, RuleMode.BLACKLIST, NonEmptyList(IPv4Address("203.0.113.71")))


@pytest.mark.parametrize(
    ("command", "expected"),
    [
        (_create_command(), "create:CreateRulesCommand"),
        (_delete(5), "delete:DeleteRulesCommand"),
        (_status(5), "status:SetRuleStatusCommand"),
    ],
    ids=["create", "delete", "status"],
)
def test_dispatch_sends_each_command_to_its_own_use_case_and_only_that_one(
    command: RuleCommand, expected: str
) -> None:
    calls: list[str] = []

    result = dispatch(command, as_session(FakeSession()), _marker_use_cases(calls))

    assert calls == [expected]
    assert result == expected.split(":")[0]  # type: ignore[comparison-overlap]  # the marker returns its name
