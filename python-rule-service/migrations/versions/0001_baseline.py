"""baseline: the schema drizzle built, statement for statement

Revision ID: 0001_baseline
Revises:
"""
from alembic import op

revision = "0001_baseline"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""CREATE TYPE "public"."rules_mode" AS ENUM('blacklist', 'whitelist')""")
    op.execute("""CREATE TYPE "public"."rules_type" AS ENUM('ip', 'domain', 'port')""")
    op.execute("""CREATE TYPE "public"."usersRoles" AS ENUM('admin', 'user')""")
    op.execute("""CREATE TABLE "rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"type" "rules_type" NOT NULL,
	"mode" "rules_mode" NOT NULL,
	"value" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp
)""")
    op.execute("""CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"password" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"usersRoles" "usersRoles" DEFAULT 'user' NOT NULL
)""")
    op.execute("""ALTER TABLE "rules" ADD CONSTRAINT "rules_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action""")
    op.execute("""CREATE UNIQUE INDEX "unique_user_id_type_value" ON "rules" USING btree ("user_id","type","value")""")


def downgrade() -> None:
    op.execute("""DROP INDEX "unique_user_id_type_value" """)
    op.execute("""ALTER TABLE "rules" DROP CONSTRAINT "rules_user_id_users_id_fk" """)
    op.execute("""DROP TABLE "users" """)
    op.execute("""DROP TABLE "rules" """)
    op.execute("""DROP TYPE "public"."usersRoles" """)
    op.execute("""DROP TYPE "public"."rules_type" """)
    op.execute("""DROP TYPE "public"."rules_mode" """)
