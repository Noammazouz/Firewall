# Spec 12 — Task 2a: alembic owns the schema

**Completion promise:** emit literally `<promise>SCHEMA-OWNERSHIP-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 30

**Depends on nothing in this phase.** Pre-loop prerequisite: `npm audit --omit=dev` returns 0 (see
`ralph/fix_plan.md`). If it does not, record that under "Blocked" and stop — do not start with a
failing gate.

## Why this exists

Brief, Task 2: *"Install and initialize `alembic` in the Python service and use it to create the
schema migration for a small `processed_operations` table."*

Plan ruling 2 (decided by the user): alembic takes over the **whole** schema, not just the new table,
because Python is becoming the only service that talks to the database. Rulings 3 and 4 fix how.
This spec builds the schema machinery only — **nothing writes to `processed_operations` yet**
(spec 13 does).

## What to build

### 1. Install and initialise

- `alembic` pinned in `python-rule-service/requirements.txt` (the file is fully pinned — keep it so).
  Pick the current release; `pip-audit` must stay clean.
- `python-rule-service/alembic.ini` with `script_location = migrations` and
  `prepend_sys_path = src`. **No `sqlalchemy.url` line** — not even a placeholder with credentials.
- `python-rule-service/migrations/env.py`: gets the URL from `main.settings.load_settings().DATABASE_URI`
  and sets it on the config programmatically. `target_metadata = None` (ruling 3 — no
  autogenerate). Online mode only is fine; if you keep offline mode it must use the same source.
- **The URL must never be printed or logged.** Alembic's default `logging` config in `alembic.ini`
  does not print it — keep it that way, and do not add a log line in `env.py` that includes it. If
  you log the target at all, log `DATABASE_URI_REDACTED`.

### 2. Revision `0001_baseline` — the drizzle schema, statement for statement

Hand-written. Its `upgrade()` reproduces, via `op.execute`, exactly what
`node-service/src/adapters/database/migrations/0000_curvy_quentin_quire.sql` creates:

- enums `"public"."rules_mode"`, `"public"."rules_type"`, `"public"."usersRoles"` (note the quoted
  camelCase name — it is not a typo, and the column in `users` is also called `"usersRoles"`)
- tables `rules` and `users`, every column, type, default and `NOT NULL` as written there
- FK `rules_user_id_users_id_fk`
- **unique index** (not a constraint) `unique_user_id_type_value` on `("user_id","type","value")`

`downgrade()` drops them in reverse order. Use a fixed, readable revision id (`0001_baseline`), not a
random hash, so `alembic stamp 0001_baseline` is self-explanatory in the docs.

### 3. Revision `0002_processed_operations`

Plan ruling 5, exactly:

```sql
CREATE TABLE processed_operations (
  operation_id uuid PRIMARY KEY,
  command_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);
```

`op.create_table` or `op.execute` — either, as long as the result is exactly this. `down_revision =
"0001_baseline"`. No FK, no extra columns, no second unique key.

### 4. The ORM mapping

Add `ProcessedOperationRow` to `src/adapters/outbound/persistence/models.py` mapping the table above
(`UUID(as_uuid=True)` primary key, `server_default=func.now()` for `processed_at`). It is used by
spec 13. Update the file's header comment: the schema is now owned by alembic, not drizzle — the
existing comments that say "created by the Node service's Drizzle migrations" become wrong and must
be corrected.

### 5. Stamp and upgrade the dev database

The dev database already has the drizzle schema. **Do not recreate it.**

```bash
# print the target FIRST, every time (PROMPT.md rule)
python -c "from main.settings import load_settings; print(load_settings().DATABASE_URI_REDACTED)"
python -m alembic stamp 0001_baseline
python -m alembic upgrade head
python -m alembic current     # expect 0002_processed_operations (head)
```

The leftover `drizzle.__drizzle_migrations` table stays where it is — it is history, harmless, and
not yours to drop. Note it in the log.

### 6. The schema diff — the criterion that makes the baseline trustworthy

Prove that a database built **only by alembic** has the same schema as the dev database drizzle
built. In the dev Postgres container:

1. Create a scratch database `firewall_schema_check` (you created it, so you may drop it).
2. Run `python -m alembic upgrade head` against it — override the dev database name for that one
   command only (e.g. `POSTGRES_DB_DEV=firewall_schema_check`), and print the redacted target first.
3. `pg_dump --schema-only --no-owner --no-privileges` both databases from inside the container.
4. Diff them, excluding only `alembic_version` and the `drizzle` schema. **The diff must be empty.**
5. Drop `firewall_schema_check`.

If the diff is not empty, the baseline is wrong — fix the migration, never the diff's filter.

### 7. Startup refuses an outdated schema (ruling 4)

In `src/main/` (e.g. a `check_schema_is_current(session_factory) -> None` beside `wait_for_database`):
read `version_num` from `alembic_version` and compare it with the script directory's head
(`alembic.script.ScriptDirectory.from_config(...)`). Missing table or wrong version →
`ApplicationError(code="DATABASE_SCHEMA_OUTDATED", message=...)` naming the expected head and telling
the operator to run `alembic upgrade head` — never the URL. `main()` calls it after
`wait_for_database` and exits 1 with a structured log line on failure.

The path to `alembic.ini` must work both on the host and in the container. **Update the
`Dockerfile`** to copy `alembic.ini` and `migrations/` into the runtime image (it copies only `src`
today), and confirm `.dockerignore` still excludes `scripts/` and `tests/`.

### 8. Node gives up migration authority (ruling 2)

- Delete `node-service/src/adapters/database/migrate.ts`, the `migrations/` folder and
  `node-service/drizzle.config.ts`.
- Remove the `db:generate` and `db:migrate` scripts and the `drizzle-kit` devDependency from
  `package.json`; `npm install` to update the lockfile.
- **Keep** `schema.ts`, `db.ts`, `seed.ts` and `drizzle-orm` — Node still queries the database this
  phase. Add a header comment to `schema.ts`: alembic (`python-rule-service/migrations/`) owns the
  schema; this file only describes it for drizzle's query builder and must be kept in step by hand.
- Check nothing else references the deleted files: `grep -rn "migrate\|drizzle.config\|drizzle-kit"`
  across `node-service/` (excluding `node_modules`), compose files, `scripts/`, `.github/` if present.

### 9. Documentation targets

- `AGENT.md`: replace the `npm run db:generate — expect "No schema changes"` gate with
  `python -m alembic current` (expect head); add how to apply migrations (`alembic upgrade head`) and
  how to stamp a database drizzle built (`alembic stamp 0001_baseline`).
- `README.md`: the commands table loses `db:generate`/`db:migrate` and gains the alembic commands;
  the architecture text stops saying drizzle does migrations.
- **Grep every doc for `db:migrate`, `db:generate`, `drizzle-kit`, `migrations`** and fix or justify
  each hit.

## Constraints

- No autogenerate. No `Base.metadata.create_all()`.
- `alembic` imported only from `migrations/` and `src/main/` (PROMPT.md import fences).
- Do not touch the handler, the use cases or the repositories — spec 13.
- Never `alembic downgrade` the dev database below `0001_baseline`.

## Acceptance criteria — commands

> **How to report these.** Reproduce this checklist **filled in** inside your
> `docs/AI convestion.txt` entry, with the **actual command output pasted** under each item.
> Leave the boxes below unticked; this file is the contract.

- [ ] **1.** `grep -n "^alembic==" python-rule-service/requirements.txt` shows one pinned line, and
      `pip-audit -r requirements.txt` reports no known vulnerabilities. Paste both.
- [ ] **2.** `grep -c "sqlalchemy.url" python-rule-service/alembic.ini` returns **0**, and
      `grep -n "script_location\|prepend_sys_path" python-rule-service/alembic.ini` shows
      `migrations` and `src`.
- [ ] **3.** `grep -rn "DATABASE_URI\b" python-rule-service/migrations/` shows it used only to
      configure the connection — never in a `print`, log call or exception message. Paste the grep.
- [ ] **4.** `python -m alembic history` lists exactly `0001_baseline -> 0002_processed_operations`.
- [ ] **5.** The redacted target was printed, then `alembic stamp 0001_baseline` and
      `alembic upgrade head` ran against the dev DB, and `python -m alembic current` prints
      `0002_processed_operations (head)`. Paste all four outputs.
- [ ] **6.** In the dev DB, `\d processed_operations` (via `docker compose ... exec db psql -U postgres
      -d firewall_dev -c '\d processed_operations'`) shows the three columns, types, default and the
      primary key exactly as ruling 5. Paste it.
- [ ] **7.** **The schema diff is empty.** Paste the commands (scratch DB create, redacted target,
      upgrade, both `pg_dump`s, the diff command with its exclusions) and the diff's output (empty)
      and exit code. Then paste the scratch DB being dropped.
- [ ] **8.** **The diff can fail.** Temporarily change one detail of `0001_baseline` (e.g. drop the
      `DEFAULT true` on `active`), rebuild the scratch DB, show the diff is now **non-empty**, revert,
      and show it empty again. A diff that cannot fail proves nothing.
- [ ] **9.** Startup check, three runs, paste each: (a) dev DB at head → `python -m main` gets past
      the check (it may then fail to reach the broker — that is fine, the log must show the check
      passed); (b) against the scratch DB stamped at `0001_baseline` only → exits 1 with
      `DATABASE_SCHEMA_OUTDATED`; (c) a unit test with no database covers the mismatch path.
- [ ] **10.** `python -m pytest tests/unit -q` passes with the **database down**; with it up,
      `python -m pytest -q` passes. Paste both counts (baseline 128 / 135) and the arithmetic of new
      tests.
- [ ] **11.** `docker compose --env-file .env.dev -f docker-compose.dev.yml build python-rule-service`
      succeeds, and `docker compose ... run --rm python-rule-service ls /app` shows `alembic.ini` and
      `migrations` and **not** `scripts` or `tests`.
- [ ] **12.** Node: `ls node-service/src/adapters/database/` shows no `migrate.ts` and no
      `migrations/`; `ls node-service/drizzle.config.ts` fails; `grep -c "drizzle-kit\|db:migrate\|db:generate" node-service/package.json`
      returns 0; `npx tsc --noEmit`, `npm run lint` (0 errors) and `npm test` pass. Paste the test
      count (expect 233 — no Node test should change).
- [ ] **13.** `npm audit --omit=dev` returns 0 and full `npm audit` is pasted, noting how the
      dev-only count changed with `drizzle-kit` gone.
- [ ] **14.** `grep -rn "db:migrate\|db:generate\|drizzle-kit" --include=*.md --include=*.yml --include=*.sh --include=*.ps1 . | grep -v node_modules | grep -v "docs/AI convestion.txt" | grep -v CHANGELOG.md | grep -v "ralph/archive\|docs/plans"`
      returns nothing, or each remaining hit is explained in the log.
- [ ] **15.** `grep -rln "^from alembic\|^import alembic" python-rule-service/src python-rule-service/migrations`
      lists only files under `migrations/` and `src/main/`.
- [ ] **16.** `models.py` header and enum comments no longer claim drizzle creates the schema; paste
      the new comment lines.
- [ ] **17.** `docs/AI convestion.txt` explains: why alembic owns everything (ruling 2), why no
      autogenerate (ruling 3), why the service refuses an outdated schema (ruling 4 — the
      drop-every-message reasoning), and the `schema.ts` drift risk.
- [ ] **18.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item.

- [ ] **G.** `ralph/PROMPT.md`'s **mandatory gate checklist G1–G10** is reproduced in the
      `docs/AI convestion.txt` entry with evidence on every line — including **G6, the full Security
      Audit** (`npm audit`, `npm audit --omit=dev`, `pip-audit` + all 12 `FIREWALL_RULES.md`
      categories). Applies to every pass, re-runs included; never deferred to a later spec.

## If blocked

Nothing here needs the broker. If Docker will not start, criteria 5–9 and 11 are Blocked — record the
exact error, complete the rest, and stop without the promise.
