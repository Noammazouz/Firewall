# Testing Guide

## Test Coverage

**332 tests across two services.** They are separate toolchains with different rules about
what they need to run — the split matters more than the total.

| Service | Tests | Runner | Needs a database? |
|---|---|---|---|
| `node-service/` | **218** across 17 suites | Jest | ❌ no — everything runs against `InMemoryRuleRepository` and `FakeCommandPublisher`; no broker either |
| `python-rule-service/` | **107** unit | pytest | ❌ no — nor a broker, nor any environment variable |
| `python-rule-service/` | **7** integration | pytest | ✅ **yes** — real Postgres, by design (still no broker) |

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

## Node service — 218 tests, 17 suites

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
│   │   └── env.test.ts              # ENV-keyed database selection, credential handling
│   └── adapters/
│       ├── database/
│       │   ├── Database.test.ts         # Singleton guard on the connection handle
│       │   └── connectWithRetry.test.ts # Connection-failure messages are never empty
│       └── out/messaging/
│           └── RabbitMqCommandPublisher.test.ts  # amqplib replaced by jest.mock - no connection
│
└── integration/adapters/in/http/
    ├── api.test.ts                  # Full request/response cycle via supertest
    └── ipPublishing.test.ts         # POST /ips publishing contract: 202 / 400 / 503, recorded commands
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

## Python service — 114 tests

```
python-rule-service/tests/
├── fixtures/
│   └── fake_rule_repository.py          # In-memory stand-in for RuleRepositoryPort
├── unit/                                # 107 tests - no database, no broker
│   ├── test_settings.py                 # Config validation, dev/prod split, redaction
│   ├── test_ip_address.py               # IPv4 value object
│   ├── test_add_ip_rules_use_case.py    # Use case against the fake repository
│   ├── test_boundary.py                 # Raw strings -> trusted domain objects
│   ├── test_main_entrypoint.py          # Container entry point's readiness wait
│   ├── test_rabbitmq_messages.py        # Message contract: strict, extra="forbid"
│   ├── test_rabbitmq_handler.py         # Validate -> persist -> ack/nack, logs carry operation_id
│   └── test_rabbitmq_consumer.py        # Connect/shutdown against a dead or silent socket
└── integration/                         # 7 tests - REAL Postgres required, no broker
    ├── conftest.py
    ├── test_postgres_rule_repository.py # The adapter, incl. error translation
    └── test_rabbitmq_handler_integration.py # A valid message through handle_message -> a real row
```

### Running them

**Sourcing the env files is not optional** for anything touching `main.settings` — it reads
`os.environ`, and `model_config` points at a literal `.env` that does not exist here. Skip it
and you get a configuration validation halt, whose message looks nothing like the database
problem you would assume:

```bash
cd python-rule-service
set -a; source ../.env.dev; source .env.dev; set +a
./venv/Scripts/python.exe -m pytest -v          # all 114; needs the database
./venv/Scripts/python.exe -m pytest tests/unit  # 107; needs no database or broker
```

In a container, against the containerised database:

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm python-test
```

### ⚠️ With the database down, the full suite hangs

It does not fail — it hangs, with no output. There is no connect timeout on the SQLAlchemy
engine, so the integration tests sit waiting. Observed at 10+ minutes before being killed.
Run `pytest tests/unit` when the database is down; that path is verified to pass in 0.3s with
the container removed entirely.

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

### 1. Domain Layer Tests (Pure Logic)

**IPv4Address Tests (10 tests)**
- ✅ Valid IPv4 addresses (0.0.0.0, 127.0.0.1, 192.168.1.1, 255.255.255.255)
- ✅ Invalid IPs (> 255, negative, wrong format)
- ✅ Equality comparison
- ✅ Static validation method

**Domain Tests (10 tests)**
- ✅ Valid domains (example.com, sub.example.com)
- ✅ Case insensitivity
- ✅ Invalid domains (protocol, path, port)
- ✅ Hyphens validation

**Port Tests (8 tests)**
- ✅ Valid ports (1-65535)
- ✅ Invalid ports (0, > 65535, negative, non-integer)
- ✅ Common ports (80, 443, 22, 3000)

### 2. Application Layer Tests (Business Logic)

**AddIpRulesUseCase Tests (7 tests)**
- ✅ Add IPs to blacklist/whitelist
- ✅ Unique ID generation
- ✅ Active status default
- ✅ Invalid IP rejection
- ✅ Repository storage

**RemoveRulesUseCase Tests (6 tests)**
- ✅ Remove single rule
- ✅ Remove multiple rules
- ✅ Non-existent IDs handling
- ✅ Mixed valid/invalid IDs

### 3. E2E API Tests (Complete Workflows)

**POST /api/firewall/ips (4 tests)**
- ✅ Add IPs to blacklist
- ✅ Reject invalid IP
- ✅ Reject invalid mode
- ✅ Reject empty array

**POST /api/firewall/domains (2 tests)**
- ✅ Add domains to blacklist
- ✅ Reject domain with protocol

**POST /api/firewall/ports (3 tests)**
- ✅ Add ports to blacklist
- ✅ Reject port out of range
- ✅ Reject port 0

**GET /api/firewall/rules (2 tests)**
- ✅ Return all rules
- ✅ Filter by type

**DELETE /api/firewall/rules (1 test)**
- ✅ Delete rules by ID

**PATCH /api/firewall/rules/status (1 test)**
- ✅ Update rule status

**GET /health (1 test)**
- ✅ Health check endpoint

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
it('should add IPs to blacklist', async () => {
  // Arrange
  const values = ['1.1.1.1', '8.8.8.8'];
  
  // Act
  const result = await useCase.execute(values, RuleMode.BLACKLIST);
  
  // Assert
  expect(result).toHaveLength(2);
  expect(result[0].value).toBe('1.1.1.1');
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
- Status codes (200, 201, 400, 404)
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
