import asyncio
import logging
from collections.abc import Callable
from typing import Any

import aio_pika
from aio_pika.abc import (
    AbstractIncomingMessage,
    AbstractQueue,
    AbstractRobustChannel,
    AbstractRobustConnection,
)
from aio_pika.exceptions import CONNECTION_EXCEPTIONS
from yarl import URL

from adapters.inbound.rabbitmq.dispatch import CommandUseCases
from adapters.inbound.rabbitmq.handler import ExpectedRoutingKey, SessionFactory, handle_message
from adapters.inbound.rabbitmq.outcomes import MessageOutcome
from domain.errors import ApplicationError, ErrorCode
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

# While paused for a database outage, how often to ask the database "are you back?". This is
# a health probe at a fixed interval, not retry backoff: it is never multiplied, counted or
# capped, and no message is delayed or re-routed - the broker redelivers when we resume.
_DATABASE_PROBE_INTERVAL_SECONDS = 5.0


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
        use_cases: CommandUseCases,
        expected_routing_key: ExpectedRoutingKey,
        database_probe: Callable[[], bool],
        prefetch_count: int = _PREFETCH_COUNT,
        probe_interval_seconds: float = _DATABASE_PROBE_INTERVAL_SECONDS,
    ) -> None:
        self._url = url
        self._url_redacted = url_redacted
        self._queue_name = queue_name
        self._session_factory = session_factory
        self._use_cases = use_cases
        self._expected_routing_key = expected_routing_key
        self._database_probe = database_probe
        self._prefetch_count = prefetch_count
        self._probe_interval_seconds = probe_interval_seconds
        self._connection: AbstractRobustConnection | None = None
        self._channel: AbstractRobustChannel | None = None
        self._queue: AbstractQueue | None = None
        self._consumer_tag: str | None = None
        self._in_flight: set[asyncio.Task[None]] = set()
        self._stopping = False
        # Set by stop(), so a pause waiting out its probe interval wakes at once.
        self._stop_requested = asyncio.Event()
        self._pause_task: asyncio.Task[None] | None = None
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
            connection = aio_pika.RobustConnection(URL(self._url))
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
                code=ErrorCode.BROKER_UNAVAILABLE,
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
        self._stop_requested.set()
        if self._pause_task is not None:
            # Before cancelling the tag: a pause that is re-consuming right now would
            # otherwise hand us a new tag after we had already looked for one.
            await asyncio.gather(self._pause_task, return_exceptions=True)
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
        outcome = await handle_message(
            message, self._session_factory, self._use_cases, self._expected_routing_key
        )
        if outcome is MessageOutcome.REQUEUED_TEMPORARY:
            self._start_pause()

    def _start_pause(self) -> None:
        """
        Pauses consuming until the database answers. Single-flight: ten prefetched messages
        failing at once must produce one pause, not ten. There is no await between the check
        and the assignment, so concurrent callbacks cannot both pass it.
        """
        if self._stopping or (self._pause_task is not None and not self._pause_task.done()):
            return
        self._pause_task = asyncio.create_task(self._pause_until_database_returns())
        self._pause_task.add_done_callback(self._on_pause_done)

    def _on_pause_done(self, task: asyncio.Task[None]) -> None:
        if not task.cancelled() and task.exception() is not None:
            self._log.error("consumer.pause_crashed", error_type=type(task.exception()).__name__)

    def _probe_database(self) -> bool:
        """One probe attempt, run in a worker thread. A probe that raises counts as False."""
        try:
            return self._database_probe()
        except Exception as error:  # noqa: BLE001 - a broken probe means "not healthy", never a crash
            self._log.warning("consumer.probe_failed", error_type=type(error).__name__)
            return False

    async def _wait_for_next_probe(self) -> None:
        """Sleeps one probe interval, or less if stop() is called meanwhile."""
        try:
            await asyncio.wait_for(self._stop_requested.wait(), timeout=self._probe_interval_seconds)
        except TimeoutError:
            pass

    async def _pause_until_database_returns(self) -> None:
        self._log.warning("consumer.paused", reason="database_unavailable")
        queue = self._queue
        if queue is None:
            return
        await self._cancel_consumer_tag(queue)
        while not self._stopping:
            if await asyncio.to_thread(self._probe_database) and await self._resume(queue):
                return
            await self._wait_for_next_probe()

    async def _cancel_consumer_tag(self, queue: AbstractQueue) -> None:
        """
        Stops new deliveries; messages already running finish and requeue themselves. The tag
        is forgotten first: aio-pika's RobustQueue.cancel drops it before the RPC, so a failed
        cancel cannot be retried and must not leave a stale tag behind. A connection error is
        logged and the pause carries on - the probe loop below is the retry.
        """
        tag, self._consumer_tag = self._consumer_tag, None
        if tag is None:
            return
        try:
            await queue.cancel(tag)
        except CONNECTION_EXCEPTIONS:
            self._log.error("consumer.pause_failed", stage="cancel", queue=self._queue_name)

    async def _resume(self, queue: AbstractQueue) -> bool:
        """
        Consumes again. True when the pause is over (resumed, or stop() arrived meanwhile);
        False when a connection error means the caller must wait one interval and try again,
        because a failed consume() is never stored by aio-pika and nothing else would restart it.
        """
        try:
            tag = await queue.consume(self._on_message)
            if self._stopping:
                # stop() landed while consume() was in flight: do not leave a live consumer.
                await queue.cancel(tag)
                return True
        except CONNECTION_EXCEPTIONS:
            self._log.error("consumer.pause_failed", stage="resume", queue=self._queue_name)
            return False
        self._consumer_tag = tag
        self._log.info("consumer.resumed")
        return True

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
