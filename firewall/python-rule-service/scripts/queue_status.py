"""
Spec 17 dev tool: print the depth and consumer count of RABBITMQ_QUEUE, read-only.

Run from python-rule-service/:
    PYTHONPATH=src python scripts/queue_status.py

Passive-declares the queue (it never creates or changes one) and prints
`messages=<n> consumers=<n>` from the declare-ok. `messages` counts Ready messages only; an
unacked message held by a consumer is not in it.

Exit codes: 0 = printed, 3 = the broker or the queue was unreachable.
"""

import asyncio
import logging
import sys
from pathlib import Path

# A plain `python scripts/...` run is outside pytest, so src/ is not on sys.path unless
# PYTHONPATH says so. Harmless when it already is.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

import aio_pika

from main.logger import configure_logging, get_logger
from main.settings import load_settings


def _silence_client_loggers() -> None:
    # aio-pika and aiormq log the connection URL, which must not reach a log.
    for name in ("aio_pika", "aiormq"):
        logging.getLogger(name).setLevel(logging.CRITICAL + 1)


async def _run() -> int:
    settings = load_settings()
    configure_logging(settings)
    log = get_logger(__name__)
    _silence_client_loggers()

    try:
        # The one use of the raw URL: the connect call. Everything logged is redacted.
        connection = await aio_pika.connect(settings.CLOUDAMQP_URL.get_secret_value())
    except (aio_pika.exceptions.AMQPError, OSError) as error:
        log.error("queue_status.unreachable", broker=settings.CLOUDAMQP_URL_REDACTED, error_type=type(error).__name__)
        return 3
    try:
        channel = await connection.channel()
        try:
            queue = await channel.get_queue(settings.RABBITMQ_QUEUE, ensure=True)  # passive declare
        except aio_pika.exceptions.AMQPError as error:
            log.error("queue_status.queue_missing", queue=settings.RABBITMQ_QUEUE, error_type=type(error).__name__)
            return 3
        declared = queue.declaration_result
        print(f"messages={declared.message_count} consumers={declared.consumer_count}")
        return 0
    finally:
        await connection.close()


def main() -> int:
    return asyncio.run(_run())


if __name__ == "__main__":
    raise SystemExit(main())
