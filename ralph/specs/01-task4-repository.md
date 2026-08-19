# Spec 01 — Project 6 Task 4: finish the PostgreSQL repository

**Completion promise:** emit literally `<promise>TASK4-COMPLETE</promise>` — the tags are required,
a bare phrase does not terminate the loop. · **Max iterations:** 25

> ## ✅ Completed 2026-08-19 — do not re-run
>
> Delivered in commit `42f7542`, then independently re-verified on Opus: all original criteria pass,
> including the stripped-environment form of criterion 1 and a grep of the captured output for the
> real password value.
>
> **The criteria below were expanded *after* that review.** Items 2, 6, 8 and 9 are new. They exist
> because the original six were all satisfied honestly and four real problems still got through —
> the criteria were incomplete, not the work. Each new item generalises one of those misses and now
> applies to every later spec:
>
> | Miss | New item |
> |---|---|
> | Criterion 1 passed even though it could not distinguish "validation moved" from "validation deleted" | **2** |
> | Cleanup ran only on the success path | **6** — fixed in `fix: clean up on failure` |
> | Nothing checked the refactor had not orphaned an import | **8** |
> | `Base.metadata` gained a `users` table that would make `create_all()` silently build a crippled one — a trap aimed straight at spec 02 | **9** |
>
> Still open, deliberately deferred, not defects in this spec:
> - `updated_at` has `server_default` but no `onupdate`, so it will not refresh on UPDATE. No UPDATE
>   path exists yet; recorded in `ralph/fix_plan.md` for when one does.
> - `scripts/verify_task4.py` uses `sys.path.insert`, which spec 02's `pyproject.toml`
>   (`pythonpath = src`) makes redundant. Spec 02 owns the reconciliation.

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

> **How to report these.** Reproduce this checklist **filled in** inside your
> `docs/AI convestion.txt` entry, with the **actual command output pasted** under each item. A tick
> on its own is a claim, not evidence — the whole point of these criteria is that they are
> observable. Never tick an item you did not run *this pass*; a result from three iterations ago is
> not a result. If an item cannot be run, say so and leave it unticked rather than reasoning about
> what it would have printed.
>
> Leave the boxes below unticked — this file is the contract and stays clean for re-runs. The ticked
> copy lives in the docs entry.

- [ ] **1.** `python -c "import main.settings"` prints nothing and exits 0 — importing the module no
      longer loads or validates configuration. Strengthen it: run the same command with **every
      relevant env var stripped** (`env -u ENV -u LOG_LEVEL -u POSTGRES_USER …`) and confirm it
      *still* exits 0. That is the real proof, since the weak form passes even if validation runs.
- [ ] **2.** `load_settings()` still halts on bad configuration — with those same vars stripped, it
      exits **1** and prints a field-by-field report. Criterion 1 without this one would be satisfied
      by simply deleting the validation.
- [ ] **3.** `python scripts/verify_task4.py` exits **0**, and its output shows the redacted URI, the
      rule read back from Postgres with a **real auto-generated `id` (not 0)**, and a cleanup line.
- [ ] **4.** The password appears **nowhere** in that output. Check by grepping the captured output
      for the actual value of `$POSTGRES_PASSWORD`, not by eyeballing it.
- [ ] **5.** Immediately after, confirm the row is gone:
      ```bash
      docker compose --env-file .env.dev -f docker-compose.dev.yml exec -T db \
        psql -U postgres -d firewall_dev -tAc "select count(*) from rules where value = '<test ip>';"
      ```
      Expect `0`.
- [ ] **6.** Cleanup survives failure, not just success — the delete is in a `finally`, so a crash
      between the insert and the delete cannot leave test data behind.
- [ ] **7.** `grep -rE "sqlalchemy|psycopg" src/domain/ src/application/` returns **no matches**.
- [ ] **8.** **No regressions from the refactor.** Every module under `src/` still imports cleanly,
      and nothing still imports the deleted module-level singletons:
      `grep -rn "from main.settings import settings\|from main.logger import logger" src/ scripts/`
      returns nothing.
- [ ] **9.** **No trap left for the next spec.** Any change to `Base.metadata`, shared fixtures, or
      import paths that a later spec could misuse is written into `ralph/fix_plan.md` under "Notes
      for the next iteration".
- [ ] **10.** `docs/AI convestion.txt` has an entry for this work, containing the filled checklist.

## Out of scope

No Dockerfile for this service. No changes to the Node service. No RabbitMQ — that is Phase 7. Do
not fix the loose types in `add_ip_rules_use_case.py` or `entities.py`; spec 04 owns those, after
tests exist to protect the change.

## If blocked

After 20 iterations without all ten criteria passing, write into `ralph/fix_plan.md` under
"Blocked": which criteria pass, which fail, the exact error, and what you tried. Then stop **without**
emitting the promise.
