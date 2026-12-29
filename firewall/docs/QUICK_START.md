# Quick Start Guide

## Run the Server

Copy each `.env.example` to `.env.dev` and fill in real values first - in the `firewall/` folder (shared database and broker credentials), in `node-service/`, `python-rule-service/` and `frontend/` (each service's own settings). The full from-zero list is the [README's "Run it from zero"](../README.md#run-it-from-zero-dev-stack).

From the **`firewall/` folder**:

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build
```

Both flags are required every time: `-f` because the compose files are not named `compose.yaml`, and `--env-file` because the `db` service interpolates `${POSTGRES_DB_DEV}`. Leaving `--env-file` off does not fail - it silently creates a database with the wrong name.

The API starts on `http://localhost:3000`, the front end on `http://127.0.0.1:3001`. See the [README's Getting Started section](../README.md#getting-started) for the full workflow (prod stack, tests, logs, and the faster host-side dev loop).

That command brings up **four** long-running containers: `frontend` (the web page), `backend` (the API), `db` (Postgres), and
`python-rule-service`. Two more are one-shot. Once `db` is healthy, `migrate` runs
`alembic upgrade head` and exits 0; then `seed` creates dev user 1 if it is missing and exits 0. Only
then do `python-rule-service` (after `migrate`) and `backend` (after both) start, and `frontend` once `backend` is healthy, so there is no manual
schema or seed step. `ps -a` lists both as `exited 0`, which is expected. The Python service publishes no ports and serves no traffic — it validates
its configuration, confirms Postgres is reachable, logs `service.ready`, then connects to RabbitMQ
(CloudAMQP, via `CLOUDAMQP_URL` in the root `.env.dev`) and consumes the three command families (`create_rules`, `delete_rules`, `set_rule_status`). It
needs real broker credentials, and it writes a row for each valid message it receives. A quiet log
after `consumer.started` just means the queue is empty:

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml logs python-rule-service
```

> **On Windows PowerShell 5.1**, `&&` is a parser error — use `;` or separate lines. And call
> `curl.exe`, not `curl`: bare `curl` is an alias for `Invoke-WebRequest`, which takes different
> flags and will reject the `-H` below.

> **Do not run `npm run dev` while the `backend` container is up.** Both bind port 3000, so the
> host copy fails with `EADDRINUSE`. Stop the container first:
> `docker compose --env-file .env.dev -f docker-compose.dev.yml stop backend`
> The front end is the same with port 3001: `stop frontend` first.

## Run the tests

All 1799 (633 Node + 497 front end + 669 Python), one command (`npm ci` first in `node-service/` and `frontend/`) — it starts the database if it is down:

```bash
./scripts/test-all.sh      # Git Bash / Linux / CI
```
```powershell
.\scripts\test-all.ps1     # Windows PowerShell 5.1
```

See [TESTING.md](./TESTING.md) for the per-service breakdown and which suites need a database.

## Test the API

Every `/api/firewall/*` endpoint requires an **`x-user-id` header** - rules are scoped per user. Without it you get `{"status":"error","code":"VALIDATION_ERROR","message":"User ID is required"}`. The dev stack's `seed` service creates user `1`, used in the examples below; without compose, run `npm run db:seed` from `node-service/` (it is idempotent).

### Smoke test script (all curls at once)
With the dev stack running, from `node-service/`:

```powershell
.\scripts\smoke-test.ps1
```

### 1. Health Check
```bash
curl http://localhost:3000/health
```

Response:
```json
{"status":"ok"}
```

### 2. Add Rules
```bash
# Add IPs to blacklist
curl -X POST http://localhost:3000/api/firewall/ips \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{"values":["1.1.1.1","8.8.8.8"],"mode":"blacklist"}'

# Add domains to blacklist
curl -X POST http://localhost:3000/api/firewall/domains \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{"values":["malware.com","spam.net"],"mode":"blacklist"}'

# Add ports to blacklist
curl -X POST http://localhost:3000/api/firewall/ports \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{"values":[22,23,3389],"mode":"blacklist"}'
```

### 3. View Rules
```bash
# Get all rules
curl -H "x-user-id: 1" http://localhost:3000/api/firewall/rules

# Get only IP rules
curl -H "x-user-id: 1" http://localhost:3000/api/firewall/rules?type=ip
```

### 4. Deactivate Rules
```bash
curl -X PATCH http://localhost:3000/api/firewall/rules/status \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{"ids":[1,2],"active":false}'
```

### 5. Remove Rules
```bash
curl -X DELETE http://localhost:3000/api/firewall/rules \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{"ids":[1,2]}'
```

## Project Structure

```
node-service/src/
├── main/                # Entry point, env config, logger
├── domain/              # Business logic (no dependencies)
├── application/         # Use cases & ports (interfaces)
└── adapters/            # HTTP, database, persistence
```

## Key Files

- `README.md` - Full documentation (project root)
- `docs/API_EXAMPLES.md` - All API examples
- `docs/IMPLEMENTATION_SUMMARY.md` - What was built
- `.cursor/rules/FIREWALL_RULES.md` - Development rules

## Development

Stack commands are plain `docker compose`, run from the **`firewall/` folder** - they orchestrate
Postgres and the Python service too, so they are deliberately not npm scripts:

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build   # start with hot reload
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db        # just the database
docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm test   # Node suite in a container - can time out under load; the host run below is the gate
docker compose --env-file .env.dev -f docker-compose.dev.yml down            # stop the stack
```

Faster loop for day-to-day work - database in Docker, app and tests on the host
(the suite runs ~4x faster there):

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db
cd node-service && npm run dev     # app on the host
cd node-service && npm test        # needs no database at all
```

## Git Workflow

```bash
# Create feature branch
git checkout -b feature/my-feature

# Make changes, commit
git add .
git commit -m "feat: add my feature"

# Push and create PR
git push -u origin feature/my-feature
# Then create PR on GitHub to merge into main
```

## Common Issues

### Server won't start
- Check if port 3000 (backend), 3001 (front end) or 5433 (Postgres) is already in use on the host
- Run `docker compose --env-file .env.dev -f docker-compose.dev.yml logs backend` to see the connection-retry logs

### Validation errors
- IPs must be valid IPv4 (e.g., `192.168.1.1`)
- Domains must not include protocol/path (e.g., `example.com` not `https://example.com`)
- Ports must be 1-65535
- Mode must be `"blacklist"` or `"whitelist"`

## Architecture

Request flow:
```
HTTP Request 
  → Middleware (logger)
  → Controller (validation)
  → Use Case (business logic)
  → Repository (storage)
  → Response
```

Each layer is independent and testable.
