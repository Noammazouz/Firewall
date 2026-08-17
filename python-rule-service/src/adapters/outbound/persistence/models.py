from sqlalchemy import TIMESTAMP, Boolean, Column, ForeignKey, Integer, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import ENUM
from sqlalchemy.orm import declarative_base

# Maps the *existing* "rules" table (see node-service/src/adapters/database/schema.ts) -
# this file does not create or redesign the schema, per Task 4.
Base = declarative_base()

# create_type=False: the Postgres enum types already exist (created by the Node
# service's Drizzle migrations) - SQLAlchemy must not try to create them again.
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
    created_at = Column("created_at", TIMESTAMP, nullable=False)
    updated_at = Column("updated_at", TIMESTAMP, nullable=False)
    expires_at = Column("expires_at", TIMESTAMP, nullable=True)

    __table_args__ = (UniqueConstraint("user_id", "type", "value", name="unique_user_id_type_value"),)
