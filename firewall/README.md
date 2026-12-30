# FireWall API (firewall-Noammazouz)

A firewall you manage in the browser: a **Next.js** website and a RESTful API for firewall rules (IPs, domains, ports) with
blacklist/whitelist support, a Python service that stores them, and a Linux kernel module that blocks packets. The API is
**TypeScript**, **Node.js** and **Express**, following **hexagonal architecture** principles.

Remote: [Noammazouz/Firewall](https://github.com/Noammazouz/Firewall) (this half is its `firewall/` folder).

> **🚫 Not deployable to production yet.** Two carried production blockers are open: `X-User-Id` is an
> unauthenticated header (any client can act as any user), and the five write routes check the request
> format before the caller's identity. Both are rows **1** and **1a** of the carried list in
> [`docs/plans/project9-ralph-plan.md`](docs/plans/project9-ralph-plan.md#after-project-9--the-carried-list-list-only-nothing-here-is-started).
> Run the dev stack below; do not run the production stack for real users until both rows are closed.
>
> **The website has no login until stage 15:** whoever opens it can add, switch and delete rules. It is published on
> `127.0.0.1` only; do not publish it further.

## The parts

| Folder | What it is |
|---|---|
| [`frontend/`](frontend/) | The website (Next.js) |
| [`node-service/`](node-service/) | Backend: the API |
| [`python-rule-service/`](python-rule-service/) | Backend: checks the rules and saves them |
| [`../kernel/`](../kernel/README.md) | The Linux part that blocks the packets |

```text
Browser → frontend (3001) → node-service (3000) → RabbitMQ → python-rule-service → PostgreSQL
```

`node-service` reads the rules directly from PostgreSQL, and the kernel agent gets them from `node-service`.

## Features

- ✅ A website (Next.js) to list, add, switch and delete rules, see [The website](#the-website)
- ✅ Add/remove firewall rules (IPs, domains, ports)
- ✅ Blacklist/whitelist mode support
- ✅ Activate/deactivate rules without deletion
- ✅ Duplicate rule prevention (same type + mode + value)
- ✅ Every write is a command on the queue: 202 + `operation_id`, Python applies it (Project 9)
- ✅ PostgreSQL persistence via Drizzle ORM
- ✅ Database connection retry (Stop and Wait / Exponential Backoff), gates server startup
- ✅ Input validation (IPv4, domains, ports)
- ✅ Security-hardened IPv4 validation (rejects leading zeros to prevent octal injection)
- ✅ Standardized JSON error responses
- ✅ Structured logging with Winston
- ✅ CORS configuration (configurable allowed origins)
- ✅ Rate limiting, two independent limiters per IP (spec 30): **writes** (POST / PATCH / DELETE) 100 requests per 15 min, **reads** (GET / HEAD, incl. `/health` and unknown GET routes) 1000 per 15 min, so the kernel agent polling `GET /rules` is never starved by write traffic. Constants: `CONSTANTS.RATE_LIMIT.WRITE` / `.READ` in `src/main/env.ts`
- ✅ ESLint + Prettier for code quality
- ✅ **Every write is asynchronous (Project 7 for IPs, Project 9 for the rest):** `POST /ips`, `POST /domains`, `POST /ports`, `DELETE /rules` and `PATCH /rules/status` validate, publish a command to RabbitMQ (CloudAMQP) and return **202** with an `operation_id`; the Python service is the single writer to PostgreSQL
- ✅ Comprehensive test suite (653 Node + 497 front end + 669 Python = 1819 tests; 100% Jest statement coverage in both npm projects, enforced)
- ✅ Hexagonal architecture (Ports & Adapters)
- ⚠️ Production-shaped compose stack (`docker-compose.prod.yml`), but **not deployable yet** - see the warning at the top



## Stack

- **TypeScript** - Type safety
- **Next.js 16 / React / Tailwind CSS** - The website (`frontend/`)
- **Node.js 24 LTS** - Runtime (`node:24-alpine` in both Dockerfile stages; maintenance LTS since Oct 2026)
- **Express** - Web framework
- **PostgreSQL** - Relational database
- **Drizzle ORM** - Type-safe database access from Node (it no longer owns the schema)
- **Alembic** - Owns the database schema (`python-rule-service/migrations/`, hand-written revisions)
- **Zod** - Schema validation
- **RabbitMQ (CloudAMQP)** - Message broker between the two services; **amqplib** (Node producer) and **aio-pika** (Python consumer)
- **Python 3.11+ / SQLAlchemy / Pydantic / structlog / option** - the rule service (`python-rule-service/`); `option` supplies Rust-style `Result`/`Option` for expected failures (a Project 9 brief requirement, pinned `2.1.0`, typed via `py.typed`; maintenance risk 🟢 Low - small, pure, last released 2022, proven on 3.14 by `tests/unit/test_option_dependency.py`; the one third-party import allowed in `domain/`)
- **Winston** - Structured logging
- **CORS** - Cross-origin resource sharing
- **express-rate-limit** - DoS protection
- **Jest** - Testing framework
- **ESLint + Prettier** - Code quality
- **npm** - Package manager
- **Docker** - Containerization (multi-stage build)



## Run it from zero (dev stack)

Every step from a fresh clone to a running stack, in order. Get the code, then run every command from its **`firewall/`
folder** (the compose files are there) in Git Bash or a Linux shell (Windows PowerShell 5.1: use `curl.exe`, not `curl`):

```bash
git clone https://github.com/Noammazouz/Firewall.git
cd Firewall/firewall
```

1. **Prerequisites.** Docker Desktop (or Docker Engine + the Compose plugin) and Git. Nothing else for the
   containerised stack. Only if you also want to run the services or tests on the host: Node.js 24 LTS and
   Python 3.11+ (3.14 is what the repo is tested with), see [Running locally](#running-locally-faster-iteration).
2. **A message broker.** A CloudAMQP (RabbitMQ) instance with the exchange, the queue and its three bindings
   (`<prefix>.rule.create` / `.rule.delete` / `.rule.status`). Nothing in the code creates them; the steps are in
   [`docs/BROKER_SETUP.md`](docs/BROKER_SETUP.md).
3. **Four env files**, each copied from the `.env.example` next to it and filled in (the examples hold
   placeholders only; never commit the real files, they are gitignored):

   | Copy | To | Variables to fill in |
   |---|---|---|
   | [`.env.example`](.env.example) | `.env.dev` | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB_DEV`, `POSTGRES_DB_PROD`, `CLOUDAMQP_URL`, `RABBITMQ_EXCHANGE`, `RABBITMQ_QUEUE`, `RABBITMQ_ROUTING_PREFIX` |
   | [`node-service/.env.example`](node-service/.env.example) | `node-service/.env.dev` | `ENV`, `PORT`, `DB_HOST`, `DB_PORT`, `DB_CONNECTION_INTERVAL`, `DB_MAX_RETRIES`, `DB_USE_EXPONENTIAL_BACKOFF` |
   | [`python-rule-service/.env.example`](python-rule-service/.env.example) | `python-rule-service/.env.dev` | `ENV`, `LOG_LEVEL`, `DB_HOST`, `DB_PORT` |
   | [`frontend/.env.example`](frontend/.env.example) | `frontend/.env.dev` | `ENV`, `PORT`, `SERVER_URL`, `FIREWALL_USER_ID` (the example's values work as they are) |

   The names must follow the [start-up rules](#start-up-rules-that-keep-dev-and-production-apart) (for dev: no
   `_prod` / `.prod` / `-prod` suffixes), or both services refuse to start.
4. **Start everything:**

   ```bash
   docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build
   ```

   This one command is the whole start-up. Once `db` passes its healthcheck, the one-shot `migrate` service
   runs `alembic upgrade head` and exits 0 (spec 29); then the one-shot `seed` service creates dev user `1` if it
   is missing and exits 0 (spec 33). Only then do `python-rule-service` and `backend` start, and `frontend` starts
   once `backend` passes its healthcheck (`GET /health`). **There is no manual
   migration and no manual seed step** - do not run `alembic upgrade head` or `npm run db:seed` by hand in this
   flow. (`npm run db:seed` exists for the host-only flow; it is idempotent.)
5. **Check it came up.** Give the backend a few seconds after `up -d` returns: the dev `backend` runs ts-node
   under nodemon, so it compiles before it opens port 3000 (on Windows this can take 15 s or more), even though
   `ps -a` already shows it `Up`. It is ready when its log shows `Firewall API listening on port 3000`.
   `curl: (52) Empty reply from server` or "connection refused" right after `up` means it is not listening yet -
   wait and retry, it is not a failure.

   Git Bash or a Linux shell:

   ```bash
   docker compose --env-file .env.dev -f docker-compose.dev.yml ps -a   # migrate and seed: exited (0); backend and db: healthy; frontend, python-rule-service: running
   docker compose --env-file .env.dev -f docker-compose.dev.yml logs backend | grep "listening on port"   # nothing yet? wait and run it again
   curl http://localhost:3000/health                                     # {"status":"ok"}
   curl -H "X-User-Id: 1" http://localhost:3000/api/firewall/rules       # 200, the rules grouped by type
   ```

   Windows PowerShell:

   ```powershell
   docker compose --env-file .env.dev -f docker-compose.dev.yml ps -a
   docker compose --env-file .env.dev -f docker-compose.dev.yml logs backend | Select-String "listening on port"
   curl.exe http://localhost:3000/health
   curl.exe -H "X-User-Id: 1" http://localhost:3000/api/firewall/rules
   ```

   The front end is at <http://127.0.0.1:3001> (the Firewall Rules tab adds, switches and deletes rules; the other tabs describe the system). The first request compiles it and can take
   10 s or more.

   ⚠️ `python-rule-service` consumes the queue named in `.env.dev` and writes a row for each valid message.
6. **Next:** the endpoints below ([API Endpoints](#api-endpoints)), the curl walk-through in
   [`docs/API_EXAMPLES.md`](docs/API_EXAMPLES.md), the Postman collection in [`docs/postman/`](docs/postman/)
   ([Postman](#postman)), and the tests ([Testing](#testing)). To run every test on the host:
   `./scripts/test-all.sh` (Git Bash / Linux) or `.\scripts\test-all.ps1` (Windows PowerShell). Both need the
   host tools from step 1 - Node.js 24 with `npm ci` run in `node-service/` and `frontend/`, and the Python venv in
   `python-rule-service/venv` with `pip install -r requirements.txt -r requirements-dev.txt` (`mypy` is in the second
   file); they start the dev `db` themselves if it is down.

Stop with `docker compose --env-file .env.dev -f docker-compose.dev.yml down` (keeps the `db_data` volume and user 1).

### The agent URL (from the VM)

The kernel firewall agent on the VirtualBox VM polls:

```
http://192.168.56.1:3000/api/firewall/rules
```

`192.168.56.1` is the host's address on the VirtualBox host-only adapter, i.e. this machine as seen from the VM;
port `3000` is the `backend` container's published port. The agent's `GET` counts against the **read** limit
(1000 requests per 15 minutes per IP, spec 30), separate from the write limit (100), so a 5 s poll (180 requests
per window) is never starved by write traffic.

## The website

The website in `frontend/` shows the rules and changes them through the API. Its tabs: **Overview** (counts), **Firewall
Rules** (list, add, switch, delete), **API Interface**, **Kernel Modules** and **Logs & Testing** (no log source is
connected yet; it shows the command that prints the dropped packets in the VM).

**Address:** <http://127.0.0.1:3001>. It answers only to `127.0.0.1` and `localhost`. **There is no login until stage 15.**

**Start it with the whole stack** (step 4 above), **or alone**, with the rest in Docker and only the website on your
machine. Both use port 3001, so stop the container first:

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d backend python-rule-service   # the API and the rule service, with the database
docker compose --env-file .env.dev -f docker-compose.dev.yml stop frontend
cd frontend && npm ci
cp -n .env.example .env.dev                                                  # once; keeps a file you already have
npm run dev                                                                  # http://127.0.0.1:3001
```

**Settings** (`frontend/.env.dev` or `.env.prod`, all four required; [`frontend/.env.example`](frontend/.env.example) explains them):

| Setting | What it is |
|---|---|
| `ENV` | `dev` or `production` |
| `PORT` | The website's port, 3001 |
| `SERVER_URL` | Where the API is, for the website's server. The browser never calls it. Compose sets `http://backend:3000` |
| `FIREWALL_USER_ID` | The user the website acts as until there is a login (the seeded user is `1`) |

A wrong setting stops the server with a message that names it. Its tests need no API and no settings:
`cd frontend && npm run typecheck && npm test`.

## Decisions and deviations

Choices this repo makes where the course briefs or the original plan left room, each written down once:

| Decision | What | Why | Where it lives |
|---|---|---|---|
| **202 + `operation_id` instead of 201** | Every write route answers `202 {"status":"accepted","operation_id":"<uuid>"}` | Writes are **accepted, not committed**: Node publishes a command; Python applies it later, so Node cannot return created rows or ids | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#4-why-202-does-not-mean-the-database-has-changed) "Why 202 does not mean the database has changed" |
| **`user_id` in the command payload** | Node puts the `X-User-Id` value into every command as `user_id` | Python scopes every rule SQL by it (`WHERE ... user_id = :user_id`), so a foreign id behaves like a missing one | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#3-why-there-is-exactly-one-configuration-writer) §3, `postgres_rule_repository.py` |
| **`DATABASE_URI` built from parts** | No env file holds a connection string; each service assembles it from `POSTGRES_*` + its own `DB_HOST` / `DB_PORT` | One copy of the password, percent-encoded parts, a redacted twin for logs | `node-service/src/main/env.ts`, `python-rule-service/src/main/settings.py`, [Connection strings are assembled](#connection-strings-are-assembled-not-stored) |
| **stdout logging** | All services log to stdout only, never to files (plan ruling 2) | `docker compose logs` works the same everywhere; Docker's json-file driver rotates at **10 MB × 3** files per container (both compose files) | [Logging](#logging), `docker-compose.dev.yml` / `docker-compose.prod.yml` `x-logging` |
| **`ip` / `domain` / `port` spelling** | `?type=` takes exactly `ip`, `domain`, `port` (plan ruling 1); no rename, no alias | One spelling on both sides of the queue (`RuleType`); an unknown `?type=` is a 400 | [Get Rules](#4-get-rules) |
| **The front end answers only to `127.0.0.1` and `localhost`** | Any other `Host` gets 403, and every page forbids being framed | There is no login until stage 15, and the page can change rules: this keeps out DNS rebinding and clickjacking | `frontend/src/proxy.ts`, `frontend/src/config/hosts.ts`, `frontend/next.config.ts` |
| **The add form sends only new values** | A value that exists already is reported as "already exists as …" and not sent; after a write the page reads the rules up to 5 times, a second apart, before it says "Applied" | The API accepts a duplicate and changes nothing, and answers 202 before anything is stored | `frontend/src/server/actions/rules.ts` |
| **mock data dropped** | There is no mock-data script (plan ruling 3) | Dev data is the seeded user `1` plus whatever you create through the API; the system test and Postman clean up after themselves | [Run it from zero](#run-it-from-zero-dev-stack) step 4 |
| **direction semantics** | IP rules carry `direction` `src` / `dst` / `any`, default `any` (plan rulings 4-6); **domain and port rules always store `any`** and their payloads must not carry the field; **port rules match the destination port only**; **one IP is one rule** with one direction - the unique key stays `(user_id, type, value)`, so a second create of the same IP with another direction is a skipped duplicate | Existing rules and creates without the field behave as before (`any`); the kernel agent reads the field | [Add IP Rules](#1-add-ip-rules), alembic `0003_rule_direction` |
| **"Skip to content" row (front end)** | The link has its own row above the Navbar, there only while it has the keyboard focus, so it pushes the page down 48 px. Pressing the mouse button hides the row and the page moves back up, so that one click can miss its target; a second click works | It never covers the logo or the Navbar, and takes no space the rest of the time. It affects only someone who presses Tab and then uses the mouse (accepted by the user, 2026-12-27) | [`layout.tsx`](frontend/src/app/layout.tsx) |



## Project Structure

```text
/
  README.md                   # Project overview
  CHANGELOG.md                # Version history
  docker-compose.dev.yml       # orchestrates frontend + backend + python-rule-service + db (+ test profiles)
  docker-compose.prod.yml      # orchestrates frontend + backend + python-rule-service + db
  .env.dev / .env.prod / .env.example   # shared infra only: POSTGRES_USER/PASSWORD/DB and the broker (CLOUDAMQP_URL, RABBITMQ_EXCHANGE/QUEUE/ROUTING_PREFIX)
  docs/                       # Guides and documentation
    QUICK_START.md
    TESTING.md
    API_EXAMPLES.md
    BUILD_PROCESS.md
    IMPLEMENTATION_SUMMARY.md
    SECURITY_AUDIT.md          # Security audit report
    AI convestion.txt
  node-service/                # Node.js/TypeScript API (hexagonal architecture) - its own container
    Dockerfile                 # Multi-stage build (builder -> production)
    .dockerignore               # Build-context exclusions, scoped to this folder
    .env.dev / .env.prod / .env.example   # this service's own config (PORT, retry settings, ...)
    package.json / package-lock.json / tsconfig.json / tsconfig.scripts.json (adds scripts/ for type-check + lint)
    jest.config.js / eslint.config.js / .prettierrc.json / .prettierignore
    scripts/                  # seed.ts (dev user 1, idempotent), test-connection.ts, smoke-test.ps1
    src/                      # Application source code
      main/                   # Entry point & configuration
        index.ts              # Composition root (dependency injection)
        env.ts                # Environment config with Zod validation
        Logger.ts             # Winston logger singleton
      domain/                 # Core business logic (no dependencies)
        entities/             # FirewallRule
        value-objects/        # IPv4Address, Domain, Port (validation)
        enums/                # RuleType, RuleMode
        errors/               # ValidationError, NotFoundError
      application/            # Use cases & ports
        ports/
          in/                 # Driving ports (use-case interfaces)
          out/                # Driven ports (repository, CommandPublisherPort)
        use-cases/            # Business logic implementations
      adapters/
        in/http/              # HTTP layer
          controllers/        # Request handlers
          middleware/         # Logging, error handling
          routes/             # Route definitions
          validation/         # Zod schemas
        out/
          persistence/        # PostgresRuleRepository (Drizzle-based)
          messaging/          # RabbitMqCommandPublisher - the only place amqplib is imported
        database/              # DB connection, retry logic, schema description
          db.ts                # Database singleton - guarded access to the Drizzle handle
          connectWithRetry.ts   # Stop and Wait / Exponential Backoff retry
          schema.ts             # Drizzle description of the tables (alembic owns them; keep in step by hand)
    tests/                    # Test suites
      unit/                   # Domain & application tests
      integration/            # API integration tests
      fixtures/                # Test helpers & data
  scripts/                     # test-all.sh / test-all.ps1 - run every suite (node-service, frontend, python-rule-service)
  frontend/                    # Next.js 16 web front end, port 3001
    .env.dev / .env.prod / .env.example   # its own four settings, never the shared credentials
    Dockerfile                 # targets: development (hot reload), production (standalone server, non-root)
    scripts/                   # launchers behind `npm run dev` and `npm start`
    src/server/                # server-only code: env.ts, Logger.ts, firewallApi.ts (the only caller of the API), actions/ (writes)
    src/config/                # texts, tabs and links for the browser, and the port rule the launcher shares with env.ts
    src/components/            # layout/ (Navbar, TabsBar, MainView, Footer), tabs/ (one component per tab), rules/ and overview/
    src/app/                   # pages
    src/proxy.ts               # 403 for an unknown host name, 404 for a wrong ?tab= on the home page
    tests/                     # Jest (497); system/ writes to the dev stack (npm run test:system)
  python-rule-service/         # Python rule-processing service (Phase 6+) - its own container
    Dockerfile                 # Multi-stage build (builder -> production), non-root
    .dockerignore
    requirements.txt           # pinned to audited versions
    pyproject.toml             # pytest config (pythonpath = src, tests)
    .env.dev / .env.prod / .env.example   # this service's own ENV/LOG_LEVEL/DB location
    scripts/verify_task4.py    # inserts one rule end-to-end, then cleans up
    src/
      main/                    # settings.py, logger.py, db.py, app.py, __main__.py
      domain/                  # entities, enums, errors, value_objects
      application/             # ports/ + use_cases/
      adapters/inbound/rabbitmq/       # aio-pika consumer, Pydantic message contract, message handler
      adapters/outbound/persistence/   # SQLAlchemy models + PostgresRuleRepository + PostgresProcessedOperationRepository
    tests/                     # unit/ (629, no db, no broker) + integration/ (40, real Postgres) + fixtures/
    venv/                      # gitignored, local only
```

`node-service/` and `python-rule-service/` are independent, separately-dependencied sibling projects, each owning its own `Dockerfile` (its own container) and each wired into both compose stacks. The compose files, `.env.*`, and `docs/` describe the whole *system* - how the independently-built containers run together - and stay in the `firewall/` folder.

The Python container publishes no ports and serves no HTTP traffic: it validates its configuration, confirms Postgres is reachable from inside the compose network, logs `service.ready`, then connects to RabbitMQ (CloudAMQP) and consumes **three command families** from its queue (`src/adapters/inbound/rabbitmq/`): `create_rules` (ip, domain or port), `delete_rules` and `set_rule_status`. Each message is validated with Pydantic, its routing key is checked against its `command_type` (a mismatch is rejected with fixed text; the received key is never logged), it is converted to trusted domain objects, and `dispatch.py` hands it to exactly one use case (`ApplyCreateRulesCommandUseCase`, `ApplyDeleteRulesCommandUseCase`, `ApplySetRuleStatusCommandUseCase`) - no rule behaviour lives in the adapter. The use case writes to Postgres inside one transaction together with its `processed_operations` ledger row (insert-first, keyed on `operation_id`), and the message is acknowledged only after the commit. **Ownership:** delete and status are one SQL statement each with `AND user_id = <the command's user>`, so a rule another user owns is indistinguishable from a missing one; when none of the ids are the user's the command fails with `RULES_NOT_FOUND` (fixed text, ids only in the log line, capped at 50), the failure is raised inside the transaction block and the ledger row rolls back with it, and the message is nacked without requeue. Ids repeated in one command count once (`[5, 5]` is one rule). **Size limit:** a command carries at most **100** `values` (a create) or `ids` (a delete / status change), counted as sent; 101 is rejected at the contract as `INVALID_MESSAGE` (field paths only) and never reaches SQL, so an oversized command cannot be requeued as a "temporary" database failure forever. Node enforces the same limit as an HTTP 400 before publishing (spec 22). A semantic failure never stops the consumer; a redelivered `operation_id` is recognised by the ledger, skips `rules` entirely and is acked; a malformed message (bad JSON, schema, IPv4, unknown user) is nacked and not requeued; a temporary database failure is nacked **with** requeue and the consumer pauses (cancels its consumer tag, probes `SELECT 1` every 5 s, then resumes); an unexpected error is requeued once and dropped if the redelivery fails too. Node stays the only public surface, and a misconfigured rule service fails visibly at startup.

### Request Flow

The full command flow - Client → Node → exchange → three bindings → one queue → Python → PostgreSQL - with
a Mermaid diagram and the owner of each responsibility is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
(Project 9, Task 6). The read path:

```
GET /rules
  → Middleware (logger)
  → Controller
  → GetRulesUseCase
  → PostgresRuleRepository (reads only - Node writes no rules)
  → Response
  → Middleware (error handler)
```

That is the one read route. **Every write route crosses a queue, and Python is the only writer**
(Project 7 for IPs; Project 9 / spec 22 for domains, ports, delete and status):

```
POST /ips | /domains | /ports, DELETE /rules, PATCH /rules/status    node-service (the public gateway)
  → Zod (request shape, ≤ 100 items, ids 1..2^31-1)        400, and nothing is published, if invalid
  → Publish…UseCase: value objects (IPv4Address / Domain / Port) before an operation_id exists
  → CommandPublisherPort → RabbitMqCommandPublisher → exchange firewall.commands
       persistent, mandatory, messageId = operation_id; broker confirm awaited; a basic.return → 503
  → 202 Accepted { status, operation_id }                  "accepted for processing" - NOT "written"
                │
      routing key <prefix>.rule.create | .rule.delete | .rule.status → queue <RABBITMQ_QUEUE>
                │
                ▼                                          python-rule-service (the single writer)
  aio-pika consumer → Pydantic (strict, extra=forbid)      a bad message is nacked, never requeued (a DB outage is: then paused)
  → to_trusted_command → dispatch → Apply…CommandUseCase   ledger insert-first, then the rules change
  → ONE transaction { processed_operations INSERT ; rules INSERT | DELETE | UPDATE } → commit → ack
                                                           a duplicate operation_id is acked, `rules` untouched
```

**Message contract (Project 9, spec 19).** Three commands share one envelope
`{operation_id, command_type, payload}`; the contract is defined in Python by
`adapters/inbound/rabbitmq/messages.py` and mirrored by Node's `CommandPublisherPort.ts` (change one, change
the other). Whole-message examples both services test against live in `contracts/commands/`.

| `command_type` | payload | routing key |
|---|---|---|
| `create_rules` | `{type: "ip"\|"domain"\|"port", mode, values, user_id}` | `<prefix>.rule.create` |
| `delete_rules` | `{ids, user_id}` | `<prefix>.rule.delete` |
| `set_rule_status` | `{ids, active, user_id}` | `<prefix>.rule.status` |

Since spec 21 the running consumer applies all three (the `create_rules` payload by its `type`); since spec 22 Node
publishes all three and writes no rules. Both services derive the keys from one suffix table, held equal by
`contracts/routing-keys.json` (a test on each side). The behaviour analysis of the five write paths is `docs/project9-migration-analysis.md`.

**Dev dependencies.** `python-rule-service/requirements-dev.txt` holds `debugpy` (attach a debugger) and
`mypy` (strict type gate, `python -m mypy src`, run by `scripts/test-all.*`); both are installed only by the
Dockerfile's `development` stage, never the production image.

A failed, unconfirmed or unroutable publish returns **503** (`MESSAGE_BROKER_UNAVAILABLE`); the response never
contains broker text. The `operation_id` in the 202 body is the same id logged by the consumer
(`message.received` / `message.persisted`), which is how one request is followed across the queue.



## Getting Started

**Docker Compose is the reference way to run this project**, and the only way anything resembling production runs. Postgres always runs in a container. The application itself can additionally be run directly on the host during development, against that containerised database - see [Running locally](#running-locally-faster-iteration) below.

The Node.js API lives in `[node-service/](node-service/)` (own `package.json`, isolated from the Python service in `python-rule-service/`). Its `npm` scripts cover only this service's own work - build, test, lint, format, database seeding - and run from inside `node-service/`. Anything that orchestrates the *stack* is a plain `docker compose` command run from the `firewall/` folder, where the compose and shared env files live.

### Prerequisites

- Docker Desktop (or Docker Engine + Compose plugin)
- Node.js - only for the optional host-side workflow (running the app or the tests directly); the containerised path needs Docker alone



### Environment Files

Each service manages its own config - copy each `.env.example` to `.env.dev` (and `.env.prod` before deploying) at **each** of the four locations below (the `firewall/` folder, `node-service/`, `python-rule-service/`, `frontend/`) and fill in real values. For `backend` and `python-rule-service`, `docker-compose.dev.yml`/`.prod.yml` load both the root file and the service's own (`env_file:` accepts a list) so the container sees the union of both. The `frontend` container gets **only** `frontend/.env.dev` / `.env.prod`.


| File                                                                     | Purpose                                                                                                                                                                                                                                               | Committed?   |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `.env.example` / `node-service/.env.example` / `python-rule-service/.env.example` / `frontend/.env.example` | Document every variable with placeholder values, for onboarding                                                                                                                                                                                       | ✅ committed  |
| `.env.dev`                                                               | **Shared** credentials and broker settings - `POSTGRES_USER`/`POSTGRES_PASSWORD` plus both database names `POSTGRES_DB_DEV`/`POSTGRES_DB_PROD`, and `CLOUDAMQP_URL` (a credential) with `RABBITMQ_EXCHANGE`/`RABBITMQ_QUEUE`/`RABBITMQ_ROUTING_PREFIX`, read by the `db` container and by **both** services' config modules. Dev and production use different queues and prefixes. The single copy of each secret in the repo | ❌ gitignored |
| `node-service/.env.dev`                                                  | This service's **own** config - `PORT`, retry settings, and its `DB_HOST`/`DB_PORT`                                                                                                                                                                   | ❌ gitignored |
| `frontend/.env.dev`                                                      | The front end's four settings, explained in `frontend/.env.example`. It never receives the shared credentials. Compose overrides `SERVER_URL` with `http://backend:3000` | ❌ gitignored |
| `python-rule-service/.env.dev`                                           | Same idea for the Python service - `LOG_LEVEL` and its own `DB_HOST`/`DB_PORT`                                                                                                                                                                        | ❌ gitignored |
| `.env.prod` / `node-service/.env.prod` / `python-rule-service/.env.prod` / `frontend/.env.prod` | Same split, production values (`ENV=production`, `DB_USE_EXPONENTIAL_BACKOFF=true`); the password is a placeholder until a real prod deployment exists                                                                                                | ❌ gitignored |




#### Connection strings are assembled, not stored

No `.env` file holds a ready-made connection URI. Each service builds its own at startup from the shared `POSTGRES_*` credentials, its own `DB_HOST`/`DB_PORT`, and **the database name selected by** `ENV`:

```
postgresql://<POSTGRES_USER>:<POSTGRES_PASSWORD>@<DB_HOST>:<DB_PORT>/<POSTGRES_DB_DEV | POSTGRES_DB_PROD>
```

`[node-service/src/main/env.ts](node-service/src/main/env.ts)` does this for Node; `[python-rule-service/src/main/settings.py](python-rule-service/src/main/settings.py)` does the same for Python, differing only in the driver-specific `postgresql+psycopg` scheme (a constant in the code, not a variable - it describes which library the service imports).

#### `ENV` selects the database

Both database names are declared together in the root `.env.*`, and each service picks between them at startup - Node via `selectDatabaseName()`, Python via the `Settings.database_name` property. Credentials, host and port are shared, because both databases live on the same server; the name is the only part that varies. Each compose file passes the matching name to the `db` container as `POSTGRES_DB`, so the database the container creates is always the one the services look for.

Keeping the choice in code rather than in "which `.env` file happened to load" is what makes it testable: `[node-service/tests/unit/main/env.test.ts](node-service/tests/unit/main/env.test.ts)` proves `dev` and `production` resolve to different databases with no Docker and no server running. Only the name for the *current* `ENV` is required, so a dev machine never needs the production database name.

#### Start-up rules that keep dev and production apart

Both services check these when they start and **refuse to run** if one is broken. Anyone writing a new `.env.dev` / `.env.prod` must follow them:

| Setting | Rule | Why |
|---|---|---|
| `POSTGRES_DB_DEV` / `POSTGRES_DB_PROD` | Must be **different** when both are set | Both databases share one server, user and password - the name is the only separation |
| The database name `ENV` selects | Ends in `_prod` when `ENV=production`; must **not** when `ENV=dev` | Covers a single name set for the wrong environment, which the comparison above cannot see (the other environment's name is optional) |
| `RABBITMQ_QUEUE` | Ends in `.prod` when `ENV=production`; must **not** when `ENV=dev` | Both environments share one CloudAMQP vhost and exchange |
| `RABBITMQ_ROUTING_PREFIX` | Ends in `-prod` when `ENV=production`; must **not** when `ENV=dev` | With a direct exchange, two queues bound with the same key *both* get every message - a differing queue name alone is not enough |

Current values: databases `firewall_dev` / `firewall_prod`; broker dev `noammazouz.rules` / `noammazouz`, production `noammazouz.rules.prod` / `noammazouz-prod`. The production queue and its three bindings (`noammazouz-prod.rule.create` / `.rule.delete` / `.rule.status`) must be created by hand in the CloudAMQP UI; nothing in the code creates them. **On 2026-11-22 the production queue did not exist** (it was created by hand earlier and most likely expired after 28 days unused - CloudAMQP's `expires` policy); recreate it and its bindings before a production deployment, step by step in [`docs/BROKER_SETUP.md`](docs/BROKER_SETUP.md). Because `ENV` comes from the service's own `.env.*` and the broker names from the root one, the broker rule also catches a service started with the wrong (or a missing) `ENV`.

If `ENV` is unset it defaults to `dev`, and the service logs a warning at startup - a dev default can never route traffic *to* production, but a production deploy that forgets `ENV` would otherwise write into the dev database silently.

Why parts rather than one URI:

- **One place to rotate the password.** It previously appeared pre-joined inside three `.env` files *and* twice more in the compose files; now it lives only in the root `.env.`*.
- **Only the differing part varies.** Host/port are the sole values that change between environments, so those are the only per-service entries.
- **Credentials are escaped, not concatenated.** User, password and database name are percent-encoded, so a password containing `@`, `:` or `/` cannot redraw the URI's boundaries and silently redirect the client. `DB_HOST` is validated against a strict character set for the same reason.
- **The password stays out of logs.** Both services expose a redacted companion (`DATABASE_URI_REDACTED`) built with the password simply omitted - not by pattern-matching the finished URI, so there is no pattern that can fail to match. Python additionally types the password as `SecretStr`, keeping it out of `repr()` and `model_dump()`.



### Development

Project-level commands are plain `docker compose`, run **from the `firewall/` folder**. They are
not wrapped in npm scripts on purpose: these commands orchestrate Postgres and the Python
service as well as the Node one, so requiring a Node package manager to start them would
make `npm` a prerequisite for operating a stack that Docker is supposed to make
self-sufficient.

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build   # everything: API on http://localhost:3000, front end on http://127.0.0.1:3001
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db        # just the database
docker compose --env-file .env.dev -f docker-compose.dev.yml down            # stop (keeps the db_data volume)
docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm test   # Node suite in a one-off container - can time out under load, see Testing
```

Both flags are required every time. `-f` because the compose files are not named
`compose.yaml`, and `--env-file` because the `db` service interpolates
`${POSTGRES_DB_DEV}`. Omitting `--env-file` does **not** fail: the variable resolves to an
empty string, and the Postgres image then names the database after `POSTGRES_USER`, so you
get a running container with the wrong database. Setting these as Compose defaults in a
root `.env` does not work either - `COMPOSE_ENV_FILES` *replaces* `.env` rather than
redirecting it, so `COMPOSE_FILE` stops being read the moment you set it.
`docker-compose.dev.yml` targets the Dockerfile's `builder` stage (full dev toolchain) and bind-mounts the whole project into the container, so any edit - source, tests, lint/jest config - takes effect immediately. `nodemon --legacy-watch` handles the hot reload (`--legacy-watch` because Docker's bind-mount file events don't reliably reach the default watcher, especially on Windows hosts). Postgres is reachable from the host at `localhost:5433` (DBeaver, pgAdmin, etc.) to avoid colliding with a locally-installed Postgres. **In pgAdmin, register the server as host `localhost`, port `5433`** - not the default 5432: a native Postgres on 5432 can hold an old `firewall_dev` (drizzle-built, without `processed_operations`), and you would be looking at the wrong database (found during the Project 9 end-to-end trace).

The `frontend` container works the same way: `./frontend` is mounted over `/app`, and a saved change shows up after a few seconds. Next.js finds it by polling, which only this compose file switches on (`WATCH_POLLING`). `node_modules` and `.next` are anonymous volumes, so after a change to `frontend/package-lock.json` run `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build -V frontend`.

Since `node-service/` is bind-mounted, every `package.json` script is runnable against the live dev container, not just `dev`/`test`. The mount is `./node-service:/app`, so `/app` *is* the service directory and the container's `WORKDIR` already points at the `package.json` - no `-w` needed:

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml exec backend npm run <script>
```

e.g. `db:seed`, `lint`, `lint:fix`, `format`, `test:connection` all work this way (`DB_HOST` inside the container is already `db`, not `localhost`, so the assembled connection string points at the compose service).

### Running locally (faster iteration)

The application can also run directly on the host, against the containerised database. This is a development convenience, not a second deployment target - anything production-shaped still runs in Docker.

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db   # database only
cd node-service && npm run dev                                          # app on the host
```

The front end can run on the host too, see [The website](#the-website).

The Python consumer can run on the host the same way (Git Bash; `venv/bin/python` outside Windows). `PYTHONPATH=src` is required here - pytest gets it from `pyproject.toml` and the Dockerfile sets it, but a bare `python -m main` does not:

```bash
cd python-rule-service
set -a; source ../.env.dev; source .env.dev; set +a
PYTHONPATH=src venv/Scripts/python -m main      # Ctrl+C stops it cleanly, exit 0
```

⚠️ With the real `.env.dev` this connects to CloudAMQP and **consumes whatever is in the queue, writing rows** - check the queue's *Ready* count in the management UI first. Both services need the four broker settings, and Node refuses to start without them. An *unreachable* broker is different: Node logs `Message broker unavailable at startup - starting degraded`, starts anyway, answers `POST /api/firewall/ips` with **503** `MESSAGE_BROKER_UNAVAILABLE`, and reconnects on the next publish (one attempt per request, 5 s timeout, no backoff).

Why bother: the same Windows bind-mount slowness that forces `--legacy-watch` also makes everything else slow. The full test suite takes **~107s on the host versus ~433s in the container** - the same suite, 4x the wall clock (measured when it was 155 tests; it is 653 now). The tests need no database at all (`POSTGRES_`* are optional, and the config tests construct their own environment), so `npm test` runs on the host with no setup whatsoever.

How the configuration works in both places: `[src/main/env.ts](node-service/src/main/env.ts)` loads the `.env.dev` of the `firewall/` folder (shared credentials) and `node-service/.env.dev` (this service's `DB_HOST`/`DB_PORT`), which is why `DB_HOST=localhost` and `DB_PORT=5433` live in the latter - the host-side view of the db container. Inside Compose those same two values are overridden to `db` and `5432` by the compose file's `environment:` block, and **dotenv never overwrites a variable that is already set**, so the container keeps Compose's values and the host gets the file's. One set of files, both environments, no duplicated password.

### Debugging (breakpoints and variable inspection)

Both services can be stepped through in VS Code / Cursor. The editor configuration is checked in under `.vscode/`:

| File | What it does |
|---|---|
| `launch.json` | The five debug configurations listed below |
| `settings.json` | Points the Python extension at `python-rule-service/venv`, enables pytest discovery, fixes Pylance's import resolution |
| `extensions.json` | Recommends the extensions the configurations need |

**Required extensions** (both Microsoft; the first installs the second as a dependency): **Python** (`ms-python.python`) gives you the Testing panel and interpreter selection, and **Python Debugger** (`ms-python.debugpy`) is what `"type": "debugpy"` in `launch.json` resolves to. It bundles its own copy of debugpy, which is why nothing needs installing for host-side debugging. Nothing extra is needed for the Node side — VS Code debugs Node out of the box.

| Configuration | Attaches to | Port | Blocks until you attach? |
|---|---|---|---|
| Docker: Attach to backend | `backend` container (`node --inspect`) | 9229 | No |
| Docker: Attach to tests | `test-debug` service (`node --inspect-brk` + Jest) | 9230 | **Yes** |
| Local: backend (ts-node) | a host process it launches itself | — | n/a |
| Docker: Attach to python-rule-service | `python-rule-service` container (`debugpy --listen`) | 5678 | No |
| Docker: Attach to python-rule-service (startup) | `python-rule-service-debug` (`debugpy --wait-for-client`) | 5679 | **Yes** |

#### Node backend

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build
```

Set a breakpoint in `node-service/src/...`, press **F5 → "Docker: Attach to backend"**, then send a request (`curl http://localhost:3000/health`). Nodemon restarts the process on every save and the config has `"restart": true`, so the debugger reattaches by itself.

To debug on the host instead — no container, no `npm run dev` to type, since the configuration launches the process itself:

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db   # database only
```

Then **F5 → "Local: backend (ts-node)"**. Stop the `backend` container first or the two collide on port 3000.

#### Jest tests

`--inspect-brk` pauses before the first test, so nothing can finish before you connect. `--service-ports` is required, because `docker compose run` ignores `ports:` without it:

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm --service-ports test-debug
```

Then **F5 → "Docker: Attach to tests"**. On the host, which is roughly 4x faster: `cd node-service && node --inspect-brk node_modules/.bin/jest --runInBand`.

#### Python service

> **Attaching to the running container only catches work that happens after you attach.** `main()` finishes startup in milliseconds and the process then waits inside the RabbitMQ consumer's event loop, so a late attach cannot break on `bootstrap()` or settings validation - and nothing executes again until a message arrives on the queue. Use one of the two routes below to see the startup path, or set a breakpoint in `src/adapters/inbound/rabbitmq/handler.py` and publish a message.

**Route A — step through startup.** Reaches `bootstrap()`, settings validation and `wait_for_database()`, which a late attach can never catch:

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml --profile debug up -d python-rule-service-debug
```

The container now logs nothing at all and executes nothing — `--wait-for-client` blocks before the first line of `main()`. Set a breakpoint in `src/main/__main__.py`, press **F5 → "Docker: Attach to python-rule-service (startup)"**, and it fires immediately. Clean up when finished:

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml --profile debug rm -sf python-rule-service-debug
```

**Route B — step through the domain logic under a test.** This is where the interesting variable flow lives (`domain/entities.py`, `main/boundary.py`, and the message handler in `adapters/inbound/rabbitmq/handler.py`, which is tested with a fake message and no broker), and it needs no containers except the database:

1. Ctrl+Shift+P → **Python: Select Interpreter** → `python-rule-service/venv/Scripts/python.exe`. `settings.json` already names it, but the venv sits one level below the workspace root so automatic discovery never finds it — select it once by hand.
2. Open the **Testing** panel (flask icon). 669 tests appear under `tests/unit` and `tests/integration`.
3. Right-click any test → **Debug Test**. Breakpoints in the source it calls will hit.

The `tests/integration` tests need the database up (`up -d db`); the unit tests need nothing.

#### Three things that silently break breakpoints

- **Path mapping.** Compose bind-mounts `./node-service` to `/app`, so a Node attach config needs `"localRoot": "${workspaceFolder}/node-service"` — pointing it at the `firewall/` folder maps `/app/src/...` to a path that does not exist, and every breakpoint stays a hollow grey circle with no error printed anywhere. The Python configs map `python-rule-service/src` to `/app/src` for the same reason (`PYTHONPATH=/app/src`). **A solid red dot means bound; hollow grey means the debugger could not find your file.**
- **Frozen modules.** CPython 3.11+ ships a precompiled stdlib that `pydevd` cannot instrument, and debugpy warns at startup that it may miss breakpoints. The compose command passes `-Xfrozen_modules=off`.
- **Wrong interpreter.** The system `C:\Python314` install has none of this project's dependencies. To check which one a shell is using: `python -c "import sys; print(sys.prefix != sys.base_prefix)"` — `True` means a virtualenv is active. Do not judge by `sys.executable` or by paths in a stack trace: a venv reuses the base interpreter's standard library, so `C:\Python314\Lib\...` appears in tracebacks *from inside the venv too*.

#### Security note

Every debugger port is published as `127.0.0.1:<port>:<port>`, not `<port>:<port>`. An open inspector or DAP port is unauthenticated arbitrary code execution for anyone who can reach it, and the short form binds `0.0.0.0` — the whole LAN. `docker-compose.prod.yml` publishes no debugger port at all, and `debugpy` lives in `python-rule-service/requirements-dev.txt`, installed only by the Dockerfile's `development` stage, so it never reaches the production image.

### Production

> **🚫 Do not deploy to production yet.** Identity must be checked before format on every write route
> (user ruling A, 2026-12-03): today the five write handlers run the Zod check first and read `X-User-Id`
> second, and `X-User-Id` is itself an unauthenticated header. Both are listed as production blockers in
> "After Project 9" (`docs/plans/project9-ralph-plan.md`, rows 1 and 1a).

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build   # API on http://localhost:3000, front end on http://127.0.0.1:3001
docker compose --env-file .env.prod -f docker-compose.prod.yml down            # stop and remove the containers; the db_data volume stays (only `down -v` removes it)
```

Before any production run, `.env.prod` needs a **real, unique** `POSTGRES_PASSWORD` - a copied `.env.example` keeps its placeholder, and nothing checks for it.

`docker-compose.prod.yml` targets the `production` stage (no dev tooling, no source mount, runs as a non-root user), sets `restart: unless-stopped`, gates `backend`'s startup on a real Postgres healthcheck (`pg_isready`) in addition to the app's own connection-retry logic, runs the one-shot `migrate` service before `backend` and `python-rule-service` start (see "Database schema" below), applies modest CPU/memory limits, and does **not** expose Postgres's port to the host - nothing outside the Docker network should reach production Postgres directly. `frontend` starts after `backend` is healthy and is published on `127.0.0.1` only, because it has no login yet.

### Database schema (alembic)

The Python service owns the schema.

**With Docker Compose (dev and prod) there is no manual step.** Both compose files have a one-shot
`migrate` service (the Python `production` image running `python -m alembic upgrade head`). Every
`up` starts it once `db` passes its `pg_isready` healthcheck. `backend` and `python-rule-service` start
only after it exits 0 (`service_completed_successfully`), so a failed migration keeps them down instead
of letting them start on an old schema. On a volume already at head it applies nothing and exits 0.
Check it with `docker compose … ps -a` (`migrate exited 0`) and `docker compose … logs migrate`. The log
shows alembic's `Running upgrade X -> Y` lines for each migration it applied, and only
`Context impl PostgresqlImpl.` when the database was already at head.

**Dev only: the `seed` service (spec 33).** After `migrate`, `docker-compose.dev.yml` runs a second one-shot
service, `seed` (`npm run db:seed`, the backend's `builder` image). It upserts user 1 with an
explicit id (since spec 33a) and resyncs the `users` id sequence in the same transaction, because every write names a
user and `rules.user_id` references `users.id`: a deleted user 1 is recreated as 1, and the next ordinary insert gets
the next free id. On a seeded database it logs `Seed: user 1 already present - nothing to do`, writes nothing and
exits 0, so a second `up` adds no user. `backend` starts
only after it exits 0. The production file has no `seed` service: the seed user has a fixed test password.

**Host-only (no compose), e.g. against the dev database on port 5433:** run from `python-rule-service/`
with the env vars sourced (`set -a; source ../.env.dev; source .env.dev; set +a`). `ENV` selects the
database, so check the target first:

| Command | What it does |
|---|---|
| `python -m alembic upgrade head` | Apply all migrations (`0001_baseline`, `0002_processed_operations`, `0003_rule_direction`) |
| `python -m alembic current` | Show the database's revision - expect `0003_rule_direction (head)` |
| `python -m alembic stamp 0001_baseline` | Mark a database drizzle already built as the baseline, without running it |
| `python -m alembic history` | List revisions |

`0003_rule_direction` (spec 31) adds `rules.direction` (`src` / `dst` / `any`, default `any`; the Python service accepts it on an IP create, Node sends it since spec 32). The unique key `(user_id, type, value)` is unchanged.

The consumer refuses to start (`DATABASE_SCHEMA_OUTDATED`) if the database is not at head.
Revisions are written by hand - no autogenerate.

### Logging

Both environments log structured output to **stdout only** (never to files inside the container) - dev is colorized/readable, prod is JSON. This lets `docker compose logs` capture output uniformly in both environments:

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml logs -f backend
docker compose --env-file .env.prod -f docker-compose.prod.yml logs -f backend
```

`node-service`'s own scripts. These are service-level, and are run **inside the
container** (see the `exec` form above) - project orchestration is the plain
`docker compose` commands in the sections above, not npm:


| Script                            | Description                                                       |
| --------------------------------- | ----------------------------------------------------------------- |
| `npm run dev`                     | (inside the container) start with hot reload                      |
| `npm run build`                   | (inside the container, build stage) compile TypeScript to `dist/` |
| `npm start`                       | (inside the container) run compiled production build              |
| `npm test`                        | Run all tests                                                     |
| `npm run test:watch`              | Run tests in watch mode                                           |
| `npm run test:coverage`           | Run tests with coverage report                                    |
| `npm run test:system`             | Happy-flow system test against the **running stack** (spec 35)    |
| `npm run lint` / `lint:fix`       | Check/fix code quality with ESLint                                |
| `npm run format` / `format:check` | Format/check formatting with Prettier                             |
| `npm run db:seed`                 | Create dev user 1 if missing (idempotent; compose's dev `seed` service runs it on every `up`) |
| `npm run test:connection`         | Test DB connection retry (Stop and Wait + Exponential Backoff)    |




## API Endpoints



### Base URL

```
http://localhost:3000/api/firewall
```



### 1. Add IP Rules

**POST** `/ips`

Queue IPv4 addresses for the blacklist or whitelist. The request is validated, published to RabbitMQ and **accepted**; the Python service writes the rows afterwards.

**Request:** (header `X-User-Id` is required)

```json
{
  "values": ["1.1.1.1", "2.2.2.2"],
  "mode": "blacklist",
  "direction": "any"
}
```

`direction` (optional, IP rules only) is `"src"`, `"dst"` or `"any"` and defaults to `"any"`; anything else is **400** before anything is published. Domain and port rules have no direction: a `direction` sent to `/domains` or `/ports`, whatever its value, is **400** `VALIDATION_ERROR`. `GET /rules` returns `direction` on every rule.

**Response (202 Accepted):**

```json
{
  "status": "accepted",
  "operation_id": "877ceaea-0b1c-4d35-9a1e-4f2f3e6a9c10"
}
```

> ⚠️ **Breaking change from `[2.x]`:** this endpoint used to answer **201** with the created rules and their database ids. It cannot any more - Node is no longer the writer and does not know the ids. **202 means "validated, confirmed by the broker and routed to the queue", not "committed".** Read the result back with `GET /rules?type=ip`; a duplicate of an existing rule is skipped by Python and is no longer reported back to the caller (the old 200 / 201 `partial_success` answers are gone for IPs).

| Status | Meaning |
| ------ | ------- |
| 202 | Validated and confirmed by the broker; body carries `operation_id` |
| 400 | Bad request shape, bad `mode`, a malformed IPv4, or more than 100 `values` - **nothing is published**. A body that is not valid JSON answers `INVALID_JSON` |
| 413 | Request body over the 100 KB limit (`PAYLOAD_TOO_LARGE`) - nothing is published |
| 503 | The broker is unreachable, did not confirm the publish, or returned it as unroutable (`MESSAGE_BROKER_UNAVAILABLE`) |



### 2. Add Domain Rules

**POST** `/domains`

Queue domain names (no protocol/path/port) - validated, published as a `create_rules` command of type `domain`, and **accepted**. The command carries each domain **normalized** (trimmed, lower-cased), the form Python stores.

**Request:** (header `X-User-Id` is required)

```json
{
  "values": ["example.com", "malware.net"],
  "mode": "blacklist"
}
```

**Response (202 Accepted):** the same body as `POST /ips` - `{"status": "accepted", "operation_id": "<uuid>"}`.

> ⚠️ **Breaking change in `5.0.0` (Project 9):** this endpoint used to answer **201** (or **200** "all duplicates" / `partial_success`) with the created rules. Duplicates and an unknown user are now Python's asynchronous outcomes, logged with the `operation_id`.



### 3. Add Port Rules

**POST** `/ports`

Queue ports (integers 1-65535) - validated, published as a `create_rules` command of type `port`, and **accepted**.

**Request:** (header `X-User-Id` is required)

```json
{
  "values": [22, 443],
  "mode": "blacklist"
}
```

**Response (202 Accepted):** the same body as `POST /ips` - `{"status": "accepted", "operation_id": "<uuid>"}`.

> ⚠️ **Breaking change in `5.0.0`:** previously **201** / **200** with the created rules.



### 4. Get Rules

**GET** `/rules?type={ip|domain|port}`

Get all rules, optionally filtered by type.

**Response (200):**

```json
{
  "ips": {
    "blacklist": [...],
    "whitelist": [...]
  },
  "domains": {
    "blacklist": [...],
    "whitelist": [...]
  },
  "ports": {
    "blacklist": [...],
    "whitelist": [...]
  }
}
```



### 5. Remove Rules

**DELETE** `/rules`

Queue the removal of rules by ID - published as a `delete_rules` command and **accepted**.

**Request:** (header `X-User-Id` is required)

```json
{
  "ids": [1, 4, 6]
}
```

**Response (202 Accepted):** the same body as `POST /ips` - `{"status": "accepted", "operation_id": "<uuid>"}`.

> ⚠️ **Breaking change in `5.0.0`:** previously **200** with the removed rules, **207** `partial_success` with `notFound`, or **404** `RULES_NOT_FOUND`. Node cannot know which ids exist any more: Python deletes the user's own rules among them, logs the ids it did not find, and rejects the command as `RULES_NOT_FOUND` (asynchronously, in its log) only when none matched. Read the result back with `GET /rules`.



### 6. Update Rule Status

**PATCH** `/rules/status`

Queue an activate / deactivate of rules by ID - published as a `set_rule_status` command and **accepted**.

**Request:** (header `X-User-Id` is required)

```json
{
  "ids": [3, 5],
  "active": false
}
```

**Response (202 Accepted):** the same body as `POST /ips` - `{"status": "accepted", "operation_id": "<uuid>"}`.

> ⚠️ **Breaking change in `5.0.0`:** previously **200** / **207** / **404**, as for `DELETE /rules`.

**Status codes of all five write routes** (`POST /ips`, `POST /domains`, `POST /ports`, `DELETE /rules`, `PATCH /rules/status`):

| Status | Meaning |
| ------ | ------- |
| 202 | Validated, published, **confirmed and routed to the queue** by the broker; body carries `operation_id`. Not yet written. |
| 400 | Malformed request - bad shape, bad `mode`, an invalid IPv4 / domain / port, an id outside 1..2 147 483 647, more than **100** `values` / `ids`, missing `X-User-Id` - **nothing is published**. A body that is not valid JSON answers `INVALID_JSON` (fixed message, the body is never echoed) |
| 413 | Request body over Express's default 100 KB limit - `PAYLOAD_TOO_LARGE`, nothing is published |
| 503 | The broker is unreachable, did not confirm, or returned the message as unroutable (no queue bound for its routing key) - `MESSAGE_BROKER_UNAVAILABLE` |



## Validation & Error Handling



### Validation Rules

- **mode**: Must be `"blacklist"` or `"whitelist"`
- **values**: Non-empty array of at most **100** items, counted as sent (duplicates count)
- **IPs**: Valid IPv4 format (e.g., `192.168.1.1`)
- **Domains**: Two or more labels separated by dots, each 1-63 letters, digits or hyphens and not starting or ending with a hyphen; the last label is not only digits, so `1.2.3.4` is refused; no protocol/path/port (e.g., `example.com`)
- **Ports**: Integer between 1 and 65535
- **ids**: Non-empty array of at most **100** integers, each in 1..2 147 483 647 (`rules.id` is a Postgres `serial`)
- **active**: Boolean (`true` or `false`)
- **Duplicates**: Skipped by the Python service when it applies the command (same user + type + value), not reported back over HTTP



### HTTP Status Codes


| Code | Description                           |
| ---- | ------------------------------------- |
| 200  | `GET /rules` and `/health`            |
| 202  | Accepted for processing - every write route (published and routed, not yet written) |
| 400  | Validation failure or malformed input; a body that is not valid JSON is `INVALID_JSON` (fixed message, never echoed) |
| 413  | `PAYLOAD_TOO_LARGE` - request body over Express's 100 KB limit, nothing is published |
| 403  | `CORS_ORIGIN_DENIED` - the request's `Origin` is not an allowed origin (fixed message, the origin is never echoed; no `Access-Control-Allow-Origin`) |
| 404  | `ROUTE_NOT_FOUND` - no route matches the path and method (fixed message, the path is never echoed) |
| 429  | `RATE_LIMIT_EXCEEDED` - over the per-IP limit for 15 minutes: writes (POST / PATCH / DELETE) 100, reads (GET / HEAD) 1000, separate counters |
| 500  | Internal server error                 |
| 503  | Message broker unavailable, or the command could not be routed to the queue (write routes) |




### Error Response Format

```json
{
  "status": "error",
  "code": "INVALID_PORT",
  "message": "Invalid port: 70000. Ports must be integers between 1 and 65535."
}
```



## Testing

✅ **653 Node tests** covering all layers, at **100% statement coverage** (`npx jest --coverage`; `coverageThreshold` in `jest.config.js` fails the run below 100) (plus 497 in `frontend/` and 669 in `python-rule-service/` — see [TESTING.md](docs/TESTING.md)):

**System test (needs the live stack, not part of `npm test`):** `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build`, then `cd node-service && npm run test:system`. It creates, deactivates and deletes one IP rule (`203.0.113.110`) through the real gateway, the CloudAMQP broker, `python-rule-service` and the database, polling `GET /rules` for each result (30 s per step). A step that times out names the step and its 202 `operation_id`, with a hint per step: `self-heal` / `create` ask whether `python-rule-service` is running and bound to the queue; `deactivate` / `delete` say the consumer already applied the create, so the command was published or applied wrongly - look for that `operation_id` in the `python-rule-service` logs (the backend logs the request line, not the id). Every request has a 10 s timeout (`REQUEST_TIMEOUT_MS`): a gateway that accepts the connection and never answers fails with "the gateway did not answer within 10 s", not jest's bare timeout. Env: `SYSTEM_TEST_BASE_URL` (default `http://localhost:3000`), `SYSTEM_TEST_USER_ID` (default `1`, the seeded user). It consumes real queue messages.

- **Domain layer**: 150 tests (value objects validation, a ReDoS check that compares an input with one twice as long, incl. the 93-case cross-language contract `contracts/value-object-cases.json` shared with the Python service)
- **Application layer**: 44 tests (`GetRulesUseCase`, and the five `Publish…UseCase`s: every value validated before an id is generated, domains normalized, each built command deep-equal to its `contracts/commands/valid/` file)
- **Integration/E2E API tests**: 264 tests (full request/response cycle; a malformed or oversized body -> 400 `INVALID_JSON` / 413 `PAYLOAD_TOO_LARGE`, an unknown route -> 404 `ROUTE_NOT_FOUND`, never echoing input; every write route: 202 + `operation_id`, 400 + nothing published for each malformed case, the 100-item bound incl. the five `*_too_many*.json` contract files, 503 on a failed publish, and the routing key per command family through the real publisher; `GET /rules` rejecting an unknown `?type=` (without repeating it) or a missing identity with 400; HTML refused as a domain; a foreign `Origin` -> 403 `CORS_ORIGIN_DENIED` on every method incl. the `OPTIONS` preflight, no CORS header, nothing published, logged at `warn` without the origin)
- **HTTP adapter**: 15 tests (`isBodyParserError` - accepts only the two body-parser error types it answers; `CorsOriginDeniedError` - fixed code and message)
- **Persistence**: 30 tests (`PostgresRuleRepository` row-to-rule mapping incl. `direction`; the `Database` singleton guard and `init()` idempotence; the connection retry loop - fixed and exponential waits, giving up after `DB_MAX_RETRIES` - and non-empty connection-failure messages; `QueryLogger` logging no parameter values; the Drizzle `rules` foreign key and unique index)
- **Messaging adapter**: 41 tests (`RabbitMqCommandPublisher` with `amqplib` mocked - no broker connection; lazy single-flight reconnect, a failed attempt closes the connection it opened, `error`/`close` events, connect timeout, `mandatory` + `messageId`, an unroutable `basic.return` -> 503 matched by `messageId`, one routing key per command type; a late event from a replaced channel is ignored, a stale connection that will not close is only warned about)
- **Broker startup**: 6 tests (`connectOrStartDegraded`, missing settings still fail fast, every routing key resolved at build time) (the HTTP test of the 503 with the broker unavailable, `brokerUnavailable.test.ts`, is counted under Integration)
- **Configuration**: 47 tests (`ENV`-keyed database selection, broker settings, missing-variable errors, credential encoding and redaction, the `.env` loading outside test mode, the validation-failure `exit(1)`) - these run with no Docker and no database, so the dev/prod split is provable without starting anything
- **Logger**: 26 tests (dev/production level and format, control characters shown as text in the dev format, the `console.*` takeover and `restoreConsole`, circular objects)
- **Rate-limit constants**: 3 tests (`CONSTANTS.RATE_LIMIT`: write 100, read 1000, read more than 5x the agent's 180 polls per window)
- **Routing contract**: 6 tests (`ROUTING_SUFFIXES` equals `contracts/routing-keys.json`, which Python's `test_routing_key_contract.py` checks too)
- **Architecture guard**: 11 tests (`noRuleWrites.test.ts` - no `rulesTable` insert/update/delete anywhere in `src/`, the one allowed write is the seed's `usersTable` insert, and `RuleRepositoryPort` has no write method at the type level)
- **Postman files**: 9 tests (`tests/unit/docs/postmanCollection.test.ts` - `docs/postman/` is valid v2.1 JSON, the environment has exactly `baseUrl` and `userId`, every route `firewallRoutes` registers plus `/health` has a request with a `pm.test` script, every write checks 202 + `operation_id`, a negative request checks 400 + `code`, no secret in either file)

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm test                         # Node suite in a one-off container (see the note below)
docker compose --env-file .env.dev -f docker-compose.dev.yml exec backend npm run test:watch     # Watch mode
docker compose --env-file .env.dev -f docker-compose.dev.yml exec backend npm run test:coverage  # Coverage report
```

**The test gate is the host run** - `cd node-service && npm test`, or `./scripts/test-all.sh` / `.\scripts\test-all.ps1`
for all projects. The containerised `run --rm test` runs the same 653 Node tests, but on Windows bind mounts it
can show a few wall-clock timeouts under load (measured 2026-12-16: 584/585, 580/584, 584/585 - every failing
suite passes alone; carried, user ruling Q26). Treat a red container run as "re-run on the host", not as a failure.

All tests pass and follow hexagonal architecture principles. Includes tests for:

- ✅ Every write route publishes exactly one command, or nothing at all on a 400
- ✅ Node never writes the `rules` table (architecture guard)
- ✅ Domain validation requiring extensions
- ✅ Comprehensive use-case coverage (IPs, domains, ports, get, update, delete)

See `[docs/TESTING.md](docs/TESTING.md)` for complete testing guide.

### Postman

`docs/postman/` holds a Postman collection (`firewall.postman_collection.json`, v2.1) and the `dev` environment (`dev.postman_environment.json`: `baseUrl` = `http://localhost:3000`, `userId` = `1`; no secrets). It has a request with a test script for every endpoint, in folders that the Collection Runner executes top to bottom: Health, Create, Read, Update, Delete, Negative.

1. Start the stack: `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build` (the seeded user `1` and the Python consumer must be up - creates are asynchronous).
2. In Postman: **Import** -> select both files from `docs/postman/`, then pick the **dev** environment in the top-right selector.
3. Right-click the collection -> **Run collection** (Collection Runner), keep the folder order, **Run**. Every test should be green and the Runner leaves no rule behind (it uses `203.0.113.120`, `closeout-postman.example.test` and port `59120`).

A `202` means *published, not written*, so the Read folder waits for the create with a bounded retry (up to 10 tries, 500 ms apart, via `pm.execution.setNextRequest` on the same request); on the last try the test fails with a message instead of looping. `GET /rules` answers grouped by type (`{"ips": {"blacklist": [], "whitelist": []}, ...}`), not an array. There is no `newman` (no new dependency): the Collection Runner is the manual check.

### Manual API Testing

See `[docs/API_EXAMPLES.md](docs/API_EXAMPLES.md)` for complete curl examples.

Quick test:

```bash
# Health check
curl http://localhost:3000/health

# Add IPs
curl -X POST http://localhost:3000/api/firewall/ips \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{"values": ["1.1.1.1"], "mode": "blacklist"}'

# Get all rules
curl -H "x-user-id: 1" http://localhost:3000/api/firewall/rules
```



## Architecture Principles



### Hexagonal Architecture (Ports & Adapters)

- **Domain layer** is framework-agnostic (no Express imports)
- **Application layer** defines interfaces (ports)
- **Adapters** implement interfaces (HTTP, persistence)
- **Dependency injection** at startup (index.ts)



### SOLID Principles

- Single Responsibility: Each class has one job
- Dependency Inversion: Depend on interfaces, not implementations
- Type safety: Full TypeScript coverage



## GitHub Flow

1. Keep `main` production-ready
2. Create feature branch: `git checkout -b feature/add-logging`
3. Commit and push: `git push -u origin feature/add-logging`
4. Open pull request into `main`
5. Merge after review
6. Delete feature branch



## Documentation


| File                                                               | Description                          |
| ------------------------------------------------------------------ | ------------------------------------ |
| `[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)`                     | Final command flow (Mermaid), who owns what, why one writer, why 202 is not committed |
| `[docs/BROKER_SETUP.md](docs/BROKER_SETUP.md)`                     | CloudAMQP exchange / queue / bindings: who creates what, the 28-day expiry, how to rebuild |
| `[docs/QUICK_START.md](docs/QUICK_START.md)`                       | Fast setup and first requests        |
| `[docs/TESTING.md](docs/TESTING.md)`                               | Testing guide                        |
| `[docs/API_EXAMPLES.md](docs/API_EXAMPLES.md)`                     | Curl examples for all endpoints      |
| `[docs/BUILD_PROCESS.md](docs/BUILD_PROCESS.md)`                   | TypeScript build / `dist/` explained |
| `[docs/IMPLEMENTATION_SUMMARY.md](docs/IMPLEMENTATION_SUMMARY.md)` | What was built and why               |
| `[docs/AI convestion.txt](docs/AI%20convestion.txt)`               | AI session conversation log          |
| `[CHANGELOG.md](CHANGELOG.md)`                                     | Version history                      |




## Notes

- Rules are persisted in PostgreSQL (survive `docker compose down`, not `down -v`). Since 5.0.0 the Python service is the only writer (SQLAlchemy, schema owned by alembic); Node reads them through Drizzle ORM for `GET /rules`
- Request logging uses Winston, always to stdout (`docker compose logs`) - colorized in dev, structured JSON in prod

