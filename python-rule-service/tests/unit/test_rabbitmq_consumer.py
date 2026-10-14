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

from adapters.inbound.rabbitmq.consumer import RabbitMqConsumer
from domain.errors import ApplicationError

_SECRET = "consumer_test_secret_pw"


def _consumer(port: int) -> RabbitMqConsumer:
    return RabbitMqConsumer(
        url=f"amqp://test_user:{_SECRET}@127.0.0.1:{port}/test_vhost",
        url_redacted=f"amqp://test_user:****@127.0.0.1:{port}/test_vhost",
        queue_name="test.queue",
        session_factory=lambda: nullcontext(cast(Session, object())),
        use_case_factory=lambda session: cast(Any, None),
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
