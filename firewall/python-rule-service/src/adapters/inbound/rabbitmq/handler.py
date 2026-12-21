"""
Message handling, kept apart from aio-pika so it can be tested without a broker.

Nothing here imports aio_pika: a message is anything with a `body`, `ack` and `nack`
(see IncomingMessage), which the real aio-pika message satisfies structurally and a unit
test can fake in five lines. The aio-pika plumbing lives in consumer.py and is a thin
wrapper around handle_message.
"""

import asyncio
import json
from collections.abc import Callable, Sequence
from contextlib import AbstractContextManager
from typing import Protocol
from uuid import UUID

from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from adapters.inbound.rabbitmq.conversion import to_trusted_command
from adapters.inbound.rabbitmq.dispatch import CommandUseCases, dispatch
from adapters.inbound.rabbitmq.messages import RuleCommandMessage, parse_rule_command_message
from adapters.inbound.rabbitmq.outcomes import MessageOutcome, is_temporary_database_error
from adapters.inbound.rabbitmq.routing import check_routing_key
from application.use_cases.apply_create_rules_command_use_case import CommandResult
from application.use_cases.rule_ids_result import RuleIdsResult
from domain.commands import CreateRulesCommand, DeleteRulesCommand, RuleCommand, SetRuleStatusCommand
from domain.enums import CommandType
from domain.errors import ApplicationError, ErrorCode
from main.logger import get_logger

# One Session per message (a message is the unit of work, as main/app.py documents), so
# the handler takes a factory rather than a Session. A sessionmaker satisfies this: a
# Session is a context manager that closes itself on exit.
SessionFactory = Callable[[], AbstractContextManager[Session]]
# The routing key a command type must arrive under - Settings.routing_key_for in production.
ExpectedRoutingKey = Callable[[CommandType], str]
# How many not-found ids one log line may carry; more are counted, not listed.
_MAX_LOGGED_NOT_FOUND_IDS = 50


class IncomingMessage(Protocol):
    """The slice of an aio-pika message the handler needs - and nothing more."""

    @property
    def body(self) -> bytes: ...

    @property
    def redelivered(self) -> bool | None: ...

    # aio_pika/abc.py:215, AbstractIncomingMessage.routing_key: Optional[str].
    @property
    def routing_key(self) -> str | None: ...

    async def ack(self) -> None: ...

    async def nack(self, multiple: bool = ..., requeue: bool = ...) -> None: ...


def _not_found_log_fields(not_found_ids: Sequence[int]) -> dict[str, object]:
    """
    The log fields that say which requested ids matched nothing: a count, the first 50 (ints only - an
    id is a number, never client text) and whether the list was cut. Shared by `message.persisted`
    (a partial match) and `message.rejected` (RULES_NOT_FOUND), so the two cannot drift apart.
    """
    return {
        "not_found_count": len(not_found_ids),
        "not_found_ids": list(not_found_ids[:_MAX_LOGGED_NOT_FOUND_IDS]),
        "not_found_truncated": len(not_found_ids) > _MAX_LOGGED_NOT_FOUND_IDS,
    }


def parse_command(body: bytes) -> RuleCommandMessage:
    """
    Turns raw bytes from the broker into the one validated message class its `command_type` names,
    or raises ApplicationError.

    RabbitMQ is an external system boundary: the bytes are not trusted just because they
    arrived on our queue. Pydantic's own error is deliberately not forwarded - it echoes
    the offending input value, and the input is the thing we do not trust enough to put in
    a log. Only the *locations* of the failures are kept, which is what a developer needs.
    """
    try:
        return parse_rule_command_message(body)
    except ValidationError as error:
        fields = ", ".join(sorted({".".join(str(part) for part in e["loc"]) for e in error.errors()}))
        raise ApplicationError(
            code=ErrorCode.INVALID_MESSAGE,
            message=f"Message failed validation at: {fields or '<body>'}.",
        ) from error


def to_command(
    body: bytes, routing_key: str | None, expected_routing_key: ExpectedRoutingKey
) -> RuleCommand:
    """
    Raw bytes -> trusted command: shape (Pydantic), routing key, then the value objects.

    Each step raises ApplicationError on failure, so the caller has one rejection path. The routing key
    is broker-controlled text: the error says only that it did not match, never what it was.
    """
    message = parse_command(body)
    if routing_key is None or not check_routing_key(message, routing_key, expected_routing_key):
        raise ApplicationError(code=ErrorCode.INVALID_MESSAGE, message="Routing key does not match command_type.")
    converted = to_trusted_command(message)
    if converted.is_err:
        raise converted.unwrap_err()
    return converted.unwrap()


def extract_operation_id(body: bytes) -> str | None:
    """
    Best-effort operation_id for logging a message that may not be valid.

    A message that fails validation still needs to be traceable to the request that
    produced it, so the id is read separately from validation. It is returned only when
    it parses as a UUID - the raw field is attacker-controlled text, and writing arbitrary
    strings into a log line is how log injection happens.

    Must never raise: handle_message calls it before its try block, so an exception here
    would leave the message neither acked nor nacked, holding a prefetch slot.
    """
    try:
        decoded = json.loads(body)
        raw_id = decoded["operation_id"]
        if not isinstance(raw_id, str):
            return None
        return str(UUID(raw_id))
    except (ValueError, TypeError, KeyError, RecursionError):
        # ValueError covers bad JSON, bad UTF-8 and a malformed UUID; TypeError a body
        # that is not an object; KeyError a missing id; RecursionError a deeply nested
        # body, which json.loads cannot parse but anyone with broker access can publish.
        return None


def extract_command_type(body: bytes) -> str | None:
    """
    Best-effort command_type for logging, like extract_operation_id: only a value that is one of
    the CommandType members is returned, so attacker-controlled text never reaches a log.
    Must never raise.
    """
    try:
        raw = json.loads(body)["command_type"]
        return CommandType(raw).value if isinstance(raw, str) else None
    except (ValueError, TypeError, KeyError, RecursionError):
        return None


def persist_command(
    command: RuleCommand,
    session_factory: SessionFactory,
    use_cases: CommandUseCases,
) -> CommandResult | RuleIdsResult:
    """
    The synchronous half: trusted command -> one use case -> commit.

    Runs in a worker thread (see handle_message). A use case's expected failure comes back as an Err
    and is raised here, INSIDE the transaction block, so the context manager rolls back the ledger row
    and every rule change together - there is no manual rollback to forget.
    """
    # THIS is the transaction: the processed_operations row and the rule change commit together on
    # exiting the block, or roll back together on any exception. The ack in handle_message
    # runs only after this function returns, i.e. after the commit.
    with session_factory() as session, session.begin():
        outcome = dispatch(command, session, use_cases)
        if outcome.is_err:
            raise outcome.unwrap_err()
        return outcome.unwrap()


async def handle_message(
    message: IncomingMessage,
    session_factory: SessionFactory,
    use_cases: CommandUseCases,
    expected_routing_key: ExpectedRoutingKey,
) -> MessageOutcome:
    """
    Validates, persists, and only then acknowledges one message. Returns what happened to it.

    Acknowledgement is explicit and happens after the commit has returned: acking first,
    or on scope exit regardless of outcome, would delete a message whose row never
    committed - a silent loss. A failure is never acked; whether it is requeued depends on
    whether retrying can help (the table is in outcomes.is_temporary_database_error):
    permanent failures (a malformed address, a missing user) are nacked with requeue=False,
    since redelivering them would loop forever; a temporary database failure is requeued and
    the consumer pauses; an unexpected bug is requeued once and dropped if it fails again.

    Ambiguous commit: a temporary error can surface after a commit that did land (the
    connection dies on the way back). The message is requeued, redelivered, and recognised
    as a DUPLICATE by the ledger - acked, nothing written twice.

    Every log line carries operation_id, redelivered and command_type, which is what makes one request
    followable from the Node HTTP log across the queue into this one. Failure logs carry the
    error *code* or type only - ApplicationError messages and SQLAlchemy errors can embed the
    rejected value, SQL text, or driver detail with host fragments.
    """
    redelivered = message.redelivered is True
    log = get_logger(__name__).bind(
        operation_id=extract_operation_id(message.body),
        redelivered=redelivered,
        command_type=extract_command_type(message.body),
    )
    log.info("message.received")

    # Bound before the try so the ApplicationError branch can tell which ids a RULES_NOT_FOUND was about.
    command: RuleCommand | None = None
    try:
        command = to_command(message.body, message.routing_key, expected_routing_key)
        # Blocking the event loop here would starve aio-pika's heartbeats and make the
        # broker drop the connection - a failure that looks like a network fault.
        result = await asyncio.to_thread(persist_command, command, session_factory, use_cases)
    except ApplicationError as error:
        # INVALID_MESSAGE's text is only a list of failing field paths (see parse_command),
        # which is what makes a rejected message diagnosable. Any other code's message may
        # embed the rejected value (INVALID_IPV4 does), so for those the code alone is logged.
        detail = error.message if error.code == ErrorCode.INVALID_MESSAGE else None
        # RULES_NOT_FOUND's text is fixed; which ids it was about goes in the log line (plan ruling 2). None
        # of the requested ids matched, so all of them (repeats removed, as the use case saw them) are listed.
        not_found: dict[str, object] = {}
        if error.code == ErrorCode.RULES_NOT_FOUND and isinstance(command, DeleteRulesCommand | SetRuleStatusCommand):
            not_found = _not_found_log_fields([rule_id.value for rule_id in command.ids.deduplicated()])
        log.error(
            "message.rejected", outcome=MessageOutcome.REJECTED.value, code=error.code, detail=detail, **not_found
        )
        await message.nack(requeue=False)
        return MessageOutcome.REJECTED
    except SQLAlchemyError as error:
        if is_temporary_database_error(error):
            log.warning(
                "message.persistence_failed",
                outcome=MessageOutcome.REQUEUED_TEMPORARY.value,
                error_type=type(error).__name__,
            )
            await message.nack(requeue=True)
            return MessageOutcome.REQUEUED_TEMPORARY
        log.error(
            "message.persistence_failed",
            outcome=MessageOutcome.REJECTED.value,
            error_type=type(error).__name__,
        )
        await message.nack(requeue=False)
        return MessageOutcome.REJECTED
    except Exception as error:  # noqa: BLE001 - see below
        # Not in the spec's list, on purpose: an unexpected bug must still release the
        # message. Left unacked it would hold one of the channel's prefetch slots until
        # the connection dropped, and ten of them would stall the consumer entirely.
        # Once, not forever: a first delivery may have hit a transient fault we did not
        # anticipate, so it gets one more try; one already redelivered is dropped.
        error_type = type(error).__name__
        if not redelivered:
            log.error(
                "message.unexpected_failure",
                outcome=MessageOutcome.REQUEUED_UNEXPECTED.value,
                error_type=error_type,
            )
            await message.nack(requeue=True)
            return MessageOutcome.REQUEUED_UNEXPECTED
        log.error(
            "message.dropped_after_redelivery",
            outcome=MessageOutcome.DROPPED_UNEXPECTED.value,
            error_type=error_type,
        )
        await message.nack(requeue=False)
        return MessageOutcome.DROPPED_UNEXPECTED

    outcome = MessageOutcome.APPLIED if result.status == "applied" else MessageOutcome.DUPLICATE
    if isinstance(result, CommandResult):
        # A create is the only command with `values`; the type narrows `command` for mypy.
        values_received = len(command.values) if isinstance(command, CreateRulesCommand) else 0
        log.info(
            "message.persisted",
            outcome=outcome.value,
            status=result.status,
            rules_saved=result.rules_saved,
            values_received=values_received,
        )
    else:
        # Ints only, and at most the first 50: the count says how many, the list says which.
        log.info(
            "message.persisted",
            outcome=outcome.value,
            status=result.status,
            rules_affected=result.rules_affected,
            **_not_found_log_fields(result.not_found_ids),
        )
    # Applied and duplicate alike: a recognised duplicate's intended effect is already present.
    await message.ack()
    return outcome
