"""
Message handling, kept apart from aio-pika so it can be tested without a broker.

Nothing here imports aio_pika: a message is anything with a `body`, `ack` and `nack`
(see IncomingMessage), which the real aio-pika message satisfies structurally and a unit
test can fake in five lines. The aio-pika plumbing lives in consumer.py and is a thin
wrapper around handle_message.
"""

import asyncio
import json
from collections.abc import Callable
from contextlib import AbstractContextManager
from typing import Protocol
from uuid import UUID

from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from adapters.inbound.rabbitmq.messages import CreateIpRulesPayload, CreateRulesMessage
from adapters.inbound.rabbitmq.outcomes import MessageOutcome, is_temporary_database_error
from application.use_cases.apply_create_rules_command_use_case import (
    ApplyCreateRulesCommandUseCase,
    CommandResult,
)
from domain.errors import ApplicationError, ErrorCode
from main.boundary import parse_ip_values
from main.logger import get_logger

# One Session per message (a message is the unit of work, as main/app.py documents), so
# the handler takes a factory rather than a Session. A sessionmaker satisfies this: a
# Session is a context manager that closes itself on exit.
SessionFactory = Callable[[], AbstractContextManager[Session]]
# Builds the use case around a session - App.apply_create_rules_command_use_case in production. Injected
# so this adapter never imports main.app (the composition root) or a concrete repository.
UseCaseFactory = Callable[[Session], ApplyCreateRulesCommandUseCase]


class IncomingMessage(Protocol):
    """The slice of an aio-pika message the handler needs - and nothing more."""

    @property
    def body(self) -> bytes: ...

    @property
    def redelivered(self) -> bool | None: ...

    async def ack(self) -> None: ...

    async def nack(self, multiple: bool = ..., requeue: bool = ...) -> None: ...


def parse_command(body: bytes) -> CreateRulesMessage:
    """
    Turns raw bytes from the broker into a validated command, or raises ApplicationError.

    RabbitMQ is an external system boundary: the bytes are not trusted just because they
    arrived on our queue. Pydantic's own error is deliberately not forwarded - it echoes
    the offending input value, and the input is the thing we do not trust enough to put in
    a log. Only the *locations* of the failures are kept, which is what a developer needs.
    """
    try:
        command = CreateRulesMessage.model_validate_json(body)
    except ValidationError as error:
        fields = ", ".join(sorted({".".join(str(part) for part in e["loc"]) for e in error.errors()}))
        raise ApplicationError(
            code=ErrorCode.INVALID_MESSAGE,
            message=f"Message failed validation at: {fields or '<body>'}.",
        ) from error
    # INTERIM GUARD (spec 19, plan ruling 20): the message model now also parses domain and port
    # creates, but nothing can apply them yet - the use case and parse_ip_values are IP-only.
    # Without this a domain-typed "1.2.3.4" would be written as an IP rule. Same fixed text and
    # location the handler reported before the model was widened. Spec 21 removes this guard
    # when dispatch lands.
    if not isinstance(command.payload, CreateIpRulesPayload):
        raise ApplicationError(code=ErrorCode.INVALID_MESSAGE, message="Message failed validation at: payload.type.")
    return command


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


def persist_command(
    command: CreateRulesMessage,
    session_factory: SessionFactory,
    use_case_factory: UseCaseFactory,
) -> CommandResult:
    """
    The synchronous half: strings -> trusted IPv4Address objects -> use case -> commit.

    Runs in a worker thread (see handle_message). The conversion is main/boundary.py's
    parse_ip_values, reused rather than reimplemented - it is the documented conversion
    point for raw external input. It raises INVALID_IPV4 before the use case is built, so
    a bad address anywhere in the batch means nothing is written at all.
    """
    payload = command.payload
    values = parse_ip_values(list(payload.values))
    # THIS is the transaction: the processed_operations row and the rules commit together on
    # exiting the block, or roll back together on any exception. The ack in handle_message
    # runs only after this function returns, i.e. after the commit.
    with session_factory() as session, session.begin():
        use_case = use_case_factory(session)
        return use_case.execute(command.operation_id, values, payload.mode, payload.user_id)


async def handle_message(
    message: IncomingMessage,
    session_factory: SessionFactory,
    use_case_factory: UseCaseFactory,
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

    Every log line carries operation_id and redelivered, which is what makes one request
    followable from the Node HTTP log across the queue into this one. Failure logs carry the
    error *code* or type only - ApplicationError messages and SQLAlchemy errors can embed the
    rejected value, SQL text, or driver detail with host fragments.
    """
    redelivered = message.redelivered is True
    log = get_logger(__name__).bind(operation_id=extract_operation_id(message.body), redelivered=redelivered)
    log.info("message.received")

    try:
        command = parse_command(message.body)
        # Blocking the event loop here would starve aio-pika's heartbeats and make the
        # broker drop the connection - a failure that looks like a network fault.
        result = await asyncio.to_thread(persist_command, command, session_factory, use_case_factory)
    except ApplicationError as error:
        # INVALID_MESSAGE's text is only a list of failing field paths (see parse_command),
        # which is what makes a rejected message diagnosable. Any other code's message may
        # embed the rejected value (INVALID_IPV4 does), so for those the code alone is logged.
        detail = error.message if error.code == ErrorCode.INVALID_MESSAGE else None
        log.error("message.rejected", outcome=MessageOutcome.REJECTED.value, code=error.code, detail=detail)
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
    log.info(
        "message.persisted",
        outcome=outcome.value,
        status=result.status,
        rules_saved=result.rules_saved,
        values_received=len(command.payload.values),
    )
    # Applied and duplicate alike: a recognised duplicate's intended effect is already present.
    await message.ack()
    return outcome
