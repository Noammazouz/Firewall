"""
Container entry point: validate configuration, prove the database is reachable, then
consume commands from RabbitMQ until told to stop.

Proving Postgres is reachable *before* consuming is still the right order: a message
pulled off the queue with nowhere to write it would only be nacked, and a container that
reaches "service.ready" has proven its settings validated, its logging configured, and
that Postgres is reachable *from inside the compose network* - which is precisely what a
misconfigured deployment gets wrong.

Run with:  python -m main
"""

import asyncio
import signal
import time
from collections.abc import Callable
from pathlib import Path
from types import FrameType

from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from adapters.inbound.rabbitmq.consumer import RabbitMqConsumer
from domain.errors import ApplicationError, ErrorCode
from main.app import App, bootstrap
from main.db import build_database_probe
from main.logger import get_logger

# Bounded, not infinite. docker-compose.dev.yml's `db` has no healthcheck, so its
# `depends_on` cannot gate on readiness and this process can start before Postgres
# accepts connections - retrying covers that race. Giving up after ~30s means a
# genuinely misconfigured container exits loudly instead of idling forever while
# looking healthy, which is the failure mode that wastes the most time.
_CONNECT_MAX_ATTEMPTS = 10
_CONNECT_RETRY_SECONDS = 3.0


def wait_for_database(
    session_factory: sessionmaker[Session],
    max_attempts: int = _CONNECT_MAX_ATTEMPTS,
    retry_seconds: float = _CONNECT_RETRY_SECONDS,
) -> None:
    """
    Blocks until a trivial query succeeds, or raises after max_attempts.

    SQLAlchemy connects lazily, so building the engine proves nothing - only issuing a
    statement does. SELECT 1 is the cheapest statement that still exercises the whole
    path: DNS for the `db` service name, TCP, authentication and database selection.
    """
    logger = get_logger(__name__)
    last_error: Exception | None = None

    for attempt in range(1, max_attempts + 1):
        try:
            with session_factory() as session:
                session.execute(text("SELECT 1"))
            return
        except SQLAlchemyError as error:
            last_error = error
            logger.warning("database.not_ready", attempt=attempt, max_attempts=max_attempts)
            if attempt < max_attempts:
                time.sleep(retry_seconds)

    # The driver's own text is deliberately not forwarded - it can carry host and
    # credential fragments, and FIREWALL_RULES forbids internal detail in a message a
    # log consumer outside the service would see. The cause is logged above as a count.
    raise ApplicationError(
        code=ErrorCode.DATABASE_UNREACHABLE,
        message=f"Database was not reachable after {max_attempts} attempts.",
    ) from last_error


# src/main/__main__.py -> parents[2] is python-rule-service/ on the host and /app in the
# container, and the Dockerfile copies alembic.ini and migrations/ to that same place.
_PROJECT_ROOT = Path(__file__).resolve().parents[2]


def expected_schema_head() -> str:
    """The newest alembic revision shipped with this code - what the database must be at."""
    config = Config(str(_PROJECT_ROOT / "alembic.ini"))
    # Absolute, so the lookup does not depend on the process's working directory.
    config.set_main_option("script_location", str(_PROJECT_ROOT / "migrations"))
    head = ScriptDirectory.from_config(config).get_current_head()
    if head is None:
        raise ApplicationError(code=ErrorCode.DATABASE_SCHEMA_OUTDATED, message="No alembic revisions are shipped.")
    return head


def check_schema_is_current(session_factory: sessionmaker[Session], expected_head: str | None = None) -> None:
    """
    Refuses to start against a database that alembic has not brought to the shipped head
    (plan ruling 4). A consumer on an outdated schema would fail every write and, with
    permanent rejections, reject every message it pulled - a fast, silent data loss.

    A missing alembic_version table and a different version are the same failure to the
    operator, so both raise DATABASE_SCHEMA_OUTDATED. The message names the head and the
    fix, never the URL or the driver's text.
    """
    head = expected_head if expected_head is not None else expected_schema_head()
    try:
        with session_factory() as session:
            versions = list(session.execute(text("SELECT version_num FROM alembic_version")).scalars())
    except SQLAlchemyError:
        versions = []

    if versions != [head]:
        raise ApplicationError(
            code=ErrorCode.DATABASE_SCHEMA_OUTDATED,
            message=f"Database schema is not at revision {head}. Run `alembic upgrade head` and restart.",
        )


def _install_shutdown_handler(request_shutdown: Callable[[], object]) -> None:
    """
    Makes SIGTERM and SIGINT call `request_shutdown` instead of killing the process.

    Docker sends SIGTERM on `stop` and waits before SIGKILL; handling it is what turns a
    10-second forced kill into an immediate clean exit.

    signal.signal, deliberately NOT loop.add_signal_handler: the latter raises
    NotImplementedError on Windows, which is the development host. signal.signal works on
    both. The price is that the handler runs outside the event loop's control, so the
    caller's `request_shutdown` must hand over to the loop thread-safely.
    """

    def _handle(signum: int, frame: FrameType | None) -> None:
        request_shutdown()

    signal.signal(signal.SIGTERM, _handle)
    signal.signal(signal.SIGINT, _handle)


async def _serve(app: App) -> int:
    """Runs the consumer until a shutdown signal arrives. Returns the process exit code."""
    logger = get_logger(__name__)
    loop = asyncio.get_running_loop()
    shutdown = asyncio.Event()
    # asyncio.Event is not thread-safe, and a signal handler is not guaranteed to run on
    # the loop's schedule - call_soon_threadsafe is what schedules .set() onto the loop
    # and also wakes it, which matters on Windows where the loop would otherwise sleep
    # until the next I/O. Calling shutdown.set() directly from the handler is the bug.
    _install_shutdown_handler(lambda: loop.call_soon_threadsafe(shutdown.set))

    settings = app.settings
    consumer = RabbitMqConsumer(
        # The one use of the raw URL: the connection call. Everything logged is redacted.
        url=settings.CLOUDAMQP_URL.get_secret_value(),
        url_redacted=settings.CLOUDAMQP_URL_REDACTED,
        queue_name=settings.RABBITMQ_QUEUE,
        session_factory=app.session_factory,
        use_cases=app.command_use_cases(),
        expected_routing_key=settings.routing_key_for,
        database_probe=build_database_probe(app.session_factory),
    )

    logger.info("service.ready", queue=settings.RABBITMQ_QUEUE)
    try:
        await consumer.run(shutdown)
    except ApplicationError as error:
        logger.error("service.consumer_failed", code=error.code, message=error.message)
        return 1

    logger.info("service.stopped")
    return 0


def main() -> int:
    app = bootstrap()
    logger = get_logger(__name__)
    logger.info(
        "service.starting",
        env=app.settings.ENV,
        # Redacted, never settings.DATABASE_URI - that one carries the password.
        database=app.settings.DATABASE_URI_REDACTED,
    )

    try:
        wait_for_database(app.session_factory)
    except ApplicationError as error:
        logger.error("service.database_unreachable", code=error.code, message=error.message)
        return 1

    try:
        check_schema_is_current(app.session_factory)
    except ApplicationError as error:
        logger.error("service.schema_outdated", code=error.code, message=error.message)
        return 1
    logger.info("service.schema_current")

    return asyncio.run(_serve(app))


if __name__ == "__main__":
    raise SystemExit(main())
