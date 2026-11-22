"""
Spec 17 dev tool: publish a file's bytes, unchanged, through the real exchange and binding.

Run from python-rule-service/:
    PYTHONPATH=src python scripts/publish_raw.py <file> [--command-type create_rules|delete_rules|set_rule_status]

Publishes to RABBITMQ_EXCHANGE with the routing key of --command-type (default create_rules), persistent (delivery_mode=2), with
publisher confirms. Used to publish a malformed body and to re-publish an exact duplicate.
Prints only the byte count and the redacted broker URL.

Exit codes: 0 = published and confirmed, 2 = file unreadable, 3 = broker unreachable or the
publish was not confirmed.
"""

import argparse
import asyncio
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

import aio_pika

from domain.enums import CommandType
from main.logger import configure_logging, get_logger
from main.settings import load_settings


def _silence_client_loggers() -> None:
    # aio-pika and aiormq log the connection URL, which must not reach a log.
    for name in ("aio_pika", "aiormq"):
        logging.getLogger(name).setLevel(logging.CRITICAL + 1)


async def _run(path: Path, command_type: CommandType) -> int:
    settings = load_settings()
    configure_logging(settings)
    log = get_logger(__name__)
    _silence_client_loggers()

    try:
        body = path.read_bytes()
    except OSError as error:
        log.error("publish_raw.unreadable_file", error_type=type(error).__name__)
        return 2

    try:
        # The one use of the raw URL: the connect call. Everything logged is redacted.
        connection = await aio_pika.connect(settings.CLOUDAMQP_URL.get_secret_value())
    except (aio_pika.exceptions.AMQPError, OSError) as error:
        log.error("publish_raw.unreachable", broker=settings.CLOUDAMQP_URL_REDACTED, error_type=type(error).__name__)
        return 3
    try:
        channel = await connection.channel(publisher_confirms=True)
        exchange = await channel.get_exchange(settings.RABBITMQ_EXCHANGE, ensure=True)  # passive declare
        await exchange.publish(
            aio_pika.Message(body=body, delivery_mode=aio_pika.DeliveryMode.PERSISTENT),
            routing_key=settings.routing_key_for(command_type),
        )
        log.info("publish_raw.published", bytes=len(body), broker=settings.CLOUDAMQP_URL_REDACTED)
        return 0
    except aio_pika.exceptions.AMQPError as error:
        log.error("publish_raw.not_confirmed", broker=settings.CLOUDAMQP_URL_REDACTED, error_type=type(error).__name__)
        return 3
    finally:
        await connection.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="Publish a file's bytes unchanged to the rules exchange.")
    parser.add_argument("file", type=Path)
    parser.add_argument(
        "--command-type",
        type=CommandType,
        choices=list(CommandType),
        default=CommandType.CREATE_RULES,
        help="selects the routing key; the body is published as-is",
    )
    try:
        args = parser.parse_args()
    except SystemExit as error:
        # argparse exits 2 on bad usage and 0 on --help; both match this script's documented codes.
        return error.code if isinstance(error.code, int) else 2
    return asyncio.run(_run(args.file, args.command_type))


if __name__ == "__main__":
    raise SystemExit(main())
