import logging

import structlog

from main.settings import settings

# No singleton class needed (unlike the Node service's Logger.ts) - structlog.configure()
# sets one shared pipeline for the whole process; any structlog.get_logger() call anywhere
# automatically uses it. `logger` below is the "one logger" this module exposes.
#
# Callers are responsible for never passing secrets (passwords, DB credentials, tokens) as
# log fields - the pipeline itself can't distinguish a secret string from any other value.
# Same discipline as node-service's QueryLogger.ts, which logs query text and parameter
# *count* only, never the parameter values themselves.
_shared_processors = [
    structlog.contextvars.merge_contextvars,
    structlog.processors.add_log_level,
    structlog.processors.TimeStamper(fmt="iso"),
    structlog.processors.StackInfoRenderer(),
    structlog.processors.format_exc_info,
]

_renderer = (
    structlog.dev.ConsoleRenderer() if settings.ENV == "dev" else structlog.processors.JSONRenderer()
)

structlog.configure(
    processors=[*_shared_processors, _renderer],
    wrapper_class=structlog.make_filtering_bound_logger(getattr(logging, settings.LOG_LEVEL)),
    logger_factory=structlog.PrintLoggerFactory(),  # writes to stdout, never a file
    cache_logger_on_first_use=True,
)

logger = structlog.get_logger()
