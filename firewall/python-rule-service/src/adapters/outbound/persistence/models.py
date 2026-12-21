from datetime import datetime
from uuid import UUID as PythonUUID

from sqlalchemy import TIMESTAMP, Boolean, Column, ForeignKey, Integer, Table, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import ENUM, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

# Maps tables that already exist - this file never creates the schema. Alembic owns it
# (python-rule-service/migrations/); node-service/src/adapters/database/schema.ts only
# describes the same tables for drizzle's query builder.


class Base(DeclarativeBase):
    pass


# Bare Core Table, not an ORM entity: rules.user_id's ForeignKey("users.id") below needs
# "users" registered in this Base's MetaData to resolve when SQLAlchemy computes table
# insert order, even though this service never reads or writes users itself - that
# stays node-service's job. A full User ORM class would misrepresent that boundary, so
# this declares only the one column the FK needs.
users_table = Table("users", Base.metadata, Column("id", Integer, primary_key=True))

# create_type=False: the Postgres enum types already exist (created by the alembic
# 0001_baseline revision) - SQLAlchemy must not try to create them again.
rules_type_enum = ENUM("ip", "domain", "port", name="rules_type", create_type=False)
rules_mode_enum = ENUM("blacklist", "whitelist", name="rules_mode", create_type=False)
# Created by alembic 0003_rule_direction (same create_type=False reason as above).
rules_direction_enum = ENUM("src", "dst", "any", name="rules_direction", create_type=False)


class RuleRow(Base):
    __tablename__ = "rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column("user_id", Integer, ForeignKey("users.id"), nullable=False)
    type: Mapped[str] = mapped_column("type", rules_type_enum, nullable=False)
    mode: Mapped[str] = mapped_column("mode", rules_mode_enum, nullable=False)
    value: Mapped[str] = mapped_column("value", Text, nullable=False)
    # server_default: an insert that omits the column (0002-era code) stores 'any', as the migration does.
    direction: Mapped[str] = mapped_column("direction", rules_direction_enum, nullable=False, server_default="any")
    active: Mapped[bool] = mapped_column("active", Boolean, nullable=False, default=True)
    # server_default, not a Python-side default: the column has no Python-computable
    # value here, only DEFAULT now() on the Postgres side (see the alembic
    # 0001_baseline revision). server_default tells SQLAlchemy to
    # omit the column from INSERT entirely rather than send an explicit NULL, which
    # would otherwise override the DB default and violate the NOT NULL constraint.
    created_at: Mapped[datetime] = mapped_column("created_at", TIMESTAMP, nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column("updated_at", TIMESTAMP, nullable=False, server_default=func.now())
    expires_at: Mapped[datetime | None] = mapped_column("expires_at", TIMESTAMP, nullable=True)

    __table_args__ = (UniqueConstraint("user_id", "type", "value", name="unique_user_id_type_value"),)


class ProcessedOperationRow(Base):
    """The idempotency ledger (alembic 0002_processed_operations): one row per handled operation_id."""

    __tablename__ = "processed_operations"

    operation_id: Mapped[PythonUUID] = mapped_column("operation_id", UUID(as_uuid=True), primary_key=True)
    command_type: Mapped[str] = mapped_column("command_type", Text, nullable=False)
    processed_at: Mapped[datetime] = mapped_column("processed_at", TIMESTAMP(timezone=True), nullable=False, server_default=func.now())
