# Changelog

All notable changes to this project will be documented in this file.

## [6.0.1] - 2026-12-30

**Security checks before stage 14** (`ralph/specs/46`-`47`, rulings 24-26). Nothing that worked before is refused now. One error
text changes, and the dev log looks different for a message with control characters. `GET /api/firewall/rules` is unchanged.

### Changed
- **The `INVALID_TYPE` message** no longer repeats the `?type=` value: `Invalid type parameter. Must be one of: ip, domain, port`.
  Status and code are the same (spec 47).
- **The dev log** shows control characters as text (`\n`, `\u001b`, ...), so that a sent line break cannot start a log line of
  its own. The value stays readable. The production log (JSON) is unchanged (spec 47).

### Added
- **GitHub Actions** (spec 46): tests, lint, type checks, `npm audit` / `pip-audit` and a secret scan on every pull request.
- **CodeQL** (GitHub's default setup) and **Dependabot** for npm, pip and the actions (spec 46).
- **Checks** (spec 47): HTML is refused as a domain; the website's lint refuses raw HTML (`dangerouslySetInnerHTML`,
  `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`); a ReDoS test that can fail replaces two that could not.

## [6.0.0] - 2026-12-28

**Stage 13: a front end** (`ralph/specs/38`-`45`, plan `docs/plans/stages13-20-ralph-plan.md`). A website on
`127.0.0.1:3001` that lists, adds, switches and deletes rules. Major version: some requests that the API accepted before are
now refused (below). `GET /api/firewall/rules`, which the kernel agent reads, is unchanged. **Production stays blocked**:
there is no login until stage 15, so `X-User-Id` is still unauthenticated and the website is published on `127.0.0.1` only.

### Changed - API answers (spec 39)
- **A port outside 1-65535 or a fraction** on `POST /ports` is `400 INVALID_PORT` (was `400 VALIDATION_ERROR`). A value that
  is not a number stays `VALIDATION_ERROR`.
- **A domain whose last label is only digits** (`1.2.3.4`, `999.999.999.999`, `example.123`) is `400 INVALID_DOMAIN` (was `202`).
- **A domain with a label that starts or ends with a hyphen** (`a.-bad-`, `a.-b.com`, `a.b-.com`, `a.com-`) is
  `400 INVALID_DOMAIN` (was `202` for a label after the first).
- **`direction` on `POST /domains` or `POST /ports`** is `400 VALIDATION_ERROR` (was `202`, the field dropped).
- **A port out of range without `X-User-Id`** now answers "User ID is required": the range is checked after the header.
- The Python service refuses the same domains in a queued command. Rules stored earlier stay and can be listed, switched and deleted.

### Added
- **`frontend/`** (specs 40-44): Next.js 16 with TypeScript and Tailwind. Tabs Overview, Firewall Rules (add, switch, delete),
  API Interface, Kernel Modules and Logs & Testing (no log source is connected yet). Only its server talks to the API; it
  refuses unknown host names and framing. Winston logging, settings validated at start-up, 100% Jest statement coverage.
- **The `frontend` service** in both compose files (spec 41): `up` starts the whole product.
- **`scripts/audit-g6.sh`** (specs 38, 38a, 45): the security audit in one command, with a search for the real secrets in the files and the history.

### Fixed
- The domain timing test no longer depends on how busy the machine is (spec 45).

## [5.1.0] - 2026-12-16

**Stage 1-12 close-out** (`ralph/specs/26`-`37`, plan `docs/plans/closeout-ralph-plan.md`). JSON errors on every
path, a current Node LTS image, a schema migration and dev seed that run themselves, separate read / write
rate limits, a `direction` on IP rules, 100% Jest statement coverage, a Node system test, a Postman
collection, and a README that goes from a fresh clone to a running stack. Version `5.1.0` (user ruling Q2 A,
2026-12-16): additive - no answer a correct client relied on changes; the changed answers below replaced a
500 or an HTML page. **Production stays blocked** by the carried rows 1 and 1a (README warning).

### Added
- **`direction` on IP rules** (specs 31, 32): `POST /api/firewall/ips` takes an optional `direction` (`src` /
  `dst` / `any`, default `any`), Node puts it in every IP create command, `GET /rules` returns it on every
  rule. Alembic `0003_rule_direction` adds `rules.direction` (`NOT NULL DEFAULT 'any'`, downgrade written).
  Domain and port rules always store `any` and reject the field; port rules match the destination port
  only; the unique key stays `(user_id, type, value)`. New contract files `contracts/commands/valid/create_ip_with_direction.json`
  and two `invalid/` direction files.
- **One-shot `migrate` compose service** in both compose files (spec 29): `alembic upgrade head` once `db`
  is healthy; `backend` and `python-rule-service` start only after it exits 0. The dev `db` got the prod
  healthcheck, and `migrations/env.py` applies `alembic.ini`'s logging so `logs migrate` shows the upgrade.
- **Dev-only `seed` compose service** (spec 33, Q10; upsert since spec 33a, Q17): creates user 1 after
  `migrate` (explicit id + `setval`, one transaction), idempotent; `backend` waits for it. No seed in prod.
- **Read rate limiter** (spec 30): GET / HEAD get their own per-IP counter, **1000 / 15 min**
  (`CONSTANTS.RATE_LIMIT.READ`), so the kernel agent's 5 s poll is never starved by writes.
- **JSON 404 for unknown routes** (spec 27): `404 ROUTE_NOT_FOUND`, fixed message, the path never echoed.
- **Node system test** `node-service/tests/system/happyFlow.test.ts` (specs 35, 35a): create / deactivate /
  delete one IP rule through the live stack and broker; `npm run test:system`, not part of `npm test`.
- **Postman collection** `docs/postman/` (spec 36): v2.1 collection + `dev` environment, a test script per
  request, checked by `tests/unit/docs/postmanCollection.test.ts`.
- **100% Jest statement coverage, enforced** (specs 33, 34): `coverageThreshold` in `jest.config.js`; 48
  new tests, no file excluded, no `istanbul ignore`.

### Changed
- **A malformed JSON body is `400 INVALID_JSON`** (was 500), **an oversized body `413 PAYLOAD_TOO_LARGE`**
  (was 500), on every method, logged at `warn` without the body (spec 26).
- **An unknown route answers JSON `404 ROUTE_NOT_FOUND`** instead of Express's HTML page (spec 27).
- **A foreign `Origin` is `403 CORS_ORIGIN_DENIED`** (was a generic 500 with a stack log line), logged at
  `warn`, no `Access-Control-Allow-Origin` (spec 35a, Q16 A).
- **The write limit (100 / 15 min / IP) now counts writes only** (POST / PATCH / DELETE and any other method
  but OPTIONS); before, one limiter counted every request (spec 30). `OPTIONS` is answered by `cors()`
  before both limiters (Q11 A).
- **Node image `node:24-alpine`** in both Dockerfile stages (was `node:20-alpine`, EOL April 2026; spec 28).
- **`npm run db:seed` / `test:connection` run under `ts-node -P tsconfig.scripts.json`** (was `tsx`, which
  no `package.json` installed since 2026-11-01 - Q9 A); `npm run lint` lints `scripts/` with the TS rules (Q15 A).
- **Dev compose `test` / `test-debug` mount `contracts/` and `docs/` read-only** (Q5 A, Q25 A).
- **`npm audit fix`** (no `--force`, spec 37a, Q23): lockfile only, 3 dev `semver` entries.

### Removed
- **`ConflictError` and its 409 branch** in `errorHandler.ts` (spec 33): nothing threw it since 5.0.0;
  duplicates are Python's asynchronous outcome.
- **`node-service/src/adapters/database/seed.ts`** - moved to `node-service/scripts/seed.ts`, outside the
  server code and the coverage scope (spec 33).

### Security
- `npm audit --omit=dev` **0**; `pip-audit -r requirements.txt` clean; full `npm audit` **19 moderate,
  dev-only**, accepted in writing (Q23): `minimatch` / `glob` and the jest / nodemon chain that pulls them;
  none is in the production tree, and no in-range release fixes them (list in `ralph/fix_plan.md`, "Accepted (Q23)").
- Carried, unchanged: `X-User-Id` is unauthenticated and the write routes check format before identity -
  **production blockers** (`docs/plans/project9-ralph-plan.md` "After Project 9", rows 1 and 1a).

## [5.0.0] - 2026-12-03

**Project 9 - complete rule command processing.** Every firewall-configuration write now goes
HTTP -> Node (auth header + request format) -> RabbitMQ -> Python -> PostgreSQL. **Python is the only
writer of `rules`**; Node is the HTTP / authentication / format boundary and keeps its reads
(`GET /api/firewall/rules`). Architecture, owner table and the "why 202 is not committed" walk-through:
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

### BREAKING - four write endpoints now answer `202 Accepted`, and their results are asynchronous

| Endpoint | Before (`4.x`) | Now (`5.0.0`) |
|---|---|---|
| `POST /api/firewall/domains` | `200` / `201` with the created rules | **`202 {"status":"accepted","operation_id":"<uuid>"}`** |
| `POST /api/firewall/ports` | `200` / `201` with the created rules | **`202 {"status":"accepted","operation_id":"<uuid>"}`** |
| `DELETE /api/firewall/rules` | `200` / `207` partial / `404 RULES_NOT_FOUND` | **`202 {"status":"accepted","operation_id":"<uuid>"}`** |
| `PATCH /api/firewall/rules/status` | `200` / `207` partial / `404 RULES_NOT_FOUND` | **`202 {"status":"accepted","operation_id":"<uuid>"}`** |
| `POST /api/firewall/ips` | `202` (since 3.0.0) | unchanged |

- **`404 RULES_NOT_FOUND` and `207` partial results are gone from HTTP.** They are now asynchronous
  processing outcomes, visible only in the Python service log, found by the `operation_id` from the 202:
  `message.rejected code=RULES_NOT_FOUND` (no id matched - nothing changed) or `message.persisted` with
  `not_found_count` / `not_found_ids` (a partial match). There is **no operation-status API** (brief
  scope); a client that needs certainty reads `GET /api/firewall/rules`.
- **Rule ids must be integers in `1..2147483647`** (`DELETE /rules`, `PATCH /rules/status`): `0`, negative
  and larger ids were accepted before and reached the database as "not found"; now they are `400`.
- **At most 100 items per request** in `values` (all three create routes, `POST /ips` included) and `ids`
  (delete, status), counted as sent - `101` items is a `400` (user ruling 2026-12-01; the same bound in
  Python's contract).
- **A command the broker cannot route is a `503`**, not a lost `202`: Node publishes with `mandatory: true`
  and a `basic.return` for that publish answers `503 Command could not be routed to the message queue`.
  Operators: the queue must be bound to all three routing keys - `<prefix>.rule.create`,
  `<prefix>.rule.delete`, `<prefix>.rule.status` (`docs/BROKER_SETUP.md`).

### Added
- **`yarl==1.25.1` pinned in `python-rule-service/requirements.txt`** (user ruling A, 2026-12-03): it is
  imported directly by `adapters/inbound/rabbitmq/consumer.py` (`from yarl import URL`) and was only a
  transitive dependency of `aio-pika`; the pin documents it. Same version as already installed.
- **Three command families on one queue:** `create_rules` (ip / domain / port), `delete_rules`,
  `set_rule_status`, each with an `operation_id`, published under its own routing key; Python checks
  that the routing key agrees with the validated `command_type` (`INVALID_MESSAGE` otherwise) and
  dispatches to one use case per family (`ApplyCreateRulesCommandUseCase`, new
  `ApplyDeleteRulesCommandUseCase`, `ApplySetRuleStatusCommandUseCase`).
- **One transaction per command for every family:** ledger row (`processed_operations`) first, then the
  user-scoped change, committed together; ack after commit; a duplicate `operation_id` is a no-op for
  create, delete and status alike.
- **Precise types in Python** (brief "Precise Domain Types"): strict Pydantic contract discriminated on
  `command_type` (and on `type` for creates); trusted frozen commands; `Domain`, `Port`, `RuleId` value
  objects and `IPv4Address.parse` returning `Result`; `NonEmptyList`; `ErrorCode` / `CommandType` /
  `RuleType` / `RuleMode` enums; `find_duplicate` returns `Option`. Python `Domain` / `Port` are ported
  from Node and proven equal on a shared table (`contracts/value-object-cases.json`).
- **`contracts/commands/`** - shared valid / invalid message examples, run by both test suites.
- **`option==2.1.0`** (runtime, Python) - the brief's Rust-style `Option` / `Result`; the one third-party
  import allowed in Python `domain/` (plan ruling 4). **`mypy==2.4.1`** (dev only, `requirements-dev.txt`)
  as a strict type gate on `src/`.
- **Docs:** `docs/ARCHITECTURE.md` (Task 6), `docs/project9-migration-analysis.md` (Task 3's AI-assisted
  migration analysis), `docs/BROKER_SETUP.md` (CloudAMQP runbook), the Task 5 traceability table in
  `docs/TESTING.md`.
- **Tests: Node 256 -> 454 (22 suites), Python 192 -> 611 (575 unit + 36 integration); 1065 in all.**

### Changed
- Node's `RuleRepositoryPort` / `PostgresRuleRepository` are **read-only**; a guard test
  (`tests/unit/architecture/noRuleWrites.test.ts`) fails if a write against `rules` reappears in `src/`.
- The five write controllers share one `sendAcceptedResponse(res, operationId)` helper.
- Domains are published **normalised** (trimmed, lower-case) - the stored value is what Node validated.
- Python log lines carry `command_type` (only a known enum value, never raw text) beside
  `operation_id` and `redelivered`.

### Removed
- `AddDomainRulesUseCase`, `AddPortRulesUseCase`, `RemoveRulesUseCase`, `UpdateRuleStatusUseCase` and the
  Node repository write methods (`saveMany`, `deleteMany`, `updateStatus`, `updateManyStatuses`,
  `findDuplicate`).

### Security (audit of 2026-12-03, spec 25)
- `npm audit --omit=dev` **0**; full `npm audit` **19 moderate, dev-only** (`glob` / `minimatch` via
  nodemon / test-exclude; the only fix is a breaking `--force`); `pip-audit` clean for `requirements.txt`
  and `requirements-dev.txt`. `cross-spawn` 7.0.6 -> 7.1.2 (critical, dev-only) fixed by a user-approved
  `npm audit fix` on 2026-12-02 (lockfile only).
- Ownership is enforced in SQL: every DELETE / UPDATE has `user_id` in its WHERE; another user's id behaves
  exactly like a missing one.
- Oversized commands can no longer loop forever (more than 65 535 bind parameters was classified as a
  temporary error): bounded at 100 items on both sides.
- Logs carry ids as ints and codes only - never a rule value, never raw `command_type` text.
- **PRODUCTION BLOCKER (user ruling A, 2026-12-03):** identity must be checked before format on every
  write route. Today all five write handlers run the Zod check first and read `X-User-Id` second
  (`IpController.ts:14` -> `:24`, etc.), so a caller with a bad body and no header gets schema feedback
  instead of "User ID is required". Both are HTTP 400 and nothing is published, but this **must be fixed
  before production** (post-P9 list, row 1a).
- **Known, carried (fixed after Project 9, in the order agreed with the user):** `X-User-Id` is still an
  unauthenticated header (🟠 High); `express.json()` runs before the rate limiter, so a malformed body is
  a 500 that skips it (🟡 Medium); Node logs client values inside `INVALID_IPV4` / `INVALID_DOMAIN` /
  `INVALID_TYPE` messages (🟢 Low, log forging in the dev format). Full list: `docs/plans/project9-ralph-plan.md`,
  "After Project 9".

## [4.0.0] - 2026-11-04

**Project 8 - reliable message processing.** The same single path as 3.0.0
(`POST /api/firewall/ips` -> RabbitMQ -> Python consumer -> PostgreSQL), made safe under failure:
a command delivered twice is applied once, a failure is classified instead of dropped, and a broker
or database outage no longer crashes or silently loses anything. **No new firewall feature and no
HTTP contract change** - the major bump is for how the system is *operated*.

### BREAKING - the database schema is now owned and migrated by alembic, not drizzle

| | Before (`3.x`) | Now (`4.0.0`) |
|---|---|---|
| Who owns the schema | Node (`drizzle-kit`) | **Python (`alembic`, `python-rule-service/migrations/`)** |
| Create / update the schema | `npm run db:migrate` / `npm run db:generate` | **`python -m alembic upgrade head`** (run from `python-rule-service/`, env vars sourced) |
| Existing database | - | **`python -m alembic stamp 0001_baseline`, then `upgrade head`** - never recreate it |
| Start-up on an old schema | the consumer starts | **the consumer refuses to start** (`DATABASE_SCHEMA_OUTDATED`) until the database is at `0002_processed_operations (head)` |
| Node's `drizzle-kit` devDependency, `migrate.ts`, `drizzle.config.ts`, `db:generate` / `db:migrate` | present | **removed** (`drizzle-orm` and `schema.ts` stay: Node still reads and writes through them) |

Anyone deploying or developing must run `alembic upgrade head` (or `stamp` + `upgrade` on an existing
database) before starting the Python service. Migrations are never run automatically at start-up.

### Added
- **Idempotent processing.** New table `processed_operations` (`operation_id uuid PRIMARY KEY`,
  `command_type`, `processed_at`). The handler opens ONE transaction per message -
  `with session_factory() as session, session.begin():` - inserts the `operation_id` first
  (`ON CONFLICT DO NOTHING RETURNING`), then the rules, and commits both together; the message is
  acknowledged only after the commit. A recognised duplicate is acknowledged and writes nothing.
  `operation_id` is the only duplicate key. Repositories no longer commit; rule inserts are
  `ON CONFLICT (user_id, type, value) DO NOTHING`, so a racing duplicate value is skipped, not fatal.
- **Failure classification** (`MessageOutcome`): permanent (malformed message, invalid IPv4, missing
  user, constraint/data/programming errors) -> `nack(requeue=False)`; temporary database failure
  (`OperationalError`, `InterfaceError`, pool timeout, invalidated connection) -> `nack(requeue=True)`
  **and the consumer pauses**, probing `SELECT 1` at a fixed 5 s interval until the database answers;
  unexpected exception -> requeued **once** (RabbitMQ's own `redelivered` flag), dropped on the second
  failure. `redelivered` is on every message log line.
- **Node degrades instead of crashing.** An unreachable broker at start-up logs a warning and the API
  still starts; `POST /api/firewall/ips` answers **503** `MESSAGE_BROKER_UNAVAILABLE` (never 202) and
  reconnects lazily - one single-flight, time-bounded attempt per request, no timer. `error` / `close`
  listeners on the connection and channel replace an unhandled-event crash; a failed attempt closes
  the connection it opened.
- **Dev scripts** (`python-rule-service/scripts/`): `demo_crash_before_ack.py`, `queue_status.py`,
  `publish_raw.py` - used to run the failure scenarios live against the real broker. They log only
  the redacted broker URL.
- **Tests: Node 233 -> 256 (20 suites), Python 135 -> 192 (173 unit + 19 integration); 448 in all.**
  The Task 5 reliability suite (`tests/integration/test_reliability.py`) runs the real handler
  against real PostgreSQL.

### Changed
- The blanket `nack(requeue=False)` on every failure is gone; see the classification above.
- `save_many` on a duplicate rule now **skips** it instead of raising `DUPLICATE_RULE` (one permitted
  test replaced for that contract).
- Production dependency tree unchanged apart from `alembic==1.20.1` (Python, pinned). Dev-only
  `npm audit` 35 -> 31 findings after `drizzle-kit` and its `esbuild` tree went; `npm audit
  --omit=dev` 0; `pip-audit` clean.

### Known gaps (carried to the next phase, not hidden)
- No dead-letter queue, backoff or second queue - the brief forbids them in this phase. A dropped
  message's only trace is its error log line (`operation_id`, code).
- Node still reads and writes the database for GET / DELETE / PATCH and domain / port rules; moving
  that to Python is the next phase's first item. `schema.ts` is a hand-kept copy of tables alembic owns.
- `X-User-Id` is still an unauthenticated header (High, carried since Project 7).
- A client retrying an HTTP request gets a **new** `operation_id`: idempotency protects against
  redelivery of one command, not against two requests.

## [3.0.0] - 2026-10-14

**Project 7 - the first queued firewall rule.** `POST /api/firewall/ips` no longer writes to
PostgreSQL: it validates, publishes a command to RabbitMQ (CloudAMQP), and the Python service
consumes it and is the only writer. Major version because the Add IP response contract changed.

### BREAKING - `POST /api/firewall/ips` now returns `202 Accepted`, not `201 Created`

| | Before (`2.x`) | Now (`3.0.0`) |
|---|---|---|
| Success status | `201` (or `200` / partial success for duplicates) | **`202`** |
| Success body | `{ type, mode, values: [{ id, value, active }], status: "success" }` | **`{ "status": "accepted", "operation_id": "<uuid>" }`** |
| Rule ids in the response | yes | **no** - Node is no longer the writer and cannot know the database-generated ids |
| Meaning of success | the rows are committed | **validated and confirmed by the broker - NOT committed.** Python writes them afterwards |
| Duplicates | reported to the caller | skipped by Python, **not reported back** |
| New failure | - | **`503` `MESSAGE_BROKER_UNAVAILABLE`** when the broker is unreachable or does not confirm |

Any client that reads ids from the Add IP response, or treats `201` as "written", must change: read
the rules back with `GET /rules?type=ip`. `400` is unchanged and now **guarantees nothing was
published**. Domains and ports are **not** affected - they are still synchronous and still `201`.

### Added
- **Node producer** - `RabbitMqCommandPublisher` (the only file that imports `amqplib`): one
  connection and one confirm channel opened at start-up and reused, persistent messages, publish
  acknowledged only after the broker confirms, closed cleanly on SIGTERM / SIGINT.
  `CommandPublisherPort`, `PublishIpRulesPort` and `PublishIpRulesUseCase` (validates *every* value
  before generating an id or publishing anything), `ServiceUnavailableError` -> 503.
- **Python consumer** - `adapters/inbound/rabbitmq/` (the only place that imports `aio-pika`):
  strict Pydantic message contract (`extra="forbid"`, `Literal`, non-empty `values`), `prefetch=10`,
  **ack only after the database commit**, `nack(requeue=False)` on any failure, graceful stop,
  `operation_id` on every log line. `main/__main__.py` now runs the consumer under `asyncio.run`.
- **Broker settings** in both validated configs - `CLOUDAMQP_URL`, `RABBITMQ_EXCHANGE`,
  `RABBITMQ_QUEUE`, `RABBITMQ_ROUTING_PREFIX` (routing key derived: `<prefix>.rule.create`) - with a
  password-redacted form for logs. Dev and production use **different queues and prefixes** (set in
  the root `.env.dev` / `.env.prod`). There are deliberately no defaults, and a test on each side
  asserts that a missing value fails loudly instead of falling back to another environment's queue.
- **Tests: Node 166 -> 218 (17 suites), Python 49 -> 120 (113 unit + 7 integration).** A recording
  `FakeCommandPublisher` proves "malformed input publishes nothing"; a real-Postgres integration test
  proves a valid message creates the expected row. Neither suite needs a broker.
- `.gitattributes` (`* text=auto eol=lf`) so `npm run lint` can pass on Windows.
- `docs/AI convestion.txt` - the Task 6 architecture trace (why Node validates but Python is the
  single writer) and the Project 7 security audit.

### Changed
- Node's `AddIpRulesUseCase` and its 11 unit tests were **deleted** - the code under test no longer
  exists; Python's own `AddIpRulesUseCase` carries duplicate detection. Four API tests that seeded
  data by POSTing to `/ips` now seed through the repository, with their assertions unchanged.
- **Message contract deviation, deliberate:** `user_id` travels inside `payload`. The brief's printed
  contract has no user field, but `rules.user_id` is a `NOT NULL` foreign key and Node already holds
  the value from `X-User-Id`. Recorded in `docs/plans/pdf-compliance-plan.md`.
- `docs/TESTING.md` "Test Categories" rewritten from measured counts (it still documented the deleted
  Node use case); README, `docs/API_EXAMPLES.md`, `docs/QUICK_START.md`, `AGENT.md` updated.

### Fixed
- **Python accepted `"1.1.1.1\n"` as a valid IPv4 address.** The pattern's `$` also matches before a
  trailing newline in Python, so `match()` let it through while Node's regex rejected it. A message
  published straight to the queue could store `"9.9.9.9\n"` as a *different* rule from `"9.9.9.9"`,
  slipping past the unique constraint. Now `fullmatch`, with a regression test. Found by the audit.
- `CLOUDAMQP_URL_REDACTED` echoed the password for a malformed URL (`amqps:/user:pw@host/vhost`);
  rebuilt from individually named components in both services.
- A deeply nested message body escaped the handler un-nacked and held a prefetch slot.
- `npm audit fix` (no `--force`) cleared the three production advisories (`proxy-addr`, `qs`,
  `ip-address`): `npm audit --omit=dev` -> 0.

### Security (audit of 2026-10-14)
- `npm audit --omit=dev`: **0**. `npm audit` (all): 27 (24 moderate, 3 high), **all dev-only** -
  deferred with a severity and reason; see `docs/AI convestion.txt`. `pip-audit`: none.
- **Known, not fixed: `X-User-Id` is unauthenticated** and now crosses a queue into the single
  writer. Severity High for a real deployment; out of scope for Project 7. Recorded, not buried.
- `requeue=False` is provisional: a *transient* failure (database briefly down) drops the message.
  Redelivery and dead-lettering are Phase 8.

## [2.22.1] - 2026-08-20

Follow-up to `[2.22.0]`, which wired the debuggers but left the editor side undocumented
and untracked.

### Added
- **`.vscode/settings.json`** (new) — points the Python extension at
  `python-rule-service/venv/Scripts/python.exe`, enables pytest discovery with
  `python.testing.cwd` set to `python-rule-service/` (the directory holding `pyproject.toml`,
  which carries `testpaths` and `pythonpath`), and adds `python.analysis.extraPaths` so
  Pylance resolves the bare `domain.x` / `main.x` imports instead of flagging every one.
  Verified: 49 tests collected.
- **`.vscode/extensions.json`** (new) — recommends `ms-python.python` and
  `ms-python.debugpy`, without which the two `"type": "debugpy"` configurations in
  `launch.json` do not resolve at all, plus Pylance, ESLint and Prettier.
- **README** — the "Debugging" section is now a runbook rather than a reference: which
  extensions are required and why, the exact command for each of the five configurations,
  and the two distinct routes for the Python service.

### Changed
- **`.gitignore`** — `.vscode/` was ignored wholesale, so every debug configuration was
  local to one machine and the README documented files nobody else would have. Now
  `.vscode/*` is ignored with negations for `launch.json`, `settings.json` and
  `extensions.json` — project configuration is tracked, machine-specific state still is not.

### Documented
- **Attaching to the idle `python-rule-service` container shows nothing, and that is not a
  bug.** Until the Phase 7 consumer exists, `main()` completes in milliseconds and the
  process parks on `shutdown.wait()`, so there is no live code path left to break on. The
  README now says so explicitly and points at the two routes that do work: the
  `--wait-for-client` startup variant, or debugging under a test.
- **How to tell which interpreter a shell is using** —
  `python -c "import sys; print(sys.prefix != sys.base_prefix)"`, with the reason
  `sys.executable` and stack-trace paths are misleading: a venv reuses the base
  interpreter's standard library, so `C:\Python314\Lib\...` appears in tracebacks from
  inside the venv too.

## [2.22.0] - 2026-08-20

### Fixed
- **Every Docker breakpoint in the Node backend was unbindable.** `.vscode/launch.json`
  set `"localRoot": "${workspaceFolder}"` on both attach configurations, but
  `docker-compose.dev.yml` bind-mounts `./node-service` to `/app` — so the debugger
  mapped the container's `/app/src/main/index.ts` to `<repo>/src/main/index.ts`, a path
  that has never existed. Breakpoints stayed hollow grey and never hit, with no error
  message anywhere. Both configs now use `${workspaceFolder}/node-service`. Confirmed
  against the live inspector, which reports its script as `file:///app/src/main/index.ts`.

### Added - debugger support for `python-rule-service`
The Python service had no debugging story at all: no debugger in `requirements.txt`, no
port, no launch configuration. It now mirrors the backend's arrangement exactly.

- **`python-rule-service/requirements-dev.txt`** (new) — `debugpy==1.8.21`, pinned like
  everything else. Kept out of `requirements.txt` deliberately: shipping a DAP listener to
  production would ship unauthenticated remote code execution.
- **`python-rule-service/Dockerfile`** — new `development` stage, `FROM production` rather
  than `FROM builder`, so the debugged image is the shipped image plus one package (same
  interpreter, same venv, same `PYTHONPATH`). It is the last stage, so a bare `docker build`
  picks it up; both compose files name their target explicitly, so neither is affected.
- **`docker-compose.dev.yml`** — `python-rule-service` now builds `target: development` and
  runs under `python -Xfrozen_modules=off -m debugpy --listen 0.0.0.0:5678 -m main`. No
  `--wait-for-client`, for the same reason the backend uses `--inspect` and not
  `--inspect-brk`: a dev stack that refuses to boot until someone opens an IDE is a broken
  dev stack. `-Xfrozen_modules=off` silences debugpy's "may miss breakpoints" warning about
  CPython 3.11+'s precompiled stdlib, which `pydevd` cannot instrument.
- **`docker-compose.dev.yml`** — new `python-rule-service-debug` service under a `debug`
  profile (YAML-merged from the main service, not copy-pasted). It runs
  `--wait-for-client` on its own port 5679, so `bootstrap()`, settings validation and
  `wait_for_database()` are reachable with a breakpoint. Verified: the container logs
  nothing at all until a client connects. Separate port so it can coexist with the
  always-on listener rather than fighting it for 5678.
- **`.vscode/launch.json`** — attach configurations for both Python listeners, with
  `pathMappings` from `python-rule-service/src` to `/app/src`, plus a
  `Local: backend (ts-node)` launch configuration, which the file previously lacked
  entirely (it had only attach configs, so there was no way to debug outside Docker).

### Security
- **All four debugger ports are now bound to loopback.** `"9229:9229"`, `"9230:9230"` and
  the two new Python ports publish on `0.0.0.0` in Docker's short form — an open inspector
  or DAP port is unauthenticated arbitrary code execution for anyone who can route to the
  host. Now `127.0.0.1:9229:9229` and so on. `docker-compose.prod.yml` is untouched and
  publishes no debugger port.

### Verified
`docker compose config` parses; the stack builds and starts; `GET 127.0.0.1:9229/json/list`
returns the live Node target; TCP connects succeed on 5678 and 5679; the Python service
still reaches `service.ready` with the debugger attached in front of it.
`npm audit`: 4 moderate, all pre-existing and all in `drizzle-kit`'s `esbuild` chain
(dev-only, unchanged this session). `pip-audit` on both requirements files: clean.

## [2.21.0] - 2026-08-19

### Fixed
- **Crashes outside the request cycle reported nothing useful.** `index.ts` had a
  well-reasoned startup catch writing synchronously to stderr - Winston flushes
  asynchronously and `process.exit()` does not wait - but that reasoning stopped at
  startup. There was no `uncaughtException` or `unhandledRejection` handler, so an error
  in a timer callback or an unawaited promise produced Node's default report: not JSON in
  production, no timestamp in our format, invisible to a pipeline expecting our shape.
  Both handlers added, following the same precedent.
- **An unreachable database made the Python integration suite hang rather than fail.**
  `create_engine` had no `connect_args`, so psycopg inherited the OS default - observed at
  10+ minutes with no output. Adds `connect_timeout=5` and `pool_pre_ping=True`; the suite
  now fails in under a minute with `psycopg.errors.ConnectionTimeout` naming both resolved
  addresses.

### Changed
- Test output is readable again. `jest.config.js` had `verbose: true`, which prints a line
  per test and redraws a "RUNS" block that terminals without cursor repositioning reprint
  literally - a passing run was ~1000 lines. The Winston logger is now also `silent` under
  `NODE_ENV=test` (set `LOG_IN_TESTS=1` to override), which removes the misleading stack
  trace the malformed-JSON suite logged on a *passing* test. Output: ~1000 lines -> 7.

## [2.20.0] - 2026-08-19

### Fixed
- **Database connection failures logged an empty reason.** `connectWithRetry.ts` used
  `error instanceof Error ? error.message : String(error)`, but postgres.js throws an
  `AggregateError` for a refused connection whose own `message` is `""` - so every retry
  printed "failed: " with nothing after it, making a stopped database indistinguishable
  from a real bug. New exported `describeConnectionError()` combines `.message`, `.code`
  and the deduplicated causes in `.errors[]`. Verified against a real failure:
  `""` becomes `ECONNREFUSED (connect ECONNREFUSED ::1:5599, connect ECONNREFUSED 127.0.0.1:5599)`.

### Added
- `scripts/test-all.sh` and `scripts/test-all.ps1` - one command for all 215 tests across
  both services; starts the dev database if down, polls `pg_isready`, exits non-zero if
  either suite fails.
- 7 tests for `connectWithRetry.ts`, which previously had none. Node: 159 -> **166**
  across 15 suites.

### Changed
- `docs/TESTING.md` rewritten - it claimed "159 tests across 14 suites" with no mention of
  Python, five sessions after the Python suite landed. Now carries a per-service table of
  which suites need a database, the env-sourcing requirement, the mutation-test procedure,
  and the warning that the full Python suite hangs rather than fails with the db down.
- `docs/QUICK_START.md` - covers the Python container, the PowerShell `&&`/`curl.exe`
  traps, and the port-3000 collision between the containerised backend and host `npm run dev`.

## [2.19.0] - 2026-08-19

### Added - Dockerfile and compose wiring for `python-rule-service`
Requested by the user's supervisor, reversing the earlier "deferred to Phase 7"
decision recorded in `[2.18.0]`.

- **`python-rule-service/Dockerfile`** - two-stage (`builder` resolves a virtualenv,
  `production` ships it plus `src/`), non-root `appuser`, `python:3.14-slim`,
  295MB / 69.4MB compressed. No `EXPOSE`: the service listens on nothing.
- **`python-rule-service/src/main/__main__.py`** *(new)* - the entry point the
  container needed. Validates configuration, waits for Postgres with a bounded
  retry (10 x 3s), logs `service.ready`, then idles on a `threading.Event` until
  SIGTERM. Phase 7 replaces the idle with the RabbitMQ consumer.
- **`python-rule-service/.dockerignore`** - keeps the Windows-built `venv/`,
  `tests/`, `scripts/` and every `.env*` out of the build context.
- **Both compose files** - `python-rule-service` wired into dev (bind-mounted
  `src/`, plain `depends_on`) and prod (healthcheck-gated `depends_on`,
  `restart: unless-stopped`, 0.5 CPU / 256M). Plus a `python-test` profile service
  running the suite in-container against the containerised database.
- 4 new unit tests for `wait_for_database`; suite is **49** (43 unit + 6 integration).

### Changed
- `README.md` - the "each owning its own Dockerfile" claim is true again.
- `AGENT.md` - container commands, the mandatory env-sourcing step, and a
  which-tests-need-Docker table.

### Security
- Verified in the built image: runs as `appuser` (uid 999), no `.env*` baked in,
  `tests/`/`venv/`/`scripts/` all excluded, password redacted in real container logs.
- Base image `python:3.14-slim` carries 2 critical / 5 high CVEs, all inherited and
  all in Debian packages with **no upstream fix** (`perl` CVE-2026-13221,
  CVE-2026-12087). For scale, the existing `node:20-alpine` image carries 2 critical
  / 25 high. Logged, not fixed - no fix exists to apply.
- Known, logged: the production image ships `pytest` because `requirements.txt` is a
  single file. Harmless before this change; worth splitting now that an image exists.

## [2.18.0] - 2026-08-19

### Added - Project 6 (Python rule-processing service) closed out
Executed as a five-spec Ralph loop on `featuer/python-task` (`ralph/`), in
strict brief order: Task 4 (repository) → Task 5 (tests) → Task 6
(architecture check) → trusted-type refactors → close-out.

- **Task 4:** `main/db.py` (engine + session factory) and `main/app.py`
  (`bootstrap()` composition root); `load_settings()`'s call moved out of
  module scope into `main/`. One rule proven inserted, observed and
  cleaned up against the real dev database (`scripts/verify_task4.py`).
- **Task 5:** `pyproject.toml` (`pythonpath = ["src", "tests"]`), 39 unit
  tests (pass with no database running) and 6 integration tests against
  the real dev Postgres, `FakeRuleRepository` test double, plus a mutation
  test proving the dev/prod database-name split can actually fail.
- **Task 6:** Add IP traced from entry point to database (`docs/AI convestion.txt`,
  Sessions 44/47); the config-table-flexibility question answered in the
  same trace.
- **Trusted types:** `AddIpRulesUseCase.execute` now takes
  `list[IPv4Address]` instead of `list[str]` (validate-then-convert, via
  the new `main/boundary.py::parse_ip_values`); `FirewallRule.id` is
  `int | None` instead of an `id=0` sentinel.
- **Close-out:** `requirements.txt` pinned to the exact versions verified
  clean by `pip-audit` (previously five unpinned bare names); full
  FIREWALL_RULES.md security category checklist walked with evidence;
  `README.md`'s stale "every service owns a Dockerfile" claim corrected
  for `python-rule-service`.

Node service confirmed untouched throughout: `npx tsc --noEmit && npm test`
still 159/159 across 14 suites at the end of the loop.

### Known, deferred (ruled on, not left silent)
- `updated_at` has `server_default` but no `onupdate` - no update path
  exists yet in the Python service.
- `domain/entities.py`'s `FirewallRule.value: str | int` cannot
  distinguish a port from an IP by type - deferred until a second value
  object (`Domain` or `Port`) is actually built for a real use case;
  runtime behaviour is already correct via an explicit cast.
- `node-service`'s `npm audit` still reports 4 moderate `esbuild`
  advisories via `drizzle-kit` (dev-tooling only, pre-existing, out of
  scope for this Python-focused loop).

## [2.17.1] - 2026-08-18

### Fixed - every documented API example was broken
34 `curl` examples across `docs/QUICK_START.md`, `docs/API_EXAMPLES.md` and
`README.md` omitted the `x-user-id` header the API requires, so every one
of them failed with `{"status":"error","code":"VALIDATION_ERROR",
"message":"User ID is required"}`. No document mentioned the header at
all. Found by running the API for real while verifying the `Database`
singleton - the docs had never been executed. All 34 corrected, and
QUICK_START now states the requirement up front.

### Fixed - documentation that described a repo that no longer exists
- `docs/QUICK_START.md`: commands that were deleted (`npm run docker:*`),
  a smoke-test path pointing at the wrong directory, the stale "runs
  exclusively through Docker Compose" claim, and a `FireWall/src/` tree
  that is not the layout. Replaced with the current compose commands and
  the host-side dev loop.
- `docs/TESTING.md`: claimed **66 tests** and documented a
  `FireWall/__tests__/` directory that does not exist. Now 159 across 14
  suites with the real tree, plus an explicit "what is NOT covered"
  section naming the `PostgresRuleRepository` gap.
- `docs/SECURITY_AUDIT.md`: historical figures left intact - rewriting a
  dated audit would falsify the record - with a header noting it is a
  2026-08-07 snapshot and summarising security changes since.
- `docs/plans/pdf-compliance-plan.md`: cut 561 lines to 236, removing
  sections describing already-fixed problems with line references that no
  longer resolve. Four claims in it were not merely verbose but wrong:
  load order and `db:generate` were listed as failing (both since fixed,
  `db:generate` re-run to confirm), "never run" listed `db:migrate`/
  `db:seed` (both have), and a test count said 155.

### Investigated - the Jest worker exit warning (diagnosed, not fixed)
*"A worker process has failed to exit gracefully."* All 159 tests pass in
every run; this concerns teardown only. Reproduced in **2 of 2** container
runs and **1 of ~6** host runs.

Ruled out: it is not a leaked handle - the full suite under
`--detectOpenHandles` reports zero. Worth recording that this flag implies
`--runInBand`, which spawns no workers at all, so it cannot reproduce this
particular warning by construction; useful for ruling out held resources,
useless for reproducing the symptom.

Most likely a teardown race amplified by slow I/O: the container runs the
same suite in 531s versus 107s on the host, and the warning fires when a
worker overruns Jest's short grace period after tests finish. That fits
the observed frequency. Impact is low because the documented workflow runs
tests on the host. `--forceExit` is explicitly *not* the answer - it hides
the symptom.

## [2.17.0] - 2026-08-18

### Changed - `db.ts` is a Singleton instead of a mutable module binding
Both project briefs name Singleton as the pattern for "a single instance
of an object is needed", and a pooled database connection is the textbook
case - a second pool opened because two modules each initialised one
wastes connections against a server with a hard limit.

`export let db` is replaced by a `Database` class with a private
constructor and static state. It fixes two concrete defects, not just the
shape:

- `db` was `undefined` until `initDb()` resolved, and nothing prevented
  earlier use. The failure surfaced as *"Cannot read properties of
  undefined (reading 'insert')"* from inside a repository - an error
  describing the symptom while hiding the cause. `Database.getInstance()`
  now throws *"Database has not been initialised. Call Database.init()
  during startup…"*.
- Calling the initialiser twice silently replaced the handle and leaked
  the first connection pool. `Database.init()` is idempotent - a second
  call returns the existing handle.

Call sites updated: 10 in `PostgresRuleRepository`, plus `main/index.ts`
and `seed.ts` (which now takes the handle from `init()`'s return value).

**Verification mattered more than usual here, because
`PostgresRuleRepository` has no test coverage** - the suite runs against
`InMemoryRuleRepository` throughout, so a green run proves nothing about
this change. Two things were done instead of trusting it:

- 4 new unit tests in `tests/unit/adapters/database/Database.test.ts`
  covering the guard, each loading its own module copy through
  `jest.isolateModules` because the instance is static.
- A real end-to-end run: migrate, seed, start the server,
  `POST /api/firewall/ips`, then **read the row back directly out of
  psql** rather than trusting the API response. The server log was then
  checked for exactly one "Database connected successfully", confirming
  `init()` ran once for the process. Test data deleted afterwards.

Suite now 159/159 across 14 files, `tsc --noEmit` clean.

## [2.16.2] - 2026-08-18

### Added - log rotation on both compose stacks
Both services log to stdout and never to a file inside the container, on
the argument that the platform should own the log file rather than the
app. That argument was incomplete: Docker's default `json-file` driver
has **no size limit**, so an unconfigured long-running container grows
its host-side log until the disk fills. The stdout decision was sound;
the platform had simply never been told to do its half.

`docker-compose.dev.yml` and `docker-compose.prod.yml` now define an
`x-logging` anchor (`json-file`, `max-size: 10m`, `max-file: 3` - a 30MB
ceiling per service) applied to `backend` and `db`. An anchor rather than
four copies: a rotation policy duplicated four times is one that ends up
inconsistent.

It matters more in production, where `restart: unless-stopped` means the
containers run indefinitely, but dev stacks are left up for days too.

Verified on a running container rather than by re-reading the YAML: the
`db` container was recreated and `docker inspect` reports
`{"Type":"json-file","Config":{"max-file":"3","max-size":"10m"}}`.

## [2.16.1] - 2026-08-18

### Removed - 30 stale compiled test artifacts
`node-service/tests/` tracked `*.test.js`, `*.test.d.ts` and
`*.test.js.map` alongside the `.ts` sources they were built from. Jest
runs the TypeScript directly through ts-jest (`testMatch:
**/tests/**/*.test.ts`), so none of them were ever executed - they were
build output committed by accident.

They cannot have come from `npm run build`: the current `tsconfig.json`
uses `rootDir: ./src` and `outDir: ./dist`, which emits nowhere near
`tests/`. They are leftovers from an earlier config that emitted in
place. Untracked, deleted from disk (recoverable from history), and
covered by a `.gitignore` rule verified against a real file so a stray
`tsc` invocation cannot re-commit them.

Only `.ts` sources now remain under `tests/`. Suite unchanged at 155/155,
`tsc --noEmit` clean.

### Known issue found while doing the above
`tsconfig.json` declares `include: ["src/**/*"]`, so **no test file is
part of the tsc program** - `npx tsc --noEmit` has never typechecked
them, only ts-jest does at run time. This also explains editor
diagnostics on `tests/fixtures/env.ts` ("Cannot find name 'process'")
that `tsc` did not reproduce. Not fixed here: putting tests under the
same strictness as `src` is a design decision, not cleanup. Tracked as
item 13 in `docs/plans/pdf-compliance-plan.md`.

## [2.16.0] - 2026-08-18

### Added - the app can run on the host against the containerised database
Docker remains the reference environment and the only production-shaped
one; Postgres always runs in a container. What is new is that the
application may also run directly on the host during development:

```
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db
cd node-service && npm run dev
```

Decided on measurement, not preference: the same 155 tests take **107s on
the host and 433s in the container**, a 4x difference caused by Windows
bind-mount I/O - the same slowness that already forces
`nodemon --legacy-watch`. The suite needs no database at all, so there was
nothing to gain from the container.

`src/main/env.ts` now calls
`dotenv.config({ path: ['../.env.dev', '.env.dev'] })`, loading the
repo-root shared credentials and this service's own location settings.
Deliberately two files rather than one merged file, which would put the
password back in two places. Previously this was
`import 'dotenv/config'`, which looked for a file named `.env` that exists
neither on the host nor in the image - so it had never done anything.

Loading is skipped when `NODE_ENV === 'test'`, and
`tests/fixtures/env.ts` re-adds `NODE_ENV: 'test'` after replacing
`process.env`. This is not defensive: **removing the guard fails 3 of the
13 config tests**, because dotenv repopulates exactly the variables those
tests withhold, turning assertions about missing configuration into
assertions about nothing.

The bind mount puts `/app/.env.dev` inside the dev container carrying
`DB_HOST=localhost`, which is wrong there. dotenv's refusal to overwrite
an already-set variable is what keeps that harmless - Compose sets
`DB_HOST=db` first. Commented at the call site; `override: true` must
never be added.

Verified end-to-end: host `npm run dev` against the containerised database
connects on attempt 1 and logs
`postgresql://postgres:****@localhost:5433/firewall_dev`.

### Fixed - README documented an `exec` command that cannot work
`exec -w /app/node-service backend npm run <script>`. The mount is
`./node-service:/app`, so `/app` *is* the service directory and
`/app/node-service` does not exist. The `-w` flag is simply unnecessary.

### Known issue
Jest intermittently reports *"A worker process has failed to exit
gracefully."* Seen in both container and host runs, so it is not
environment-specific. `--detectOpenHandles` on the integration suite
reports nothing, clearing the Express server and rate-limiter timer.
Tracked as item 12 in `docs/plans/pdf-compliance-plan.md`.

## [2.15.0] - 2026-08-18

### Removed - the `docker:*` npm scripts
All six (`docker:dev`, `docker:dev:down`, `docker:test`, `docker:test:debug`,
`docker:prod`, `docker:prod:down`) are gone from
`node-service/package.json`. They orchestrated Postgres and the whole
compose stack from inside one service's package, reaching out to
repo-root files via `../` - which was the tell that they were in the
wrong place. More concretely, `npm` is a Node package manager: using it
to start a stack that includes Postgres and (from Project 6) a Python
service made Node a prerequisite for operating something Docker is meant
to make self-sufficient.

Project-level commands are now plain `docker compose`, run from the repo
root and documented in the README. `node-service`'s scripts keep only
that service's own work: build, test, lint, format, migrations.

Both flags stay required on every command. A root `.env` holding
`COMPOSE_FILE`/`COMPOSE_ENV_FILES` was tried and **does not work**:
`COMPOSE_ENV_FILES` *replaces* `.env` as the env-file source rather than
redirecting interpolation, so setting it stops `COMPOSE_FILE` being read
at all. The half-configured state it produced was actively dangerous -
`-f` resolved but `${POSTGRES_DB_DEV}` did not, and the Postgres image
treats an empty `POSTGRES_DB` as unset and names the database after
`POSTGRES_USER`. A running container with the wrong database is worse
than a command that refuses to run, so the explicit flags stay.

### Docs
- README: replaced every `npm run docker:*` reference with the explicit
  command, explained why both flags are mandatory and what silently goes
  wrong without `--env-file`, and corrected the test count from 142 to
  155.
- `docs/plans/pdf-compliance-plan.md`: added the Project 4 (Dockerization)
  scan - complete, with the front-end tasks marked N/A per the user.

## [2.14.0] - 2026-08-18

### Added - standing test for the ENV-keyed database selection
Project 2 Task 3.3b was implemented in `[2.13.0]` but only ever demonstrated
by running commands by hand, which proves behaviour exists today without
protecting it. Now covered by `node-service/tests/unit/main/env.test.ts`
(13 tests) with shared fixtures in `node-service/tests/fixtures/`.

- Two layers on purpose: the pure `selectDatabaseName` helper, and - the
  part that actually matters - that `config.DATABASE_URI` goes *through*
  it, so the helper cannot be correct while the wiring is not.
- `tests/fixtures/env.ts` exposes `withEnv()`, which sets `process.env` and
  re-imports `env.ts` inside `jest.isolateModules`. Needed because `env.ts`
  parses at module scope and caches the result, so each case needs its own
  module instance. The environment is *replaced*, not merged, so a test for
  a missing variable cannot pass because the developer's shell defined it.
- Also covers: only the current ENV's database name is required (dev runs
  without `POSTGRES_DB_PROD`), all missing parts reported at once,
  percent-encoding of a `p@ss:w/rd#1`-style password leaving the host and
  database boundaries intact, the redacted URI omitting the password, and
  `ENV_WAS_DEFAULTED`.
- Runs with no Docker, no server and no `.env` on disk - the plan's own bar
  for the requirement being real rather than demonstrable only by hand.

**Verified non-vacuous by mutation.** Changing `selectDatabaseName` to
always return the dev name fails 5 of the 13; reverted, all pass. Suite is
155/155 across 13 files, `tsc --noEmit` clean.

Side effect: `node-service/tests/fixtures/` now exists and is used, closing
the Project 2 Task 2 structure gap (the PDF names `fixtures/` alongside
`unit/` and `integration/`).

## [2.13.0] - 2026-08-18

### Added - ENV now selects the database (Project 2, Task 3.3b)
The requirement "there should be 2 databases - one for dev and one for
production, please use ENV variable to connect the correct database" was
unmet: the previous refactor removed the old (dead) dev/prod ternary from
`env.ts` without replacing it, leaving separation to happen only via which
`.env` file was loaded.

- Root `.env.example` now declares `POSTGRES_DB_DEV` and `POSTGRES_DB_PROD`
  together, replacing the single `POSTGRES_DB`. Credentials, host and port
  stay shared - both databases live on the same server, so the name is the
  only part that varies per environment.
- `node-service/src/main/env.ts`: new exported `selectDatabaseName(env,
  devName, prodName)`, used when assembling the connection string. Exported
  so the choice is unit-testable with no Docker and no second `.env` on disk.
  Only the name for the *current* ENV is required - needing the production
  name present in order to run in dev would defeat the split.
- `python-rule-service/src/main/settings.py`: same split via a
  `database_name` property plus a `model_validator` that fails startup when
  the name for the running ENV is absent.
- Both compose files pass the matching name to the `db` container as
  `POSTGRES_DB` (dev passes `POSTGRES_DB_DEV`, prod passes
  `POSTGRES_DB_PROD`), so the database the container creates is always the
  one the services look for.

Verified directly: `ENV=dev` resolves to `firewall_dev` and
`ENV=production` to `firewall_prod` in both services; a missing
`POSTGRES_DB_PROD` under `ENV=production` fails with a named error.

### Added - warning when ENV falls back to its default
`ENV` keeps `.default('dev')` - a dev default never routes traffic *to*
production, so the convenience of a bare `npm run dev` is worth keeping.
The real risk is the reverse: a production deploy that forgets `ENV` boots
as dev and writes production traffic into the dev database, silently. New
exported `ENV_WAS_DEFAULTED` flag (captured before parsing, since after
`.default()` runs an unset ENV is indistinguishable from `ENV=dev`) drives
a startup warning in `main/index.ts`. Convenience kept, silence removed.

### Changed - `DATABASE_URL` renamed to `DATABASE_URI` (node-service)
Both project briefs use the term URI. The value is derived, not an
environment variable: the parts are the input, this is what configuration
exposes. Renamed across `env.ts`, `index.ts`, `migrate.ts`, `seed.ts`,
`drizzle.config.ts` and `scripts/test-connection.ts`. Python already used
`DATABASE_URI`, so the two services now match.

### Fixed - `requireDatabaseParts` no longer exits from inside a getter
It called `console.error` + `process.exit(1)`, reached through the
`config.DATABASE_URI` getter. Two problems: reading a property could
terminate the process, and by that point `Logger` had already replaced
`console.error` with Winston, whose transports may not have flushed before
the process was gone - so the one message explaining the failure was the
one at risk of being lost. It now throws, travelling the normal error path,
and is unit-testable. `main().catch` writes fatal startup errors straight
to `process.stderr` for the same flush reason.

### Fixed - 🔴 seed script logged a plaintext password
`seed.ts` used a bare `.returning()`, which returns every column including
`password`, and logged the whole row. Now returns an explicit
`{ id, name, role }` - the safe fix is to never fetch the secret rather
than to remember to strip it before logging. Same class as the
already-fixed plaintext-passwords-in-query-logs issue.

### Fixed - DB_PORT in node-service/.env.example
Was `5432`; dev compose publishes the container's 5432 on host port
`5433`, which is what a non-Docker `npm run dev` must use. Now matches
`python-rule-service/.env.example`.

### Security audit
- `npm audit`: 4 moderate, all transitive through `drizzle-kit` →
  `@esbuild-kit/*` → `esbuild`. `drizzle-kit` is a **devDependency**, so
  none of this ships to production; fixing requires a `drizzle-kit` major
  bump. Logged as 🟡 medium, deferred.
- `pip-audit`: 5 vulnerabilities, all in `pip` itself (25.3, fixed in
  26.1.2), not in any runtime dependency. `sqlalchemy`, `psycopg`,
  `pydantic`, `pydantic-settings` and `structlog` are clean.
- Credential handling reviewed as part of this change: password is
  percent-encoded, never logged (redacted form built by omission, not by
  regex), `SecretStr` on the Python side, and the seed leak above fixed.

## [2.12.0] - 2026-08-18

### Changed - Connection strings assembled from parts, in both services
Replaced the pre-joined `DATABASE_URL`/`DATABASE_URI` env var with five
separate parts that each service joins itself at startup:
`postgresql://<POSTGRES_USER>:<POSTGRES_PASSWORD>@<DB_HOST>:<DB_PORT>/<POSTGRES_DB>`.

- `node-service/src/main/env.ts`: assembles the URL via
  `encodeURIComponent` on user/password/database name. Exposes
  `config.DATABASE_URL` and `config.DATABASE_URL_REDACTED` as **getters**,
  so the five parts are required only by code that actually connects -
  `npm test` imports this module transitively via `server.ts` but needs no
  database credentials. Removed the dead `DATABASE_URI_DEV`/`_PROD`
  Mongo-era fields (defaulted to `mongodb://localhost:27017/...`, read by
  nothing except the startup log line, which was therefore printing a
  Mongo URL for a Postgres service).
- `python-rule-service/src/main/settings.py`: same five parts, same
  assembly, via `urllib.parse.quote(..., safe="")`. Scheme differs
  (`postgresql+psycopg`) and is a module constant, not an env var - it
  describes which DBAPI `requirements.txt` pins, not an operator setting.
  `POSTGRES_PASSWORD` is typed `SecretStr` so it stays out of `repr()` and
  `model_dump()`. The URI properties are plain `@property`, deliberately
  *not* `computed_field`, since a computed field is included in
  `model_dump()` and would undo that.
- `node-service/src/main/env.ts` now imports `dotenv/config` itself.
  Previously each consumer imported it, and `index.ts` imported `./env`
  *above* its own `import "dotenv/config"` - ES module imports execute in
  source order, so `loadConfig()` ran against an unpopulated environment
  and silently fell through to defaults. Harmless while every field had a
  default; a latent trap now that database parts are read at that point.
- Routed all five raw `process.env.DATABASE_URL` reads through `config`:
  `index.ts`, `adapters/database/migrate.ts`, `adapters/database/seed.ts`,
  `drizzle.config.ts`, `scripts/test-connection.ts`. A migration can no
  longer target a different database than the running service.
- `docker-compose.dev.yml` / `.prod.yml`: dropped the
  `DATABASE_URL: postgresql://${POSTGRES_USER}:...` line from both, now
  passing `DB_HOST: db` / `DB_PORT: 5432`. That YAML line was a second
  implementation of the same join, in a second language.

### Security
- **Password now has one source of truth.** It previously appeared
  pre-joined in `node-service/.env.dev`, `python-rule-service/.env.dev`,
  and both compose files; it now lives only in the root `.env.*`, where
  the `db` container already needed it. Rotating it is a one-file edit.
- **Credentials are escaped, not concatenated.** A password containing
  `@`, `:` or `/` previously produced a URL whose components parsed wrong -
  a client could silently connect to a different host. Verified with
  `p@ss:w/rd#1`: encodes to `p%40ss%3Aw%2Frd%231`, host still parses as
  `db`, password round-trips exactly.
- **`DB_HOST` is validated** against `^[A-Za-z0-9._-]+$` (anchored single
  character class - linear time, no ReDoS) because it is the one part
  interpolated unescaped; percent-encoding a hostname would break it.
  `DB_HOST=evil.com/x` is rejected at startup.
- **The startup log no longer risks the password.** `index.ts` logged
  `config.DATABASE_URI`; with a real assembled URL that field would have
  leaked the password into every startup log line. Now logs the redacted
  form, built by omitting the password rather than by pattern-matching the
  finished URL - no pattern that can fail to match. Replaces the
  `databaseUrl.replace(/:[^:@]+@/, ':****@')` in `test-connection.ts`.

Verified: `tsc --noEmit` clean; 142/142 Jest tests pass; both services
produce identical, correctly-parsing URLs for normal and adversarial
passwords; missing/invalid parts are reported by name and exit 1 in both.

Pre-existing, not introduced here: `npm audit` reports 4 moderate
advisories, all the same transitive `esbuild` issue under `drizzle-kit`
(dev tooling only; the fix is a breaking `drizzle-kit` downgrade).
`pip-audit` now flags 5 advisories in the venv's own `pip` 25.3 (not a
project dependency, not in `requirements.txt`); `pip>=26.1.2` clears them.

## [2.11.0] - 2026-08-18

### Added - Python Task 3: structlog logger
- `python-rule-service/src/main/logger.py`: `structlog.configure()` called
  once at import time - no singleton class like the Node service's
  `Logger.ts`, since `structlog.get_logger()` calls anywhere in the app
  automatically share the same configured pipeline. Proved this directly
  (not just asserted it): a `get_logger()` call from an unrelated module
  produced correctly-formatted output using the shared config.
- Dev: `structlog.dev.ConsoleRenderer()` (readable). Production:
  `structlog.processors.JSONRenderer()`. Same split as `Logger.ts`.
- Level filtering via `structlog.make_filtering_bound_logger(getattr(logging,
  settings.LOG_LEVEL))` - converts the validated `LOG_LEVEL` string into
  the `logging` module's numeric constant with no branching logic,
  avoiding a hand-maintained string-to-number mapping that could drift
  from `logging`'s own definitions.
- `logger_factory=structlog.PrintLoggerFactory()` - writes to stdout
  only, never a file, consistent with the project's established
  anti-file-logging rule.
- Added `structlog` to `requirements.txt`.

The "structured application error type" half of Task 3
(`ApplicationError(code, message)`) was already built earlier (Session
31's `domain/errors.py`) - this session only needed the logger half.

Verified: dev output is `ConsoleRenderer`-formatted; production output is
valid JSON; `LOG_LEVEL=INFO` correctly suppresses `debug`-level messages;
`structlog` usage confirmed confined to `main/` (grepped `src/`); domain
layer re-confirmed to still have zero third-party imports; `pip-audit`
clean.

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
