"""
Alembic environment. Hand-written migrations only (plan ruling 3): target_metadata is None,
so `alembic revision --autogenerate` has nothing to diff against and cannot be used.

The database URL comes from main.settings, never from alembic.ini, and is never printed
or logged here - it carries the password.
"""

from logging.config import fileConfig

from alembic import context
from main.db import build_engine
from main.settings import load_settings

config = context.config
target_metadata = None

# Apply alembic.ini's [loggers] section, so a run prints alembic's own INFO lines
# ("Running upgrade X -> Y") - the only evidence in `docker compose logs migrate` that a
# migration ran (spec 29, Q6 ruling A). sqlalchemy.engine stays at WARNING there, so no SQL
# or connection URL is logged. disable_existing_loggers=False keeps loggers created by the
# imports above working.
if config.config_file_name is not None:
    fileConfig(config.config_file_name, disable_existing_loggers=False)


def run_migrations_online() -> None:
    engine = build_engine(load_settings())
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()
    engine.dispose()


if context.is_offline_mode():
    raise RuntimeError("Offline mode is not supported; run migrations against a live database.")
run_migrations_online()
