import psycopg.errors
from option import Option, Some
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from adapters.outbound.persistence.models import RuleRow
from domain.entities import FirewallRule
from domain.enums import RuleDirection, RuleMode, RuleType
from domain.errors import ApplicationError, ErrorCode
from domain.non_empty_list import NonEmptyList
from domain.value_objects.rule_id import RuleId


class PostgresRuleRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def find_duplicate(self, rule_type: RuleType, value: str, user_id: int) -> Option[FirewallRule]:
        stmt = select(RuleRow).where(
            RuleRow.type == rule_type.value,
            RuleRow.value == str(value),
            RuleRow.user_id == user_id,
        )
        row = self._session.execute(stmt).scalar_one_or_none()
        return Some(self._to_domain(row)) if row is not None else Option.NONE()

    def save_many(self, rules: list[FirewallRule]) -> list[FirewallRule]:
        if not rules:
            return []

        values = [
            {
                "user_id": rule.user_id,
                "type": rule.type.value,
                "mode": rule.mode.value,
                "value": str(rule.value),
                "direction": rule.direction.value,
                "active": rule.active,
                "expires_at": rule.expires_at,
            }
            for rule in rules
        ]

        # No commit and no rollback: the caller's transaction owns both. ON CONFLICT DO
        # NOTHING skips a value that already exists instead of failing the whole batch, so
        # RETURNING yields only the rows this call actually inserted.
        stmt = (
            insert(RuleRow)
            .values(values)
            .on_conflict_do_nothing(index_elements=["user_id", "type", "value"])
            .returning(RuleRow)
        )
        try:
            rows = list(self._session.execute(stmt).scalars())
        except IntegrityError as error:
            raise self._translate_error(error) from error

        return [self._to_domain(row) for row in rows]

    def delete_owned(self, ids: NonEmptyList[RuleId], user_id: int) -> list[int]:
        # One statement; ownership is the WHERE clause, so a foreign id deletes nothing and is
        # indistinguishable from a missing one. No commit and no rollback: the caller owns both.
        stmt = (
            delete(RuleRow)
            .where(RuleRow.id.in_([rule_id.value for rule_id in ids]), RuleRow.user_id == user_id)
            .returning(RuleRow.id)
        )
        return list(self._session.execute(stmt).scalars())

    def set_status_owned(self, ids: NonEmptyList[RuleId], active: bool, user_id: int) -> list[int]:
        # RETURNING lists every matched row, including one already in the requested state.
        stmt = (
            update(RuleRow)
            .where(RuleRow.id.in_([rule_id.value for rule_id in ids]), RuleRow.user_id == user_id)
            .values(active=active)
            .returning(RuleRow.id)
        )
        return list(self._session.execute(stmt).scalars())

    def _translate_error(self, error: IntegrityError) -> ApplicationError:
        cause = error.orig
        if isinstance(cause, psycopg.errors.ForeignKeyViolation):
            return ApplicationError(code=ErrorCode.USER_NOT_FOUND, message="User not found.")
        if isinstance(cause, psycopg.errors.UniqueViolation):
            return ApplicationError(
                code=ErrorCode.DUPLICATE_RULE,
                message="A rule with this type and value already exists for this user.",
            )
        return ApplicationError(code=ErrorCode.DATABASE_ERROR, message="An unexpected database error occurred.")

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
            direction=RuleDirection(row.direction),
        )
