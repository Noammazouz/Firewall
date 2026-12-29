"""
Spec 21 re-run (review findings 1-3): the per-command size bound, the `not_found_*` log fields of a
RULES_NOT_FOUND rejection, and four behaviours that had no test able to fail.

New tests only - nothing in an older test file changes. Fakes, no database; the real SQL half of finding 3
(activating a rule) is in tests/integration/test_command_handlers_integration.py.
"""

import asyncio
import json
from typing import Any
from uuid import uuid4

import pytest
from structlog.testing import capture_logs

from adapters.inbound.rabbitmq.dispatch import CommandUseCases
from adapters.inbound.rabbitmq.handler import _not_found_log_fields, handle_message
from adapters.inbound.rabbitmq.messages import MAX_ITEMS_PER_COMMAND
from adapters.inbound.rabbitmq.outcomes import MessageOutcome
from application.use_cases.add_rules_use_case import AddRulesUseCase
from application.use_cases.apply_create_rules_command_use_case import ApplyCreateRulesCommandUseCase
from application.use_cases.apply_delete_rules_command_use_case import ApplyDeleteRulesCommandUseCase
from application.use_cases.apply_set_rule_status_command_use_case import ApplySetRuleStatusCommandUseCase
from application.use_cases.rule_ids_result import RuleIdsResult
from domain.commands import SetRuleStatusCommand
from domain.entities import FirewallRule
from domain.enums import RuleMode, RuleType
from domain.non_empty_list import NonEmptyList
from domain.value_objects.domain import Domain
from domain.value_objects.ip_address import IPv4Address
from domain.value_objects.rule_id import RuleId
from fixtures.fake_processed_operation_repository import FakeProcessedOperationRepository
from fixtures.fake_rule_repository import FakeRuleRepository
from fixtures.fake_session import FakeSession, as_session

_USER = 4  # not 1: a hard-coded seeded user would pass a test that used 1


class _Message:
    def __init__(self, body: bytes, command_type: str) -> None:
        self.body = body
        self.routing_key: str | None = f"test.{command_type}"
        self.redelivered = False
        self.ack_calls = 0
        self.nack_calls: list[bool] = []

    async def ack(self) -> None:
        self.ack_calls += 1

    async def nack(self, multiple: bool = False, requeue: bool = True) -> None:
        self.nack_calls.append(requeue)


class _CountingRepository(FakeRuleRepository):
    """Counts every call that would reach SQL, so a rejected message can prove it never got that far."""

    def __init__(self, stored: list[FirewallRule] | None = None) -> None:
        super().__init__(stored=stored if stored is not None else [])
        self.sql_calls = 0

    def find_duplicate(self, rule_type: RuleType, value: str, user_id: int) -> Any:
        self.sql_calls += 1
        return super().find_duplicate(rule_type, value, user_id)

    def save_many(self, rules: list[FirewallRule]) -> list[FirewallRule]:
        self.sql_calls += 1
        return super().save_many(rules)

    def delete_owned(self, ids: NonEmptyList[RuleId], user_id: int) -> list[int]:
        self.sql_calls += 1
        return super().delete_owned(ids, user_id)

    def set_status_owned(self, ids: NonEmptyList[RuleId], active: bool, user_id: int) -> list[int]:
        self.sql_calls += 1
        return super().set_status_owned(ids, active, user_id)


def _rule(rule_id: int, user_id: int = _USER, active: bool = True, rule_type: RuleType = RuleType.IP) -> FirewallRule:
    return FirewallRule(
        id=rule_id,
        user_id=user_id,
        type=rule_type,
        mode=RuleMode.BLACKLIST,
        value=f"203.0.113.{rule_id}",
        active=active,
        expires_at=None,
    )


def _use_cases(repository: FakeRuleRepository) -> CommandUseCases:
    ledger = FakeProcessedOperationRepository()
    return CommandUseCases(
        create_rules=lambda session: ApplyCreateRulesCommandUseCase(ledger, AddRulesUseCase(repository)),
        delete_rules=lambda session: ApplyDeleteRulesCommandUseCase(ledger, repository),
        set_rule_status=lambda session: ApplySetRuleStatusCommandUseCase(ledger, repository),
    )


def _create(payload_type: str, values: list[Any]) -> tuple[bytes, str]:
    message = {
        "operation_id": str(uuid4()),
        "command_type": "create_rules",
        "payload": {"type": payload_type, "mode": "blacklist", "values": values, "user_id": _USER},
    }
    return json.dumps(message).encode(), "create_rules"


def _delete(ids: list[int]) -> tuple[bytes, str]:
    message = {
        "operation_id": str(uuid4()),
        "command_type": "delete_rules",
        "payload": {"ids": ids, "user_id": _USER},
    }
    return json.dumps(message).encode(), "delete_rules"


def _status(ids: list[int], active: bool = False) -> tuple[bytes, str]:
    message = {
        "operation_id": str(uuid4()),
        "command_type": "set_rule_status",
        "payload": {"ids": ids, "active": active, "user_id": _USER},
    }
    return json.dumps(message).encode(), "set_rule_status"


def _handle(
    body_and_type: tuple[bytes, str], repository: FakeRuleRepository
) -> tuple[MessageOutcome, _Message, list[dict[str, Any]]]:
    body, command_type = body_and_type
    message = _Message(body, command_type)
    with capture_logs() as logs:
        outcome = asyncio.run(
            handle_message(
                message,
                lambda: as_session(FakeSession()),
                _use_cases(repository),
                lambda t: f"test.{t.value}",
            )
        )
    return outcome, message, logs


def _ips(count: int) -> list[str]:
    return [f"10.9.{index // 250}.{index % 250 + 1}" for index in range(count)]


def _domains_list(count: int) -> list[str]:
    return [f"p9-bound-{index}.example.test" for index in range(count)]


# --- finding 1: the bound ----------------------------------------------------------------------------------


def test_the_bound_is_one_hundred() -> None:
    assert MAX_ITEMS_PER_COMMAND == 100


_PAYLOADS_OVER_THE_BOUND = {
    "ip": lambda n: _create("ip", _ips(n)),
    "domain": lambda n: _create("domain", _domains_list(n)),
    "port": lambda n: _create("port", list(range(1000, 1000 + n))),
    "delete": lambda n: _delete(list(range(1, n + 1))),
    "status": lambda n: _status(list(range(1, n + 1))),
}


@pytest.mark.parametrize("family", list(_PAYLOADS_OVER_THE_BOUND))
def test_one_more_than_the_bound_is_rejected_at_the_contract_and_never_reaches_sql(family: str) -> None:
    repository = _CountingRepository([_rule(n) for n in range(1, 102)])

    outcome, message, logs = _handle(_PAYLOADS_OVER_THE_BOUND[family](MAX_ITEMS_PER_COMMAND + 1), repository)

    assert outcome is MessageOutcome.REJECTED
    assert (message.ack_calls, message.nack_calls) == (0, [False])
    assert repository.sql_calls == 0
    rejected = [entry for entry in logs if entry["event"] == "message.rejected"]
    assert [entry["code"] for entry in rejected] == ["INVALID_MESSAGE"]
    # Field paths only: the 101 values are nowhere in the line.
    assert rejected[0]["detail"].startswith("Message failed validation at: ")
    assert "10.9." not in repr(logs)
    assert "p9-bound" not in repr(logs)


@pytest.mark.parametrize(
    ("family", "stored_type"),
    [("ip", RuleType.IP), ("domain", RuleType.DOMAIN), ("port", RuleType.PORT)],
)
def test_exactly_the_bound_of_values_is_applied(family: str, stored_type: RuleType) -> None:
    repository = _CountingRepository()

    outcome, message, _ = _handle(_PAYLOADS_OVER_THE_BOUND[family](MAX_ITEMS_PER_COMMAND), repository)

    assert outcome is MessageOutcome.APPLIED
    assert (message.ack_calls, message.nack_calls) == (1, [])
    assert [rule.type for rule in repository.stored] == [stored_type] * MAX_ITEMS_PER_COMMAND


@pytest.mark.parametrize("family", ["delete", "status"])
def test_exactly_the_bound_of_ids_is_applied(family: str) -> None:
    repository = _CountingRepository([_rule(n) for n in range(1, MAX_ITEMS_PER_COMMAND + 1)])

    outcome, message, logs = _handle(_PAYLOADS_OVER_THE_BOUND[family](MAX_ITEMS_PER_COMMAND), repository)

    assert outcome is MessageOutcome.APPLIED
    assert (message.ack_calls, message.nack_calls) == (1, [])
    persisted = next(entry for entry in logs if entry["event"] == "message.persisted")
    assert persisted["rules_affected"] == MAX_ITEMS_PER_COMMAND


def test_the_bound_counts_the_list_as_sent_not_after_de_duplication() -> None:
    # 101 entries that are only 2 distinct ids: de-duplicated it would fit, as sent it does not.
    repository = _CountingRepository([_rule(1), _rule(2)])

    outcome, _, _ = _handle(_delete([1, 2] * 50 + [1]), repository)

    assert outcome is MessageOutcome.REJECTED
    assert repository.sql_calls == 0


@pytest.mark.parametrize(
    "body_and_type",
    [_delete(list(range(1, 65_536))), _create("port", list(range(1, 11_001)))],
    ids=["65535-ids", "11000-ports"],
)
def test_the_reviewers_oversized_probes_are_rejected_never_requeued_as_temporary(
    body_and_type: tuple[bytes, str],
) -> None:
    repository = _CountingRepository()

    outcome, message, _ = _handle(body_and_type, repository)

    assert outcome is MessageOutcome.REJECTED  # not REQUEUED_TEMPORARY: that is the loop-forever outcome
    assert message.nack_calls == [False]
    assert repository.sql_calls == 0


# --- finding 2: RULES_NOT_FOUND names the ids in the log ---------------------------------------------------


def _rejected_line(logs: list[dict[str, Any]]) -> dict[str, Any]:
    return next(entry for entry in logs if entry["event"] == "message.rejected")


@pytest.mark.parametrize("family", ["delete", "status"])
def test_a_rules_not_found_rejection_logs_the_requested_ids_once_each(family: str) -> None:
    body = _delete([999, 1000, 999]) if family == "delete" else _status([999, 1000, 999])

    outcome, _, logs = _handle(body, FakeRuleRepository(stored=[_rule(5)]))

    line = _rejected_line(logs)
    assert outcome is MessageOutcome.REJECTED
    assert line["code"] == "RULES_NOT_FOUND"
    assert line["detail"] is None  # the error text stays fixed
    assert line["not_found_count"] == 2
    assert line["not_found_ids"] == [999, 1000]
    assert line["not_found_truncated"] is False


@pytest.mark.parametrize("family", ["delete", "status"])
def test_the_not_found_ids_of_a_rejection_are_capped_at_fifty(family: str) -> None:
    missing = list(range(1000, 1000 + 100))  # within the bound of 100, all missing
    body = _delete(missing) if family == "delete" else _status(missing)

    _, _, logs = _handle(body, FakeRuleRepository())

    line = _rejected_line(logs)
    assert line["not_found_count"] == 100
    assert line["not_found_ids"] == missing[:50]
    assert line["not_found_truncated"] is True


def test_the_not_found_log_fields_cap_a_list_of_120_ids_at_fifty_but_count_all() -> None:
    # 120 can no longer arrive through the contract (bound 100); the helper both log lines share still caps it.
    missing = list(range(1000, 1120))

    assert _not_found_log_fields(missing) == {
        "not_found_count": 120,
        "not_found_ids": missing[:50],
        "not_found_truncated": True,
    }
    assert _not_found_log_fields(missing[:50])["not_found_truncated"] is False


def test_other_rejections_carry_no_not_found_fields() -> None:
    _, _, logs = _handle(_create("ip", ["999.1.1.1"]), FakeRuleRepository())

    line = _rejected_line(logs)
    assert line["code"] == "INVALID_IPV4"
    assert not any(key.startswith("not_found") for key in line)


# --- finding 3 (N4): a stored duplicate is looked up under its own type ----------------------------------


def test_a_stored_domain_is_a_duplicate_of_the_same_domain_and_is_not_stored_again() -> None:
    repository = FakeRuleRepository(stored=[_rule(7, rule_type=RuleType.DOMAIN)])
    repository.stored[0].value = "example.com"
    domains = NonEmptyList(Domain.parse("example.com").unwrap(), ())

    saved = AddRulesUseCase(repository).execute(domains, RuleMode.BLACKLIST, _USER)

    assert saved == []
    assert len(repository.stored) == 1


def test_a_stored_domain_that_looks_like_an_ipv4_does_not_block_the_same_ip() -> None:
    # A domain such as 1.2.3.4 can no longer be created (plan ruling 18), but one stored before stays.
    old_domain_rule = _rule(7, rule_type=RuleType.DOMAIN)
    old_domain_rule.value = "1.2.3.4"
    repository = FakeRuleRepository(stored=[old_domain_rule])
    addresses = NonEmptyList(IPv4Address.parse("1.2.3.4").unwrap(), ())

    saved = AddRulesUseCase(repository).execute(addresses, RuleMode.BLACKLIST, _USER)

    assert [(rule.type, rule.value) for rule in saved] == [(RuleType.IP, "1.2.3.4")]
    assert sorted(rule.type.value for rule in repository.stored) == ["domain", "ip"]


# --- finding 3 (N8): values_received is the number of values as sent ---------------------------------------


def test_the_persisted_log_of_a_create_carries_values_received_and_rules_saved() -> None:
    # Three values sent, one a repeat: received 3, saved 2.
    _, _, logs = _handle(_create("ip", ["203.0.113.80", "203.0.113.81", "203.0.113.80"]), FakeRuleRepository())

    persisted = next(entry for entry in logs if entry["event"] == "message.persisted")
    assert persisted["values_received"] == 3
    assert persisted["rules_saved"] == 2


# --- finding 3 (N9): a status command's duplicate ids are de-duplicated before the statement -----------------


def test_set_status_duplicate_ids_are_deduplicated_before_the_statement() -> None:
    seen: list[list[int]] = []

    class _Spy(FakeRuleRepository):
        def set_status_owned(self, ids: NonEmptyList[RuleId], active: bool, user_id: int) -> list[int]:
            seen.append([rule_id.value for rule_id in ids])
            return super().set_status_owned(ids, active, user_id)

    ids = NonEmptyList(RuleId(5), tuple(RuleId(n) for n in (6, 5, 6, 5)))
    command = SetRuleStatusCommand(uuid4(), _USER, ids, False)

    result = ApplySetRuleStatusCommandUseCase(
        FakeProcessedOperationRepository(), _Spy(stored=[_rule(5), _rule(6)])
    ).execute(command)

    assert seen == [[5, 6]]
    assert result.unwrap() == RuleIdsResult(status="applied", rules_affected=2, not_found_ids=())
