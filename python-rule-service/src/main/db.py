from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from main.logger import get_logger
from main.settings import Settings


# Seconds to wait for a TCP connection before giving up. Without it psycopg inherits the
# operating system's default, which on a host that silently drops packets rather than
# refusing them means waiting minutes - observed as the integration suite *hanging* with
# no output rather than failing, which is far harder to diagnose than an error. A failure
# that takes 5 seconds and says why beats one that takes 10 minutes and says nothing.
_CONNECT_TIMEOUT_SECONDS = 5


def build_engine(settings: Settings) -> Engine:
    logger = get_logger(__name__)
    logger.info("database.connect", uri=settings.DATABASE_URI_REDACTED)
    return create_engine(
        settings.DATABASE_URI,
        # libpq's own parameter, passed through by psycopg - not a SQLAlchemy setting.
        connect_args={"connect_timeout": _CONNECT_TIMEOUT_SECONDS},
        # Verifies a pooled connection is still alive before handing it out, instead of
        # surfacing a stale one as a mid-transaction failure. Matters once the Phase 7
        # consumer holds connections across idle periods.
        pool_pre_ping=True,
    )


def build_session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine)
