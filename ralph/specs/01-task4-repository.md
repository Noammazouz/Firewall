# Spec 01 — Project 6 Task 4: finish the PostgreSQL repository

**Completion promise:** emit literally `<promise>TASK4-COMPLETE</promise>` — the tags are required,
a bare phrase does not terminate the loop. · **Max iterations:** 25

## What the brief asks

> Define a repository port in the application layer and implement it with SQLAlchemy in the
> persistence adapter. Map the existing rules table and support inserting one firewall rule through
> the application layer. The application use case should not know which ORM or database driver is
> being used.
>
> **Implement the corresponding Python use case and repository behavior, then insert one rule
> through the Python application use case, verify it in PostgreSQL, and clean up the test data
> afterwards.**

The port, the adapter and the use case already exist. **The second paragraph does not.** Nothing in
this service can construct a `Session`, so the code has never run. That is what this spec closes.

## Problem 1 — no engine, no session factory, no entry point

There is no `create_engine`, no `sessionmaker`, no `db.py` and no entry point anywhere in
`python-rule-service/`. `PostgresRuleRepository.__init__` takes a `Session` that nothing can build.

This belongs in `main/`, which the brief defines as *"configuration, dependency wiring, and
startup"*. **Not** in `domain/` or `application/` — those must not import SQLAlchemy at all.

## Problem 2 — settings load at import time and kill the process

`src/main/settings.py:133` is `settings = load_settings()` at module scope, and `load_settings()`
calls `sys.exit(1)` on invalid config. So merely importing the module can kill the interpreter.

Move that call into the new entry point. **This has a cascade you must handle:**
`src/main/logger.py:5` does `from main.settings import settings` and then calls
`structlog.configure(...)` at import time using it. When the module-level `settings` disappears,
`logger.py` must expose a function that takes the validated settings instead.

Do not paper over this by leaving a module-level fallback. The point is that configuration is loaded
once, during startup, by code that owns startup.

## Work

1. **`src/main/settings.py`** — delete the module-level `settings = load_settings()`. Keep
   `load_settings()` exactly as it is otherwise, including the `sys.exit(1)` and the stderr report.
2. **`src/main/logger.py`** — replace the import-time `structlog.configure(...)` with a function
   taking the validated `Settings`, plus a way for callers to get a logger. Keep the existing
   dev/production renderer split and the `LOG_LEVEL` filtering. Keep the comments explaining why
   there is no singleton class.
3. **`src/main/db.py`** *(new)* — build the SQLAlchemy engine from `settings.DATABASE_URI` and
   expose a session factory. Log `settings.DATABASE_URI_REDACTED` at startup, **never**
   `DATABASE_URI`.
4. **`src/main/app.py`** *(new)* — the composition root. Loads settings, configures logging, builds
   engine → session → `PostgresRuleRepository` → `AddIpRulesUseCase`, and exposes that wiring to
   callers. This is the only place those pieces meet.
5. **`scripts/verify_task4.py`** *(new, under `python-rule-service/`)* — the brief's proof: insert
   one rule through `AddIpRulesUseCase`, read it back from PostgreSQL, print it, then delete it.

## Traps

- **The FK needs a real user.** `models.py:19` is `ForeignKey("users.id")`. Inserting a rule for a
  `user_id` that does not exist raises `ForeignKeyViolation`, which the adapter already translates
  to `ApplicationError(code="USER_NOT_FOUND")`. The script must ensure a user exists.
- **Clean up only what you created.** If the script created the user, remove it; if it reused a
  seeded one, leave it. Never delete rows you did not insert.
- **`created_at`/`updated_at` have no Python-side default** (`models.py:24-25`, `nullable=False`).
  They rely on the DB defaults from the Drizzle migration. If an insert fails on a null timestamp,
  the fix is in the model, not in the script.
- **Never log the password.** `DATABASE_URI` contains it; `DATABASE_URI_REDACTED` does not.

## Acceptance criteria — each is a command, not a judgement

Run from `python-rule-service/`. The dev database must be up:
`docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db` (run from repo root).

1. `python -c "import main.settings"` completes and **prints nothing and exits 0** — importing the
   module no longer loads or validates configuration.
2. `python scripts/verify_task4.py` exits **0** and its output shows: the redacted URI, the inserted
   rule read back from Postgres with a real auto-generated `id` (not 0), and a cleanup confirmation.
3. **The password appears nowhere in that output.** Check explicitly.
4. Immediately after, query the database directly and confirm the row is gone:
   ```bash
   docker compose --env-file .env.dev -f docker-compose.dev.yml exec db \
     psql -U <user> -d firewall_dev -c "select count(*) from rules where value = '<the test ip>';"
   ```
   Expect `0`.
5. `grep -rE "sqlalchemy|psycopg" src/domain/ src/application/` returns **no matches** — the
   architecture boundary still holds.
6. `docs/AI convestion.txt` has an entry for this work.

## Out of scope

No Dockerfile for this service. No changes to the Node service. No RabbitMQ — that is Phase 7. Do
not fix the loose types in `add_ip_rules_use_case.py` or `entities.py`; spec 04 owns those, after
tests exist to protect the change.

## If blocked

After 20 iterations without all six criteria passing, write into `ralph/fix_plan.md` under
"Blocked": which criteria pass, which fail, the exact error, and what you tried. Then stop **without**
emitting the promise.
