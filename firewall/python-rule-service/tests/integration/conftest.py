from collections.abc import Iterator

import pytest
from sqlalchemy.orm import Session

from adapters.outbound.persistence.postgres_rule_repository import PostgresRuleRepository
from main.app import bootstrap

# Seeded in the dev database (see ralph/fix_plan.md) - reused for the FK, never
# deleted. Tests only ever remove rows they themselves inserted.
SEEDED_USER_ID = 1
# Guaranteed absent from the seeded data: no dev-database user has this id, so
# inserting a rule against it always trips the ForeignKeyViolation path.
NONEXISTENT_USER_ID = 999_999_001


@pytest.fixture
def db_session() -> Iterator[Session]:
    app = bootstrap()
    session_factory = app.session_factory
    with session_factory() as session:
        yield session


@pytest.fixture
def repository(db_session: Session) -> PostgresRuleRepository:
    return PostgresRuleRepository(db_session)


@pytest.fixture
def seeded_user_id() -> int:
    return SEEDED_USER_ID


@pytest.fixture
def nonexistent_user_id() -> int:
    return NONEXISTENT_USER_ID
