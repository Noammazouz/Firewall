# Testing Guide

## Test Coverage

**940 tests across two services.** They are separate toolchains with different rules about
what they need to run — the split matters more than the total.

| Service | Tests | Runner | Needs a database? |
|---|---|---|---|
| `node-service/` | **338** across 21 suites | Jest | ❌ no — everything runs against `InMemoryRuleRepository` and `FakeCommandPublisher`; no broker either |
| `python-rule-service/` | **572** unit | pytest | ❌ no — nor a broker, nor any environment variable |
| `python-rule-service/` | **30** integration | pytest | ✅ **yes** — real Postgres, by design (still no broker) |

### Run everything at once

```bash
./scripts/test-all.sh      # Git Bash / Linux / CI
```
```powershell
.\scripts\test-all.ps1     # Windows PowerShell 5.1
```

Either one runs both suites, starts the dev database if it is down, waits for `pg_isready`
rather than sleeping a guessed interval, and exits non-zero if either suite fails. They live
at the repo root rather than in `package.json` so that running Python tests does not require
npm.

## Node service — 338 tests, 21 suites

### Test Structure

```
node-service/tests/
├── fixtures/                        # Shared test helpers
│   ├── env.ts                       # withEnv(): loads env.ts under a chosen environment
│   └── FakeCommandPublisher.ts      # Recording CommandPublisherPort double; can be told to fail
│
├── unit/
│   ├── domain/value-objects/        # Domain layer - pure validation logic
│   │   ├── IPv4Address.test.ts
│   │   ├── Domain.test.ts
│   │   ├── Domain.ReDoS.test.ts     # Catastrophic-backtracking guard
│   │   ├── ../valueObjectContract.test.ts # Shared IPv4/Domain/Port cases (contracts/value-object-cases.json)
│   │   └── Port.test.ts
│   ├── application/use-cases/       # Business logic, against in-memory doubles
│   │   ├── PublishIpRulesUseCase.test.ts  # Validates every IP before publishing
│   │   ├── AddDomainRulesUseCase.test.ts
│   │   ├── AddPortRulesUseCase.test.ts
│   │   ├── GetRulesUseCase.test.ts
│   │   ├── RemoveRulesUseCase.test.ts
│   │   ├── UpdateRuleStatusUseCase.test.ts
│   │   └── CheckHealthUseCase.test.ts
│   ├── main/
│   │   ├── env.test.ts              # ENV-keyed database selection, broker names per ENV, credential handling
│   │   └── brokerStartup.test.ts    # Degraded start when the broker is down; missing settings still fail fast
│   └── adapters/
│       ├── database/
│       │   ├── Database.test.ts         # Singleton guard on the connection handle
│       │   └── connectWithRetry.test.ts # Connection-failure messages are never empty
│       └── out/messaging/
│           └── RabbitMqCommandPublisher.test.ts  # amqplib replaced by jest.mock - no connection
│
└── integration/adapters/in/http/
    ├── api.test.ts                  # Full request/response cycle via supertest
    ├── ipPublishing.test.ts         # POST /ips publishing contract: 202 / 400 / 503, recorded commands
    ├── brokerUnavailable.test.ts    # Real adapter, amqplib always rejecting: degraded start still answers 503
    └── negativeConfirm.test.ts      # Real adapter, publisher confirm rejected: 503, never 202
```

### What is NOT covered

`PostgresRuleRepository` has **no tests**. Every suite, integration included, runs against
`InMemoryRuleRepository`, so the Postgres-specific behaviour is unverified: the
unique-violation → `ConflictError` and foreign-key-violation → `NotFoundError`
translations, and `toDomain`'s port-value string-to-number conversion. Worth knowing
before treating a green run as proof that a change to that class is safe.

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

---

## Python service — 602 tests

```
python-rule-service/tests/
├── fixtures/
│   ├── fake_rule_repository.py          # In-memory stand-in for RuleRepositoryPort
│   ├── fake_processed_operation_repository.py # Records record_if_new calls; False for a seen id
│   └── fake_session.py                  # Session stand-in recording commit/rollback
├── unit/                                # 572 tests - no database, no broker
│   ├── test_settings.py                 # Config validation, dev/prod split (database and broker), redaction
│   ├── test_ip_address.py               # IPv4 value object
│   ├── test_add_ip_rules_use_case.py    # Use case against the fake repository
│   ├── test_apply_create_rules_command_use_case.py # Insert-first idempotency, duplicate not re-applied
│   ├── test_command_use_cases.py        # Delete / set-status use cases (applied, duplicate, RULES_NOT_FOUND, partial, [5, 5], ledger first), AddRulesUseCase for all three types, dispatch
│   ├── test_command_bounds_and_log_pins.py # The 100-item bound per command, RULES_NOT_FOUND log fields, duplicate / type / values_received / status-dedupe pins
│   ├── test_boundary.py                 # Raw strings -> trusted domain objects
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
│   ├── test_handler_outcome_table.py    # Every contracts/commands file through the handler = its outcome row (13 rows changed in spec 21, 19 still the pre-spec-19 outcome); no payload.values string in the logs
│   ├── test_rabbitmq_handler.py         # Validate -> persist -> ack/nack, outcome classification, logs carry operation_id + redelivered
│   └── test_rabbitmq_consumer.py        # Connect/shutdown against a dead or silent socket; pause/probe/resume with a fake queue
└── integration/                         # 30 tests - REAL Postgres required, no broker
    ├── conftest.py
    ├── test_postgres_rule_repository.py # The adapter, incl. error translation
    ├── test_command_handlers_integration.py # All three command families against real SQL: ownership, atomicity, duplicate operation_id
    ├── test_rabbitmq_handler_integration.py # A valid message through handle_message -> a real row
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
./venv/Scripts/python.exe -m pytest -v          # all 602; needs the database
./venv/Scripts/python.exe -m pytest tests/unit  # 572; needs no database or broker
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

Counts below were **measured with `jest --json` and `pytest --collect-only` on 2026-10-14**, not
copied from an older version of this file. Re-measure rather than edit by hand when they change.
(Spec 20, 2026-11-23: the Domain-layer and Python tables were re-measured with `jest` and
`pytest --collect-only`; the other Node sections are unchanged. Sums re-added: Node 116 + 59 + 84 + 59 = 318;
Python unit rows = 432, plus 19 integration = 451. Spec 20 re-run for the independent review, 2026-11-23:
Node 136 + 59 + 84 + 59 = 338; Python unit rows = 459, plus 19 integration = 478.
Spec 21, 2026-12-01: Python unit rows = 533, plus 29 integration = 562; with Node 338 the repo total is 900. Spec 21 re-run for the review findings, 2026-12-01: Python unit rows = 566, plus 30 integration = 596; with Node 338 the repo total is 934. Spec 22 amendment, 2026-12-02: two contract files added (`values_too_many_ip/domain.json`) -> +4 in `test_command_contract.py`, +2 in `test_handler_outcome_table.py`: Python unit rows = 572, plus 30 integration = 602; with Node 338 the repo total is 940.)

### 1. Domain layer - 136 tests (pure logic, no mocks)

| File | Tests | What it covers |
|---|---|---|
| `IPv4Address.test.ts` | 20 | Valid addresses, every octet bound, leading-zero rejection (octal injection), equality, `isValid` |
| `Domain.test.ts` | 21 | Valid domains, case handling, protocol / path / port rejection, hyphen rules |
| `Domain.ReDoS.test.ts` | 2 | The domain regex does not backtrack catastrophically on hostile input |
| `Port.test.ts` | 11 | 1-65535, 0 / negative / > 65535 / non-integer rejection |
| `valueObjectContract.test.ts` | 82 | **Cross-language contract (Project 9, spec 20):** `IPv4Address` / `Domain` / `Port` against every case in `contracts/value-object-cases.json` (20 + 45 + 16, plus one "at least 15 per type" check) - the same file `test_value_object_contract.py` asserts for Python |

### 2. Application layer - 59 tests (use cases against test doubles, no HTTP)

| File | Tests | What it covers |
|---|---|---|
| `PublishIpRulesUseCase.test.ts` | 5 | UUID `operation_id`; the exact message contract (`user_id` inside `payload`); **an invalid IP - even a malformed third element - publishes nothing**; a publisher failure propagates |
| `AddDomainRulesUseCase.test.ts` | 17 | Valid and invalid domains; persistence; unique ids; duplicates (case-insensitive, within one request, same value in the other mode) |
| `AddPortRulesUseCase.test.ts` | 16 | Port bounds (1, 65535, 0, negative, far above range); persistence; unique ids; duplicates |
| `GetRulesUseCase.test.ts` | 8 | Empty structure; organised by mode; filtering by type; inactive rules included |
| `UpdateRuleStatusUseCase.test.ts` | 7 | Activate / deactivate; several at once; non-existent ids; other properties untouched |
| `RemoveRulesUseCase.test.ts` | 4 | Remove one / many / missing ids |
| `CheckHealthUseCase.test.ts` | 2 | Health check |

There is no `AddIpRulesUseCase` test in Node any more: Add IP no longer writes to the database
from Node, so that use case was deleted with its tests (Python's `AddIpRulesUseCase` has its own).

### 3. Adapters and configuration - 84 tests

| File | Tests | What it covers |
|---|---|---|
| `RabbitMqCommandPublisher.test.ts` | 27 | `amqplib` replaced by `jest.mock` (mock connection and channel are `EventEmitter`s) - **no broker connection**. One connection and channel reused across publishes; persistent, confirmed publishes; a failed connect / publish / close becomes `ServiceUnavailableError` **without the broker's text or the URL**; `close()` is safe twice; lazy single-flight reconnect (3 concurrent publishes = 1 connect); a failed attempt closes the connection it opened, and a connection that arrives after `close()` is closed instead of used; connect timeout option; no reconnect after our own `close()`; `error`/`close` events drop the handles and never log the error message |
| `brokerStartup.test.ts` | 5 | `connectOrStartDegraded` returns `degraded` and logs one redacted warning when connect fails; missing `RABBITMQ_QUEUE` throws before any connect; a degraded publisher closes cleanly |
| `connectWithRetry.test.ts` | 7 | Connection-failure message formatting: never empty (postgres.js leaves it blank), `AggregateError` causes, de-duplication |
| `Database.test.ts` | 4 | Using the handle before `init()` fails by name; the constructor is private |
| `env.test.ts` | 41 | `ENV`-keyed database selection, identical or wrong-environment database names refused, broker settings, broker names refused for the wrong `ENV` (ruling 13), `CLOUDAMQP_URL_REDACTED` (malformed shapes included), missing-variable errors |

### 4. HTTP / E2E - 59 tests (real Express app, supertest, in-memory repository)

| File | Tests | What it covers |
|---|---|---|
| `api.test.ts` | 25 | Domains, ports, GET / DELETE / PATCH, health, error handling, CORS, rate limiting; and `POST /ips` shape (5). The GET / DELETE / PATCH tests **seed through the repository**, not through `POST /ips`, because that endpoint no longer persists |
| `brokerUnavailable.test.ts` | 1 | The real `RabbitMqCommandPublisher` over an `amqplib` whose `connect` always rejects, started via `connectOrStartDegraded`: `POST /ips` answers **503** `MESSAGE_BROKER_UNAVAILABLE`, body has no URL, `amqp`, host or password |
| `negativeConfirm.test.ts` | 1 | The real adapter whose `waitForConfirms` rejects (negative publisher confirm): `POST /ips` answers **503**, never 202, no `operation_id`, no URL, `amqp`, host, password or broker text; the positive control is that `channel.publish` was called once |
| `ipPublishing.test.ts` | 32 | The Add IP contract against a recording `FakeCommandPublisher`: **202** with a UUID `operation_id` (6); **400 and nothing published** for a malformed IP (8), an unsupported mode (5) and a malformed request shape (9); **503** when publishing fails, with no broker text in the body (4) |

The "nothing published" tests are only meaningful because the 202 test asserts the same recorder saw
exactly one command - without that positive control a recorder that was never wired in would pass
every negative test.

### 5. Python service - 602 tests

| Group | Tests | Needs |
|---|---|---|
| `test_settings.py` | 48 | nothing |
| `test_rabbitmq_handler.py` | 73 | nothing - fake message, no broker; spec 21 adds every command family end to end, routing-key mismatch, rollback on `Err`, the log fields and the 50-id cap |
| `test_ip_address.py` | 18 | nothing - includes the trailing-newline regression found by the Project 7 audit |
| `test_rabbitmq_messages.py` | 17 | nothing - strict contract, `extra="forbid"` |
| `test_rule_command_messages.py` | 21 | nothing - the three command messages: discrimination per branch, strict rejections, hostile inputs (5000-deep nesting, a 100 000-id list rejected by the bound, duplicate keys) |
| `test_command_contract.py` | 82 | nothing - every file in `contracts/commands/` (7 valid, 30 invalid) through the Python contract, through `to_trusted_command` (valid -> its command class; `rejected_by: domain` -> `Err` with `expected_code`) and, since spec 21, through `handle_message` (valid -> `APPLIED`; invalid -> `REJECTED` with `expected_code`) |
| `test_handler_outcome_table.py` | 38 | nothing - every `contracts/commands/` file through the handler = its table row (spec 21 changed 13 rows: 6 valid files now `APPLIED`, 7 `rejected_by: domain` files now carry the value object's code; the spec 21 re-run added 3 rows for the over-the-bound files; the spec 22 amendment, 2026-12-02, added 2 more - ip / domain) |
| `test_command_bounds_and_log_pins.py` | 24 | nothing - the bound of 100 per command (101 rejected at the contract for every family and never reaching SQL, exactly 100 applied, counted as sent, the 65 535-id and 11 000-port probes), the `not_found_*` fields on a `RULES_NOT_FOUND` rejection, and pins for duplicate lookup by type, `values_received` and status-id de-duplication |
| `test_value_objects.py` | 57 | nothing - `IPv4Address` / `Domain` / `Port` / `RuleId` `parse` Ok and Err, `bool` rejected, `_js_trim` vs `str.strip`, bounded error text (a huge int included), the `Port` / `RuleId` constructor guards, ReDoS timing on 10 hostile inputs |
| `test_value_object_contract.py` | 82 | nothing - the Python half of the cross-language contract (`contracts/value-object-cases.json`) |
| `test_conversion.py` | 20 | nothing - `to_trusted_command`: every Ok class (with the `operation_id`, `user_id` and `mode` actually sent), every Err code, first error short-circuits, the defensive empty branch, driven through `to_trusted_command` for all five message kinds |
| `test_option_dependency.py` | 6 | nothing - the `option` API this phase uses, on Python 3.14, with `file:line` citations |
| `test_non_empty_list.py` / `test_commands.py` / `test_error_code.py` | 7 / 6 / 2 | nothing - `NonEmptyList`, the frozen trusted commands (all three classes), `ErrorCode` |
| `test_routing.py` | 13 | nothing - `routing_key_for` over every `CommandType`, `check_routing_key` 3x3 table |
| `test_add_ip_rules_use_case.py` | 5 | nothing - fake repository |
| `test_command_use_cases.py` | 23 | nothing - `ApplyDeleteRulesCommandUseCase` / `ApplySetRuleStatusCommandUseCase` (applied, duplicate with the rules repository not called, `RULES_NOT_FOUND`, partial, `[5, 5]`, ledger first), `AddRulesUseCase` for ip / domain / port, `find_duplicate` as an `Option`, `dispatch` to exactly one use case |
| `test_apply_create_rules_command_use_case.py` | 4 | nothing - fake ledger and fake repository: insert-first, duplicate not re-applied |
| `test_main_entrypoint.py` / `test_rabbitmq_consumer.py` | 10 / 13 | nothing - dead or silent socket, no broker; fake queue and probe for pause/resume |
| `test_boundary.py` | 3 | nothing |
| `test_postgres_rule_repository.py` | 7 | **real Postgres** |
| `test_command_handlers_integration.py` | 11 | **real Postgres**, no broker (spec 21): create domain / port (lower-cased, decimal text, no second row under a new operation_id); delete and status commit with their ledger row; ownership (a second user's rule untouched, no ledger row); mixed owned + missing; duplicate delete / status redelivery; atomicity (a failure after the real `DELETE` leaves neither it nor the ledger row); a semantic failure does not stop the next message; the repository's ownership SQL never commits; a status command activates an inactive rule |
| `test_rabbitmq_handler_integration.py` | 4 | **real Postgres**, no broker: a valid message creates the expected row; the same message twice leaves one row and one ledger row; an FK failure leaves no ledger row; a batch with one pre-existing value inserts the rest |
| `test_reliability.py` | 8 | **real Postgres**, no broker: the Task 5 suite, see "Reliability (Project 8, Task 5)" below |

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
- Status codes (200, 201, 202, 400, 404, 503)
- Request payload validation
- Response format consistency
- Error message structure

### ✅ Error Handling
- Domain errors (ValidationError, NotFoundError)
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
// FireWall/__tests__/application/use-cases/MyUseCase.test.ts
describe('MyUseCase', () => {
  let repository: InMemoryRuleRepository;
  let useCase: MyUseCase;

  beforeEach(() => {
    repository = new InMemoryRuleRepository();
    useCase = new MyUseCase(repository);
  });

  it('should execute successfully', async () => {
    const result = await useCase.execute(input);
    expect(result).toBeDefined();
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
      .expect(201);

    expect(response.body.status).toBe('success');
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

Tests should run:
- ✅ On every commit
- ✅ Before merging PRs
- ✅ In GitHub Actions pipeline

Example GitHub Action:
```yaml
name: Tests
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
      - run: npm install
      - run: npm test
      - run: npm run test:coverage
```

## Coverage Goals

Target coverage (not enforced yet):
- **Domain layer**: 100% (pure logic, easy to test)
- **Application layer**: 95%+ (core business logic)
- **Adapters layer**: 80%+ (includes infrastructure)

## Summary

✅ **66 comprehensive tests** covering:
- Domain validation (value objects)
- Business logic (use cases)
- API endpoints (E2E)
- Error handling
- HTTP status codes

All tests follow hexagonal architecture principles and can run independently without a database or server.
