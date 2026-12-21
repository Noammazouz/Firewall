import logging

import structlog
from structlog.typing import FilteringBoundLogger, Processor

from main.settings import Settings

# No singleton class needed (unlike the Node service's Logger.ts) - structlog.configure()
# sets one shared pipeline for the whole process; any structlog.get_logger() call anywhere
# automatically uses it. configure_logging() below is called once by the composition root
# (main/app.py), after settings have been validated, instead of at import time - importing
# this module must never have a side effect that depends on unvalidated configuration.
#
# Callers are responsible for never passing secrets (passwords, DB credentials, tokens) as
# log fields - the pipeline itself can't distinguish a secret string from any other value.
# Same discipline as node-service's QueryLogger.ts, which logs query text and parameter
# *count* only, never the parameter values themselves.
_shared_processors: list[Processor] = [
    structlog.contextvars.merge_contextvars,
    structlog.processors.add_log_level,
    structlog.processors.TimeStamper(fmt="iso"),
    structlog.processors.StackInfoRenderer(),
    structlog.processors.format_exc_info,
]


def configure_logging(settings: Settings) -> None:
    renderer = (
        structlog.dev.ConsoleRenderer()
        if settings.ENV == "dev"
        else structlog.processors.JSONRenderer()
    )

    structlog.configure(
        processors=[*_shared_processors, renderer],
        wrapper_class=structlog.make_filtering_bound_logger(getattr(logging, settings.LOG_LEVEL)),
        logger_factory=structlog.PrintLoggerFactory(),  # writes to stdout, never a file
        cache_logger_on_first_use=True,
    )


def get_logger(name: str | None = None) -> FilteringBoundLogger:
    logger: FilteringBoundLogger = structlog.get_logger(name)
    return logger
