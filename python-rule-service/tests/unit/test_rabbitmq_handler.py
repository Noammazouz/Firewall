"""
Unit tests for the RabbitMQ message handler: validation, the use-case call, ack/nack, logs.

No database and no broker. The handler is the seam designed for exactly this: it takes a
fake message (body/ack/nack), a session factory that yields nothing real, and a use-case
factory wired to FakeRuleRepository. Async code is driven with asyncio.run so no async
pytest plugin is needed.
"""

import asyncio
import json
from collections.abc import Callable
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy.exc import (
    DataError,
    IntegrityError,
    InterfaceError,
    OperationalError,
    ProgrammingError,
)
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from sqlalchemy.orm import Session
from structlog.testing import capture_logs

from adapters.inbound.rabbitmq.handler import (
    extract_operation_id,
    handle_message,
    parse_command,
    persist_command,
)
from adapters.inbound.rabbitmq.messages import CreateRulesMessage
from adapters.inbound.rabbitmq.outcomes import MessageOutcome, is_temporary_database_error
from application.use_cases.add_ip_rules_use_case import AddIpRulesUseCase
from application.use_cases.apply_create_rules_command_use_case import (
    ApplyCreateRulesCommandUseCase,
    CommandResult,
)
from domain.entities import FirewallRule
from domain.enums import RuleMode
from domain.errors import ApplicationError
from domain.value_objects.ip_address import IPv4Address
from fixtures.fake_processed_operation_repository import FakeProcessedOperationRepository
from fixtures.fake_rule_repository import FakeRuleRepository
from fixtures.fake_session import FakeSession, as_session

_OPERATION_ID = "0b5f7b8e-3c0e-4c53-9d2a-6a1f2b7c9d10"

# Deep enough that json.loads raises RecursionError; ~400 KB, far under RabbitMQ's size limit.
_DEEPLY_NESTED_BODY = b"[" * 200_000 + b"]" * 200_000


def _message_dict(values: list[str] | None = None) -> dict[str, Any]:
    return {
        "operation_id": _OPERATION_ID,
        "command_type": "create_rules",
        "payload": {
            "type": "ip",
            "mode": "blacklist",
            "values": values if values is not None else ["203.0.113.50", "203.0.113.51"],
            "user_id": 1,
        },
    }


def _body(message: dict[str, Any] | None = None) -> bytes:
    return json.dumps(message if message is not None else _message_dict()).encode()


def _session_factory() -> Any:
    # The handler opens a session and a transaction on it; the fake repositories never touch it.
    return as_session(FakeSession())


class _FakeMessage:
    """Records ack/nack calls; satisfies the handler's IncomingMessage protocol."""

    def __init__(self, body: bytes, redelivered: bool | None = False) -> None:
        self.body = body
        self.redelivered = redelivered
        self.ack_calls = 0
        self.nack_calls: list[bool] = []

    async def ack(self) -> None:
        self.ack_calls += 1

    async def nack(self, requeue: bool = True) -> None:
        self.nack_calls.append(requeue)


class _RaisingRepository(FakeRuleRepository):
    def __init__(self, error: Exception) -> None:
        super().__init__()
        self._error = error

    def save_many(self, rules: list[FirewallRule]) -> list[FirewallRule]:
        raise self._error


class _SpyUseCase(AddIpRulesUseCase):
    """Records what execute() received, then behaves exactly like the real use case."""

    def __init__(self, repository: FakeRuleRepository) -> None:
        super().__init__(repository)
        self.calls: list[tuple[list[IPv4Address], RuleMode, int]] = []

    def execute(
        self, values: list[IPv4Address], mode: RuleMode, user_id: int
    ) -> list[FirewallRule]:
        self.calls.append((values, mode, user_id))
        return super().execute(values, mode, user_id)


def _factory_for(
    repository: FakeRuleRepository,
    processed: FakeProcessedOperationRepository | None = None,
    rules_use_case: AddIpRulesUseCase | None = None,
) -> Callable[[Session], ApplyCreateRulesCommandUseCase]:
    ledger = processed if processed is not None else FakeProcessedOperationRepository()
    inner = rules_use_case if rules_use_case is not None else AddIpRulesUseCase(repository)
    return lambda session: ApplyCreateRulesCommandUseCase(ledger, inner)


def _handle(message: _FakeMessage, repository: FakeRuleRepository) -> None:
    asyncio.run(handle_message(message, _session_factory, _factory_for(repository)))


def _command(values: list[str]) -> CreateRulesMessage:
    return parse_command(_body(_message_dict(values)))


# --- parse_command / extract_operation_id ------------------------------------------------


def test_parse_command_turns_a_validation_error_into_an_application_error() -> None:
    message = _message_dict()
    message["payload"]["mode"] = "greylist"

    with pytest.raises(ApplicationError) as excinfo:
        parse_command(_body(message))

    assert excinfo.value.code == "INVALID_MESSAGE"
    assert "payload.ip.mode" in excinfo.value.message


def test_parse_command_does_not_echo_the_rejected_input() -> None:
    message = _message_dict()
    message["payload"]["mode"] = "SECRET-LOOKING-INPUT"

    with pytest.raises(ApplicationError) as excinfo:
        parse_command(_body(message))

    assert "SECRET-LOOKING-INPUT" not in str(excinfo.value)


def test_extract_operation_id_returns_the_id_of_a_valid_message() -> None:
    assert extract_operation_id(_body()) == _OPERATION_ID


@pytest.mark.parametrize(
    "body",
    [
        b"not json",
        b"\xff\xfe",
        b"[]",
        b'"a string"',
        b"{}",
        b'{"operation_id": 7}',
        b'{"operation_id": "not-a-uuid"}',
        b'{"operation_id": "line one\\nFAKE LOG LINE"}',
    ],
)
def test_extract_operation_id_returns_none_for_anything_that_is_not_a_uuid(body: bytes) -> None:
    # Also the log-injection case: arbitrary text is never promoted to a log field.
    assert extract_operation_id(body) is None


def test_extract_operation_id_returns_none_for_a_deeply_nested_body() -> None:
    assert extract_operation_id(_DEEPLY_NESTED_BODY) is None


# --- persist_command: the IPv4 boundary -------------------------------------------------


def test_a_malformed_ipv4_inside_a_valid_message_writes_nothing() -> None:
    repository = FakeRuleRepository()

    with pytest.raises(ApplicationError) as excinfo:
        persist_command(
            _command(["203.0.113.50", "999.1.1.1"]), _session_factory, _factory_for(repository)
        )

    assert excinfo.value.code == "INVALID_IPV4"
    assert repository.received_batches == []
    assert repository.stored == []


def test_the_use_case_receives_trusted_ipv4_address_objects_not_strings() -> None:
    repository = FakeRuleRepository()
    spy = _SpyUseCase(repository)

    persist_command(
        _command(["203.0.113.50", "203.0.113.51"]),
        _session_factory,
        _factory_for(repository, rules_use_case=spy),
    )

    assert len(spy.calls) == 1
    values, mode, user_id = spy.calls[0]
    assert all(isinstance(value, IPv4Address) for value in values)
    assert [str(value) for value in values] == ["203.0.113.50", "203.0.113.51"]
    assert mode is RuleMode.BLACKLIST
    assert user_id == 1


def test_persist_command_saves_the_rules_through_the_use_case() -> None:
    repository = FakeRuleRepository()

    result = persist_command(_command(["203.0.113.50"]), _session_factory, _factory_for(repository))

    assert result == CommandResult(status="applied", rules_saved=1)
    assert [rule.value for rule in repository.stored] == ["203.0.113.50"]
    assert len(repository.received_batches) == 1


# --- handle_message: ack only after success ---------------------------------------------


def test_success_acks_exactly_once_and_never_nacks() -> None:
    message = _FakeMessage(_body())
    repository = FakeRuleRepository()

    _handle(message, repository)

    assert message.ack_calls == 1
    assert message.nack_calls == []
    assert [rule.value for rule in repository.stored] == ["203.0.113.50", "203.0.113.51"]


def test_a_failing_repository_nacks_without_requeue_and_never_acks() -> None:
    # The ack-after-commit guarantee: the save raised, so the message must not be acked.
    # A statement the database refuses (not a connectivity fault): retrying cannot help.
    message = _FakeMessage(_body())
    error = DataError("INSERT", None, Exception("value too long"))

    _handle(message, _RaisingRepository(error))

    assert message.ack_calls == 0
    assert message.nack_calls == [False]


def test_an_application_error_from_the_repository_nacks_without_requeue() -> None:
    message = _FakeMessage(_body())
    error = ApplicationError(code="USER_NOT_FOUND", message="User not found.")

    _handle(message, _RaisingRepository(error))

    assert message.ack_calls == 0
    assert message.nack_calls == [False]


def test_a_malformed_ipv4_nacks_without_requeue_and_writes_nothing() -> None:
    message = _FakeMessage(_body(_message_dict(["not-an-ip"])))
    repository = FakeRuleRepository()

    _handle(message, repository)

    assert message.ack_calls == 0
    assert message.nack_calls == [False]
    assert repository.received_batches == []


def test_an_invalid_message_shape_nacks_without_requeue_and_writes_nothing() -> None:
    message = _FakeMessage(_body({**_message_dict(), "unexpected": True}))
    repository = FakeRuleRepository()

    _handle(message, repository)

    assert message.ack_calls == 0
    assert message.nack_calls == [False]
    assert repository.received_batches == []


def test_a_body_that_is_not_json_nacks_without_requeue() -> None:
    message = _FakeMessage(b"\x00garbage")

    _handle(message, FakeRuleRepository())

    assert message.ack_calls == 0
    assert message.nack_calls == [False]


def test_a_deeply_nested_body_nacks_without_requeue_instead_of_escaping() -> None:
    # A RecursionError before the try block would leave the message unacked and unnacked,
    # holding a prefetch slot until the connection drops; ten of them stall the consumer.
    message = _FakeMessage(_DEEPLY_NESTED_BODY)
    repository = FakeRuleRepository()

    _handle(message, repository)

    assert message.ack_calls == 0
    assert message.nack_calls == [False]
    assert repository.received_batches == []


def test_an_unexpected_exception_still_releases_the_message() -> None:
    # A bug must not leave the message unacked, holding a prefetch slot forever. Already
    # redelivered, so this is the second failure: dropped rather than requeued again.
    message = _FakeMessage(_body(), redelivered=True)

    _handle(message, _RaisingRepository(RuntimeError("bug")))

    assert message.ack_calls == 0
    assert message.nack_calls == [False]


def test_the_sync_persistence_call_runs_off_the_event_loop_thread() -> None:
    import threading

    seen: list[int] = []

    class _ThreadRecordingRepository(FakeRuleRepository):
        def save_many(self, rules: list[FirewallRule]) -> list[FirewallRule]:
            seen.append(threading.get_ident())
            return super().save_many(rules)

    loop_thread: list[int] = []

    async def scenario() -> None:
        loop_thread.append(threading.get_ident())
        await handle_message(
            _FakeMessage(_body()), _session_factory, _factory_for(_ThreadRecordingRepository())
        )

    asyncio.run(scenario())

    assert seen and seen[0] != loop_thread[0]


# --- logging ---------------------------------------------------------------------------


def test_every_log_line_on_the_success_path_carries_the_operation_id() -> None:
    message = _FakeMessage(_body())

    with capture_logs() as logs:
        _handle(message, FakeRuleRepository())

    assert [entry["event"] for entry in logs] == ["message.received", "message.persisted"]
    assert all(entry["operation_id"] == _OPERATION_ID for entry in logs)
    assert UUID(logs[0]["operation_id"]) == UUID(_OPERATION_ID)


def test_failure_logs_carry_the_operation_id_and_the_error_code() -> None:
    message = _FakeMessage(_body(_message_dict(["999.1.1.1"])))

    with capture_logs() as logs:
        _handle(message, FakeRuleRepository())

    assert [entry["event"] for entry in logs] == ["message.received", "message.rejected"]
    assert all(entry["operation_id"] == _OPERATION_ID for entry in logs)
    assert logs[1]["code"] == "INVALID_IPV4"


def test_an_invalid_shape_is_logged_with_the_failing_field_paths_but_not_their_values() -> None:
    message = _message_dict()
    message["payload"]["mode"] = "SECRET-LOOKING-INPUT"

    with capture_logs() as logs:
        _handle(_FakeMessage(_body(message)), FakeRuleRepository())

    assert logs[1]["code"] == "INVALID_MESSAGE"
    assert "payload.ip.mode" in logs[1]["detail"]
    assert "SECRET-LOOKING-INPUT" not in repr(logs)


def test_failure_logs_do_not_contain_the_rejected_value_or_driver_text() -> None:
    bad = _FakeMessage(_body(_message_dict(["999.1.1.1"])))
    db_error = OperationalError("INSERT secret_sql", None, Exception("host=db.internal"))

    with capture_logs() as logs:
        _handle(bad, FakeRuleRepository())
        _handle(_FakeMessage(_body()), _RaisingRepository(db_error))

    rendered = json.dumps(logs, default=str)
    assert "999.1.1.1" not in rendered
    assert "secret_sql" not in rendered
    assert "db.internal" not in rendered


def test_an_unparseable_message_is_still_logged_with_a_null_operation_id() -> None:
    with capture_logs() as logs:
        _handle(_FakeMessage(b"garbage"), FakeRuleRepository())

    assert all("operation_id" in entry for entry in logs)
    assert logs[0]["operation_id"] is None


# --- idempotency: a duplicate is acked, the transaction wraps the use case --------------


def test_a_duplicate_operation_is_acked_exactly_once_and_never_nacked() -> None:
    repository = FakeRuleRepository()
    ledger = FakeProcessedOperationRepository()
    factory = _factory_for(repository, processed=ledger)
    first, second = _FakeMessage(_body()), _FakeMessage(_body())

    with capture_logs() as logs:
        asyncio.run(handle_message(first, _session_factory, factory))
        asyncio.run(handle_message(second, _session_factory, factory))

    assert (first.ack_calls, first.nack_calls) == (1, [])
    assert (second.ack_calls, second.nack_calls) == (1, [])
    assert len(repository.received_batches) == 1
    persisted = [entry for entry in logs if entry["event"] == "message.persisted"]
    assert [entry["status"] for entry in persisted] == ["applied", "duplicate"]
    assert [entry["rules_saved"] for entry in persisted] == [2, 0]


def test_persist_command_runs_the_use_case_inside_one_committed_transaction() -> None:
    session = FakeSession()

    persist_command(
        _command(["203.0.113.50"]), lambda: as_session(session), _factory_for(FakeRuleRepository())
    )

    assert (session.begin_calls, session.commits, session.rollbacks) == (1, 1, 0)


def test_a_failure_inside_the_use_case_rolls_the_transaction_back() -> None:
    session = FakeSession()
    error = ApplicationError(code="USER_NOT_FOUND", message="User not found.")

    with pytest.raises(ApplicationError):
        persist_command(
            _command(["203.0.113.50"]),
            lambda: as_session(session),
            _factory_for(_RaisingRepository(error)),
        )

    assert (session.begin_calls, session.commits, session.rollbacks) == (1, 0, 1)


def test_a_malformed_ipv4_never_opens_a_transaction() -> None:
    session = FakeSession()

    with pytest.raises(ApplicationError):
        persist_command(
            _command(["999.1.1.1"]), lambda: as_session(session), _factory_for(FakeRuleRepository())
        )

    assert session.begin_calls == 0


# --- failure classification (spec 14) ----------------------------------------------------


def _run_handler(message: _FakeMessage, repository: FakeRuleRepository) -> MessageOutcome:
    return asyncio.run(handle_message(message, _session_factory, _factory_for(repository)))


def _db_error(kind: type[Exception]) -> Exception:
    return kind("INSERT", None, Exception("driver detail"))  # type: ignore[call-arg]


def test_outcome_applied_acks() -> None:
    message = _FakeMessage(_body())

    outcome = _run_handler(message, FakeRuleRepository())

    assert outcome is MessageOutcome.APPLIED
    assert (message.ack_calls, message.nack_calls) == (1, [])


def test_outcome_duplicate_acks() -> None:
    factory = _factory_for(FakeRuleRepository())
    first, second = _FakeMessage(_body()), _FakeMessage(_body())

    outcomes = [
        asyncio.run(handle_message(first, _session_factory, factory)),
        asyncio.run(handle_message(second, _session_factory, factory)),
    ]

    assert outcomes == [MessageOutcome.APPLIED, MessageOutcome.DUPLICATE]
    assert (second.ack_calls, second.nack_calls) == (1, [])


def test_outcome_application_error_is_rejected_without_requeue() -> None:
    message = _FakeMessage(_body())
    error = ApplicationError(code="USER_NOT_FOUND", message="User not found.")

    outcome = _run_handler(message, _RaisingRepository(error))

    assert outcome is MessageOutcome.REJECTED
    assert (message.ack_calls, message.nack_calls) == (0, [False])


def test_outcome_temporary_database_error_is_requeued() -> None:
    message = _FakeMessage(_body())

    outcome = _run_handler(message, _RaisingRepository(_db_error(OperationalError)))

    assert outcome is MessageOutcome.REQUEUED_TEMPORARY
    assert (message.ack_calls, message.nack_calls) == (0, [True])


def test_outcome_permanent_database_error_is_rejected_without_requeue() -> None:
    message = _FakeMessage(_body())

    outcome = _run_handler(message, _RaisingRepository(_db_error(DataError)))

    assert outcome is MessageOutcome.REJECTED
    assert (message.ack_calls, message.nack_calls) == (0, [False])


def test_outcome_unexpected_error_on_first_delivery_is_requeued() -> None:
    message = _FakeMessage(_body(), redelivered=False)

    outcome = _run_handler(message, _RaisingRepository(RuntimeError("bug")))

    assert outcome is MessageOutcome.REQUEUED_UNEXPECTED
    assert (message.ack_calls, message.nack_calls) == (0, [True])


def test_outcome_unexpected_error_when_redelivered_is_dropped() -> None:
    message = _FakeMessage(_body(), redelivered=True)

    with capture_logs() as logs:
        outcome = _run_handler(message, _RaisingRepository(RuntimeError("bug")))

    assert outcome is MessageOutcome.DROPPED_UNEXPECTED
    assert (message.ack_calls, message.nack_calls) == (0, [False])
    dropped = [entry for entry in logs if entry["event"] == "message.dropped_after_redelivery"]
    assert [entry["log_level"] for entry in dropped] == ["error"]


def test_a_missing_redelivered_flag_counts_as_a_first_delivery() -> None:
    # aio-pika types it Optional[bool]: None means "unknown", never "already redelivered".
    message = _FakeMessage(_body(), redelivered=None)

    outcome = _run_handler(message, _RaisingRepository(RuntimeError("bug")))

    assert outcome is MessageOutcome.REQUEUED_UNEXPECTED
    assert message.nack_calls == [True]


# --- Task 1: fail before ack, then be delivered again ------------------------------------


def test_task1_first_delivery_that_raises_is_requeued_then_dropped_on_redelivery() -> None:
    repository = _RaisingRepository(RuntimeError("simulated failure before ack"))
    first = _FakeMessage(_body(), redelivered=False)
    again = _FakeMessage(_body(), redelivered=True)

    outcomes = [_run_handler(first, repository), _run_handler(again, repository)]

    assert outcomes == [MessageOutcome.REQUEUED_UNEXPECTED, MessageOutcome.DROPPED_UNEXPECTED]
    assert (first.ack_calls, first.nack_calls) == (0, [True])
    assert (again.ack_calls, again.nack_calls) == (0, [False])


# --- Task 4: the database is down mid-message --------------------------------------------


def test_task4_database_outage_does_not_ack_requeues_and_persists_nothing() -> None:
    class _DownSession(FakeSession):
        def begin(self) -> Any:
            raise OperationalError("BEGIN", None, Exception("connection refused"))

    ledger = FakeProcessedOperationRepository()
    repository = FakeRuleRepository()
    message = _FakeMessage(_body())

    outcome = asyncio.run(
        handle_message(
            message, lambda: as_session(_DownSession()), _factory_for(repository, processed=ledger)
        )
    )

    assert outcome is MessageOutcome.REQUEUED_TEMPORARY
    assert (message.ack_calls, message.nack_calls) == (0, [True])
    assert repository.received_batches == []
    assert repository.stored == []
    assert ledger.calls == []


# --- Task 3: a malformed message is never requeued ---------------------------------------


@pytest.mark.parametrize(
    "body",
    [
        b"\x00garbage",
        _body({**_message_dict(), "unexpected": True}),
        _body(_message_dict(["999.1.1.1"])),
    ],
    ids=["malformed-json", "schema-invalid", "invalid-ipv4"],
)
def test_task3_malformed_messages_are_rejected_and_touch_no_repository(body: bytes) -> None:
    ledger = FakeProcessedOperationRepository()
    repository = FakeRuleRepository()
    message = _FakeMessage(body)

    outcome = asyncio.run(
        handle_message(message, _session_factory, _factory_for(repository, processed=ledger))
    )

    assert outcome is MessageOutcome.REJECTED
    assert (message.ack_calls, message.nack_calls) == (0, [False])
    assert repository.received_batches == []
    assert ledger.calls == []


# --- is_temporary_database_error: both directions ----------------------------------------


@pytest.mark.parametrize("kind", [OperationalError, InterfaceError])
def test_temporary_classification_true_for_connectivity_errors(kind: type[Exception]) -> None:
    assert is_temporary_database_error(_db_error(kind)) is True  # type: ignore[arg-type]


def test_temporary_classification_true_for_a_pool_timeout() -> None:
    assert is_temporary_database_error(PoolTimeoutError("QueuePool limit reached")) is True


def test_temporary_classification_true_for_an_invalidated_connection() -> None:
    error = ProgrammingError("SELECT", None, Exception("x"), connection_invalidated=True)

    assert is_temporary_database_error(error) is True


@pytest.mark.parametrize("kind", [IntegrityError, DataError, ProgrammingError])
def test_temporary_classification_false_for_statement_errors(kind: type[Exception]) -> None:
    assert is_temporary_database_error(_db_error(kind)) is False  # type: ignore[arg-type]


# --- every log line carries operation_id AND redelivered ---------------------------------


@pytest.mark.parametrize("redelivered", [False, True])
def test_every_log_line_carries_operation_id_and_redelivered(redelivered: bool) -> None:
    with capture_logs() as logs:
        _run_handler(
            _FakeMessage(_body(), redelivered=redelivered), _RaisingRepository(RuntimeError("bug"))
        )

    assert len(logs) >= 2
    assert all(entry["operation_id"] == _OPERATION_ID for entry in logs)
    assert all(entry["redelivered"] is redelivered for entry in logs)


# --- interim behaviour, spec 19 ------------------------------------------------------------


def test_a_valid_delete_rules_body_is_still_rejected_until_task_2() -> None:
    """
    Documents the interim state: spec 19 defines the delete_rules contract, but nothing may
    apply it before spec 21 wires a use case behind it (plan ruling 20). Spec 21 replaces this
    expectation with APPLIED.
    """
    body = _body(
        {
            "operation_id": _OPERATION_ID,
            "command_type": "delete_rules",
            "payload": {"ids": [5], "user_id": 1},
        }
    )
    message = _FakeMessage(body)

    with capture_logs() as logs:
        outcome = asyncio.run(handle_message(message, _session_factory, _factory_for(FakeRuleRepository())))

    assert outcome is MessageOutcome.REJECTED
    assert message.nack_calls == [False]
    assert any(entry.get("code") == "INVALID_MESSAGE" for entry in logs)
