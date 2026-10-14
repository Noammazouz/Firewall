import asyncio
import logging
from typing import Any

import aio_pika
from aio_pika.abc import (
    AbstractIncomingMessage,
    AbstractQueue,
    AbstractRobustChannel,
    AbstractRobustConnection,
)
from aio_pika.exceptions import CONNECTION_EXCEPTIONS

from adapters.inbound.rabbitmq.handler import SessionFactory, UseCaseFactory, handle_message
from domain.errors import ApplicationError
from main.logger import get_logger

# How many unacknowledged messages the broker may hand this consumer at once. Without a
# prefetch limit RabbitMQ pushes the *entire* queue into this process's memory as fast as
# the socket allows, and a crash then makes every one of those messages "in flight" at
# the same time. 10 also bounds the concurrent worker threads and database sessions.
_PREFETCH_COUNT = 10

# On shutdown, how long to let messages already being processed finish and ack. Past this
# they are abandoned and the broker redelivers them - safe, because the use case skips
# rules that already exist, so a redelivered message is a no-op rather than a duplicate.
_DRAIN_TIMEOUT_SECONDS = 10.0

# Seconds for each connection attempt (TCP + AMQP handshake), so a host that silently
# drops packets fails in bounded time instead of hanging on the OS default.
_CONNECT_TIMEOUT_SECONDS = 10.0


def _silence_client_loggers() -> None:
    """
    Stops aio-pika and aiormq writing through the stdlib `logging` module.

    Both libraries log the connection URL (password masked, but user, host and vhost
    intact) and interpolate raw exception text - which can embed the URL - into their
    warnings. None of that passes through this service's redaction, so it is switched
    off and replaced by the consumer's own structured, pre-redacted lifecycle logs.
    Silent-by-default is also what an unconfigured stdlib logger would do if lastResort
    did not print WARNING and above to stderr.
    """
    for name in ("aio_pika", "aiormq"):
        logging.getLogger(name).setLevel(logging.CRITICAL + 1)


class RabbitMqConsumer:
    """
    The aio-pika plumbing: connect, set the prefetch, consume, close. The only module in
    this service permitted to import aio_pika (with its siblings in this package).

    aio-pika's own error text is never logged or re-raised: it can embed the connection
    URL, credentials included. Failures are reported as an ApplicationError carrying a
    fixed message, and the only URL that ever reaches a log is the pre-redacted one the
    caller supplies. All message handling lives in handler.py.
    """

    def __init__(
        self,
        url: str,
        url_redacted: str,
        queue_name: str,
        session_factory: SessionFactory,
        use_case_factory: UseCaseFactory,
        prefetch_count: int = _PREFETCH_COUNT,
    ) -> None:
        self._url = url
        self._url_redacted = url_redacted
        self._queue_name = queue_name
        self._session_factory = session_factory
        self._use_case_factory = use_case_factory
        self._prefetch_count = prefetch_count
        self._connection: AbstractRobustConnection | None = None
        self._channel: AbstractRobustChannel | None = None
        self._queue: AbstractQueue | None = None
        self._consumer_tag: str | None = None
        self._in_flight: set[asyncio.Task[None]] = set()
        self._stopping = False
        self._log = get_logger(__name__)

    async def start(self) -> None:
        """
        Connects and begins consuming. Raises ApplicationError(BROKER_UNAVAILABLE) on any
        broker-side failure, with no broker-supplied text in it.
        """
        _silence_client_loggers()
        try:
            # Constructed and stored *before* connecting, instead of connect_robust():
            # that helper only returns the connection once it has connected, so a start
            # abandoned mid-attempt (Ctrl+C while the broker is unresponsive) left the
            # robust connection's background reconnect task orphaned, retrying forever and
            # keeping the process alive. Holding the handle lets stop() close it.
            connection = aio_pika.RobustConnection(self._url)
            self._connection = connection
            connection.close_callbacks.add(self._on_connection_lost)
            connection.reconnect_callbacks.add(self._on_reconnected)
            await connection.connect(timeout=_CONNECT_TIMEOUT_SECONDS)
            channel = await connection.channel()
            self._channel = channel
            # Before consume(), so the limit is in force from the first delivery.
            await channel.set_qos(prefetch_count=self._prefetch_count)
            # ensure=True is a *passive* declare: it asserts the queue exists and fails
            # loudly if not. Declaring it here would race the human-created queue's own
            # arguments (durability, dead-letter settings) and fail on any mismatch.
            self._queue = await channel.get_queue(self._queue_name, ensure=True)
            # Acknowledgement stays manual: the aio-pika default, and handle_message
            # acks only after the database commit has returned.
            self._consumer_tag = await self._queue.consume(self._on_message)
        except CONNECTION_EXCEPTIONS:
            self._log.error(
                "consumer.connect_failed", broker=self._url_redacted, queue=self._queue_name
            )
            await self.stop()
            raise ApplicationError(
                code="BROKER_UNAVAILABLE",
                message="Unable to connect to the message broker or open the queue.",
            ) from None

        self._log.info(
            "consumer.started",
            broker=self._url_redacted,
            queue=self._queue_name,
            prefetch=self._prefetch_count,
        )

    async def stop(self) -> None:
        """
        Cancels the consumer, lets in-flight messages finish, then closes channel and
        connection, in that order. Safe to call when never started, and safe to call twice.
        """
        self._stopping = True  # our own close must not be logged as a lost connection
        try:
            if self._queue is not None and self._consumer_tag is not None:
                # Stop new deliveries first; the ones already running can still ack.
                await self._queue.cancel(self._consumer_tag)
            if self._in_flight:
                await asyncio.wait(set(self._in_flight), timeout=_DRAIN_TIMEOUT_SECONDS)
            if self._channel is not None:
                await self._channel.close()
            if self._connection is not None:
                await self._connection.close()
        except CONNECTION_EXCEPTIONS:
            self._log.warning("consumer.close_failed", broker=self._url_redacted)
        finally:
            self._queue = None
            self._consumer_tag = None
            self._channel = None
            self._connection = None

    def _on_connection_lost(self, _sender: Any, error: BaseException | None = None) -> None:
        """Logged by us, redacted - aio-pika's own warning is silenced. Only the error's type."""
        if self._stopping:
            return
        self._log.warning(
            "consumer.connection_lost",
            broker=self._url_redacted,
            error_type=type(error).__name__ if error is not None else None,
        )

    def _on_reconnected(self, _sender: Any, *_args: Any) -> None:
        self._log.info("consumer.reconnected", broker=self._url_redacted, queue=self._queue_name)

    async def _on_message(self, message: AbstractIncomingMessage) -> None:
        """The thin aio-pika callback; everything interesting is in handle_message."""
        task = asyncio.current_task()
        if task is not None:
            self._in_flight.add(task)
            task.add_done_callback(self._in_flight.discard)
        await handle_message(message, self._session_factory, self._use_case_factory)

    async def run(self, shutdown: asyncio.Event) -> None:
        """
        Consumes until `shutdown` is set, then stops cleanly.

        start() is raced against `shutdown` rather than simply awaited: a connection
        attempt to an unresponsive host can take a long time, and Ctrl+C / SIGTERM during
        it must still exit promptly instead of waiting for the attempt to give up.
        """
        start_task = asyncio.create_task(self.start())
        shutdown_task = asyncio.create_task(shutdown.wait())
        try:
            await asyncio.wait({start_task, shutdown_task}, return_when=asyncio.FIRST_COMPLETED)
            if start_task.done():
                start_task.result()  # re-raises the ApplicationError from a failed start
                await shutdown_task
        finally:
            start_task.cancel()
            shutdown_task.cancel()
            await asyncio.gather(start_task, shutdown_task, return_exceptions=True)
            await self.stop()
