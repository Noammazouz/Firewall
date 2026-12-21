"""rules.direction: which side of a packet an IP rule matches (Stage 11 Task 9, plan ruling 4)

Revision ID: 0003_rule_direction
Revises: 0002_processed_operations

`direction` is `src` | `dst` | `any`. The server default `any` gives every existing row today's
behaviour (the kernel matches an IP against both sides), so Node's read path - which never
inserts - is unaffected. The unique key (user_id, type, value) is untouched (ruling 6): one IP is
one rule with one direction. Domain and port rules always store `any`.
"""
from alembic import op

revision = "0003_rule_direction"
down_revision = "0002_processed_operations"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE TYPE rules_direction AS ENUM ('src', 'dst', 'any')")
    op.execute("ALTER TABLE rules ADD COLUMN direction rules_direction NOT NULL DEFAULT 'any'")


def downgrade() -> None:
    # Column first, then the type: a type still used by a column cannot be dropped.
    op.execute("ALTER TABLE rules DROP COLUMN direction")
    op.execute("DROP TYPE rules_direction")
