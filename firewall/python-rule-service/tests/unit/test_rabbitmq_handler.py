"""
Unit tests for the RabbitMQ message handler: validation, the use-case call, ack/nack, logs.

No database and no broker. The handler is the seam designed for exactly this: it takes a
fake message (body/ack/nack), a session factory that yields nothing real, and a use-case
factory wired to FakeRuleRepository. Async code is driven with asyncio.run so no async
pytest plugin is needed.
"""

import asyncio
import json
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
from structlog.testing import capture_logs

from adapters.inbound.rabbitmq.dispatch import CommandUseCases
from adapters.inbound.rabbitmq.handler import (
    extract_operation_id,
    handle_message,
    parse_command,
    persist_command,
    to_command,
)
from adapters.inbound.rabbitmq.outcomes import MessageOutcome, is_temporary_database_error
from application.use_cases.add_rules_use_case import AddRulesUseCase, RuleValues
from application.use_cases.apply_create_rules_command_use_case import (
    ApplyCreateRulesCommandUseCase,
    CommandResult,
)
from application.use_cases.apply_delete_rules_command_use_case import ApplyDeleteRulesCommandUseCase
from application.use_cases.apply_set_rule_status_command_use_case import ApplySetRuleStatusCommandUseCase
from domain.commands import RuleCommand
from domain.entities import FirewallRule
from domain.enums import CommandType, RuleDirection, RuleMode, RuleType
from domain.errors import ApplicationError
from domain.value_objects.ip_address import IPv4Address
from fixtures.fake_processed_operation_repository import FakeProcessedOperationRepository
from fixtures.fake_rule_repository import FakeRuleRepository
from fixtures.fake_session import FakeSession, as_session

_OPERATION_ID = "0b5f7b8e-3c0e-4c53-9d2a-6a1f2b7c9d10"

# Deep enough that json.loads raises RecursionError; ~400 KB, far under RabbitMQ's size limit.
_DEEPLY_NESTED_BODY = b"[" * 200_000 + b"]" * 200_000


def _expected_routing_key(command_type: CommandType) -> str:
    return f"test.{command_type.value}"


_CREATE_KEY = "test.create_rules"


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

    def __init__(
        self, body: bytes, redelivered: bool | None = False, routing_key: str | None = _CREATE_KEY
    ) -> None:
        self.body = body
        self.redelivered = redelivered
        self.routing_key = routing_key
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


class _SpyUseCase(AddRulesUseCase):
    """Records what execute() received, then behaves exactly like the real use case."""

    def __init__(self, repository: FakeRuleRepository) -> None:
        super().__init__(repository)
        self.calls: list[tuple[list[IPv4Address], RuleMode, int]] = []

    def execute(
        self, values: RuleValues, mode: RuleMode, user_id: int, direction: RuleDirection = RuleDirection.ANY
    ) -> list[FirewallRule]:
        self.calls.append((list(values), mode, user_id))  # type: ignore[arg-type]  # these tests only send IPs
        return super().execute(values, mode, user_id, direction)


def _factory_for(
    repository: FakeRuleRepository,
    processed: FakeProcessedOperationRepository | None = None,
    rules_use_case: AddRulesUseCase | None = None,
) -> CommandUseCases:
    ledger = processed if processed is not None else FakeProcessedOperationRepository()
    inner = rules_use_case if rules_use_case is not None else AddRulesUseCase(repository)
    return CommandUseCases(
        create_rules=lambda session: ApplyCreateRulesCommandUseCase(ledger, inner),
        delete_rules=lambda session: ApplyDeleteRulesCommandUseCase(ledger, repository),
        set_rule_status=lambda session: ApplySetRuleStatusCommandUseCase(ledger, repository),
    )


def _handle(message: _FakeMessage, repository: FakeRuleRepository) -> None:
    asyncio.run(handle_message(message, _session_factory, _factory_for(repository), _expected_routing_key))


def _command(values: list[str]) -> RuleCommand:
    # Raises ApplicationError for a bad value, exactly as the handler's own conversion does.
    return to_command(_body(_message_dict(values)), _CREATE_KEY, _expected_routing_key)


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
            _FakeMessage(_body()), _session_factory, _factory_for(_ThreadRecordingRepository()), _expected_routing_key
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
        asyncio.run(handle_message(first, _session_factory, factory, _expected_routing_key))
        asyncio.run(handle_message(second, _session_factory, factory, _expected_routing_key))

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
    return asyncio.run(
        handle_message(message, _session_factory, _factory_for(repository), _expected_routing_key)
    )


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
        asyncio.run(handle_message(first, _session_factory, factory, _expected_routing_key)),
        asyncio.run(handle_message(second, _session_factory, factory, _expected_routing_key)),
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
            message,
            lambda: as_session(_DownSession()),
            _factory_for(repository, processed=ledger),
            _expected_routing_key,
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
        handle_message(
            message, _session_factory, _factory_for(repository, processed=ledger), _expected_routing_key
        )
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


# --- the other two command families ---------------------------------------------------------


def _owned_rule(rule_id: int, user_id: int = 1, active: bool = True) -> FirewallRule:
    return FirewallRule(
        id=rule_id,
        user_id=user_id,
        type=RuleType.IP,
        mode=RuleMode.BLACKLIST,
        value=f"203.0.113.{rule_id}",
        active=active,
        expires_at=None,
    )


def test_a_valid_delete_rules_body_is_applied() -> None:
    """
    Spec 21 replacement of spec 19's interim "valid delete_rules is REJECTED" test (plan ruling 20):
    dispatch now applies the command, so the same body is APPLIED and acked.
    """
    body = _body(
        {
            "operation_id": _OPERATION_ID,
            "command_type": "delete_rules",
            "payload": {"ids": [5], "user_id": 1},
        }
    )
    message = _FakeMessage(body, routing_key="test.delete_rules")
    repository = FakeRuleRepository(stored=[_owned_rule(5)])

    with capture_logs() as logs:
        outcome = asyncio.run(
            handle_message(message, _session_factory, _factory_for(repository), _expected_routing_key)
        )

    assert outcome is MessageOutcome.APPLIED
    assert (message.ack_calls, message.nack_calls) == (1, [])
    assert repository.stored == []
    assert not any(entry.get("code") == "INVALID_MESSAGE" for entry in logs)


# --- spec 21: every command family end to end, routing key, rollback, log fields -----------------


def _delete_body(ids: list[int], user_id: int = 1) -> bytes:
    return _body(
        {
            "operation_id": _OPERATION_ID,
            "command_type": "delete_rules",
            "payload": {"ids": ids, "user_id": user_id},
        }
    )


def _status_body(ids: list[int], active: bool = False) -> bytes:
    return _body(
        {
            "operation_id": _OPERATION_ID,
            "command_type": "set_rule_status",
            "payload": {"ids": ids, "active": active, "user_id": 1},
        }
    )


def _create_body(payload_type: str, values: list[Any]) -> bytes:
    return _body(
        {
            "operation_id": _OPERATION_ID,
            "command_type": "create_rules",
            "payload": {"type": payload_type, "mode": "blacklist", "values": values, "user_id": 1},
        }
    )


def _run(message: _FakeMessage, repository: FakeRuleRepository, session: FakeSession | None = None) -> MessageOutcome:
    fake = session if session is not None else FakeSession()
    return asyncio.run(
        handle_message(message, lambda: as_session(fake), _factory_for(repository), _expected_routing_key)
    )


@pytest.mark.parametrize(
    ("payload_type", "values", "stored_type", "stored_value"),
    [
        ("ip", ["203.0.113.80"], RuleType.IP, "203.0.113.80"),
        ("domain", ["P9-Example.COM"], RuleType.DOMAIN, "p9-example.com"),
        ("port", [59001], RuleType.PORT, "59001"),
    ],
    ids=["ip", "domain", "port"],
)
def test_each_create_type_is_applied_and_stored_as_its_own_type(
    payload_type: str, values: list[Any], stored_type: RuleType, stored_value: str
) -> None:
    message = _FakeMessage(_create_body(payload_type, values))
    repository = FakeRuleRepository()

    outcome = _run(message, repository)

    assert outcome is MessageOutcome.APPLIED
    assert [(rule.type, rule.value) for rule in repository.stored] == [(stored_type, stored_value)]
    assert (message.ack_calls, message.nack_calls) == (1, [])


@pytest.mark.parametrize(
    "value",
    ["1.2.3.4", "999.999.999.999", "a.-bad-", "a.-b.com", "a.b-.com", "a.com-", "example.123"],
)
def test_an_invalid_domain_message_is_rejected_and_writes_nothing(value: str) -> None:
    message = _FakeMessage(_create_body("domain", [value]))
    repository = FakeRuleRepository()

    outcome = _run(message, repository)

    assert outcome is MessageOutcome.REJECTED
    assert repository.received_batches == []
    assert repository.stored == []
    assert (message.ack_calls, message.nack_calls) == (0, [False])


def test_a_set_rule_status_message_is_applied() -> None:
    message = _FakeMessage(_status_body([5], active=False), routing_key="test.set_rule_status")
    repository = FakeRuleRepository(stored=[_owned_rule(5)])

    outcome = _run(message, repository)

    assert outcome is MessageOutcome.APPLIED
    assert repository.stored[0].active is False
    assert (message.ack_calls, message.nack_calls) == (1, [])


@pytest.mark.parametrize("routing_key", ["test.delete_rules", "somebody.else", "", None])
def test_a_routing_key_that_does_not_match_the_command_type_is_rejected_and_writes_nothing(
    routing_key: str | None,
) -> None:
    message = _FakeMessage(_body(), routing_key=routing_key)  # a create_rules body under another key
    repository = FakeRuleRepository()

    with capture_logs() as logs:
        outcome = _run(message, repository)

    assert outcome is MessageOutcome.REJECTED
    assert (message.ack_calls, message.nack_calls) == (0, [False])
    assert repository.received_batches == []
    rejected = [entry for entry in logs if entry["event"] == "message.rejected"]
    assert [(entry["code"], entry["detail"]) for entry in rejected] == [
        ("INVALID_MESSAGE", "Routing key does not match command_type.")
    ]


def test_the_received_routing_key_appears_in_no_log_line_and_no_error() -> None:
    secret_key = "SECRET-ROUTING-KEY-FROM-THE-BROKER"
    message = _FakeMessage(_body(), routing_key=secret_key)

    with capture_logs() as logs:
        _run(message, FakeRuleRepository())
    with pytest.raises(ApplicationError) as excinfo:
        to_command(_body(), secret_key, _expected_routing_key)

    assert secret_key not in repr(logs)
    assert secret_key not in str(excinfo.value)


def test_a_semantic_failure_rolls_the_transaction_back_and_nacks_without_requeue() -> None:
    # delete of an id the user does not own: the use case has already recorded the operation, so the
    # Err must be raised INSIDE the transaction block - the ledger row rolls back with the (absent) change.
    session = FakeSession()
    message = _FakeMessage(_delete_body([99]), routing_key="test.delete_rules")

    with capture_logs() as logs:
        outcome = _run(message, FakeRuleRepository(stored=[_owned_rule(5)]), session)

    assert outcome is MessageOutcome.REJECTED
    assert (session.begin_calls, session.commits, session.rollbacks) == (1, 0, 1)
    assert (message.ack_calls, message.nack_calls) == (0, [False])
    rejected = [entry for entry in logs if entry["event"] == "message.rejected"]
    assert [entry["code"] for entry in rejected] == ["RULES_NOT_FOUND"]
    assert rejected[0]["detail"] is None


def test_a_consumer_survives_a_semantic_failure_and_applies_the_next_message() -> None:
    repository = FakeRuleRepository(stored=[_owned_rule(5)])
    bad = _FakeMessage(_delete_body([99]), routing_key="test.delete_rules")
    good = _FakeMessage(_delete_body([5]), routing_key="test.delete_rules")

    outcomes = [_run(bad, repository), _run(good, repository)]

    assert outcomes == [MessageOutcome.REJECTED, MessageOutcome.APPLIED]
    assert repository.stored == []


def test_every_log_line_carries_operation_id_redelivered_and_command_type() -> None:
    cases = [
        (_body(), _CREATE_KEY),
        (_delete_body([5]), "test.delete_rules"),
        (_status_body([5]), "test.set_rule_status"),
        (_delete_body([99]), "test.delete_rules"),  # rejected after validation
        (_body(), "wrong.key"),  # rejected on the routing key
    ]
    with capture_logs() as logs:
        for body, key in cases:
            _run(_FakeMessage(body, routing_key=key), FakeRuleRepository(stored=[_owned_rule(5)]))

    assert len(logs) == 10
    assert all({"operation_id", "redelivered", "command_type"} <= entry.keys() for entry in logs)
    assert [entry["command_type"] for entry in logs] == [
        "create_rules",
        "create_rules",
        "delete_rules",
        "delete_rules",
        "set_rule_status",
        "set_rule_status",
        "delete_rules",
        "delete_rules",
        "create_rules",
        "create_rules",
    ]


def test_a_command_type_that_is_not_a_known_one_is_logged_as_none_never_as_raw_text() -> None:
    hostile = _body({**_message_dict(), "command_type": "line one\nFAKE LOG LINE"})

    with capture_logs() as logs:
        _run(_FakeMessage(hostile), FakeRuleRepository())

    assert all(entry["command_type"] is None for entry in logs)
    assert "FAKE LOG LINE" not in repr(logs)


def test_the_persisted_log_of_a_delete_carries_the_counts_and_the_not_found_ids() -> None:
    message = _FakeMessage(_delete_body([5, 77, 78]), routing_key="test.delete_rules")

    with capture_logs() as logs:
        _run(message, FakeRuleRepository(stored=[_owned_rule(5)]))

    persisted = next(entry for entry in logs if entry["event"] == "message.persisted")
    assert persisted["status"] == "applied"
    assert persisted["rules_affected"] == 1
    assert persisted["not_found_count"] == 2
    assert persisted["not_found_ids"] == [77, 78]
    assert persisted["not_found_truncated"] is False
    assert "rules_saved" not in persisted


def test_not_found_ids_are_capped_at_fifty_in_the_log_but_counted_in_full() -> None:
    # Was 120 missing ids; the per-command bound of 100 (user ruling 2026-12-01) now rejects that at the
    # contract, so this is the most a command can carry: 99 missing + 1 owned. The 120-id cap check lives
    # in test_command_bounds_and_log_pins.py, on the log helper itself.
    missing = list(range(1000, 1099))  # 99 ids none of which exist
    message = _FakeMessage(_delete_body([5, *missing]), routing_key="test.delete_rules")

    with capture_logs() as logs:
        _run(message, FakeRuleRepository(stored=[_owned_rule(5)]))

    persisted = next(entry for entry in logs if entry["event"] == "message.persisted")
    assert persisted["not_found_count"] == 99
    assert persisted["not_found_ids"] == missing[:50]
    assert persisted["not_found_truncated"] is True


def test_a_duplicate_delete_is_acked_and_logged_as_duplicate_without_an_error() -> None:
    repository = FakeRuleRepository(stored=[_owned_rule(5)])
    factory = _factory_for(repository)
    first = _FakeMessage(_delete_body([5]), routing_key="test.delete_rules")
    second = _FakeMessage(_delete_body([5]), routing_key="test.delete_rules")

    with capture_logs() as logs:
        outcomes = [
            asyncio.run(handle_message(m, _session_factory, factory, _expected_routing_key)) for m in (first, second)
        ]

    assert outcomes == [MessageOutcome.APPLIED, MessageOutcome.DUPLICATE]
    assert (second.ack_calls, second.nack_calls) == (1, [])
    assert [e["status"] for e in logs if e["event"] == "message.persisted"] == ["applied", "duplicate"]
