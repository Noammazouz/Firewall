# AGENT.md — build, test and verify commands

Command reference for automated agents working in this repo, so a fresh context can verify work
without rediscovering the toolchain. Two independent services; each has its own dependencies.

## Layout

| Path | What |
|---|---|
| `node-service/` | TypeScript / Express — the public HTTP gateway |
| `python-rule-service/` | Python — the rule-processing engine (Project 6+) |
| `docs/` | Documentation, incl. the mandatory `AI convestion.txt` log |
| `docs/plans/` | Compliance and execution plans |
| `instraction/` | The four course brief PDFs — the source of truth for requirements |
| `.cursor/rules/FIREWALL_RULES.md` | **Project rules. Read before changing anything.** |

## Run every test in the repo

One command for all 329 (218 Node + 111 Python). Starts the dev database if it is not already
up — 6 of the Python tests need it — waits for `pg_isready`, and exits non-zero if either suite
fails.

```bash
./scripts/test-all.sh            # Git Bash / Linux / CI
```
```powershell
.\scripts\test-all.ps1           # Windows PowerShell 5.1
```

Both are kept in step deliberately rather than one shelling out to the other, so neither requires
the other's shell to be installed. They live at the repo root, not in `node-service/package.json`,
for the same reason as decision log #8 — orchestrating two toolchains plus Postgres should not
make npm a prerequisite for running Python tests.

## Node service

```bash
cd node-service
npm install
npx tsc --noEmit       # typecheck — must be clean
npm test               # jest — expect 218/218 across 17 suites
npm run lint
npm run db:generate    # drizzle — expect "No schema changes"
npm audit              # required by the Security Audit section of FIREWALL_RULES.md
```

Note: `tsconfig.json` declares `include: ["src/**/*"]`, so `tsc --noEmit` does **not** typecheck
`tests/`. Only ts-jest checks test files, at run time.

## Python service

```bash
cd python-rule-service
venv/Scripts/python -m pip install -r requirements.txt   # Windows; venv/bin/python elsewhere
python -m pytest tests/unit -v     # 105 tests; MUST pass with no database or broker running
python -m pytest -v                # 111; needs the dev database up (see below)
pip-audit -r requirements.txt      # required by the Security Audit section
python scripts/verify_task4.py     # inserts one rule, reads it back, deletes it
```

**Sourcing env vars is not optional** for anything that touches `main.settings` — it reads
`os.environ`, and `model_config` points at a literal `.env` that does not exist here. Without this
you get a validation halt, not a connection error:

```bash
set -a; source ../.env.dev; source .env.dev; set +a
```

**Which tests need Docker** — verified empirically, not assumed:

| Suite | Docker |
|---|---|
| Node, all 218 | not needed (nor a broker) |
| Python unit, 105 | not needed (nor a broker, nor any env var) |
| Python integration, 6 | **required** — real Postgres by design |

⚠️ With the database down, the *full* Python suite **hangs** rather than failing — no connect
timeout on the engine. Run `pytest tests/unit` when the db is down.

### In a container

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build python-rule-service
docker compose --env-file .env.dev -f docker-compose.dev.yml logs -f python-rule-service
docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm python-test   # 111 tests
```

The service publishes no ports. It logs `service.ready`, then consumes from the CloudAMQP queue
named by `RABBITMQ_QUEUE` - **it needs real broker credentials and will consume and write rows**;
a message that fails validation is nacked and dropped (`requeue=False`, provisional until Phase 8).
`docker compose ... stop python-rule-service` exits 0 in ~2 s. `src/` is bind-mounted in dev, so edits take effect on restart without a rebuild.

Python 3.14.2 in `python-rule-service/venv/`. Effective floor is 3.11 (`StrEnum`, `X | None`).

Modules import bare `domain.x`, `application.x`, `adapters.x`, `main.x`, so **`src/` must be on
`sys.path`** and `src` is deliberately *not* a package.

## Database

The dev database runs in Docker; the app runs on the host. This is deliberate — the same suite takes
107s on the host vs 433s in the container on Windows bind mounts.

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db
docker compose --env-file .env.dev -f docker-compose.dev.yml down
```

Postgres is published on host port **5433** in dev (5432 inside the container).

## Environment files

Credentials live in the **root** `.env.dev` / `.env.prod`, shared with the `db` container. Each
service's own `.env.dev` holds only its location settings (`DB_HOST`, `DB_PORT`, `ENV`,
`LOG_LEVEL`). Never duplicate `POSTGRES_USER` / `POSTGRES_PASSWORD` into a service env file — the
password must have one source of truth.

## Non-negotiable gates

From `.cursor/rules/FIREWALL_RULES.md` and `CLAUDE.local.md`:

1. **No change is complete until `docs/AI convestion.txt` is updated** in the same session. Only
   exception is typo-only edits with no behavior change.
2. **The Security Audit is a separate, explicit step** — `npm audit` / `pip-audit` plus the category
   checklist — run proactively before any final summary, never only when asked. This has been
   skipped before and immediately found a real bug when finally run.
3. **Hexagonal boundaries.** `domain/` imports nothing from `application/` or `adapters/` and no
   infrastructure package (no Express, SQLAlchemy or psycopg). `application/` imports only `domain/`.
4. **Conventional Commits** (`feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`). Never commit
   directly to `main`.
5. **When a brief is ambiguous, stop and ask** rather than guessing a structural change.
