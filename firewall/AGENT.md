# AGENT.md — build, test and verify commands

Command reference for automated agents working in this repo, so a fresh context can verify work
without rediscovering the toolchain. Three independent projects; each has its own dependencies.

## Layout

| Path | What |
|---|---|
| `node-service/` | TypeScript / Express — the public HTTP gateway |
| `python-rule-service/` | Python — the rule-processing engine (Project 6+) |
| `frontend/` | Next.js 16 / TypeScript — the web front end, port 3001 (stage 13+). Read `frontend/AGENTS.md` before changing it |
| `docs/` | Documentation, incl. the mandatory `AI convestion.txt` log |
| `docs/plans/` | Compliance and execution plans |
| `instraction/` | The four course brief PDFs — the source of truth for requirements |
| `.cursor/rules/FIREWALL_RULES.md` | **Project rules. Read before changing anything.** |

## Run every test in the repo

One command for all 1819 (653 Node + 497 front end + 669 Python), plus the front end's type check. Starts the dev database if it is not already
up — 40 of the Python tests need it — waits for `pg_isready`, and exits non-zero if any suite
fails. Needs `npm ci` done in `node-service/` and `frontend/`.

```bash
./scripts/test-all.sh            # Git Bash / Linux / CI
```
```powershell
.\scripts\test-all.ps1           # Windows PowerShell 5.1
```

On Windows the `bash` on `PATH` can be the WSL stub, which fails ("WSL 1 is not supported") and has
no `docker`: run the `.sh` with `C:\Program Files\Git\bin\bash.exe`, or just use the `.ps1`.

Both are kept in step deliberately rather than one shelling out to the other, so neither requires
the other's shell to be installed. They live in `scripts/` of this folder, not in `node-service/package.json`,
for the same reason as decision log #8 — orchestrating several toolchains plus Postgres should not
make npm a prerequisite for running Python tests.

## Node service

```bash
cd node-service
npm ci                  # dev tools too - the suites cannot run on a production-only install
npx tsc --noEmit       # typecheck — must be clean
npx tsc -p tsconfig.scripts.json   # typecheck src/ + scripts/ (seed, test-connection) — must be clean
npm test               # jest — expect 653/653 across 43 suites  (incl. tests/unit/docs/postmanCollection.test.ts, spec 36: docs/postman/ structure)
npm run test:system    # live-stack happy flow (spec 35): needs `up -d --build` first, uses the real broker; not part of `npm test` or test-all
npx jest --coverage    # must read `All files | 100 |` in % Stmts - jest.config.js `coverageThreshold` fails below it (spec 34)
npm run lint           # 0 errors; 10 `no-console` warnings in scripts/ (stage 13 baseline)
npm audit              # required by the Security Audit section of FIREWALL_RULES.md
```

**Rate limits (spec 30):** two independent per-IP counters, 15-minute window - writes (POST / PATCH / DELETE and any other
method) **100**, reads (GET / HEAD, incl. `/health` and unknown GET paths) **1000** (`CONSTANTS.RATE_LIMIT.WRITE` / `.READ`
in `src/main/env.ts`; limiters in `adapters/in/http/server.ts`). Over the limit: 429 `RATE_LIMIT_EXCEEDED`. `OPTIONS` is
answered by `cors()` before the limiters and counts against neither. `npm test` makes many requests per app, so a test that
loops past 100 writes or 1000 reads needs a fresh app (`buildTestApp`).

**`direction` (spec 32):** `POST /ips` takes an optional `direction` (`src` / `dst` / `any`, default `any`; `RuleDirection` in `src/domain/enums/`), Node always puts it in the IP command, `GET /rules` returns it on every rule. Domain and port commands never carry it (Python rejects the field there, even as `any`). The schema is read-only in Node: Python's alembic `0003` owns the column.

Note: `tsconfig.json` declares `include: ["src/**/*"]`, so `tsc --noEmit` does **not** typecheck
`tests/` or `scripts/`. Only ts-jest checks test files, at run time. `scripts/` is checked by
`tsconfig.scripts.json` (base config + `scripts/**/*`, `rootDir: "."`, `noEmit`), which `npm run db:seed` /
`test:connection` run under (`ts-node -P tsconfig.scripts.json`) and `npm run lint` parses with (spec 33, Q15) —
`npm run build` and `dist/` are unchanged.

## Front end

```bash
cd frontend
npm ci
npm run typecheck      # tsc --noEmit over src/, tests/ and scripts/, .mjs files included (checkJs) - must be clean, also before the first build
npm run lint           # 0 problems; `no-console`, raw HTML (`innerHTML` and the like) and missing return types are errors in src/
npm run format:check   # Prettier, same settings as node-service
npm test               # jest - expect 497/497 across 19 suites; needs no API, database or env file
npm run test:system    # writes real rules: needs the dev stack and the broker; not part of `npm test`
npm run test:coverage  # must read `All files | 100 |` in % Stmts - `coverageThreshold` in jest.config.ts fails below it
npm run build          # works with no environment variables set
npm run dev            # http://127.0.0.1:3001, settings from frontend/.env.dev
npm start              # the production build, settings from the environment (no file is loaded). Warns about "output: standalone", see below
npm audit --omit=dev   # 0; the full audit reports only dev tools (the Jest tree)
```

- **Settings:** `ENV`, `PORT`, `SERVER_URL`, `FIREWALL_USER_ID`, all required, explained in `frontend/.env.example`. Copy it to
  `.env.dev` / `.env.prod`. `src/server/env.ts` validates them; `src/instrumentation.ts` does it at start-up, and a wrong one
  stops the server with exit code 1 and a message with names and rules, never values. A variable set in the shell wins over the file.
- **`npm run dev` and `npm start` go through `scripts/launchNext.mjs`**, which imports `src/config/checkPort.mjs` before Next.js starts: with a
  port over 65535, `next dev` 16.5.3 hangs and `next start` ends with exit code 0, both before our start-up code runs. The rule itself is
  in `src/config/wholeNumber.mjs`, shared with `env.ts`. Do not call `next dev` directly: it also listens on every network interface.
- **In Docker:** `frontend/Dockerfile`, targets `development` and `production`. The service `frontend` is in both compose files, on
  `127.0.0.1:3001` only, and starts once `backend` is healthy (`GET /health` every 10 s). It gets `frontend/.env.dev` or `.env.prod`
  and nothing else; compose sets `SERVER_URL=http://backend:3000`. In dev, `WATCH_POLLING=true` (set only there) makes Next.js poll
  for file changes. After a change to `package-lock.json`: `up -d --build -V frontend`, or the old `node_modules` volume stays.
- **The production image runs `server.js`** from `output: 'standalone'`, not the launcher. Its command loads the same `checkPort.mjs` first
  (`node --import`), because `server.js` would take port 3000 for a `PORT` that is missing, `0` or a text. `npm start` on the host still
  works; Next.js warns that it "does not work" with this setting.
- **Port 3001 is taken while the `frontend` container runs:** `stop frontend` before `npm run dev` on the host.
- **Logging:** `src/server/Logger.ts` (winston, stdout) takes over `console.*`. Text from `debug` with `ENV=dev`, JSON from `info` with
  `ENV=production`.
- **Layout:** the tabs are listed once, `TABS` in `src/config/ui.ts`; the links, `?tab=` and `/rules` come from `src/config/navigation.ts`.
  `/` shows the first one, Overview. `src/proxy.ts` answers 404 for an empty, unknown or repeated `?tab=`.
  A new tab also needs a component in `src/components/layout/MainView.tsx`, or the type check fails. After a change to `next.config.ts`,
  or a new folder in `src/app/` that answers 404: `restart frontend`.
- **The API:** `src/server/firewallApi.ts` is the only file that calls it. It returns an expected failure (`ApiFailureKind`) and never
  throws it; the page shows the fixed text of `API_FAILURE_TEXTS`, the log gets the details. Each call has 5 s. A component that reads the
  API is async and sits in its own `Suspense`; component tests mock the client, layout tests mock `RuleList` and `RuleSummary`.
- Everything in `src/server/` starts with `import 'server-only'`, except the server actions in `src/server/actions/`, which start with
  `'use server'`; texts for the browser are in `src/config/ui.ts`.
- **Writes:** `src/server/actions/rules.ts` validates every input again, then calls `firewallApi.ts`. The checks of values are in
  `src/config/ruleValues.ts`, shared with the form and tested against `contracts/value-object-cases.json`. In Jest, `next/cache`
  is `tests/helpers/nextCache.ts`. Messages are shown in a box of fixed height (`RuleWrites.tsx`): if the list moved when one comes or goes, a double click
  on a switch would also switch the next rule. Add, the switch, the trash button, Delete and Cancel ignore the second click of a double click
  (`isSecondClick` in `RuleWrites.tsx`): the first one can change the row under the pointer, or have been refused already.
  A new button that writes, or a control in a row, needs the same check. jsdom has no
  layout, so a change there needs a look in a browser.
- **Hosts and frames:** `src/proxy.ts` answers 403 unless `Host` is `127.0.0.1` or `localhost`, on every path but `/_next/static/`;
  `next.config.ts` sends the two framing headers.

## Python service

```bash
cd python-rule-service
python -m venv venv      # once
venv/Scripts/python -m pip install -r requirements.txt -r requirements-dev.txt pip-audit   # Windows; venv/bin/python elsewhere (mypy is in requirements-dev)
python -m pytest tests/unit -v     # 629 tests; MUST pass with no database or broker running
python -m pytest -v                # 669; needs the dev database up (see below)
pip-audit -r requirements.txt      # required by the Security Audit section
python -m mypy src                 # strict type gate (Project 9, spec 19) - expect "Success: no issues found"
python -m alembic current          # schema gate - expect 0003_rule_direction (head)
python -m alembic upgrade head     # host-only: apply migrations (compose runs the `migrate` service instead, spec 29)
python -m alembic stamp 0001_baseline  # a database drizzle built: mark it baseline, then upgrade head
python scripts/verify_task4.py     # inserts one rule, reads it back, deletes it
PYTHONPATH=src python scripts/queue_status.py        # live broker: prints "messages=<n> consumers=<n>", read-only
PYTHONPATH=src python scripts/publish_raw.py <file>  # live broker: publishes the file's bytes unchanged (spec 17)
PYTHONPATH=src python scripts/demo_crash_before_ack.py  # live broker: Task 1 demo, see below
```

`demo_crash_before_ack.py` takes one message off the queue, then closes the channel without acking it, so the
broker redelivers it. **Stop the consumer first** (otherwise it competes for the message). Exit 1 = crashed
before ack as intended (a non-zero exit is the expected result); exit 2 = the queue was empty. Run it twice to
see `redelivered=False`, then `True`.

**Sourcing env vars is not optional** for anything that touches `main.settings` — it reads
`os.environ`, and `model_config` points at a literal `.env` that does not exist here. Without this
you get a validation halt, not a connection error:

```bash
set -a; source ../.env.dev; source .env.dev; set +a
```

**Which tests need Docker** — verified empirically, not assumed:

| Suite | Docker |
|---|---|
| Node, all 653 | not needed (nor a broker) |
| Front end, all 497 | not needed (nor the API, nor any env var) |
| Python unit, 629 | not needed (nor a broker, nor any env var) |
| Python integration, 40 | **required** — real Postgres by design |

⚠️ With the database down, the *full* Python suite does **not** hang (the engine has a 5 s
connect timeout) - it fails: 18 of the 19 integration tests fail at ~10 s each (the other one never
connects), i.e. several minutes in total (measured 2026-11-04, when there were 19 integration tests; see `docs/TESTING.md`). Run
`pytest tests/unit` when the db is down.

### In a container

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build python-rule-service
docker compose --env-file .env.dev -f docker-compose.dev.yml logs -f python-rule-service
docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm python-test   # 669 tests
```

The Python service publishes no ports. It logs `service.ready`, then consumes from the CloudAMQP queue
named by `RABBITMQ_QUEUE` - **it needs real broker credentials and will consume and write rows**;
a malformed message is nacked and dropped (`requeue=False`); a temporary database failure is requeued and the consumer pauses until `SELECT 1` succeeds; an unexpected error is requeued once, then dropped.
`docker compose ... stop python-rule-service` exits 0 in ~2 s. `src/` is bind-mounted in dev, so edits take effect on restart without a rebuild. **That holds for `src/` only:** a change to `requirements.txt` needs `up -d --build python-rule-service` - spec 23's stale image crash-looped on `ModuleNotFoundError: option` until it was rebuilt.

Python 3.14.10 in `python-rule-service/venv/` (stage 13 baseline), Node 22.21.0 on the host. Effective floor is 3.11 (`StrEnum`, `X | None`).

Modules import bare `domain.x`, `application.x`, `adapters.x`, `main.x`, so **`src/` must be on
`sys.path`** and `src` is deliberately *not* a package.

### On the host: running the consumer

```bash
cd python-rule-service
set -a; source ../.env.dev; source .env.dev; set +a
PYTHONPATH=src venv/Scripts/python -m main     # venv/bin/python elsewhere; Ctrl+C stops it, exit 0
```

`PYTHONPATH=src` is needed here (pytest gets it from `pyproject.toml`, the Dockerfile sets it).
⚠️ **With the real `.env.dev` this connects to CloudAMQP and consumes whatever is in
`noammazouz.rules`, writing rows** — check the queue's *Ready* count in the management UI first.
To check that the command *starts* without touching the broker, point it at a dead address (it
logs `service.ready`, then fails with `BROKER_UNAVAILABLE` and a non-zero exit — no queue is read):

```bash
CLOUDAMQP_URL=amqps://nobody:placeholder@127.0.0.1:1/none PYTHONPATH=src venv/Scripts/python -m main
```

To exercise the whole path: start the consumer, then
`curl -i -X POST localhost:3000/api/firewall/ips -H 'Content-Type: application/json' -H 'X-User-Id: 1' -d '{"values":["1.1.1.1"],"mode":"blacklist"}'`
→ **202** with an `operation_id`, which then appears in the consumer's `message.received` and
`message.persisted` log lines. The 202 means *published, confirmed and routed to the queue*, not *written*.
The other four write routes (`POST /domains`, `POST /ports`, `DELETE /rules`, `PATCH /rules/status`) answer the
same way since spec 22; each command is published under its own routing key (`<prefix>.rule.create|delete|status`).

## Security audit script (gate G6)

```bash
bash scripts/audit-g6.sh <base>   # <base> = the last commit before the work to audit; about a minute
```

Runs `npm audit` and `npm audit --omit=dev` (`node-service/` and `frontend/`) and `pip-audit -r
requirements.txt` at the same time, then prints one row for each of the 12 categories of the Security Checklist: the
pattern, the matching **added** lines in `git diff <base>`, a control that proves the pattern still matches, and sample lines
it must or must not match. Last comes how often the real `CLOUDAMQP_URL`, its password alone (also with `%` codes decoded)
and `POSTGRES_PASSWORD` of `.env.dev` / `.env.prod` appear in tracked files, in the diff and in **every commit of
`<base>..HEAD`**, messages included - counts only, never a value. UTF-16 and binary files are searched too.

| Exit | When |
|---|---|
| 0 | none of the below. Audit findings and category matches do not change the exit code: the reader judges them |
| 1 | an audit gave no result; a control or a sample failed; a real secret was found; a search could not run; `.env.dev` is missing; a value is missing, empty or not readable in `.env.dev`, or in `.env.prod` if that file exists; no password can be read from a `CLOUDAMQP_URL` |
| 2 | missing or unknown `<base>` |

Each of `CLOUDAMQP_URL` and `POSTGRES_PASSWORD` is defined **once** per env file, on a plain `NAME=value` line. A second
definition in any form Compose accepts (`NAME =`, `NAME:`, spaces or `export` before the name) exits 1, even with an equal
value. A value is read as Compose and `source` read it: without quotes, a comment or spaces after it. A line they could read
differently is "not readable": a backslash, `$`, a tab, a quote inside the value, text after the closing quote, and, without
quotes, a space, `&` `;` `|` `<` `>` `(` `)` or a `~` at the start or after a `:`. **Write a value with special characters in
single quotes.** npm settings such
as `offline` or `omit=dev` do not change the audits: the script overrules them.

A missing `.env.prod` and a value that is still the `.env.example` placeholder do not fail. The last line names them as
`NOT CHECKED`, so an OK never covers a value that was not searched for.

**Before every push**, run it from the point where the branch left the branch it will be merged into, so that every commit
about to be published is searched - the repo is public, and a secret that a later commit removed is published too:

```bash
bash scripts/audit-g6.sh "$(git merge-base HEAD main)"   # main = the branch it will be merged into
```

A secret found in a commit has to be replaced at its source; removing it in a new commit is not enough.

`git diff` does not see untracked files, so `git add` new files before running it. On Windows use
`C:\Program Files\Git\bin\bash.exe`.

## GitHub Actions

`../.github/workflows/checks.yml` runs on every pull request and on every push to `main`. It uses no secret: the database
and the broker address are invented values in the file. On GitHub each job starts from a clean checkout on Ubuntu 24.04.

| Job | The same on your computer |
|---|---|
| `node-service` | in `node-service/`: `npm ci`, `npx tsc --noEmit`, `npx tsc -p tsconfig.scripts.json`, `npm run lint`, `npx jest --coverage` |
| `frontend` | in `frontend/`: `npm ci`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test:coverage`, `npm run build` |
| `python-rule-service` | in `python-rule-service/`, with the dev database up and its settings sourced (see "Python service"): `python -m mypy src`, `python -m alembic upgrade head`, `python -m pytest -q -rw`. The job adds user 1 to its empty database; on your computer the `seed` service did that |
| `dependencies` | `npm audit --omit=dev` in `node-service/` and in `frontend/`; in `python-rule-service/`: `pip-audit -r requirements.txt` (the job uses `pip-audit` 2.10.1) |
| `secrets` | the `gitleaks` command below |
| `kernel-agent` | in the VM, or in an `ubuntu:24.04` container with the packages the workflow installs: `make -C ../kernel/firewall-agent test` |

**Weekly:** on Mondays only `dependencies` runs, because a new advisory can appear while the code stays the same. GitHub runs a
schedule from the default branch only, and switches it off after 60 days without activity in a public repo; switch it on
again on the repo's Actions page.

**`gitleaks`.** The job says only **how many** leaks it found, because `-v` would print the author's e-mail address into a
public log. To see them, run this in Git Bash from the root of the combined repo (in PowerShell, leave out the first part
and write `${PWD}` for `$(pwd -W)`):

```bash
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/repo" -w /repo zricethezav/gitleaks@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f git --redact -v .
```

It scans every commit that adds text; a merge commit has no text of its own in what it reads. If a finding is a real
secret, replace it at its source: the repo is public, and removing it in a new commit is not enough. If it is not one, add
exactly its `Fingerprint:` line to `../.gitleaksignore`, with the reason in a comment above it. Never allow a whole file,
folder or rule.

## Database

The dev database runs in Docker; the app runs on the host. This is deliberate — the same suite takes
107s on the host vs 433s in the container on Windows bind mounts.

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db
docker compose --env-file .env.dev -f docker-compose.dev.yml down
```

Postgres is published on host port **5433** in dev (5432 inside the container).

**Dev user 1 (spec 33):** `docker-compose.dev.yml` runs a one-shot `seed` service after `migrate`
(`npm run db:seed` → `node-service/scripts/seed.ts`); `backend` waits for it to exit 0. It upserts user 1 with
an explicit id (`INSERT ... ON CONFLICT (id) DO NOTHING`) and, only when it inserted, resyncs the `users` id
sequence with `setval` in the same transaction (spec 33a, Q17): a deleted user 1 comes back as 1, the next default
insert gets `max(id) + 1`, and a failure leaves nothing behind. `Seed: user 1 already present - nothing to do`
(and no write at all) when it exists; exit 1 on any error. Rows the seed did not create are never touched. **Dev only** — the prod compose file has no `seed` (fixed test password).

## Environment files

Credentials live in the **root** `.env.dev` / `.env.prod`, shared with the `db` container. Each
service's own `.env.dev` holds only its location settings (`DB_HOST`, `DB_PORT`, `ENV`,
`LOG_LEVEL`). Never duplicate `POSTGRES_USER` / `POSTGRES_PASSWORD` into a service env file — the
password must have one source of truth.

**The broker settings are required too, in the root files, for both services:** `CLOUDAMQP_URL`
(a credential — `amqps://user:password@host/vhost`), `RABBITMQ_EXCHANGE`, `RABBITMQ_QUEUE`,
`RABBITMQ_ROUTING_PREFIX`. The routing keys are derived, one per command: `<prefix>.rule.create`, `<prefix>.rule.delete`, `<prefix>.rule.status`. They are identical
in both services by design (one copy, injected into both containers), and **dev and production use
different queues and prefixes** (`noammazouz.rules` / `noammazouz-prod`) so neither can drain the
other's messages. **Both services enforce that by name** (plan ruling 13): with `ENV=production`
the queue must end in `.prod` and the prefix in `-prod`; with `ENV=dev` neither may. A copied
`.env.dev` therefore refuses to start as production instead of publishing into the dev queue.
Likewise **`POSTGRES_DB_DEV` and `POSTGRES_DB_PROD` must differ** whenever both are set, and the
selected one must end in `_prod` exactly when `ENV=production` — both services refuse to start
otherwise. Full table in the README, "Start-up rules that keep dev and
production apart".
The Python service halts at start-up without them. Node *parses* them as
optional - so `npm test` needs no broker settings - but its getters throw when `main/index.ts`
reads them, so the running service refuses to start without them. A broker that is configured but
*unreachable* is not fatal: Node starts degraded (warning in the log), answers 503 on publish, and
reconnects lazily on the next request. `.env.example`
carries a placeholder URL only — never put the real one in a tracked file or a log line (use
`CLOUDAMQP_URL_REDACTED`).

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
6. **Ralph work is gated twice.** The implementer reproduces `ralph/PROMPT.md`'s gate checklist
   G1–G10 (Security Audit = G6, every pass, never deferred); the reviewer follows `ralph/REVIEW.md`
   §0–§8 (its own audit with all 12 categories + `npm audit` full and `--omit=dev` + `pip-audit`).
   A spec is done only when **Reviewed** is ticked in `ralph/fix_plan.md`.
