from dataclasses import dataclass

from sqlalchemy.orm import Session, sessionmaker

from adapters.outbound.persistence.postgres_rule_repository import PostgresRuleRepository
from application.use_cases.add_ip_rules_use_case import AddIpRulesUseCase
from main.db import build_engine, build_session_factory
from main.logger import configure_logging
from main.settings import Settings, load_settings


@dataclass(frozen=True)
class App:
    """
    The composition root's output: validated settings plus a session factory.

    Sessions are deliberately not built here - their lifetime belongs to the caller
    (one per unit of work, e.g. a script run or a request), not to app startup.
    """

    settings: Settings
    session_factory: sessionmaker[Session]

    def add_ip_rules_use_case(self, session: Session) -> AddIpRulesUseCase:
        return AddIpRulesUseCase(PostgresRuleRepository(session))


def bootstrap() -> App:
    """
    Startup, in order: load and validate settings, configure logging, wire the database.

    This is the only place a Session, a repository and a use case meet - domain and
    application code never construct their own infrastructure.
    """
    settings = load_settings()
    configure_logging(settings)
    engine = build_engine(settings)
    session_factory = build_session_factory(engine)
    return App(settings=settings, session_factory=session_factory)
