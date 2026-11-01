"""processed_operations: the idempotency ledger (plan ruling 5)

Revision ID: 0002_processed_operations
Revises: 0001_baseline
"""
from alembic import op

revision = "0002_processed_operations"
down_revision = "0001_baseline"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""CREATE TABLE processed_operations (
  operation_id uuid PRIMARY KEY,
  command_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
)""")


def downgrade() -> None:
    op.execute("DROP TABLE processed_operations")
