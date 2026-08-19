"""
Container entry point: validate configuration, prove the database is reachable, then idle.

Phase 7 replaces the idle with a RabbitMQ consumer loop. Until that consumer exists this
process deliberately does nothing but hold the container open, and that is still worth
running: a container that reaches "service.ready" has proven its settings validated, its
logging configured, and that Postgres is actually reachable *from inside the compose
network* - which is precisely what a misconfigured deployment gets wrong, and what a
container with no entry point can never tell you.

Run with:  python -m main
"""

import signal
import threading
import time
from types import FrameType

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from domain.errors import ApplicationError
from main.app import bootstrap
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
        code="DATABASE_UNREACHABLE",
        message=f"Database was not reachable after {max_attempts} attempts.",
    ) from last_error


def _install_shutdown_handler(shutdown: threading.Event) -> None:
    """
    Makes SIGTERM and SIGINT set the shutdown event instead of killing the process.

    Docker sends SIGTERM on `stop` and waits before SIGKILL; handling it is what turns a
    10-second forced kill into an immediate clean exit.
    """

    def _handle(signum: int, frame: FrameType | None) -> None:
        shutdown.set()

    signal.signal(signal.SIGTERM, _handle)
    signal.signal(signal.SIGINT, _handle)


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

    shutdown = threading.Event()
    _install_shutdown_handler(shutdown)
    logger.info("service.ready", note="idle until the Phase 7 queue consumer is added")

    shutdown.wait()
    logger.info("service.stopped")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
