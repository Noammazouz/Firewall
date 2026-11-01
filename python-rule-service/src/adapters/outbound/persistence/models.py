from sqlalchemy import TIMESTAMP, Boolean, Column, ForeignKey, Integer, Table, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import ENUM, UUID
from sqlalchemy.orm import declarative_base

# Maps tables that already exist - this file never creates the schema. Alembic owns it
# (python-rule-service/migrations/); node-service/src/adapters/database/schema.ts only
# describes the same tables for drizzle's query builder.
Base = declarative_base()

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


class RuleRow(Base):
    __tablename__ = "rules"

    id = Column(Integer, primary_key=True)
    user_id = Column("user_id", Integer, ForeignKey("users.id"), nullable=False)
    type = Column("type", rules_type_enum, nullable=False)
    mode = Column("mode", rules_mode_enum, nullable=False)
    value = Column("value", Text, nullable=False)
    active = Column("active", Boolean, nullable=False, default=True)
    # server_default, not a Python-side default: the column has no Python-computable
    # value here, only DEFAULT now() on the Postgres side (see the alembic
    # 0001_baseline revision). server_default tells SQLAlchemy to
    # omit the column from INSERT entirely rather than send an explicit NULL, which
    # would otherwise override the DB default and violate the NOT NULL constraint.
    created_at = Column("created_at", TIMESTAMP, nullable=False, server_default=func.now())
    updated_at = Column("updated_at", TIMESTAMP, nullable=False, server_default=func.now())
    expires_at = Column("expires_at", TIMESTAMP, nullable=True)

    __table_args__ = (UniqueConstraint("user_id", "type", "value", name="unique_user_id_type_value"),)


class ProcessedOperationRow(Base):
    """The idempotency ledger (alembic 0002_processed_operations): one row per handled operation_id."""

    __tablename__ = "processed_operations"

    operation_id = Column("operation_id", UUID(as_uuid=True), primary_key=True)
    command_type = Column("command_type", Text, nullable=False)
    processed_at = Column("processed_at", TIMESTAMP(timezone=True), nullable=False, server_default=func.now())
