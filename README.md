# FireWall API (firewall-Noammazouz)

RESTful API for managing firewall rules (IPs, domains, ports) with blacklist/whitelist support. Built with **TypeScript**, **Node.js**, and **Express**, following **hexagonal architecture** principles.

Remote: [excellenteam-bootcamp-2026/firewall-Noammazouz](https://github.com/excellenteam-bootcamp-2026/firewall-Noammazouz)

## Features

- ✅ Add/remove firewall rules (IPs, domains, ports)
- ✅ Blacklist/whitelist mode support
- ✅ Activate/deactivate rules without deletion
- ✅ Duplicate rule prevention (same type + mode + value)
- ✅ Proper 404 responses for missing resources
- ✅ PostgreSQL persistence via Drizzle ORM
- ✅ Database connection retry (Stop and Wait / Exponential Backoff), gates server startup
- ✅ Input validation (IPv4, domains, ports)
- ✅ Security-hardened IPv4 validation (rejects leading zeros to prevent octal injection)
- ✅ Standardized JSON error responses
- ✅ Structured logging with Winston
- ✅ CORS configuration (configurable allowed origins)
- ✅ Rate limiting (100 req/15min per IP, configurable)
- ✅ ESLint + Prettier for code quality
- ✅ Comprehensive test suite (142 tests, 113 security-focused)
- ✅ Hexagonal architecture (Ports & Adapters)
- ✅ **Production-ready** for public deployment

## Stack

- **TypeScript** - Type safety
- **Node.js** - Runtime
- **Express** - Web framework
- **PostgreSQL** - Relational database
- **Drizzle ORM** - Type-safe database access & migrations
- **Zod** - Schema validation
- **Winston** - Structured logging
- **CORS** - Cross-origin resource sharing
- **express-rate-limit** - DoS protection
- **Jest** - Testing framework
- **ESLint + Prettier** - Code quality
- **npm** - Package manager
- **Docker** - Containerization (multi-stage build)

## Project Structure

```text
/
  README.md                   # Project overview
  CHANGELOG.md                # Version history
  Dockerfile                  # Multi-stage build (builder -> production)
  .dockerignore                # Build-context exclusions
  docker-compose.yml           # backend + Postgres (db) services
  docs/                       # Guides and documentation
    QUICK_START.md
    TESTING.md
    API_EXAMPLES.md
    BUILD_PROCESS.md
    IMPLEMENTATION_SUMMARY.md
    SECURITY_AUDIT.md          # Security audit report
    AI convestion.txt
  src/                        # Application source code
    main/                     # Entry point & configuration
      index.ts                # Composition root (dependency injection)
      env.ts                  # Environment config with Zod validation
      Logger.ts               # Winston logger singleton
    domain/                   # Core business logic (no dependencies)
      entities/               # FirewallRule
      value-objects/          # IPv4Address, Domain, Port (validation)
      enums/                  # RuleType, RuleMode
      errors/                 # ValidationError, NotFoundError
    application/              # Use cases & ports
      ports/
        in/                   # Driving ports (use-case interfaces)
        out/                  # Driven ports (repository interface)
      use-cases/              # Business logic implementations
    adapters/
      in/http/                # HTTP layer
        controllers/          # Request handlers
        middleware/           # Logging, error handling
        routes/               # Route definitions
        validation/           # Zod schemas
      out/
        persistence/          # PostgresRuleRepository (Drizzle-based)
      database/                # DB connection, retry logic, schema, migrations
        db.ts                  # initDb() - connection + Drizzle client
        connectWithRetry.ts     # Stop and Wait / Exponential Backoff retry
        schema.ts               # Drizzle table definitions
        migrate.ts / seed.ts    # Migration & seed scripts
  tests/                      # Test suites
    unit/                     # Domain & application tests
    integration/              # API integration tests
    fixtures/                 # Test helpers & data
```

### Request Flow
```
HTTP Request 
  → Middleware (logger)
  → Controller
  → Use Case (business logic)
  → Repository (data access)
  → Response
  → Middleware (error handler)
```

## Getting Started

### Prerequisites
- Node.js (v16+)
- npm
- PostgreSQL (running locally or reachable via `DATABASE_URL`)

### Installation
```bash
git clone <repo-url>
cd firewall-Noammazouz
npm install
```

### Environment Configuration
Create a `.env` file:
```bash
ENV=dev                                          # dev | production
PORT=3000                                        # 1-65535

# Database
DATABASE_URL=postgresql://user:password@localhost:5432/firewall_dev

# Database connection retry (Stop and Wait / Exponential Backoff)
DB_CONNECTION_INTERVAL=1000                      # ms, 1000-10000
DB_MAX_RETRIES=10                                # 1-20
DB_USE_EXPONENTIAL_BACKOFF=false                 # false = Stop and Wait, true = Exponential Backoff
```

Run migrations before first start:
```bash
npm run db:migrate
```

### Development
```bash
npm run dev  # Starts server with hot reload (nodemon)
# Logs to console with debug level
```
On startup, the server retries the database connection (per `DB_CONNECTION_INTERVAL`/`DB_MAX_RETRIES`) and only starts listening once connected. Server starts on `http://localhost:3000`

### Production Build
```bash
npm run build   # Compiles TypeScript to dist/
npm start       # Runs compiled JS from dist/
# Logs to logs/error.log and logs/combined.log with info level
```

| Script | Description |
|--------|-------------|
| `npm run dev` | Development mode with hot reload |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled production build |
| `npm test` | Run all tests (115 tests) |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:coverage` | Run tests with coverage report |
| `npm run lint` | Check code quality with ESLint |
| `npm run lint:fix` | Auto-fix lint issues |
| `npm run format` | Format code with Prettier |
| `npm run format:check` | Check code formatting |
| `npm run db:generate` | Generate Drizzle migration files from schema |
| `npm run db:migrate` | Apply migrations to the database |
| `npm run db:seed` | Seed the database |
| `npm run test:connection` | Test DB connection retry (Stop and Wait + Exponential Backoff) |

## Docker

A multi-stage `Dockerfile` builds the API without any dev tooling (TypeScript, ESLint, Jest, etc.) in the final image:
- **`builder` stage**: installs all dependencies, compiles TypeScript (`npm run build`)
- **`production` stage**: installs only production dependencies (`npm ci --omit=dev`), copies the compiled `dist/` output from the builder stage, and runs as a non-root user

```bash
# Build the image
docker build -t firewall-api .

# Run it (pointing at a Postgres instance reachable from the container)
docker run -p 3000:3000 \
  -e DATABASE_URL="postgresql://user:password@host.docker.internal:5432/firewall_dev" \
  -e DB_CONNECTION_INTERVAL=1000 \
  -e DB_MAX_RETRIES=10 \
  -e DB_USE_EXPONENTIAL_BACKOFF=false \
  firewall-api
```

`host.docker.internal` lets the container reach a Postgres instance running on your host machine. `.dockerignore` excludes `node_modules`, `dist`, test/lint config, docs, and secrets (`.env*`) from the build context.

### Docker Compose (backend + Postgres)

`docker-compose.yml` runs the full stack - `backend` (built from the `Dockerfile` above) plus a `db` service (`postgres:18`) - wired together on Compose's default network, with `backend` reaching Postgres at hostname `db` rather than `localhost`.

```bash
docker compose up -d --build   # builds backend, starts both containers
docker compose logs backend    # watch the connection-retry logic run against db
docker compose down            # stop (keeps the db_data volume)
docker compose down -v         # stop and wipe Postgres data too
```

Notes:
- `POSTGRES_USER`/`POSTGRES_PASSWORD`/`POSTGRES_DB` must be set in the root `.env` (gitignored) - Compose reads it automatically for `${...}` substitution in `docker-compose.yml`. The backend's `DATABASE_URL` is assembled from those same three variables rather than reusing the `DATABASE_URL` already in `.env`, since that one points at `localhost` for non-Docker `npm run dev` - `db` is only a valid hostname *inside* the Compose network.
- Postgres's container-internal port (`5432`) is mapped to host port `5433`, not `5432`, to avoid colliding with a locally-installed Postgres.

### Environment Files

| File | Purpose | Committed? |
|------|---------|------------|
| `.env` | Non-Docker local dev (`npm run dev`) + Compose's own `${...}` substitution | ❌ gitignored |
| `.env.dev` | Real dev values, for future `env_file:` wiring into containers | ❌ gitignored |
| `.env.prod` | Production values (`ENV=production`, `DB_USE_EXPONENTIAL_BACKOFF=true`); `DATABASE_URL`/password are placeholders until a real prod deployment exists | ❌ gitignored |
| `.env.example` | Documents every variable with placeholder values, for onboarding | ✅ committed |
- `db_data` is a named volume, so data survives `docker compose down` (but not `down -v`).
- Migrations aren't run automatically - after first bringing the stack up, run `DATABASE_URL="postgresql://postgres:<password>@localhost:5433/firewall_dev" npm run db:migrate` from the host.

## API Endpoints

### Base URL
```
http://localhost:3000/api/firewall
```

### 1. Add IP Rules
**POST** `/ips`

Add IPv4 addresses to blacklist or whitelist.

**Request:**
```json
{
  "values": ["1.1.1.1", "2.2.2.2"],
  "mode": "blacklist"
}
```

**Response (201):**
```json
{
  "type": "ip",
  "mode": "blacklist",
  "values": [
    { "id": 1, "value": "1.1.1.1", "active": true },
    { "id": 2, "value": "2.2.2.2", "active": true }
  ],
  "status": "success"
}
```

### 2. Add Domain Rules
**POST** `/domains`

Add domain names (no protocol/path/port).

**Request:**
```json
{
  "values": ["example.com", "malware.net"],
  "mode": "blacklist"
}
```

### 3. Add Port Rules
**POST** `/ports`

Add ports (1-65535).

**Request:**
```json
{
  "values": [22, 443],
  "mode": "blacklist"
}
```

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

Remove rules by ID.

**Request:**
```json
{
  "ids": [1, 4, 6]
}
```

### 6. Update Rule Status
**PATCH** `/rules/status`

Activate or deactivate rules.

**Request:**
```json
{
  "ids": [3, 5],
  "active": false
}
```

## Validation & Error Handling

### Validation Rules
- **mode**: Must be `"blacklist"` or `"whitelist"`
- **values**: Non-empty array
- **IPs**: Valid IPv4 format (e.g., `192.168.1.1`)
- **Domains**: Must have extension, no protocol/path/port (e.g., `example.com`)
- **Ports**: Integer between 1 and 65535
- **ids**: Non-empty array of integers
- **active**: Boolean (`true` or `false`)
- **Duplicates**: Prevented (same type + mode + value)

### HTTP Status Codes
| Code | Description |
|------|-------------|
| 200 | Request processed successfully |
| 201 | Resources created successfully |
| 400 | Validation failure or malformed input |
| 404 | Resource or rule ID not found |
| 500 | Internal server error |

### Error Response Format
```json
{
  "status": "error",
  "code": "INVALID_PORT",
  "message": "Invalid port: 70000. Ports must be integers between 1 and 65535."
}
```

## Testing

✅ **142 comprehensive tests** covering all layers:
- **Domain layer**: 54 tests (value objects validation)
- **Application layer**: 65 tests (use cases including duplicates)
- **Integration/E2E API tests**: 23 tests (full request/response cycle with 404 behavior)

```bash
npm test                 # Run all tests
npm run test:watch       # Watch mode
npm run test:coverage    # Coverage report
```

All tests pass and follow hexagonal architecture principles. Includes tests for:
- ✅ Duplicate rule prevention
- ✅ 404 responses for missing resources
- ✅ Domain validation requiring extensions
- ✅ Comprehensive use-case coverage (IPs, domains, ports, get, update, delete)

See [`docs/TESTING.md`](docs/TESTING.md) for complete testing guide.

### Manual API Testing

See [`docs/API_EXAMPLES.md`](docs/API_EXAMPLES.md) for complete curl examples.

Quick test:
```bash
# Health check
curl http://localhost:3000/health

# Add IPs
curl -X POST http://localhost:3000/api/firewall/ips \
  -H "Content-Type: application/json" \
  -d '{"values": ["1.1.1.1"], "mode": "blacklist"}'

# Get all rules
curl http://localhost:3000/api/firewall/rules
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

| File | Description |
|------|-------------|
| [`docs/QUICK_START.md`](docs/QUICK_START.md) | Fast setup and first requests |
| [`docs/TESTING.md`](docs/TESTING.md) | Testing guide |
| [`docs/API_EXAMPLES.md`](docs/API_EXAMPLES.md) | Curl examples for all endpoints |
| [`docs/BUILD_PROCESS.md`](docs/BUILD_PROCESS.md) | TypeScript build / `dist/` explained |
| [`docs/IMPLEMENTATION_SUMMARY.md`](docs/IMPLEMENTATION_SUMMARY.md) | What was built and why |
| [`docs/AI convestion.txt`](docs/AI%20convestion.txt) | AI session conversation log |
| [`CHANGELOG.md`](CHANGELOG.md) | Version history |

## Notes

- Rules are persisted in PostgreSQL via Drizzle ORM (survive server restarts)
- Request logging uses Winston (structured logs)
