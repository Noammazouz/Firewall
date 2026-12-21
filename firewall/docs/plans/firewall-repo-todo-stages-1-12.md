# firewall-Noammazouz: what is left for stages 1-12

Reviewed branch: `feature/complete-commands` (8 Dec 2026). Companion file: `kernel-repo-todo-stages-1-12.md`.

Decisions this list follows: `?type=` stays `ip` / `domain` / `port`; production logs stay on stdout; the mock-data script is dropped; IP rules get a `direction` field (`src` / `dst` / `any`, default `any`); port rules keep matching the destination port only.

Work top to bottom. Each item says what to change, where, and how you know it is done.

---

## 1. Return JSON 400 for a malformed request body

**Why:** the spec says every response is JSON with `{status, code, message}` and malformed input gets 400. Today a broken body such as `{"values": [` reaches the generic branch of `errorHandler` and returns **500 INTERNAL_SERVER_ERROR** (verified with supertest).

**Where:** `node-service/src/adapters/in/http/middleware/errorHandler.ts`

**Change:** before the generic 500 branch, recognise body-parser errors. They carry `type === 'entity.parse.failed'` and `status === 400` (also `entity.too.large` / 413). Answer with that status and a stable code such as `INVALID_JSON`.

**Done when:**
- [ ] A new supertest case sends `{"values": [` with `Content-Type: application/json` and gets 400 `{status:"error", code:"INVALID_JSON", ...}`.
- [ ] The log line is a `warn`, not an "Unexpected error" with a stack trace.

## 2. Return JSON 404 for unknown routes

**Why:** `GET /api/firewall/nope` currently returns Express's **HTML** 404 page (verified).

**Where:** `node-service/src/adapters/in/http/server.ts`; `NotFoundError` already exists in `src/domain/errors/` but is never thrown.

**Change:** after `app.use('/api/firewall', firewallRoutes)` and before `app.use(errorHandler)`, add a catch-all that calls `next(new NotFoundError(..., 'ROUTE_NOT_FOUND'))`.

**Done when:**
- [ ] supertest: `GET /api/firewall/nope` -> 404, `content-type: application/json`, `code: "ROUTE_NOT_FOUND"`.

## 3. Move the Node image to a current LTS

**Why:** the course rule is "use LTS". Both stages of `node-service/Dockerfile` use `node:20-alpine`, and Node 20 reached end of life in April 2026.

**Where:** `node-service/Dockerfile` (both `FROM` lines); optionally `"engines"` in `package.json`.

**Change:** `node:24-alpine` (or `node:22-alpine`).

**Done when:**
- [ ] `docker compose --env-file .env.dev -f docker-compose.dev.yml build backend` succeeds.
- [ ] `docker compose ... run --rm test` is green.

## 4. Add a one-shot migrate service to both compose files

**Why:** Python owns the schema, and `python-rule-service/src/main/__main__.py` refuses to start until the database is at alembic head. On any empty volume (`down -v`, a new machine, a first prod deploy) and after every new migration (item 6 adds one), someone has to run `alembic upgrade head` by hand.

**Where:** `docker-compose.dev.yml`, `docker-compose.prod.yml`.

**Change:**
- Add a `migrate` service built from `./python-rule-service` (target `production`, which already ships `alembic.ini` and `migrations/`). Give it the same `env_file` + `DB_HOST: db` / `DB_PORT: 5432` as `python-rule-service`, `command: python -m alembic upgrade head`, and `restart: "no"`.
- Give `db` in the **dev** file the same `healthcheck` the prod file has.
- `migrate.depends_on: db: condition: service_healthy`.
- `backend` and `python-rule-service` get `depends_on: migrate: condition: service_completed_successfully`.

**Done when:**
- [ ] `docker compose ... down -v` then `up -d --build` starts everything with no manual step.
- [ ] `docker compose ... logs migrate` shows the upgrade, and the container exited 0.

## 5. Stop the rate limiter from throttling the agent

**Why:** `server.ts` applies one limiter to every route, 100 requests per 15 minutes per IP (`CONSTANTS.RATE_LIMIT` in `src/main/env.ts`). The kernel repo's agent polls `GET /api/firewall/rules` every 10 s, which is 90 requests per 15 min from the VM's IP. Any extra traffic from that IP (the system test, a manual curl, a shorter poll interval) pushes it over. The agent then gets 429s, keeps the old kernel rules, and new rules silently stop reaching the kernel.

**Where:** `node-service/src/adapters/in/http/server.ts`, `src/main/env.ts`.

**Change:** keep the strict limiter for writes (POST / PATCH / DELETE). Give reads (GET) their own, much higher limit, or `skip` GETs in the strict one. Put both numbers in `CONSTANTS`.

**Done when:**
- [ ] A test fires 101 GETs and none is 429, while the 101st POST is 429.
- [ ] Against the real stack, the agent runs 20 minutes at `POLL_INTERVAL_SECONDS=5` with no `429` in `journalctl -u firewall-agent`.

## 6. Add `direction` to IP rules (firewall side)

**Why:** Stage 11 Task 9 asks for separate source and destination lists. Today an IP rule has no direction, and the kernel matches it against both. Decision: `direction` = `src` | `dst` | `any`, default `any`, so every existing rule keeps today's behaviour. Domain and port rules always store `any`.

**Order matters.** The Python consumer validates with `extra="forbid"` (`adapters/inbound/rabbitmq/messages.py`), so Python must accept the field **before** Node starts sending it. The kernel repo's agent ignores unknown JSON keys, so this repo can ship its part first.

**Schema (Python owns it):**
- [ ] New alembic revision `0003_rule_direction.py`: enum `rules_direction` (`src`, `dst`, `any`), column `rules.direction NOT NULL DEFAULT 'any'`. Keep the unique key `(user_id, type, value)`, so one IP is one rule with one direction. Write the downgrade too.
- [ ] Mirror the column in `python-rule-service/src/adapters/outbound/persistence/models.py` (`RuleRow`) and in `node-service/src/adapters/database/schema.ts` (read side).

**Python:**
- [ ] `domain/enums.py`: `RuleDirection`.
- [ ] `domain/entities.py` / `domain/commands.py`: carry the direction on IP create commands.
- [ ] `adapters/inbound/rabbitmq/messages.py`: optional `direction` on `CreateIpRulesPayload` only (default `any`); still `extra="forbid"` on the others.
- [ ] `conversion.py`, `add_rules_use_case.py`, `postgres_rule_repository.py` (`save_many` values dict, `_to_domain`).
- [ ] `contracts/commands/valid/create_ip_with_direction.json`, plus an invalid case (`direction: "up"`, or a direction on a port command).

**Node:**
- [ ] `adapters/in/http/validation/schemas.ts`: `addIpSchema` gets `direction: z.enum(['src','dst','any']).default('any')`.
- [ ] `application/ports/out/CommandPublisherPort.ts` (`CreateIpRulesPayload`) and `PublishIpRulesUseCase.ts`: pass it into the command.
- [ ] `domain/entities/FirewallRule.ts` + `PostgresRuleRepository.toDomain`: return `direction` from `GET /api/firewall/rules`.

**Done when:**
- [ ] `POST /api/firewall/ips {"values":["1.1.1.1"],"mode":"blacklist","direction":"src"}` -> 202, then GET shows `"direction":"src"`.
- [ ] A POST without `direction` stores `any`.
- [ ] `"direction":"up"` -> 400 before anything is published.
- [ ] `pytest` (unit + integration), `npm test` and `mypy src` are green; `alembic downgrade -1` then `upgrade head` both work.

## 7. Reach 100% Jest statement coverage

**Why:** Stage 5 asks for 100% statements. Measured now: **85.47%** (`npx jest --coverage`, 454 tests passing). Do this after items 1-6, which add code.

**Gaps and how to close each:**

| File | Statements | How to cover |
| --- | --- | --- |
| `adapters/out/persistence/PostgresRuleRepository.ts` | 0% | `jest.mock` the `Database` module so `select().from().where()` returns rows; test `findAll`, `findByType`, and the port-to-number conversion in `toDomain` |
| `adapters/database/connectWithRetry.ts` | 55% (lines 62-100) | Mock `postgres`; fail N times, then succeed; use Jest fake timers; cover the backoff branch and the give-up path |
| `adapters/database/db.ts` | 60% | Same mock; cover init and `getInstance` before init |
| `adapters/database/QueryLogger.ts` | 50% | Call its `logQuery` directly |
| `main/Logger.ts` | 55% | Load it under `ENV=production` via `tests/fixtures/env.ts`; call each overridden `console.*`, `restoreConsole`, and `formatMessage` with an object that fails `JSON.stringify` (a circular object) |
| `adapters/in/http/middleware/errorHandler.ts` | 76% | Items 1-2 cover the NotFound branch. `ConflictError` is never thrown anywhere (duplicates are Python's job now): delete it and its branch |
| `adapters/database/seed.ts` | 0% | It is a script, not server code: move it to `node-service/scripts/seed.ts` (outside `collectCoverageFrom`) |
| `main/env.ts` | 91% (lines 34, 465-473) | Spy on `process.exit` and load with an invalid `PORT` to hit the ZodError path |
| `server.ts` line 25, `RulesController.ts` 47 / 59, `RabbitMqCommandPublisher.ts` 197 / 237, `domain/errors/*` | small gaps | CORS rejection with a foreign `Origin`; the remaining controller branches; the two publisher error paths |

**Done when:**
- [ ] `npx jest --coverage` prints `All files | 100 |` in the `% Stmts` column.

## 8. Node-side system test

**Why:** Stage 5 asks for one happy-flow system test, and Stage 20 asks for one in the Node code. The kernel repo's `tests/system_test.py` covers the kernel end; the firewall repo has none of its own.

**Where:** `node-service/tests/system/happyFlow.test.ts`. Keep it out of the default run: add a `testPathIgnorePatterns` entry for `tests/system/` in `jest.config.js`, plus a script `"test:system": "jest tests/system --runInBand"`.

**Change:** against the running dev stack (base URL from an env var):
1. POST an IP rule and expect 202 + `operation_id`.
2. Poll `GET /rules` until the rule appears (Python applied it).
3. PATCH it inactive and poll until `active:false`.
4. DELETE it and poll until it is gone.

Clean up even on failure.

**Done when:**
- [ ] `npm run test:system` passes with the stack up, and fails clearly (not hangs) with the Python service stopped.

## 9. Postman collection

**Why:** Stage 5 Task 1. No collection is committed.

**Where:** `docs/postman/firewall.postman_collection.json` + `docs/postman/dev.postman_environment.json` (`baseUrl`, `userId`).

**Change:**
- At least one request with a test script per endpoint: `/health`, POST ips / domains / ports, `GET /rules` (with and without `?type=`), `PATCH /rules/status`, `DELETE /rules`.
- Writes assert 202 + `operation_id`; one negative case asserts 400 + `code`.

**Done when:**
- [ ] Collection Runner is all green against the dev stack.
- [ ] The README says how to import it.

## 10. README for setup from zero

**Why:** someone with a fresh clone should be able to run the stack. It is also where the decisions above get written down once.

**Change:** keep the current README's detail but make sure it has, near the top:
- The run order: env files -> `docker compose up` (migrate runs itself after item 4).
- The agent URL the VM uses (`http://192.168.56.1:3000/api/firewall/rules`).
- A short **decisions / deviations** table:
  - 202 + `operation_id` instead of 201
  - `user_id` in the command payload
  - `DATABASE_URI` built from parts
  - stdout logging
  - `ip` / `domain` / `port` spelling
  - mock data dropped
  - direction semantics

**Done when:**
- [ ] Following only the README on a clean machine brings the stack up.

## 11. AI chat records (only if you keep this rule)

Undecided. If kept: one exported chat per stage under `docs/ai/`, replacing the compiled `docs/AI convestion.txt`.

---

### Checklist

- [ ] 1. JSON 400 for malformed body
- [ ] 2. JSON 404 for unknown routes
- [ ] 3. Node 24 (or 22) LTS image
- [ ] 4. migrate service + dev db healthcheck
- [ ] 5. Separate read / write rate limits
- [ ] 6. `direction` on IP rules (alembic -> Python -> Node -> GET)
- [ ] 7. 100% statement coverage
- [ ] 8. Node system test
- [ ] 9. Postman collection
- [ ] 10. README with decisions table
- [ ] 11. AI records (if kept)
