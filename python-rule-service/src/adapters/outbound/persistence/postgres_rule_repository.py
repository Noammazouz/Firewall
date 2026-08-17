import psycopg.errors
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from adapters.outbound.persistence.models import RuleRow
from domain.entities import FirewallRule
from domain.enums import RuleMode, RuleType
from domain.errors import ApplicationError


class PostgresRuleRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def find_duplicate(self, rule_type: RuleType, value: str, user_id: int) -> FirewallRule | None:
        stmt = select(RuleRow).where(
            RuleRow.type == rule_type.value,
            RuleRow.value == str(value),
            RuleRow.user_id == user_id,
        )
        row = self._session.execute(stmt).scalar_one_or_none()
        return self._to_domain(row) if row is not None else None

    def save_many(self, rules: list[FirewallRule]) -> list[FirewallRule]:
        if not rules:
            return []

        rows = [
            RuleRow(
                user_id=rule.user_id,
                type=rule.type.value,
                mode=rule.mode.value,
                value=str(rule.value),
                active=rule.active,
                expires_at=rule.expires_at,
            )
            for rule in rules
        ]

        try:
            self._session.add_all(rows)
            self._session.commit()
        except IntegrityError as error:
            self._session.rollback()
            raise self._translate_error(error) from error

        for row in rows:
            self._session.refresh(row)
        return [self._to_domain(row) for row in rows]

    def _translate_error(self, error: IntegrityError) -> ApplicationError:
        cause = error.orig
        if isinstance(cause, psycopg.errors.ForeignKeyViolation):
            return ApplicationError(code="USER_NOT_FOUND", message="User not found.")
        if isinstance(cause, psycopg.errors.UniqueViolation):
            return ApplicationError(
                code="DUPLICATE_RULE",
                message="A rule with this type and value already exists for this user.",
            )
        return ApplicationError(code="DATABASE_ERROR", message="An unexpected database error occurred.")

    def _to_domain(self, row: RuleRow) -> FirewallRule:
        rule_type = RuleType(row.type)
        return FirewallRule(
            id=row.id,
            user_id=row.user_id,
            type=rule_type,
            mode=RuleMode(row.mode),
            value=int(row.value) if rule_type == RuleType.PORT else row.value,
            active=row.active,
            expires_at=row.expires_at,
        )
