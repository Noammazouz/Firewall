from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from main.logger import get_logger
from main.settings import Settings


def build_engine(settings: Settings) -> Engine:
    logger = get_logger(__name__)
    logger.info("database.connect", uri=settings.DATABASE_URI_REDACTED)
    return create_engine(settings.DATABASE_URI)


def build_session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine)
