"""
Alembic environment. Hand-written migrations only (plan ruling 3): target_metadata is None,
so `alembic revision --autogenerate` has nothing to diff against and cannot be used.

The database URL comes from main.settings, never from alembic.ini, and is never printed
or logged here - it carries the password.
"""

from alembic import context
from sqlalchemy import create_engine

from main.settings import load_settings

config = context.config
target_metadata = None


def run_migrations_online() -> None:
    engine = create_engine(load_settings().DATABASE_URI)
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()
    engine.dispose()


if context.is_offline_mode():
    raise RuntimeError("Offline mode is not supported; run migrations against a live database.")
run_migrations_online()
