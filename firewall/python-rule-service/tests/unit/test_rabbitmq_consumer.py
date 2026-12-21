"""
Unit tests for the aio-pika consumer's lifecycle, with no broker.

"No broker" is exercised literally: one test points the consumer at a port nothing listens
on, the other at a socket that accepts and never answers - the two failure shapes a
misconfigured deployment produces. Both guard bugs found by running the real process.
"""

import asyncio
import socket
from contextlib import nullcontext
from typing import Any, cast

import pytest
from sqlalchemy.orm import Session
from structlog.testing import capture_logs

from adapters.inbound.rabbitmq import consumer as consumer_module
from adapters.inbound.rabbitmq.consumer import RabbitMqConsumer
from adapters.inbound.rabbitmq.outcomes import MessageOutcome
from domain.errors import ApplicationError

_SECRET = "consumer_test_secret_pw"


def _consumer(port: int) -> RabbitMqConsumer:
    return RabbitMqConsumer(
        url=f"amqp://test_user:{_SECRET}@127.0.0.1:{port}/test_vhost",
        url_redacted=f"amqp://test_user:****@127.0.0.1:{port}/test_vhost",
        queue_name="test.queue",
        session_factory=lambda: nullcontext(cast(Session, object())),
        use_cases=cast(Any, None),
        expected_routing_key=lambda command_type: command_type.value,
        database_probe=lambda: True,
    )


def _closed_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])  # released on exit: nothing listens here


def test_start_against_an_unreachable_broker_raises_a_credential_free_error() -> None:
    consumer = _consumer(_closed_port())

    with capture_logs() as logs:
        with pytest.raises(ApplicationError) as excinfo:
            asyncio.run(consumer.start())

    assert excinfo.value.code == "BROKER_UNAVAILABLE"
    assert _SECRET not in str(excinfo.value)
    assert _SECRET not in repr(logs)
    assert any(entry["event"] == "consumer.connect_failed" for entry in logs)


def test_shutdown_during_a_hanging_connect_exits_promptly_instead_of_retrying_forever() -> None:
    # Regression: with connect_robust the abandoned attempt's reconnect task was orphaned,
    # retried every 5s, and kept the process alive after "service.stopped".
    async def scenario() -> float:
        async def accept_and_stay_silent(
            reader: asyncio.StreamReader, writer: asyncio.StreamWriter
        ) -> None:
            await asyncio.sleep(60)

        server = await asyncio.start_server(accept_and_stay_silent, "127.0.0.1", 0)
        port = server.sockets[0].getsockname()[1]
        shutdown = asyncio.Event()
        loop = asyncio.get_running_loop()
        loop.call_later(0.5, shutdown.set)

        started = loop.time()
        await asyncio.wait_for(_consumer(port).run(shutdown), timeout=5)
        elapsed = loop.time() - started

        server.close()
        leftover = [t for t in asyncio.all_tasks() if t is not asyncio.current_task()]
        # Only the silent handlers belong to the fake server; no reconnect task survives.
        assert not any("reconnect" in repr(t.get_coro()).lower() for t in leftover)
        return elapsed

    assert asyncio.run(scenario()) < 5


def test_connection_lost_log_carries_only_the_error_type_and_redacted_broker() -> None:
    consumer = _consumer(5672)
    error = ConnectionError(f"amqp://test_user:{_SECRET}@127.0.0.1:5672/test_vhost refused")

    with capture_logs() as logs:
        consumer._on_connection_lost(None, error)

    assert logs[0]["event"] == "consumer.connection_lost"
    assert logs[0]["error_type"] == "ConnectionError"
    assert _SECRET not in repr(logs)


def test_our_own_close_is_not_logged_as_a_lost_connection() -> None:
    consumer = _consumer(5672)
    asyncio.run(consumer.stop())  # safe when never started; marks the consumer stopping

    with capture_logs() as logs:
        consumer._on_connection_lost(None, asyncio.CancelledError())

    assert logs == []


# --- pause / probe / resume (spec 14) ----------------------------------------------------


class _FakeQueue:
    """Records cancel/consume calls; stands in for aio-pika's queue."""

    def __init__(
        self,
        consume_failures: int = 0,
        cancel_failures: int = 0,
        consume_gate: asyncio.Event | None = None,
    ) -> None:
        self.cancelled: list[str] = []
        self.consume_calls = 0
        self.consume_entered = asyncio.Event() if consume_gate is not None else None
        self._consume_failures = consume_failures
        self._cancel_failures = cancel_failures
        self._consume_gate = consume_gate

    async def cancel(self, consumer_tag: str) -> None:
        if self._cancel_failures > 0:
            self._cancel_failures -= 1
            raise ConnectionError("channel closed")
        self.cancelled.append(consumer_tag)

    async def consume(self, callback: Any) -> str:
        self.consume_calls += 1
        if self._consume_failures > 0:
            self._consume_failures -= 1
            raise ConnectionError("channel closed")
        if self._consume_gate is not None and self.consume_entered is not None:
            self.consume_entered.set()
            await self._consume_gate.wait()
        return f"tag-{self.consume_calls + 1}"


class _Probe:
    """Answers from a script (last answer repeats); an Exception entry is raised."""

    def __init__(self, *answers: bool | Exception) -> None:
        self._answers = list(answers)
        self.calls = 0

    def __call__(self) -> bool:
        answer = self._answers[min(self.calls, len(self._answers) - 1)]
        self.calls += 1
        if isinstance(answer, Exception):
            raise answer
        return answer


def _paused_consumer(
    probe: _Probe, interval: float = 0.01, queue: _FakeQueue | None = None
) -> tuple[RabbitMqConsumer, _FakeQueue]:
    consumer = RabbitMqConsumer(
        url="amqp://u:p@127.0.0.1:1/v",
        url_redacted="amqp://u:****@127.0.0.1:1/v",
        queue_name="test.queue",
        session_factory=lambda: nullcontext(cast(Session, object())),
        use_cases=cast(Any, None),
        expected_routing_key=lambda command_type: command_type.value,
        database_probe=probe,
        probe_interval_seconds=interval,
    )
    queue = queue if queue is not None else _FakeQueue()
    consumer._queue = cast(Any, queue)
    consumer._consumer_tag = "tag-1"
    return consumer, queue


def _handler_returning(monkeypatch: pytest.MonkeyPatch, outcome: MessageOutcome) -> None:
    async def fake_handle_message(*_args: Any) -> MessageOutcome:
        return outcome

    monkeypatch.setattr(consumer_module, "handle_message", fake_handle_message)


async def _wait_for_pause_to_finish(consumer: RabbitMqConsumer) -> None:
    assert consumer._pause_task is not None
    await asyncio.wait_for(consumer._pause_task, timeout=2)


def test_a_temporary_failure_cancels_the_consumer_probes_then_consumes_again(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _handler_returning(monkeypatch, MessageOutcome.REQUEUED_TEMPORARY)
    probe = _Probe(False, False, True)
    consumer, queue = _paused_consumer(probe)

    async def scenario() -> None:
        await consumer._on_message(cast(Any, object()))
        await _wait_for_pause_to_finish(consumer)

    with capture_logs() as logs:
        asyncio.run(scenario())

    assert queue.cancelled == ["tag-1"]
    assert probe.calls == 3
    assert queue.consume_calls == 1
    assert consumer._consumer_tag == "tag-2"
    events = [entry["event"] for entry in logs]
    assert events.index("consumer.paused") < events.index("consumer.resumed")


def test_other_outcomes_do_not_pause(monkeypatch: pytest.MonkeyPatch) -> None:
    probe = _Probe(True)
    consumer, queue = _paused_consumer(probe)

    async def scenario() -> None:
        for outcome in (MessageOutcome.APPLIED, MessageOutcome.REJECTED, MessageOutcome.REQUEUED_UNEXPECTED):
            _handler_returning(monkeypatch, outcome)
            await consumer._on_message(cast(Any, object()))

    asyncio.run(scenario())

    assert consumer._pause_task is None
    assert (queue.cancelled, probe.calls) == ([], 0)


def test_two_concurrent_temporary_failures_produce_one_pause(monkeypatch: pytest.MonkeyPatch) -> None:
    _handler_returning(monkeypatch, MessageOutcome.REQUEUED_TEMPORARY)
    probe = _Probe(False, True)
    consumer, queue = _paused_consumer(probe)

    async def scenario() -> None:
        await asyncio.gather(
            consumer._on_message(cast(Any, object())), consumer._on_message(cast(Any, object()))
        )
        await _wait_for_pause_to_finish(consumer)

    with capture_logs() as logs:
        asyncio.run(scenario())

    assert [entry["event"] for entry in logs].count("consumer.paused") == 1
    assert queue.cancelled == ["tag-1"]
    assert queue.consume_calls == 1
    assert probe.calls == 2


def test_stop_during_a_pause_returns_promptly_and_does_not_consume_again(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _handler_returning(monkeypatch, MessageOutcome.REQUEUED_TEMPORARY)
    probe = _Probe(False)
    # A 30 s interval: if stop() did not wake the wait, the timeout below would fire first.
    consumer, queue = _paused_consumer(probe, interval=30.0)

    async def scenario() -> float:
        # Its own task, as aio-pika runs callbacks: _on_message registers the current task
        # as in flight, and stop() would otherwise wait for the test itself to finish.
        await asyncio.create_task(consumer._on_message(cast(Any, object())))
        await asyncio.sleep(0.05)  # let the pause enter its wait
        loop = asyncio.get_running_loop()
        started = loop.time()
        await asyncio.wait_for(consumer.stop(), timeout=2)
        return loop.time() - started

    assert asyncio.run(scenario()) < 2
    assert queue.consume_calls == 0
    assert consumer._pause_task is not None and consumer._pause_task.done()


def test_a_probe_that_raises_counts_as_unhealthy(monkeypatch: pytest.MonkeyPatch) -> None:
    _handler_returning(monkeypatch, MessageOutcome.REQUEUED_TEMPORARY)
    probe = _Probe(RuntimeError("probe bug"), True)
    consumer, queue = _paused_consumer(probe)

    async def scenario() -> None:
        await consumer._on_message(cast(Any, object()))
        await _wait_for_pause_to_finish(consumer)

    with capture_logs() as logs:
        asyncio.run(scenario())

    assert probe.calls == 2
    assert queue.consume_calls == 1
    failed = [entry for entry in logs if entry["event"] == "consumer.probe_failed"]
    assert [entry["error_type"] for entry in failed] == ["RuntimeError"]


def test_stop_landing_while_consume_is_in_flight_cancels_the_new_tag_and_does_not_resume(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _handler_returning(monkeypatch, MessageOutcome.REQUEUED_TEMPORARY)
    gate = asyncio.Event()
    consumer, queue = _paused_consumer(_Probe(True), queue=_FakeQueue(consume_gate=gate))

    async def scenario() -> None:
        await asyncio.create_task(consumer._on_message(cast(Any, object())))
        assert queue.consume_entered is not None
        await asyncio.wait_for(queue.consume_entered.wait(), timeout=2)  # consume() is now waiting
        stopping = asyncio.create_task(consumer.stop())
        await asyncio.sleep(0.05)  # stop() has set _stopping and is waiting on the pause
        gate.set()  # consume() finishes after stop() was requested
        await asyncio.wait_for(stopping, timeout=2)

    with capture_logs() as logs:
        asyncio.run(scenario())

    assert queue.cancelled == ["tag-1", "tag-2"]  # the original tag, then the one consume() returned
    assert consumer._consumer_tag is None
    assert "consumer.resumed" not in [entry["event"] for entry in logs]


def test_a_connection_error_while_consuming_again_keeps_waiting_and_resumes_on_the_next_probe(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _handler_returning(monkeypatch, MessageOutcome.REQUEUED_TEMPORARY)
    probe = _Probe(True)
    consumer, queue = _paused_consumer(probe, queue=_FakeQueue(consume_failures=1))

    async def scenario() -> None:
        await consumer._on_message(cast(Any, object()))
        await _wait_for_pause_to_finish(consumer)

    with capture_logs() as logs:
        asyncio.run(scenario())

    events = [entry["event"] for entry in logs]
    assert events.count("consumer.pause_failed") == 1
    assert events.index("consumer.pause_failed") < events.index("consumer.resumed")
    assert queue.consume_calls == 2
    assert probe.calls == 2
    assert consumer._consumer_tag == "tag-3"


def test_a_connection_error_while_cancelling_does_not_end_the_pause(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _handler_returning(monkeypatch, MessageOutcome.REQUEUED_TEMPORARY)
    consumer, queue = _paused_consumer(_Probe(True), queue=_FakeQueue(cancel_failures=1))

    async def scenario() -> None:
        await consumer._on_message(cast(Any, object()))
        await _wait_for_pause_to_finish(consumer)

    with capture_logs() as logs:
        asyncio.run(scenario())

    events = [entry["event"] for entry in logs]
    assert events.count("consumer.pause_failed") == 1
    assert "consumer.resumed" in events
    assert queue.consume_calls == 1
    assert consumer._consumer_tag == "tag-2"


def test_stop_during_a_pause_that_keeps_failing_still_returns_promptly(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _handler_returning(monkeypatch, MessageOutcome.REQUEUED_TEMPORARY)
    consumer, queue = _paused_consumer(
        _Probe(True), interval=30.0, queue=_FakeQueue(consume_failures=10**6)
    )

    async def scenario() -> float:
        await asyncio.create_task(consumer._on_message(cast(Any, object())))
        await asyncio.sleep(0.05)  # the first consume() has failed; the pause waits its interval
        loop = asyncio.get_running_loop()
        started = loop.time()
        await asyncio.wait_for(consumer.stop(), timeout=2)
        return loop.time() - started

    assert asyncio.run(scenario()) < 2
    assert queue.consume_calls == 1
    assert consumer._pause_task is not None and consumer._pause_task.done()
