# Testing Guide

## Test Coverage

**1819 tests across three projects.** They are separate toolchains with different rules about
what they need to run — the split matters more than the total.

| Service | Tests | Runner | Needs a database? |
|---|---|---|---|
| `node-service/` | **653** across 43 suites | Jest | ❌ no — everything runs against `InMemoryRuleRepository` and `FakeCommandPublisher`; no broker either |
| `frontend/` | **497** across 19 suites | Jest (`next/jest`) | ❌ no — nor the API, nor an env file |
| `python-rule-service/` | **629** unit | pytest | ❌ no — nor a broker, nor any environment variable |
| `python-rule-service/` | **40** integration | pytest | ✅ **yes** — real Postgres, by design (still no broker) |

### Run everything at once

```bash
./scripts/test-all.sh      # Git Bash / Linux / CI
```
```powershell
.\scripts\test-all.ps1     # Windows PowerShell 5.1
```

Either one runs all the suites and the front end's type check, starts the dev database if it is down, waits for `pg_isready`
rather than sleeping a guessed interval, and exits non-zero if any suite fails. They live
in `scripts/` of the `firewall/` folder rather than in `package.json` so that running Python tests does not require
npm.

### On GitHub

Every pull request and every push to `main` runs the three test suites, and the kernel agent's tests, in
GitHub Actions (`.github/workflows/checks.yml`, in the root of the combined repo). The system tests are not part of it: they
need the real message broker. See "GitHub Actions" in [`AGENT.md`](../AGENT.md).

## Node service — 653 tests, 43 suites

### Test Structure

```
node-service/tests/
├── fixtures/                        # Shared test helpers
│   ├── env.ts                       # withEnv(): loads env.ts under a chosen environment
│   ├── FakeCommandPublisher.ts      # Recording CommandPublisherPort double (RuleCommand[]); can be told to fail
│   ├── SeedableRuleRepository.ts    # Read-only InMemoryRuleRepository + seed() - the only way tests put rules in
│   └── buildTestApp.ts              # The Express app wired as main/index.ts wires it
│
├── unit/
│   ├── domain/value-objects/        # Domain layer - pure validation logic
│   │   ├── IPv4Address.test.ts
│   │   ├── Domain.test.ts
│   │   ├── Domain.ReDoS.test.ts     # ReDoS: refused inputs, twice as long takes at most 3 times as long; a hard end per call
│   │   ├── ../valueObjectContract.test.ts # Shared IPv4/Domain/Port cases (contracts/value-object-cases.json)
│   │   └── Port.test.ts
│   ├── application/use-cases/       # Business logic, against in-memory doubles
│   │   ├── PublishIpRulesUseCase.test.ts  # Validates every IP before publishing
│   │   ├── PublishWriteUseCases.test.ts   # Domain / port / delete / status publish use cases + contracts/commands/valid deep-equal
│   │   ├── GetRulesUseCase.test.ts
│   │   └── CheckHealthUseCase.test.ts
│   ├── docs/
│   │   └── postmanCollection.test.ts # Spec 36: docs/postman/ structure - v2.1 schema, env keys, a request per registered route, 202 + operation_id on writes, no secret
│   ├── architecture/
│   │   └── noRuleWrites.test.ts     # Node never writes the rules table (scan of src/ + type-level check)
│   ├── main/
│   │   ├── env.test.ts              # ENV-keyed database selection, broker names per ENV, credential handling
│   │   ├── rateLimitConstants.test.ts # RATE_LIMIT.WRITE 100 / READ 1000, read > 5x agent polls
│   │   ├── envLoading.test.ts       # Spec 34: .env files loaded outside test mode; invalid variable -> exit(1), no value echoed; non-validation errors rethrown
│   │   ├── Logger.test.ts           # Spec 34: dev/prod level + format, console.* takeover, restoreConsole, circular objects; spec 47: control characters as text
│   │   ├── brokerStartup.test.ts    # Degraded start when the broker is down; missing settings still fail fast
│   │   └── routingKeysContract.test.ts # ROUTING_SUFFIXES == contracts/routing-keys.json (shared with Python)
│   └── adapters/
│       ├── in/http/
│       │   ├── bodyParserErrors.test.ts # isBodyParserError: accepts the two body-parser types only
│       │   └── corsErrors.test.ts       # Spec 35a: CorsOriginDeniedError - instanceof, name, fixed code and message
│       ├── database/
│       │   ├── Database.test.ts         # Singleton guard on the connection handle
│       │   ├── DatabaseInit.test.ts     # Spec 34: init() stores one handle, idempotent, unset on failure
│       │   ├── connectWithRetry.test.ts # Connection-failure messages are never empty
│       │   ├── connectDatabaseWithRetry.test.ts # Spec 34: retry loop, fixed vs exponential waits, give-up (fake timers)
│       │   ├── QueryLogger.test.ts      # Spec 34: query text + parameter COUNT only, never a value
│       │   └── schema.test.ts           # Spec 34: rules -> users foreign key and the (user_id, type, value) unique index
│       └── out/messaging/
│           ├── RabbitMqCommandPublisher.test.ts  # amqplib replaced by jest.mock - no connection
│           └── RabbitMqCommandPublisher.staleEvents.test.ts # Spec 34: late channel event ignored; stale connection close failure warned
│
└── integration/adapters/in/http/
    ├── api.test.ts                  # Full request/response cycle via supertest
    ├── malformedBody.test.ts        # Spec 26: malformed JSON -> 400 INVALID_JSON, >100 KB -> 413, no echo, warn-only log, 500 still generic
    ├── getRulesAndCors.test.ts      # Spec 34: GET /rules 400s (bad ?type=, not repeated (spec 47); no identity); CORS: allowed Origin echoed, foreign -> 403 (spec 35a)
    ├── corsOriginDenied.test.ts     # Spec 35a: foreign Origin -> 403 CORS_ORIGIN_DENIED (OPTIONS, POST), nothing published, one warn, no echo
    ├── unknownRoute.test.ts         # Spec 27: any unmatched path or method -> JSON 404 ROUTE_NOT_FOUND, path never echoed
    ├── rateLimits.test.ts           # Spec 30: separate read (1000) and write (100) counters, 429 body, each write method counts as a write
    ├── ipPublishing.test.ts         # POST /ips publishing contract: 202 / 400 / 503, recorded commands
    ├── inputRules.test.ts           # Spec 39: refused ports, domains and `direction`, with the accepted limits; spec 47: HTML as a domain
    ├── successCases.test.ts         # Spec 39 (R28): varied successful input for domains, ports, delete, status and GET
    ├── writeRoutes.test.ts          # All five write routes: 202 / 400 + nothing published / 503, the 100-item bound
    ├── writeRoutesRouting.test.ts   # Real adapter: one routing key per command family; unroutable return -> 503
    ├── brokerUnavailable.test.ts    # Real adapter, amqplib always rejecting: degraded start still answers 503
    └── negativeConfirm.test.ts      # Real adapter, publisher confirm rejected: 503, never 202
```

### What is NOT covered

`PostgresRuleRepository`'s **SQL** has no automated test against a real database. Its row-to-rule mapping
(`findAll`, `findByType`, the port string-to-number conversion, `direction`) is tested with the `Database`
handle replaced by a stub (`PostgresRuleRepository.test.ts`), so a green run proves the mapping, not the
query. The read path against Postgres is verified by hand - spec 22's log entry shows `GET /rules`
answered from the real dev database. The same goes for `connectDatabaseWithRetry` and `Database.init`
(spec 34): their logic is tested with `postgres` / Drizzle replaced, never with a live server.

### Tests need no database

The suite runs with no Postgres and no `.env` file - `POSTGRES_*` are optional in
`env.ts`, and the config tests build their own environment via the `withEnv` fixture. That
is why `npm test` on the host works with zero setup, and why it is ~4x faster there
(~107s) than in the container (~433s), where Windows bind-mount I/O dominates.

## Running Tests

### Run All Tests
```bash
npm test
```

### Watch Mode (Re-run on file changes)
```bash
npm run test:watch
```

### Coverage Report
```bash
npm run test:coverage
```

Coverage reports are generated in the `coverage/` directory.

### System test (live stack, spec 35)
```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build
cd node-service && npm run test:system
```
`tests/system/happyFlow.test.ts` is excluded from `npm test` and from coverage (`testPathIgnorePatterns` in `jest.config.js`); the script overrides the ignore list for its own run. It needs the whole stack up (gateway, broker, `python-rule-service`, database), publishes **real** messages, and does a create -> deactivate -> delete round trip of `203.0.113.110`, polling `GET /api/firewall/rules?type=ip` (30 s deadline, 500 ms interval, per step). Env: `SYSTEM_TEST_BASE_URL` (default `http://localhost:3000`), `SYSTEM_TEST_USER_ID` (default `1`). With Python stopped it fails at the `create` step after 30 s with a message naming the step, its 202 `operation_id` and the likely cause (spec 35a: `self-heal` / `create` point at `python-rule-service`; `deactivate` / `delete` say the consumer already applied the create, so look for that `operation_id` in the `python-rule-service` logs - the backend logs the request line, not the id (Q20 B)). Every request has a 10 s timeout (`REQUEST_TIMEOUT_MS`): a gateway that accepts the connection and never answers fails with "the gateway did not answer within 10 s", not jest's bare timeout; a create left queued is deleted by the next run's self-heal step. It is deliberately **not** in `scripts/test-all.*`, which must pass without a broker.

---

## Front end — 497 tests, 19 suites

Run with `npm test` or `npm run test:coverage` in `frontend/`. `jest.config.ts` fails below 100% statement coverage of `src/`.

| File in `frontend/tests/unit/` | Tests | What it pins |
|---|---|---|
| `server/env.test.ts` | 52 | Each variable valid, missing, of the wrong type and at both limits; every wrong name in one message, no value in it; the API paths equal the routes `node-service` registers |
| `server/Logger.test.ts` | 12 | Format and level for dev and production, the `console.*` takeover, one instance when the module loads twice, stacks, circular objects, no endless loop |
| `instrumentation.test.ts` | 7 | The start line, `exit(1)` on wrong settings, a failed request logged without headers or query string |
| `config/wholeNumber.test.ts` | 17 | The number rule shared by `env.ts` and `checkPort.mjs` |
| `config/checkPort.test.ts` | 8 | A missing or wrong `PORT` ends the process with exit code 1 before the server starts, loaded with `node --import` as in the production image |
| `scripts/launcher.test.ts` | 11 | `npm run dev` / `npm start` as real processes: a missing `.env.dev`, a wrong `PORT`, the exit code of Next.js, listening on `127.0.0.1` only |
| `config/navigation.test.ts` | 21 | Which tab a value of `?tab=` selects: Overview when it is missing, none when it is empty, repeated, unknown or hostile; the links, the `/rules` redirect |
| `proxy.test.ts` | 19 | A wrong `?tab=` becomes the not-found page, every tab goes through, and only the built files are left out |
| `proxyHosts.test.ts` | 32 | Only `127.0.0.1` and `localhost` are answered, a request without `Host` is refused, no request header switches the check off, the two framing headers |
| `config/ruleValues.test.ts` | 106 | The form's checks give the API's result on every case of `contracts/value-object-cases.json`; splitting, duplicates, ports typed as text |
| `server/actions/rules.test.ts` | 77 | The server actions with the real API client: path and body of every type, mode and direction; bad input makes no request; the reads after a write; "already exists"; a text for each failure |
| `components/writes.test.tsx` | 52 | The add form and the switch and delete buttons: fields per type, wrong values, 100 and 101, one request for a double click, the announcements, the input kept on a failure, the old result removed when a write starts, the focus after a write, the rule named in each message, the box of fixed height that keeps the list in its place, the second and later clicks ignored, on Add too, and Delete in the question disabled while its rule has a request |
| `components/ruleListControls.test.tsx` | 6 | From the list as the Rules tab shows it: the switch and the delete button of one rule among several send that rule's own ID and state |
| `server/firewallApi.test.ts` | 23 | The API client against a real local server: the user header, every failure kind, the 5 s limit, a missing or unknown field, extra fields, an empty set, the answer in the kernel agent's fixture, never a cached answer |
| `components/rules.test.tsx` | 15 | The rules list and the Overview counts: every type, mode and state, the empty state, each failure text, a value that looks like HTML, the three directions of an IP rule |
| `components/apiRoutes.test.ts` | 1 | The API Interface tab lists exactly the routes of `node-service` |
| `components/tabs.test.tsx` | 5 | What each of the five tabs shows: the list, the summary, a row per route with its example on one line in a box that scrolls, what a 202 means, and the texts about the kernel and the logs |
| `components/layout.test.tsx` | 13 | Navbar, TabsBar and Footer have every link; each tab is the only one shown and the only one marked in each navigation |
| `app/pages.test.tsx` | 20 | Every page rendered on the server: one main heading, title, description, landmarks in order, the tabs bar, the Tab key reaches the skip link first and its target takes the focus; a wrong value shows no tab and is never printed |

## Python service — 669 tests

```
python-rule-service/tests/
├── fixtures/
│   ├── fake_rule_repository.py          # In-memory stand-in for RuleRepositoryPort
│   ├── fake_processed_operation_repository.py # Records record_if_new calls; False for a seen id
│   └── fake_session.py                  # Session stand-in recording commit/rollback
├── unit/                                # 629 tests - no database, no broker
│   ├── test_settings.py                 # Config validation, dev/prod split (database and broker), redaction
│   ├── test_ip_address.py               # IPv4 value object
│   ├── test_add_ip_rules_use_case.py    # Use case against the fake repository
│   ├── test_apply_create_rules_command_use_case.py # Insert-first idempotency, duplicate not re-applied
│   ├── test_command_use_cases.py        # Delete / set-status use cases (applied, duplicate, RULES_NOT_FOUND, partial, [5, 5], ledger first), AddRulesUseCase for all three types, dispatch
│   ├── test_command_bounds_and_log_pins.py # The 100-item bound per command, RULES_NOT_FOUND log fields, duplicate / type / values_received / status-dedupe pins
│   ├── test_boundary.py                 # Raw strings -> trusted domain objects
│   ├── test_rule_direction.py           # Spec 31: `direction` on the IP create contract, conversion, command invariant, use case
│   ├── test_main_entrypoint.py          # Container entry point: readiness wait + alembic schema-head check
│   ├── test_rabbitmq_messages.py        # Message contract: strict, extra="forbid"
│   ├── test_rule_command_messages.py    # Three command messages (create/delete/status), discrimination, strict, hostile inputs
│   ├── test_command_contract.py         # contracts/commands/*.json through the Python contract and the trusted-command conversion
│   ├── test_value_objects.py            # parse() of IPv4Address/Domain/Port/RuleId, _js_trim, ReDoS timing
│   ├── test_value_object_contract.py    # contracts/value-object-cases.json (shared with Node)
│   ├── test_conversion.py               # to_trusted_command
│   ├── test_non_empty_list.py           # NonEmptyList
│   ├── test_commands.py                 # frozen trusted commands
│   ├── test_error_code.py               # ErrorCode
│   ├── test_option_dependency.py        # the option package on Python 3.14
│   ├── test_routing.py                  # routing_key_for + check_routing_key
│   ├── test_routing_key_contract.py     # ROUTING_SUFFIXES == contracts/routing-keys.json (shared with Node)
│   ├── test_handler_outcome_table.py    # Every contracts/commands file through the handler = its outcome row (13 rows changed in spec 21, 19 still the pre-spec-19 outcome); no payload.values string in the logs
│   ├── test_rabbitmq_handler.py         # Validate -> persist -> ack/nack, outcome classification, logs carry operation_id + redelivered
│   ├── test_rabbitmq_consumer.py        # Connect/shutdown against a dead or silent socket; pause/probe/resume with a fake queue
│   └── test_consumer_semantic_failures.py # Spec 24: semantic failures nacked + logged, the consumer keeps consuming (bullet 4)
└── integration/                         # 40 tests - REAL Postgres required, no broker
    ├── conftest.py
    ├── test_postgres_rule_repository.py # The adapter, incl. error translation
    ├── test_command_handlers_integration.py # All three command families against real SQL: ownership, atomicity, duplicate operation_id
    ├── test_rabbitmq_handler_integration.py # A valid message through handle_message -> a real row
    ├── test_rule_direction_integration.py # Spec 31: rules.direction stored / defaulted / not overwritten, through handle_message
    └── test_reliability.py              # Project 8 Task 5: ack-after-commit, one effect per operation_id, malformed = no effect, DB outage = requeued
```

### Running them

**Sourcing the env files is not optional** for anything touching `main.settings` — it reads
`os.environ`, and `model_config` points at a literal `.env` that does not exist here. Skip it
and you get a configuration validation halt, whose message looks nothing like the database
problem you would assume:

```bash
cd python-rule-service
set -a; source ../.env.dev; source .env.dev; set +a
./venv/Scripts/python.exe -m pytest -v          # all 669; needs the database
./venv/Scripts/python.exe -m pytest tests/unit  # 629; needs no database or broker
```

In a container, against the containerised database:

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm python-test
```

### ⚠️ With the database down, the full suite fails slowly (it does not hang)

The SQLAlchemy engine has a 5 s libpq `connect_timeout` (`main/db.py`), so each integration test
errors out instead of waiting forever. Measured 2026-11-04 with the container stopped:
`pytest -q` -> **18 failed, 174 passed in 197 s** (exit 1); the one integration test that passes is
`test_save_many_empty_list_returns_empty_without_touching_the_database`, which never connects.
`pytest tests/unit` needs no database and finishes in ~5 s - run that when the database is down.

### The suite is mutation-tested

A green suite that cannot fail proves nothing. Break the ENV selection and the right test must
die:

```bash
# in src/main/settings.py, make database_name return POSTGRES_DB_DEV for both environments
./venv/Scripts/python.exe -m pytest tests/unit    # expect 1 failure:
                                                  # test_dev_and_production_resolve_to_different_database_name
git checkout src/main/settings.py
```

Note only **one** test guards that property, against five on the Node side — thin cover for the
brief's *"development must never accidentally connect to production resources"*.

## Test Categories

**Spec 47, 2026-12-30 (measured with `jest --json`):** Node has 652 (+19: `getRulesAndCors` 7 -> 10, `inputRules` 26 -> 32, `Domain.ReDoS` 2 -> 5,
`Logger` 19 -> 26); the front end and Python are unchanged. Repo total 652 + 497 + 669 = 1818. After the review of spec 47: Node 653 (+1: `Domain.ReDoS` 5 -> 6), repo total
653 + 497 + 669 = 1819. The note below is the measurement before it.

**Stage 13 spec 45, 2026-12-28 (measured with `jest --json`):** the front end has 497 (+1: `pages` 19 -> 20); Node and Python are unchanged.
Repo total 633 + 497 + 669 = 1799. The note below is the measurement before it.

**Stage 13 spec 44 after its fourth review, 2026-12-28 (measured with `jest --json`):** the front end has 496 (+5: `writes` 47 -> 52); Node and Python are unchanged.
Repo total 633 + 496 + 669 = 1798. The note below is the measurement before it.

**Stage 13 spec 44 after its third review, 2026-12-27 (measured with `jest --json`):** the front end has 491 (+3: `writes` 44 -> 47); Node and Python are unchanged.
Repo total 633 + 491 + 669 = 1793. The note below is the measurement before it.

**Stage 13 spec 44 after its second review, 2026-12-27 (measured with `jest --json`):** the front end has 488 (+8: `writes` 36 -> 44); Node and Python are unchanged.
Repo total 633 + 488 + 669 = 1790. The note below is the measurement before it.

**Stage 13 spec 44 after its review, 2026-12-27 (measured with `jest --json`):** the front end has 480 (+20: `writes` 23 -> 36, new `ruleListControls` 6, `actions/rules` 76 -> 77);
Node and Python are unchanged. Repo total 633 + 480 + 669 = 1782. The note below is the measurement before it.

**Stage 13 spec 44, after Q19 b and c, 2026-12-27:** the front end has 460 (+1: `proxyHosts` 31 -> 32); Node and Python are unchanged.
Repo total 633 + 460 + 669 = 1762. The note below is the measurement before it.
**Stage 13 spec 44, 2026-12-27 (measured with `jest --json`):** the front end has 459 (+236: new `ruleValues` 106, `actions/rules` 76, `proxyHosts` 31, `writes` 23); Node and
Python are unchanged. Repo total 633 + 459 + 669 = 1761. `npm run test:system` in `frontend/` (3 tests, real broker) is not counted. The note below is the measurement before it.
**Stage 13 spec 43 after its review, 2026-12-27 (measured with `jest --json`):** the front end has 223 (+8: `tabs` 5, `firewallApi` 21 -> 23, `rules` 14 -> 15); Node and
Python are unchanged. Repo total 633 + 223 + 669 = 1525. The note below is the measurement before it.

**Stage 13 spec 43, 2026-12-27 (measured with `jest --json`):** the front end has 215 (+36: `firewallApi` 21, `rules` 14, `apiRoutes` 1); Node and
Python are unchanged. Repo total 633 + 215 + 669 = 1517. The note below is the measurement before it.

**Stage 13 spec 42 after its review, 2026-12-25 (measured with `jest --json`):** the front end has 179 (+21: `proxy` 19, `pages` 17 -> 19); Node and
Python are unchanged. Repo total 633 + 179 + 669 = 1481. The note below is the measurement before it.

**Stage 13 spec 42, 2026-12-25 (measured with `jest --json`):** the front end has 158 (+48: `navigation` 21, `layout` 13, `pages` 3 -> 17); Node
and Python are unchanged. Repo total 633 + 158 + 669 = 1460. The note below is the measurement before it.

**Stage 13 spec 41, 2026-12-25 (measured with `jest`):** the front end has 110 (+8, `checkPort`); Node and Python are unchanged. Repo total
633 + 110 + 669 = 1412. The note below is the measurement before it.

**Stage 13 spec 40, 2026-12-24 (measured with `jest --json`):** the front end adds 102; Node and Python are unchanged. Repo total
633 + 102 + 669 = 1404. The note below is the measurement before it.

**Stage 13 spec 39, 2026-12-23 (measured with `jest --json` and `pytest --collect-only`):** Node 633 = Domain 147 +
Application 44 + HTTP integration 255 + the other 187, unchanged; Python 669 = 629 unit + 40 integration. Repo total
633 + 669 = 1302. Rows of section 5 that changed are updated. The note below is the measurement before it.

**Close-out spec 37, 2026-12-16 (measured with `jest --json` and `pytest --collect-only`):** Node 585 = Domain 136 +
Application 45 + HTTP integration 217 + HTTP adapter 15 + Persistence 30 + Messaging 41 + Broker startup 6 +
Configuration 47 + Logger 19 + Rate-limit constants 3 + Routing contract 6 + Architecture guard 11 + Postman files 9
(the README's Testing list, by layer). **The Node per-file tables in sections 1-4 below are as of Project 9 spec 22
(449) and list only the files that existed then**; the files the close-out added are in the tree above. Python 653 =
613 unit + 40 integration; section 5's table is current (rows re-added: 649 + 3 + 1 = 653). Repo total 585 + 653 = 1238.

Counts below were **measured with `jest --json` and `pytest --collect-only` on 2026-10-14**, not
copied from an older version of this file. Re-measure rather than edit by hand when they change.
(Spec 20, 2026-11-23: the Domain-layer and Python tables were re-measured with `jest` and
`pytest --collect-only`; the other Node sections are unchanged. Sums re-added: Node 116 + 59 + 84 + 59 = 318;
Python unit rows = 432, plus 19 integration = 451. Spec 20 re-run for the independent review, 2026-11-23:
Node 136 + 59 + 84 + 59 = 338; Python unit rows = 459, plus 19 integration = 478.
Spec 21, 2026-12-01: Python unit rows = 533, plus 29 integration = 562; with Node 338 the repo total is 900. Spec 21 re-run for the review findings, 2026-12-01: Python unit rows = 566, plus 30 integration = 596; with Node 338 the repo total is 934. Spec 22 amendment, 2026-12-02: two contract files added (`values_too_many_ip/domain.json`) -> +4 in `test_command_contract.py`, +2 in `test_handler_outcome_table.py`: Python unit rows = 572, plus 30 integration = 602; with Node 338 the repo total is 940.
Spec 22, 2026-12-02 (measured with `jest --json` and `pytest --collect-only`): Node 136 + 43 + 114 + 151 = 444
(338 - 44 deleted use-case tests - 6 replaced `api.test.ts` tests + 6 replacements + 150 new); Python unit rows = 574
(+2 `test_routing_key_contract.py`), plus 30 integration = 604; the repo total is 1048.)
Spec 22 re-run, 2026-12-02 (review finding 1): +5 tests in `writeRoutes.test.ts` (one per write route: the `X-User-Id` header value reaches `payload.user_id`): Node 136 + 43 + 114 + 156 = 449 (HTTP/E2E 151 -> 156, measured with `jest --json`; `writeRoutes.test.ts` 82 -> 87); Python unchanged at 574 unit + 30 integration = 604; the repo total is 449 + 604 = 1053.

### 1. Domain layer - 151 tests (pure logic, no mocks)

| File | Tests | What it covers |
|---|---|---|
| `IPv4Address.test.ts` | 20 | Valid addresses, every octet bound, leading-zero rejection (octal injection), equality, `isValid` |
| `Domain.test.ts` | 21 | Valid domains, case handling, protocol / path / port rejection, hyphen rules |
| `Domain.ReDoS.test.ts` | 6 | Five shapes of input that are refused only at the very end (one long label, many short or full labels, hyphens, spaces for `trim()`): an input twice as long may take at most 3 times as long. Each call runs under a 2 s limit in `node:vm`, so a pattern that is catastrophic on one of these inputs turns the test red instead of hanging it. One more case is a refused label that fits in the 63 characters (62 letters and a `!`), for a pattern that keeps that limit and backtracks inside it. It covers these inputs only: a pattern that is slow on another shape passes |
| `Port.test.ts` | 11 | 1-65535, 0 / negative / > 65535 / non-integer rejection |
| `valueObjectContract.test.ts` | 93 | **Cross-language contract (Project 9, spec 20):** `IPv4Address` / `Domain` / `Port` against every case in `contracts/value-object-cases.json` (20 + 56 + 16, plus one "at least 15 per type" check) - the same file `test_value_object_contract.py` asserts for Python |

### 2. Application layer - 44 tests (use cases against test doubles, no HTTP)

| File | Tests | What it covers |
|---|---|---|
| `PublishIpRulesUseCase.test.ts` | 5 | UUID `operation_id`; the exact message contract (`user_id` inside `payload`); **an invalid IP - even a malformed third element - publishes nothing**; a publisher failure propagates |
| `PublishWriteUseCases.test.ts` | 28 | The four Project 9 publish use cases (spec 22): one command each with the right `command_type` and payload; domains published **normalized**; an invalid domain / port anywhere in the batch publishes nothing; empty lists rejected; a publisher failure propagates; and every `contracts/commands/valid/*.json` (7) rebuilt from its own values by the owning use case deep-equals the file |
| `GetRulesUseCase.test.ts` | 8 | Empty structure; organised by mode; filtering by type; inactive rules included (seeded through `SeedableRuleRepository`) |
| `CheckHealthUseCase.test.ts` | 2 | Health check |
| `application/ports/CreateRulesPayload.types.test.ts` | 1 | The create payload types: a direction only on an IP command |

There are no `AddDomainRules` / `AddPortRules` / `RemoveRules` / `UpdateRuleStatus` use-case tests any more
(44 tests, deleted with the use cases in spec 22): Node no longer writes rules, so their behaviour - duplicates,
missing ids - is Python's and tested there (`test_command_use_cases.py`, `test_command_handlers_integration.py`).

### 3. Adapters, configuration and architecture - 114 tests

| File | Tests | What it covers |
|---|---|---|
| `RabbitMqCommandPublisher.test.ts` | 39 | `amqplib` replaced by `jest.mock` (mock connection and channel are `EventEmitter`s) - **no broker connection**. One connection and channel reused across publishes; persistent, confirmed publishes; a failed connect / publish / close becomes `ServiceUnavailableError` **without the broker's text or the URL**; `close()` is safe twice; lazy single-flight reconnect (3 concurrent publishes = 1 connect); a failed attempt closes the connection it opened, and a connection that arrives after `close()` is closed instead of used; connect timeout option; no reconnect after our own `close()`; `error`/`close` events drop the handles and never log the error message; **spec 22:** `mandatory: true` + `messageId = operation_id`, one `return` listener per channel, a `basic.return` for this `messageId` -> 503 with the fixed unroutable message (warning carries ids, type, key and only the redacted URL), a return for another publish's id does not fail this one (also when that bystander is checked before the owner), the returned-id set is empty afterwards (also after a negative confirm), a return without `messageId` is reported; one routing key per command type |
| `brokerStartup.test.ts` | 6 | `connectOrStartDegraded` returns `degraded` and logs one redacted warning when connect fails; missing `RABBITMQ_QUEUE` throws before any connect; every routing key is resolved when the publisher is built (spec 22); a degraded publisher closes cleanly |
| `connectWithRetry.test.ts` | 7 | Connection-failure message formatting: never empty (postgres.js leaves it blank), `AggregateError` causes, de-duplication |
| `Database.test.ts` | 4 | Using the handle before `init()` fails by name; the constructor is private |
| `routingKeysContract.test.ts` | 6 | `ROUTING_SUFFIXES` equals `contracts/routing-keys.json`; the file names every command type; `config.routingKeyFor(type)` is `<prefix>.<suffix>` for all three, three distinct keys |
| `noRuleWrites.test.ts` | 11 | Spec 22 architecture guard: no `.insert/.update/.delete(rulesTable)` anywhere in `src/` (the seed's `insert(usersTable)` is the one allowed write and must be found - positive control); no `rulesTable` alias; no raw SQL write to `rules`; none of the removed write-method names; `RuleRepositoryPort` has no `saveMany` (`@ts-expect-error`) |
| `env.test.ts` | 41 | `ENV`-keyed database selection, identical or wrong-environment database names refused, broker settings, broker names refused for the wrong `ENV` (ruling 13), `CLOUDAMQP_URL_REDACTED` (malformed shapes included), missing-variable errors |

### 4. HTTP / E2E - 161 tests (real Express app, supertest, in-memory repository)

| File | Tests | What it covers |
|---|---|---|
| `api.test.ts` | 25 | Every write route's 202 (spec 22 replaced the six 200/201/404 tests of domains, ports, DELETE and PATCH with 202 equivalents), the domain / port format 400s, GET, health, error handling, CORS, rate limiting. The GET tests **seed through `SeedableRuleRepository`** - no route writes any more |
| `writeRoutes.test.ts` | 92 | Spec 22, per write route (5): 202 with only `status` + UUID `operation_id` and exactly one command (the positive control), 503 when the publisher fails, 400 without `X-User-Id`, and the header value (4, not 1) reaches `payload.user_id`; 37 malformed bodies -> 400 + nothing published (`ids: [0]`, `[2147483648]`, port `0` / `65536` / `"80"`, invalid domain / IP, `active: "true"`, ...); the 100-item bound per route (100 -> 202, 101 -> 400, 101 with duplicates -> 400, 101 copies -> 400); the five `*_too_many*.json` contract files read at test time -> 400 + nothing published, and each holds exactly `MAX_ITEMS_PER_COMMAND + 1` items |
| `writeRoutesRouting.test.ts` | 10 | The real publisher built by `createCommandPublisher(config)` over a mocked `amqplib`: each route publishes under `test.rule.create` / `.delete` / `.status` with `mandatory` + `messageId`; a `basic.return` -> 503 with the fixed message, per route |
| `brokerUnavailable.test.ts` | 1 | The real `RabbitMqCommandPublisher` over an `amqplib` whose `connect` always rejects, started via `connectOrStartDegraded`: `POST /ips` answers **503** `MESSAGE_BROKER_UNAVAILABLE`, body has no URL, `amqp`, host or password |
| `negativeConfirm.test.ts` | 1 | The real adapter whose `waitForConfirms` rejects (negative publisher confirm): `POST /ips` answers **503**, never 202, no `operation_id`, no URL, `amqp`, host, password or broker text; the positive control is that `channel.publish` was called once |
| `ipPublishing.test.ts` | 32 | The Add IP contract against a recording `FakeCommandPublisher`: **202** with a UUID `operation_id` (6); **400 and nothing published** for a malformed IP (8), an unsupported mode (5) and a malformed request shape (9); **503** when publishing fails, with no broker text in the body (4) |

The "nothing published" tests are only meaningful because the 202 test asserts the same recorder saw
exactly one command - without that positive control a recorder that was never wired in would pass
every negative test.

### 5. Python service - 669 tests

| Group | Tests | Needs |
|---|---|---|
| `test_settings.py` | 48 | nothing |
| `test_rabbitmq_handler.py` | 79 | nothing - fake message, no broker; spec 21 adds every command family end to end, routing-key mismatch, rollback on `Err`, the log fields and the 50-id cap |
| `test_ip_address.py` | 18 | nothing - includes the trailing-newline regression found by the Project 7 audit |
| `test_rabbitmq_messages.py` | 17 | nothing - strict contract, `extra="forbid"` |
| `test_rule_command_messages.py` | 21 | nothing - the three command messages: discrimination per branch, strict rejections, hostile inputs (5000-deep nesting, a 100 000-id list rejected by the bound, duplicate keys) |
| `test_command_contract.py` | 88 | nothing - every file in `contracts/commands/` (7 valid, 33 invalid; spec 39 moved the IPv4-looking domain to `invalid/`; spec 32 added `valid/create_ip_with_direction.json`, +3) through the Python contract, through `to_trusted_command` (valid -> its command class; `rejected_by: domain` -> `Err` with `expected_code`) and, since spec 21, through `handle_message` (valid -> `APPLIED`; invalid -> `REJECTED` with `expected_code`) |
| `test_handler_outcome_table.py` | 41 | nothing - every `contracts/commands/` file through the handler = its table row (spec 21 changed 13 rows: 6 valid files now `APPLIED`, 7 `rejected_by: domain` files now carry the value object's code; the spec 21 re-run added 3 rows for the over-the-bound files; the spec 22 amendment, 2026-12-02, added 2 more - ip / domain; spec 31 added 2 more - `ip_direction_up`, `port_with_direction`; spec 32 added 1 - `create_ip_with_direction`) |
| `test_command_bounds_and_log_pins.py` | 24 | nothing - the bound of 100 per command (101 rejected at the contract for every family and never reaching SQL, exactly 100 applied, counted as sent, the 65 535-id and 11 000-port probes), the `not_found_*` fields on a `RULES_NOT_FOUND` rejection, and pins for duplicate lookup by type, `values_received` and status-id de-duplication |
| `test_value_objects.py` | 57 | nothing - `IPv4Address` / `Domain` / `Port` / `RuleId` `parse` Ok and Err, `bool` rejected, `_js_trim` vs `str.strip`, bounded error text (a huge int included), the `Port` / `RuleId` constructor guards, ReDoS timing on 10 hostile inputs |
| `test_value_object_contract.py` | 93 | nothing - the Python half of the cross-language contract (`contracts/value-object-cases.json`) |
| `test_conversion.py` | 20 | nothing - `to_trusted_command`: every Ok class (with the `operation_id`, `user_id` and `mode` actually sent), every Err code, first error short-circuits, the defensive empty branch, driven through `to_trusted_command` for all five message kinds |
| `test_option_dependency.py` | 6 | nothing - the `option` API this phase uses, on Python 3.14, with `file:line` citations |
| `test_non_empty_list.py` / `test_commands.py` / `test_error_code.py` | 7 / 6 / 2 | nothing - `NonEmptyList`, the frozen trusted commands (all three classes), `ErrorCode` |
| `test_routing.py` | 13 | nothing - `routing_key_for` over every `CommandType`, `check_routing_key` 3x3 table |
| `test_routing_key_contract.py` | 2 | nothing - `ROUTING_SUFFIXES` equals `contracts/routing-keys.json` (spec 22; Node asserts the same file) |
| `test_add_ip_rules_use_case.py` | 5 | nothing - fake repository |
| `test_command_use_cases.py` | 23 | nothing - `ApplyDeleteRulesCommandUseCase` / `ApplySetRuleStatusCommandUseCase` (applied, duplicate with the rules repository not called, `RULES_NOT_FOUND`, partial, `[5, 5]`, ledger first), `AddRulesUseCase` for ip / domain / port, `find_duplicate` as an `Option`, `dispatch` to exactly one use case |
| `test_apply_create_rules_command_use_case.py` | 4 | nothing - fake ledger and fake repository: insert-first, duplicate not re-applied |
| `test_main_entrypoint.py` / `test_rabbitmq_consumer.py` | 10 / 13 | nothing - dead or silent socket, no broker; fake queue and probe for pause/resume |
| `test_boundary.py` | 3 | nothing |
| `test_rule_direction.py` | 28 | nothing - spec 31: the `direction` field on the IP create payload (default `any`, `src` / `dst` accepted, anything else and any non-IP payload rejected), conversion, the `CreateRulesCommand` invariant, the use case carrying it, an old producer's `create_ip.json` still applied as `any` |
| `test_postgres_rule_repository.py` | 7 | **real Postgres** |
| `test_command_handlers_integration.py` | 17 | **real Postgres**, no broker (spec 21): create domain / port (lower-cased, decimal text, no second row under a new operation_id); delete and status commit with their ledger row; ownership (a second user's rule untouched, no ledger row); mixed owned + missing; duplicate delete / status redelivery; atomicity (a failure after the real `DELETE` leaves neither it nor the ledger row); a semantic failure does not stop the next message; the repository's ownership SQL never commits; a status command activates an inactive rule; the same bytes twice for every family (spec 24); a replayed deactivate does not undo a later activate (spec 24 review) |
| `test_rabbitmq_handler_integration.py` | 4 | **real Postgres**, no broker: a valid message creates the expected row; the same message twice leaves one row and one ledger row; an FK failure leaves no ledger row; a batch with one pre-existing value inserts the rest |
| `test_consumer_semantic_failures.py` | 1 | nothing - spec 24, Task 5 bullet 4: `RULES_NOT_FOUND` -> `INVALID_MESSAGE` -> `INVALID_DOMAIN` -> a valid create through `RabbitMqConsumer._on_message`, each failure nacked without requeue with a structured log, the consumer still consuming |
| `test_rule_direction_integration.py` | 4 | **real Postgres**, no broker: spec 31 - `save_many` stores and `_to_domain` reads the direction; an insert without the column gives `any`; the same IP again with another direction changes nothing (ruling 6); an IP create with `"direction": "dst"` through `handle_message` stores `dst` |
| `test_reliability.py` | 8 | **real Postgres**, no broker: the Task 5 suite, see "Reliability (Project 8, Task 5)" below |

## Project 9 — Task 5 (spec 24): brief bullet -> test -> what it catches -> mutation

Measured 2026-12-03 (spec 24 re-run): Node 454 (jest), Python 575 unit + 36 integration = 611 (`pytest --collect-only`); repo total 1065.
Spec 24 added 12 tests (all additions, no assertion changed or removed): Node +5, Python unit +1, Python integration +6
(5 parametrized idempotency rows + 1 visible-replay test). Every mutation below was made in **production code**, run (red),
reverted, re-run on the **same selection** (green), `git diff --stat -- src` empty. "Count" = tests the row cites; each bullet's counts re-add.

| # | Brief bullet | Service | Test (file::name) | What it would catch | Count | Mutation that turns it red |
|---|---|---|---|---|---|---|
| 1 | Every write endpoint rejects malformed input before publication | Node | `writeRoutes.test.ts` "malformed bodies: 400 and nothing published" (**37** it.each rows = 5 ips + 8 domains + 7 ports + 9 delete + 8 status, plus 2 inclusive-range positive controls = 39); "at most MAX_ITEMS_PER_COMMAND items" (4 x 5 routes = 20); "the five `*_too_many*.json` contract files" (7); "answers 400 and publishes nothing without an X-User-Id header" (x5); positive control "answers 202 ... exactly one command" (x5); P7 `ipPublishing.test.ts` 400 groups (8 + 5 + 9 = 22) | a controller that publishes a body Zod would have refused, or publishes before validating | 39 + 20 + 7 + 5 + 5 + 22 = **98** | M1: `DomainController` skips the Zod parse and publishes `req.body` |
| 2 | Every successful publication returns 202 and `operation_id` | Node | `writeRoutes.test.ts` "answers 202 with only status and operation_id, and publishes exactly one command" (x5) and "answers each request with a fresh operation_id, equal to the one that request published" (x5); pre-existing: `ipPublishing.test.ts` "gives each accepted request its own operation_id" (1), `PublishWriteUseCases.test.ts` "each use case gives every command its own operation_id" (1) | a status other than 202, an extra body field, a non-UUID id, an id that differs from the published command's, or a constant / reused id (reviewer mutation R3: `publishNewCommand` returns a constant v4 UUID -> 7 failed, the 5 new + these 2) | 5 + 5 + 1 + 1 = **12** | M2: `HTTP_ACCEPTED` 202 -> 200 |
| 3 | Commands are routed to the expected Python use case | Python | `test_command_use_cases.py::test_dispatch_sends_each_command_to_its_own_use_case_and_only_that_one` (x3); `test_handler_outcome_table.py` (38: every `contracts/commands/` file end to end); `test_routing_key_contract.py` (2) | dispatch that sends a command to the wrong (or a second) use case; a routing-key suffix that drifts from the contract | 3 + 38 + 2 = **43** | M3a: `dispatch` swaps delete / status |
| 3 | (same) | Node | `writeRoutesRouting.test.ts` (10: each route -> its routing key, `command_type`, `messageId`); `routingKeysContract.test.ts` (6); `PublishWriteUseCases.test.ts` "commands deep-equal contracts/commands/valid/*.json" (8: each built command equals its `valid/` file - the Node half of the shared contract the Python outcome table reads) | a route published under the wrong key or `command_type`; a built command that drifts from the shared contract file | 10 + 6 + 8 = **24** | M3b: `ROUTING_SUFFIXES` delete / status swapped in `env.ts` |
| 4 | Expected semantic failures are structured and do not terminate the consumer | Python | **new** `test_consumer_semantic_failures.py` (1, through `RabbitMqConsumer._on_message`); `test_command_bounds_and_log_pins.py` (24: log fields, `not_found_*`) | a handler that raises on an expected failure, a consumer that pauses / stops after one, a log line without `code` / `operation_id` / `command_type` (reviewer mutations R2, R4) | 1 + 24 = **25** | M4: `handle_message` re-raises `ApplicationError` instead of nacking |
| 5 | Repeated delivery is idempotent for every command family | Python (real DB + unit) | **new** `test_command_handlers_integration.py::test_the_same_bytes_delivered_twice_apply_once_for_every_command_family` (5: create ip / domain / port, delete, status; `DUPLICATE` outcome + one ledger row); **new (review finding 1)** `::test_a_replayed_deactivate_does_not_undo_a_later_activate` (1: deactivate A -> activate B -> redeliver A's same bytes: the rule stays **active**, so only the ledger can stop the replay); `::test_a_redelivered_delete_or_status_is_a_duplicate_acked_without_error` (2); unit ledger-first pins `test_command_use_cases.py::test_delete_records_the_operation_before_it_touches_the_rules`, `::test_set_status_records_the_operation_before_it_touches_the_rules`, `::test_a_duplicate_delete_operation_is_a_no_op_and_never_reaches_the_rules_repository`, `::test_a_duplicate_set_status_operation_is_a_no_op_and_never_reaches_the_rules_repository` (4) | a replay that is applied again; a use case that applies the effect before / without recording the operation | 5 + 1 + 2 + 4 = **12** | M5: `record_if_new` dropped from the status use case; **R1** (effect first, then `record_if_new`): turns the visible-replay test and the two status unit pins red - the five parametrized rows alone survive it, because a second application there leaves the same state |
| 6 | Node no longer writes firewall configuration to PostgreSQL | Node | `noRuleWrites.test.ts` (11: no `rulesTable` insert/update/delete in `src/`, no alias, no raw SQL, the port has no write method) | any Node code path that writes `rules` | **11** | M6: an `update(rulesTable)` method added to `PostgresRuleRepository` |

Gaps found and closed: bullet 4 had no consumer-level test of the failure sequence; bullet 5 covered delete / status redelivery and
create-twice-with-new-ids, but not the same bytes redelivered for the three create families, and no test where re-applying would be
*visible* (review finding 1); bullet 2 had pre-existing fresh-id tests at the use-case and `POST /ips` level, but none per route at the
HTTP layer (the five new ones). Bullets 1, 3 (both services) and 6 were already covered.


## Reliability (Project 8, Task 5)

The brief's five Task 5 bullets, each mapped to the tests that prove it. The Python tests run
against the **real dev database** (no broker): messages go straight into `handle_message` with
`bootstrap()`'s real session factory and use-case factory; only the message object is fake, and it
only records `ack`/`nack`. Each one was mutated to prove it can fail (see the AI log).

| # | Brief bullet | Python (`tests/integration/test_reliability.py`) | Node |
|---|---|---|---|
| 1 | Acknowledged only after successful persistence | `test_bullet1_the_ack_happens_after_the_row_is_committed_and_visible_to_another_session` (a *separate* session sees the rule and the ledger row **inside** `ack`); `test_bullet1_a_persistence_failure_is_never_acked` (FK failure: `REJECTED`, no ack, both tables unchanged) | - |
| 2 | Same `operation_id` twice = one effect | `test_bullet2_the_same_operation_id_twice_creates_one_rule_and_one_ledger_row` (`APPLIED` then `DUPLICATE`, both acked); `test_bullet2b_a_command_redelivered_after_a_temporary_failure_is_applied_once_then_a_duplicate` (`REQUEUED_TEMPORARY` -> `APPLIED` -> `DUPLICATE`, one row) | - |
| 3 | Malformed input = no database effect | `test_bullet3_malformed_input_is_rejected_and_writes_nothing_to_either_table` x3 (`malformed-json`, `schema-invalid`, `invalid-ipv4`): `REJECTED`, `nack(requeue=False)`, `count(*)` of **both** tables unchanged | - |
| 4 | Publication failure = 503 from Node | - | `ipPublishing.test.ts` > "publishing failure: 503" (`FakeCommandPublisher` failing: 503 `MESSAGE_BROKER_UNAVAILABLE`, nothing leaked, never 202); `brokerUnavailable.test.ts` (real adapter, `connect` rejects: 503 through the full HTTP stack); `negativeConfirm.test.ts` (real adapter, `waitForConfirms` rejects: 503, never 202); unit: `RabbitMqCommandPublisher.test.ts` > "throws ServiceUnavailableError on a negative confirm ..." |
| 5 | Temporary DB failure does not lose the command | `test_bullet5_an_unreachable_database_requeues_the_command_and_the_same_bytes_apply_later` (engine at `127.0.0.1:1`: `REQUEUED_TEMPORARY`, `nack(requeue=True)`, no ack, no row; the **same bytes** through the real factory: `APPLIED`, exactly one row) | - |

Fixture IPs `203.0.113.51` - `.56`; every test asserts absence first and deletes only what it created.

## Test Principles

### Hexagonal Architecture Testing

1. **Domain Layer**: No dependencies, pure logic tests
   - Test value objects in isolation
   - No mocking required
   - Fast execution

2. **Application Layer**: Test use cases with real repository
   - Use in-memory repository (test double)
   - No HTTP concerns
   - Business logic verification

3. **Adapters Layer**: Full E2E tests
   - Real Express app (no server listening)
   - Supertest for HTTP assertions
   - Complete request/response cycle

### Test Structure

Each test follows **AAA pattern**:
- **Arrange**: Set up test data and dependencies
- **Act**: Execute the operation
- **Assert**: Verify the outcome

Example:
```typescript
it('rejects an invalid IP without publishing anything', async () => {
  // Arrange
  const publisher = new FakeCommandPublisher();
  const useCase = new PublishIpRulesUseCase(publisher);

  // Act
  const attempt = useCase.execute(['1.1.1.1', '999.1.1.1'], RuleMode.BLACKLIST, 1);

  // Assert
  await expect(attempt).rejects.toThrow(ValidationError);
  expect(publisher.calls).toHaveLength(0);
});
```

## What Tests Verify

### ✅ Validation
- IPv4 format (xxx.xxx.xxx.xxx)
- Domain format (no protocol/path/port)
- Port range (1-65535)
- Mode values (blacklist/whitelist)
- Required fields (non-empty arrays)

### ✅ Business Logic
- Unique ID generation
- Default active status
- Blacklist/whitelist separation
- Rule activation/deactivation
- Rule removal

### ✅ HTTP Layer
- Status codes (200, 202, 400, 503)
- Request payload validation
- Response format consistency
- Error message structure

### ✅ Error Handling
- Domain errors (ValidationError, ServiceUnavailableError)
- HTTP error responses
- Zod schema validation
- Error code consistency

## Adding New Tests

When adding new features, follow this order:

### 1. Domain Tests First
```typescript
// FireWall/__tests__/domain/value-objects/MyValueObject.test.ts
describe('MyValueObject', () => {
  it('should accept valid input', () => {
    const obj = new MyValueObject('valid');
    expect(obj.toString()).toBe('valid');
  });
  
  it('should reject invalid input', () => {
    expect(() => new MyValueObject('invalid')).toThrow(ValidationError);
  });
});
```

### 2. Use Case Tests
```typescript
// node-service/tests/unit/application/use-cases/MyUseCase.test.ts
describe('MyUseCase', () => {
  let publisher: FakeCommandPublisher;
  let useCase: MyUseCase;

  beforeEach(() => {
    publisher = new FakeCommandPublisher();
    useCase = new MyUseCase(publisher);
  });

  it('publishes exactly one command', async () => {
    const operationId = await useCase.execute(input);
    expect(publisher.calls).toHaveLength(1);
    expect(publisher.calls[0].operation_id).toBe(operationId);
  });
});
```

### 3. API E2E Tests
```typescript
// Add to FireWall/__tests__/adapters/in/http/api.test.ts
describe('POST /api/firewall/my-endpoint', () => {
  it('should handle request', async () => {
    const response = await request(app)
      .post('/api/firewall/my-endpoint')
      .send({ data: 'test' })
      .expect(202);

    expect(response.body.status).toBe('accepted');
  });
});
```

## Test Configuration

### jest.config.js
```javascript
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/FireWall'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  collectCoverageFrom: [
    'FireWall/src/**/*.ts',
    '!FireWall/src/index.ts',
  ],
};
```

### tsconfig.json
```json
{
  "compilerOptions": {
    "types": ["node", "jest"]
  },
  "include": ["FireWall/src/**/*", "FireWall/__tests__/**/*"]
}
```

## CI/CD Integration

The tests run in GitHub Actions on every pull request and every push to `main`, not on every commit: see "On GitHub" at the
top of this file.

## Coverage Goals

**100% statement coverage, enforced (spec 34).** `jest.config.js` carries
`coverageThreshold: { global: { statements: 100 } }`, so `npx jest --coverage` exits non-zero
below 100 (`Jest: Coverage for statements (99.71%) does not meet "global" threshold (100%)`).
There is no exclusion: `src/main/index.ts` (the composition root) is the one file left out of
`collectCoverageFrom`, as before, and `grep -rn "istanbul ignore\|c8 ignore\|v8 ignore" node-service/src`
finds nothing. Branch coverage is not a target (measured 94.93% at spec 34).

## Summary

✅ **66 comprehensive tests** covering:
- Domain validation (value objects)
- Business logic (use cases)
- API endpoints (E2E)
- Error handling
- HTTP status codes

All tests follow hexagonal architecture principles and can run independently without a database or server.
