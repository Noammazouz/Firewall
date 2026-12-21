"""
Task 1 demo: receive a valid message, fail before acknowledging it, and let the broker
redeliver it.

Run from python-rule-service/, with the consumer STOPPED (otherwise it competes for the message):
    PYTHONPATH=src python scripts/demo_crash_before_ack.py

Takes one message off the queue without acking it, then closes the channel and connection
with the message still unacked. The broker returns an unacked message to the queue when the
channel that holds it closes - that is the redelivery Task 1 asks to see. Running the script
twice shows `redelivered=False` the first time and `redelivered=True` the second.

Exit codes: 1 = crashed before ack as intended, 2 = the queue was empty.
"""

import asyncio
import logging
import sys
from pathlib import Path

# Same reason as verify_task4.py: a plain `python scripts/...` run is outside pytest, so
# src/ is not on sys.path unless PYTHONPATH says so. Harmless when it already is.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

import aio_pika

from adapters.inbound.rabbitmq.handler import extract_operation_id
from main.logger import configure_logging, get_logger
from main.settings import load_settings


def _silence_client_loggers() -> None:
    # Duplicated from adapters/inbound/rabbitmq/consumer.py (_silence_client_loggers): importing
    # that module would pull in the handler and the database stack for two lines. aio-pika and
    # aiormq log the connection URL, which must not reach a log.
    for name in ("aio_pika", "aiormq"):
        logging.getLogger(name).setLevel(logging.CRITICAL + 1)


async def _run() -> int:
    settings = load_settings()
    configure_logging(settings)
    log = get_logger(__name__)
    _silence_client_loggers()

    # The one use of the raw URL: the connect call. Everything logged is redacted.
    connection = await aio_pika.connect(settings.CLOUDAMQP_URL.get_secret_value())
    try:
        channel = await connection.channel()
        queue = await channel.get_queue(settings.RABBITMQ_QUEUE, ensure=True)  # passive declare
        message = await queue.get(no_ack=False, fail=False)
        if message is None:
            log.info("demo.queue_empty", broker=settings.CLOUDAMQP_URL_REDACTED, queue=settings.RABBITMQ_QUEUE)
            return 2

        operation_id = extract_operation_id(message.body)
        log.info("demo.received", operation_id=operation_id, redelivered=message.redelivered)
        try:
            raise RuntimeError("simulated failure before ack")
        except RuntimeError as error:
            # Neither ack nor nack: the failure happened before the message was settled.
            log.error("demo.crashed_before_ack", operation_id=operation_id, error_type=type(error).__name__)
            return 1
    finally:
        # Closing the channel with the message unacked is what makes the broker requeue it.
        await connection.close()


def main() -> int:
    return asyncio.run(_run())


if __name__ == "__main__":
    raise SystemExit(main())
