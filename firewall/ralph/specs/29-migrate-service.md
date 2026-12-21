# Spec 29 — Item 4: a one-shot `migrate` service in both compose files

**Completion promise:** emit literally `<promise>MIGRATE-SERVICE-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 15

**Depends on spec 28, Reviewed.** Needs Docker Desktop (H3) and the queue checked empty (H4): bringing the
dev stack up starts `python-rule-service`, which consumes **real** messages from CloudAMQP.

## Why this exists

Plan of record, item 4: *"Python owns the schema, and `python-rule-service/src/main/__main__.py` refuses
to start until the database is at alembic head. On any empty volume (`down -v`, a new machine, a first
prod deploy) and after every new migration (item 6 adds one), someone has to run `alembic upgrade head` by
hand."* Spec 31 adds `0003`; this spec must land first (ruling 9).

Plan rulings this spec executes: **15**, 9, 27 (the `down -v` from-zero run is manual — REVIEW §7 M1), 29.

## What to do

### 1. `docker-compose.dev.yml` and `docker-compose.prod.yml` — exactly the plan's "Change" block

- New service **`migrate`**: `build: context: ./python-rule-service, target: production` (that image
  already ships `alembic.ini` with `prepend_sys_path = src` and `migrations/` — Dockerfile `:40-41`); the
  **same `env_file`** list as that file's `python-rule-service`; `environment: DB_HOST: db, DB_PORT: 5432`;
  `command: python -m alembic upgrade head`; `restart: "no"`; `logging: *default-logging`.
- **Dev `db`** gets the prod file's `healthcheck` block verbatim (`pg_isready -U ${POSTGRES_USER}`, 5s /
  5s / 5 retries).
- `migrate.depends_on: db: condition: service_healthy`.
- `backend` and `python-rule-service` (both files): `depends_on` in **long syntax** with `migrate:
  condition: service_completed_successfully` (dev today uses the short form `- db`; keep `db` in the
  long form too — `service_healthy` in both files).
- `python-rule-service-debug` inherits through the YAML anchor — check with `config` that it carries the
  same `depends_on`, and say so.
- Prod `migrate` gets a `deploy.resources.limits` block like `python-rule-service`'s (the file's own
  convention); name the numbers.
- Comments in the files' own style: why the service exists, why `restart: "no"`, why
  `service_completed_successfully`.

### 2. Never print a secret

`docker compose config` **expands `env_file` into `environment` — its output contains the database and
broker passwords.** Never print it. Pipe it straight into a checker that prints only booleans/names (the
commands below). Same for `docker inspect` of a container: print single fields with `--format`.

### 3. Prove "from empty" without destroying the dev volume

`docker compose down -v` is **forbidden in the loop** (PROMPT.md: `db_data` holds the seeded `users` row).
The from-zero run on a real empty volume is the user's manual check M1. In the loop, prove the upgrade from
nothing on a **probe database you create and drop yourself**:

- Read `python-rule-service/src/main/settings.py:114` — the database name comes from `POSTGRES_DB_DEV`
  (`ENV` not production). Create `closeout_migrate_probe` in the dev `db` container with `psql` (`docker
  compose … exec db psql -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE closeout_migrate_probe"` with
  the env sourced — never echo the variables' values).
- `docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm -e POSTGRES_DB_DEV=closeout_migrate_probe migrate`
  → alembic logs `Running upgrade  -> 0001…` and `0001 -> 0002…`, exit 0.
- `… run --rm -e POSTGRES_DB_DEV=closeout_migrate_probe migrate python -m alembic current` → `0002 (head)`.
- Run the `migrate` command **again** on the probe → exit 0, no `Running upgrade` line (idempotent).
- `DROP DATABASE closeout_migrate_probe` — you created it, you drop it. Paste `\l` filtered to show it is
  gone (`psql … -tAc "SELECT count(*) FROM pg_database WHERE datname='closeout_migrate_probe'"` → `0`).

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 28 Reviewed (paste the line).
2. ☐ **Dependency graph, dev** — never printing the config:
   `docker compose --env-file .env.dev -f docker-compose.dev.yml config --format json | python -c "import json,sys; c=json.load(sys.stdin)['services']; m=c['migrate']; print(m['command'], m['restart'], m['depends_on']['db']['condition'], c['backend']['depends_on']['migrate']['condition'], c['python-rule-service']['depends_on']['migrate']['condition'], c['python-rule-service-debug']['depends_on']['migrate']['condition'], 'healthcheck' in c['db'])"`
   → `['python', '-m', 'alembic', 'upgrade', 'head'] no service_healthy service_completed_successfully service_completed_successfully service_completed_successfully True`.
3. ☐ The same command with `.env.prod` / `docker-compose.prod.yml` (without the `-debug` field) → the
   same values. Config only — **never `up` the prod stack.**
4. ☐ §3 probe sequence, every line pasted: create → migrate exit 0 with both `Running upgrade` lines →
   `0002 (head)` → re-run with no upgrade line → drop → count `0`.
5. ☐ **Live dev stack:** `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build`
   → then `docker compose --env-file .env.dev -f docker-compose.dev.yml ps -a --format "{{.Service}} {{.State}} {{.ExitCode}}"`
   → `migrate exited 0`, `db running`, `backend running`, `python-rule-service running`;
   `docker compose … logs migrate` shows alembic's `Context impl PostgresqlImpl` line (the existing volume
   is at head, so no upgrade line is expected — say so); `docker inspect --format "{{.State.Health.Status}}" <db container>`
   → `healthy`; `docker compose … logs python-rule-service | grep -c service.ready` → ≥ 1.
6. ☐ **The gate holds** (mutation): set dev `migrate.command` to `python -c "raise SystemExit(3)"`,
   `docker compose … up -d` → compose reports `service "migrate" didn't complete successfully: exit 3`
   and `backend` / `python-rule-service` are **not** (re)started by that `up` (paste `ps -a`); revert;
   `up -d` → all running again; `git diff --stat` clean.
7. ☐ `docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm python-test` is unaffected
   (or, if `python-test` lacks the schema on a fresh volume, write that under Notes — do not change it here).
8. ☐ Docs: README and `docs/QUICK_START.md` no longer tell anyone to run `alembic upgrade head` by hand
   for the compose flow (grep `alembic upgrade` before/after, pasted); the host-only (non-compose) flow
   may keep it, labelled.
9. ☐ Full gates G3 (no code changed — say so with `git diff <start>..HEAD --stat`), audits vs the phase
   baseline; G1–G10; G6 Sensitive Data row includes the **config-output** check: the log contains no
   line from `docker compose config` (`grep -c "POSTGRES_PASSWORD\|amqps://" "docs/AI convestion.txt"`
   scoped to this entry → `0`, with a same-pattern control on `.env.example`).

**Manual — not a loop criterion (REVIEW §7 M1):** `down -v` → `up -d --build` brings everything up with
no manual step, then the users seed.

## Out of scope

Seeding `users` automatically (that is the README's run order, spec 37); a `migrate` step in `test`
profiles; Kubernetes-style init containers; any Python code change.

## If blocked

The installed Docker Compose does not support `service_completed_successfully` (`docker compose version`,
needs ≥ 1.29 / v2) → Blocked. The probe database cannot be created (permissions) → Blocked; never fall
back to `down -v`.
