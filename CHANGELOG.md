# Changelog

All notable changes to this project will be documented in this file.

## [2.10.0] - 2026-08-18

### Added - Python Task 2: environment/config (pydantic-settings)
- `python-rule-service/src/main/settings.py`: `Settings(BaseSettings)` -
  `ENV: Literal["dev", "production"]`, `DATABASE_URI: str`,
  `LOG_LEVEL: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]`.
  `frozen=True` (immutable after creation, verified - mutation raises
  `ValidationError`). Validation failure prints a readable message and
  `sys.exit(1)` - no retry, since config validation isn't a
  transient-failure scenario the way a DB *connection* attempt is
  (mirrors the Node service's `env.ts`/`connectWithRetry.ts` split
  exactly: fail-fast for config, retry only for the real DB connection,
  a later task).
- `python-rule-service/.env.dev`/`.env.prod`/`.env.example`: just the
  three fields above - no shared `POSTGRES_*` composition needed yet,
  since this service isn't wired into `docker-compose` until a later
  phase. `.env.dev`'s `DATABASE_URI` points at `localhost:5433` (the
  dockerized Postgres's host-exposed port from `docker-compose.dev.yml`),
  not `5432` - this service's local testing target is the *dockerized*
  Postgres, unlike node-service's non-Docker fallback which assumes a
  natively-installed one.
- `requirements.txt`: added `pydantic`, `pydantic-settings`.
- `.gitignore`: fixed a missing trailing newline (unrelated, caught in
  passing).

Verified: happy path with valid env vars; all three failure modes
(missing var, invalid `ENV`, invalid `LOG_LEVEL`) each print a readable
message and exit 1; immutability confirmed via an actual mutation
attempt, not just the `frozen=True` setting being present; confirmed
`os.environ` is never referenced anywhere outside `settings.py`;
`pip-audit` clean on the two new dependencies.

## [2.9.0] - 2026-08-17

### Changed - Dockerfile moved into node-service/ (one container per microservice)
- `Dockerfile` and `.dockerignore` -> `node-service/Dockerfile`, `node-service/.dockerignore`
  (`git mv`, history preserved). Prompted by the "each microservice should have its own
  container" principle: `Dockerfile` was always 100% Node-specific, so it belongs with
  the service it builds, not at the repo root.
- `docker-compose.dev.yml`/`.prod.yml`: `build.context` for `backend`/`test`/`test-debug`
  changed from `.` (repo root) to `./node-service` - each service still gets its own
  container (compose has always defined `backend`/`db` as separate containers from one
  file; this doesn't change), but the *build* is now properly scoped to just the files
  that service actually needs.
- This let several earlier workarounds get reverted to their simpler original form, since
  `/app` inside the container now directly equals `node-service/`'s contents in both the
  image (build-time `COPY`) and the dev bind mount (runtime) - no more mismatch between
  the two:
  - `Dockerfile`'s `COPY` sources: `node-service/package.json` -> `package.json` (etc.)
  - `docker-compose.dev.yml`'s dev/test commands: dropped the `sh -c "cd node-service && ..."`
    wrapper entirely
  - The dev bind mount: `.:/app` -> `./node-service:/app`
- `node-service/.dockerignore` trimmed - entries for repo-root-only paths
  (`python-rule-service`, `docs`, `README.md`, `.cursor`, etc.) are now structurally
  unreachable from the new scoped context rather than needing an ignore pattern.
- `README.md`: Project Structure diagram and the node-service/python-rule-service sibling
  note updated for the new file locations.

Verified: `docker compose config` valid for both stacks, clean `--no-cache` builds succeed
for both targets, live dev container boots and serves real requests, full 142-test suite
passes via `docker compose run test` with the simplified command.

### Changed - Env files split: shared secrets (root) vs. per-service config
- Root `.env.dev`/`.env.prod`/`.env.example` trimmed to just the genuinely shared
  infrastructure secrets: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` - read
  directly by the `db` container and composed into each service's own connection string.
- New `node-service/.env.dev`/`.env.prod`/`.env.example` hold everything Node-specific
  that was previously bundled into the root files without being separated out: `PORT`,
  `DB_CONNECTION_INTERVAL`, `DB_MAX_RETRIES`, `DB_USE_EXPONENTIAL_BACKOFF`, and the
  non-Docker `npm run dev` `DATABASE_URL` fallback.
- `docker-compose.dev.yml`/`.prod.yml`: `backend`/`test`/`test-debug`'s `env_file:` is now
  a two-entry list (root file + `node-service/` file, no key overlap so order doesn't
  matter); `db` keeps just the root file, since it only ever needed the shared secrets.
- `README.md`'s Environment Files section and structure diagram updated for the two-tier
  setup.

Verified: `docker compose config` resolves the full merged environment correctly for both
stacks (checked `backend`'s full `environment:` block directly, not just exit code), clean
rebuild + live boot + real API request succeeds, full 142-test suite passes via
`docker compose run test`, confirmed via `git status`/`git diff --cached` that no real
credentials are staged (only `.env.example` files, containing placeholder values only).

## [2.8.0] - 2026-08-17

### Added - Python Add IP migration (domain/application/adapters)
- `python-rule-service/src/domain/`: `ApplicationError` (flat, raisable
  structured error type), `RuleMode`/`RuleType` (`StrEnum`),
  `FirewallRule` entity, `IPv4Address` value object (same validation
  regex as the Node service's `IPv4Address`, including the
  leading-zero/octal-injection rejection).
- `python-rule-service/src/application/`: `RuleRepositoryPort` (a
  `typing.Protocol`), `AddIpRulesUseCase` - full behavioral parity with
  `AddIpRulesUseCase.ts` (in-batch dedup, repository dedup check, bulk
  save).
- `python-rule-service/src/adapters/outbound/persistence/`: SQLAlchemy
  mapping of the existing `rules` table (no schema changes),
  `PostgresRuleRepository` translating `psycopg` FK/unique-violation
  errors into `ApplicationError`.
- `python-rule-service/requirements.txt`: added `sqlalchemy`,
  `psycopg[binary]`.
- `main/` intentionally left as an empty package - composition wiring
  depends on Task 2 (settings) and Task 3 (logger), not yet built.

### Added - `ConflictError` (Node/TS consistency fix)
- `node-service/src/domain/errors/ConflictError.ts`, a `23505`
  (unique-violation) branch in `PostgresRuleRepository.translateError()`,
  and a `409` branch in `errorHandler.ts`. Previously a duplicate insert
  raced past `translateError()` untranslated; added while designing the
  equivalent Python-side translation, for parity between the two
  services rather than leaving Python more correct than Node.

### Changed - `.cursor/rules/FIREWALL_RULES.md`
- Added a `## Scope` note - the file now explicitly governs both
  `node-service/` and `python-rule-service/`.
- Added the missing "Make Illegal States Unrepresentable" principle
  (`NonEmptyList<T>`/`conlist`, `Option`-style typing) - present in the
  project PDF's Coding Convention section but absent from this file
  until now.
- Split "Coding Standards" into explicit TypeScript/Python subsections;
  documented why Python's `ApplicationError(code, message)` is
  deliberately flat rather than mirroring TS's exception-class hierarchy.
- Added `pip-audit` alongside `npm audit` in the Security Audit section.

## [2.7.0] - 2026-08-17

### Changed - Monorepo restructure: `node-service/` + `python-rule-service/` (Phase 6 prep)
- **Moved the entire Node/TS project into `node-service/`**: `src/`, `tests/`,
  `scripts/`, `package.json`/`package-lock.json`, `tsconfig.json`,
  `jest.config.js`, `eslint.config.js`, `drizzle.config.ts`,
  `.prettierrc.json`/`.prettierignore` (via `git mv`, history preserved).
  `Dockerfile`, both compose files, `.env.*`, `docs/`, `README.md`, and
  `CHANGELOG.md` stay at the repo root since they describe the whole system,
  not just the Node service. Done ahead of adding a second, Python-based
  service (`python-rule-service/`, Phase 6 of the current project brief) so
  the two have independent dependency trees under one repo.
- **`Dockerfile`**: `COPY` sources for `package.json`/`package-lock.json`/
  `tsconfig.json`/`src` (both the `builder` and `production` stages) now
  read from `node-service/`. The image's *internal* layout is unchanged
  (still flat at `/app`) - only the build-context source paths moved.
- **`docker-compose.dev.yml`**: `backend`/`test`/`test-debug` now `cd
  node-service` before invoking `npm`/`npx`, since the dev bind mount
  (`.:/app`) replaces the whole `/app` with the repo root at runtime,
  putting `package.json` at `node-service/package.json` inside the
  container too. The anonymous `node_modules` volume stays at
  `/app/node_modules` (unchanged) - that's where the image's own
  Linux-built `node_modules` actually lives; `npm`/`npx` resolve it fine
  from `node-service/` via Node's normal parent-directory walk-up.
  `docker-compose.prod.yml` needed no changes (no bind mounts, no command
  override).
- **`package.json`**'s `docker:*` scripts: `--env-file`/`-f` arguments now
  point at `../.env.*`/`../docker-compose.*.yml`, since they run with
  `node-service/` as the working directory.
- **`.dockerignore`**: added `python-rule-service` so its `venv/` (and
  future large deps) never enter the Node build context.
- **`README.md`**: Project Structure diagram, Getting Started, and every
  `docker compose exec backend npm run ...` example updated - the latter
  now pass `-w /app/node-service` (container's default `WORKDIR` is `/app`,
  the bind-mounted repo root, not the nested service folder).

### Fixed (caught during this session's own verification, not a separate report)
- First pass at the anonymous `node_modules` volume incorrectly targeted
  `/app/node-service/node_modules` (empty - doesn't match any real path in
  the image), which happened to still "work" only because a stale
  leftover `node_modules/` at the repo root (from an interrupted host-side
  move, blocked by a file lock) was silently found via Node's directory
  walk-up. Confirmed the real bug via a marker-file test (planted a file
  in the stale host folder, confirmed it does *not* appear inside the
  container after the fix) before shipping the corrected `/app/node_modules`
  target.

## [2.6.1] - 2026-08-16

### Security
- **Fixed plaintext password leak in query logs**: `db.ts` had Drizzle's
  built-in query logger (`logger: true`) enabled, which logs full SQL
  parameter values - including `users.password` in plaintext. Added
  `src/adapters/database/QueryLogger.ts`, a custom Drizzle `Logger` that
  logs query text and parameter *count* only, never values. Verified: a
  test insert/delete with a distinct password never appeared in any log
  line. See `docs/SECURITY_AUDIT.md`'s 2026-08-16 update for the full
  audit, including a re-assessment of two stale findings from the
  original 2026-08-07 report (SQL injection - N/A no longer applies now
  that Postgres exists; "0 vulnerabilities" - now 4 moderate, all in a
  devDependency, accepted as-is given the breaking-change cost to fix).

## [2.6.0] - 2026-08-16

### Added - Dev/Prod Compose Split, Docker-Only Workflow (Task 6)
- **`docker-compose.dev.yml`** (renamed from `docker-compose.yml`): targets the
  `builder` stage, bind-mounts the whole project (`.:/app` + an anonymous
  `/app/node_modules` volume so the image's Linux-built `node_modules` isn't
  overwritten by the host's), hot reload via `nodemon --legacy-watch` (the
  default watcher doesn't reliably see changes through Docker's bind-mount
  file events, especially on Windows), `db`'s port exposed for local tooling.
- **`docker-compose.prod.yml`**: targets the `production` stage, no source
  mount, `restart: unless-stopped`, a real Postgres healthcheck
  (`pg_isready`) backing up the app's own connection-retry logic via
  `depends_on: condition: service_healthy`, modest CPU/memory limits, `db`'s
  port **not** exposed to the host.
- **`test` service** in `docker-compose.dev.yml`: one-off container (`profiles:
  [test]`, so it never starts on a plain `up`) running the full suite -
  needs no DB, since every test uses `InMemoryRuleRepository`.
- **`package.json`**: `docker:dev`, `docker:dev:down`, `docker:test`,
  `docker:prod`, `docker:prod:down` scripts wrapping the `--env-file`/`-f`
  invocations.
- Root `.env` removed entirely - `.env.dev`/`.env.prod` (loaded via
  `env_file:`) are now the only environment sources; non-Docker workflows
  are no longer supported.

### Changed
- **Logging**: `Logger.ts` no longer writes to files in any environment -
  both dev and prod now log to stdout only (dev: colorized, prod:
  structured JSON), so `docker compose logs` works uniformly instead of
  requiring `docker exec ... cat /app/logs/combined.log` in production.
  Removed the now-unused `LOG_DIR` constant and `fs`/`path` file-handling
  code.
- Reverted the Dockerfile's `COPY tests`/`jest.config.js` (added earlier
  this session, now unnecessary): the `builder` stage only needs `src/`/
  `tsconfig.json` for its `RUN npm run build` step - everything else
  dev-tooling needs is covered by the bind mount instead, avoiding a
  Dockerfile edit every time a new tool's config file is needed.

### Fixed
- **`EACCES` crash-loop in production**: the `production` stage switched to
  a non-root user without granting it write access to `/app`, so
  file-logging's `fs.mkdirSync('/app/logs')` crashed on every start. Caught
  only by actually running the prod stack end-to-end, not by config
  validation. Moot now that logging no longer writes files at all, but the
  `production` stage still `chown`s `/app` to the non-root user as
  defense-in-depth.

### Verified
- Dev: built, ran, migrated, seeded, added a rule through the real
  container; specifically tested hot reload by editing a source file live
  through the bind mount and confirming `nodemon` restarted (only after
  the `--legacy-watch` fix - the default watcher silently missed it).
- Prod: confirmed Compose's healthcheck actually gated backend startup on
  Postgres being ready (not just "started"), confirmed no `db` host port,
  confirmed logs are now visible via `docker compose logs` as structured
  JSON, confirmed no `/app/logs` directory gets created.
- Confirmed previously-broken scripts (`lint`, `test:connection`) now work
  via `docker compose exec backend npm run <script>` through the
  whole-project bind mount, with zero further Dockerfile changes.
- Full host-side test suite (142/142) re-run after the `Logger.ts` change
  to confirm no regressions.

## [2.5.0] - 2026-08-16

### Added - Environment Files (Task 5)
- **`.env.example`**: documents every variable the app and `docker-compose.yml`
  use, with placeholder values only. Committed to git.
- **`.env.dev`** / **`.env.prod`**: real dev values / production-shaped
  values (`ENV=production`, `DB_USE_EXPONENTIAL_BACKOFF=true` - less
  aggressive retry hammering under real load, vs. dev's fast-fail
  `false`). `DATABASE_URL`/password in `.env.prod` are placeholders since
  no real production deployment exists yet. Both gitignored - confirmed
  via `git check-ignore` that `.env.*` correctly catches them while
  `!.env.example` still lets the example file through.

### Changed
- **`docker-compose.yml`**: `POSTGRES_USER`/`POSTGRES_DB` are now
  `${...}`-substituted from `.env` like `POSTGRES_PASSWORD` already was,
  instead of being partially hardcoded. The backend's `DATABASE_URL` is
  now assembled from all three variables rather than hardcoding `postgres`/
  `firewall_dev` inline, so `db`'s actual credentials and what `backend`
  connects with can't drift apart.
- Root `.env`: added `POSTGRES_USER`/`POSTGRES_DB` so the already-running
  compose stack keeps resolving correctly (Compose only auto-reads `.env`,
  not `.env.dev`, until Task 6 wires `env_file:` per service).

### Verified
- `docker compose config` resolves cleanly with the new substitutions.
- Re-ran `docker compose up -d` against the already-running stack; since
  resolved values were unchanged, containers weren't even recreated -
  `/health` still returned `{"status":"ok"}` with zero disruption.

## [2.4.0] - 2026-08-16

### Added - Docker Compose: Backend + Postgres (Task 3)
- **`docker-compose.yml`**: `backend` (built from the existing `Dockerfile`) and
  `db` (`postgres:18`) services on Compose's default network, `backend`
  reaching Postgres via the `db` hostname. Named volume (`db_data`) for
  Postgres persistence across `docker compose down`/`up`.
- **`.env`**: added `POSTGRES_PASSWORD`, read by Compose for `${...}`
  substitution so no secret is hardcoded in `docker-compose.yml`.
- Postgres container's port mapped to host `5433` (not `5432`) to avoid
  colliding with a locally-installed Postgres instance.

### Fixed
- **Postgres 18 volume mount path**: `image: postgres` (unpinned) resolved
  to Postgres 18+, which expects a single volume at `/var/lib/postgresql`
  rather than the pre-18 `/var/lib/postgresql/data` convention. The old-style
  mount caused the `db` container to exit immediately on startup. Pinned to
  `postgres:18` explicitly and corrected the mount path.

### Verified
- Full stack brought up via `docker compose up -d --build`; backend's
  connection-retry logic correctly handled Postgres's container-started-but-
  not-yet-accepting-connections window (`ECONNREFUSED` on attempt 1,
  connected on attempt 2). Ran migrations against the compose-managed
  Postgres via its mapped host port, then exercised the real containerized
  backend's HTTP API end-to-end (add + list rules) rather than just checking
  the database directly.

## [2.3.0] - 2026-08-16

### Added - Dockerization (Task 1)
- **Multi-stage `Dockerfile`**: `builder` stage installs full dependencies and compiles
  TypeScript; `production` stage installs only production dependencies
  (`npm ci --omit=dev`), copies the compiled `dist/` output, and runs as a
  non-root user. Keeps dev tooling (TypeScript, ESLint, Jest, etc.) out of
  the final image entirely.
- **`.dockerignore`**: excludes `node_modules`, `dist`, `coverage`, test/lint
  config, docs, PDFs, and secrets (`.env*`) from the build context.
- Verified end-to-end: built the image, ran the container against the host's
  Postgres via `host.docker.internal`, confirmed the connection-retry logic
  and `/health` endpoint both work identically to the non-containerized app.

## [2.2.0] - 2026-08-16

### Added - PostgreSQL Persistence & Connection Retry
- **Database Integration**: Replaced in-memory storage with PostgreSQL via Drizzle ORM
  - New `src/adapters/database/` module: `schema.ts`, `migrate.ts`, `seed.ts`, `db.ts`
  - `PostgresRuleRepository` (`src/adapters/out/persistence/`) implements `RuleRepositoryPort` against the `rules`/`users` tables
  - `npm run db:generate` / `db:migrate` / `db:seed` scripts
- **Connection Retry (Stop and Wait / Exponential Backoff)**
  - `connectDatabaseWithRetry()` (`src/adapters/database/connectWithRetry.ts`) retries on failure at a fixed interval, or with exponential backoff (`interval * 2^(attempt-1)`) when enabled
  - `db.ts` now exposes `initDb()` instead of connecting synchronously at module load
  - `src/main/index.ts` awaits `initDb()` before constructing repositories/routes and calling `app.listen()`, so the server no longer accepts traffic before the database is reachable
  - Standalone `npm run test:connection` script to exercise both retry strategies against a live database
- **Configuration**: `env.ts` now validates `DB_CONNECTION_INTERVAL` (1000-10000ms), `DB_MAX_RETRIES` (1-20), and `DB_USE_EXPONENTIAL_BACKOFF` (defaults to Stop and Wait)

### Fixed
- **Env var naming mismatch**: config previously read `DATABASE_CONNECTION_INTERVAL`/`DATABASE_MAX_RETRIES` while `.env` and the project spec used `DB_CONNECTION_INTERVAL`/`DB_MAX_RETRIES` - the mismatch meant `.env` values were silently ignored in favor of hardcoded Zod defaults. Renamed to match the spec.

### Tests
- All 142 tests passing (no regressions)

## [2.1.1] - 2026-08-07

### Changed - Code Quality Refactoring
- **Response Helpers**: Extracted duplicate response logic into shared utilities
  - New file: `src/adapters/in/http/utils/responseHelpers.ts`
  - `sendAddRulesResponse()` - handles 200/201 responses for add operations
  - `sendBatchOperationResponse()` - handles 200/207 responses for delete/update

- **Controller Simplification**: Reduced code duplication by ~50%
  - IpController: 58 → 29 lines
  - DomainController: 58 → 29 lines
  - PortController: 58 → 29 lines
  - RulesController: 127 → 90 lines

### Architectural Notes
- Use cases intentionally remain separate (hexagonal architecture compliance)
- Controllers remain type-specific (adapter pattern)
- Only pure formatting logic was extracted (not business logic)

### Tests
- All 142 tests passing
- No behavior changes (pure refactoring)

## [2.1.0] - 2026-08-07

### Added - Production Ready Features
- **CORS Configuration**: Full CORS support with configurable allowed origins
  - Allows requests from configured origins (`ALLOWED_ORIGINS` in env.ts)
  - Allows requests with no origin (mobile apps, curl)
  - Credentials support enabled
  - Configurable methods and headers
  - Tested with 3 E2E tests

- **Rate Limiting**: Protects against DoS attacks and API abuse
  - 100 requests per 15 minutes per IP (configurable in env.ts)
  - Standard `RateLimit-*` headers included
  - Returns 429 status with clear error message when exceeded
  - Tested with 2 E2E tests

### Changed
- **Dependencies**: Added `cors` and `express-rate-limit`
- **Server Configuration**: Updated middleware stack with CORS and rate limiting
- **Test Count**: 137 → 142 tests (all passing)

### Security
- ✅ **Status**: Production-ready for public deployment
- ✅ All critical bugs fixed (v2.0.1 - v2.0.3)
- ✅ CORS configured (prevents unauthorized cross-origin access)
- ✅ Rate limiting active (prevents DoS and brute force attacks)

## [2.0.3] - 2026-08-07

### Fixed
- **Domain Whitespace Handling**: Now properly trims leading/trailing whitespace before validation
- **Partial ID Match Reporting**: Returns 207 Multi-Status when some IDs not found in delete/update operations
- **Add Endpoint Status Codes**: Returns 200 (not 201) when all values are duplicates, with `skipped` count
- **Partial Success Indication**: All endpoints now indicate when operations partially succeed
- **Zod Schema Validation**: Now trims domain strings before validation (catches whitespace-only strings early)

### Added
- **CheckHealthUseCase Tests**: Added comprehensive tests for health check endpoint (was 0% coverage)
- **Domain Whitespace Tests**: Added 4 edge case tests for whitespace handling
- **Error Handler Tests**: Added 2 tests for unexpected error handling and stack trace protection
- **Better User Feedback**: Endpoints now return detailed messages for partial operations

### Changed
- **HTTP Status Semantics**: Improved REST compliance
  - 200 OK: No resources created (all duplicates)
  - 201 Created: At least one resource created
  - 207 Multi-Status: Partial success (some IDs not found)
- **Validation Layer**: Zod schemas now trim string inputs before validation
- Total test count: 137 tests (all passing)

## [2.0.2] - 2026-08-07

### Security (CRITICAL FIX)
- **Fixed Duplicate Detection Bypass Bug**: Critical bug in all three AddRules use cases
  - **Issue:** Duplicate values within the same request (e.g., `["1.1.1.1", "1.1.1.1"]`) would bypass duplicate detection and create multiple identical rules
  - **Root Cause:** Only checked repository for duplicates, not the current batch being processed
  - **Impact:** Database bloat, inconsistent state, potential resource exhaustion
  - **Fix:** Added `Set<T>` tracking in each use case to deduplicate within request batch
  - **Affected Use Cases:** AddIpRulesUseCase, AddDomainRulesUseCase, AddPortRulesUseCase
  - Added 6 comprehensive tests to verify intra-request deduplication
  - Total test count: 129 tests (all passing)

### Documentation
- **Security Audit Rule**: Added mandatory security audit checklist to `.cursor/rules/FIREWALL_RULES.md`
- **Security Audit Report**: Created comprehensive `docs/SECURITY_AUDIT.md` with findings and remediation plan
- Added 2 ReDoS security tests for Domain validation regex

## [2.0.1] - 2026-08-07

### Security
- **IPv4 Validation Enhancement**: Fixed regex to reject leading zeros in IP addresses
  - Prevents octal injection attacks (e.g., `192.168.010.1` interpreted as octal)
  - Now rejects: `192.168.01.1`, `001.002.003.004`, `192.168.001.001`
  - Still accepts: `0.0.0.0`, `192.0.2.0` (single zero digits are valid)
  - Follows RFC standards for IPv4 address format
  - Added 6 comprehensive tests for leading zero validation
  - Total test count: 121 tests (all passing)

## [2.0.0] - 2026-08-05

### Major Refactor - Project 2 Implementation

#### Changed (BREAKING)
- **Project Structure**: Complete restructure to match hexagonal architecture spec
  - Removed `FireWall/` wrapper directory
  - Moved `FireWall/src/` → `src/`
  - Created `src/main/` for entry point and configuration
  - Organized tests: `tests/unit/`, `tests/integration/`, `tests/fixtures/`
  - Updated all import paths and configuration files

#### Added
- **Environment Configuration** (`src/main/env.ts`)
  - Zod validation for environment variables (ENV, PORT, DATABASE_URI)
  - Separate dev/prod database URI support
  - Config object with validated values and derivatives
  - Application halts on validation failure with clear errors
  - CONSTANTS and RULE_CONSTANTS exports
  
- **Logger Singleton** (`src/main/Logger.ts`)
  - Singleton pattern ensures single logger instance
  - Environment-specific behavior:
    - Dev: Console output, debug level, colorized
    - Prod: File output (logs/error.log, logs/combined.log), info level, JSON
  - Overrides console.log/warn/error/info/debug globally
  - Winston-based structured logging with timestamps
  - Automatic log directory creation
  
- **Test Organization**
  - Separated unit tests (domain, application) from integration tests (API)
  - Created fixtures/ folder for test helpers
  - All 115 tests passing with new structure

#### Updated
- `src/main/index.ts`: Now uses config and Logger singleton
- All middleware updated to use Logger singleton
- `tsconfig.json`: Updated rootDir and include paths
- `package.json`: Updated dev script and entry point
- `jest.config.js`: Updated for new test structure
- `README.md`: Reflects new structure and env config

#### Removed
- Old `FireWall/` wrapper directory
- `src/adapters/out/logging/logger.ts` (replaced by Singleton)

## [1.1.1] - 2026-08-05

### Changed
- Moved learning/guide docs into `docs/` for a cleaner repo root
  - Kept `README.md` and `CHANGELOG.md` at root (standard convention)
  - Moved: TESTING, API_EXAMPLES, BUILD_PROCESS, QUICK_START, IMPLEMENTATION_SUMMARY, AI conversation log
  - Updated README links and Cursor rules path to `docs/AI convestion.txt`

## [1.1.0] - 2026-08-05

### Added
- **Duplicate Rule Prevention**: System now prevents adding duplicate rules (same type + mode + value)
  - Case-insensitive for domains
  - Works across all rule types (IP, domain, port)
  - Allows same value in different modes (e.g., IP in both blacklist and whitelist)
  
- **404 Error Handling**: Proper HTTP 404 responses for missing resources
  - DELETE /api/firewall/rules returns 404 when no IDs found
  - PATCH /api/firewall/rules/status returns 404 when no IDs found
  
- **Winston Logger**: Professional structured logging system
  - Replaces all console.log/warn/error calls
  - Colored console output with timestamps
  - Structured JSON logs with metadata
  - Production-ready file logging (error.log, combined.log)
  - Configurable log levels via LOG_LEVEL env var
  
- **ESLint + Prettier**: Code quality and formatting
  - TypeScript-aware linting rules
  - Automatic code formatting
  - Pre-configured with best practices
  - npm scripts: lint, lint:fix, format, format:check
  
- **Comprehensive Test Suite**: Expanded from 68 to 115 tests
  - Added domain use-case tests (18 tests)
  - Added port use-case tests (18 tests)
  - Added GetRules use-case tests (10 tests)
  - Added UpdateRuleStatus use-case tests (9 tests)
  - Added duplicate prevention tests (9 tests)
  - Added 404 behavior tests (2 tests)

### Changed
- **Domain Validation**: Now requires at least one dot (extension)
  - Rejects single-word domains like "justname"
  - More robust validation regex
  
- **Type Safety**: Eliminated all `any` types
  - Proper return types for GetRulesPort
  - Explicit type definitions for rule grouping
  
- **Error Handler**: Unused `next` parameter renamed to `_next` for ESLint compliance

### Fixed
- Port values now correctly stored as numbers (not strings)
- All ESLint warnings and errors resolved
- TypeScript compilation passes with strict mode

## [1.0.0] - 2026-08-05

### Added
- Initial release with hexagonal architecture
- RESTful API for firewall rule management
- Support for IP, domain, and port rules
- Blacklist/whitelist modes
- In-memory storage
- Input validation with Zod
- Request logging middleware
- Error handling middleware
- 68 comprehensive tests (domain, application, E2E)
- Complete documentation (README, TESTING, API_EXAMPLES, BUILD_PROCESS)
