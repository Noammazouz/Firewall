# Testing Guide

## Test Coverage

✅ **159 tests** across 14 suites, covering all layers of the hexagonal architecture

### Test Structure

```
node-service/tests/
├── fixtures/                        # Shared test helpers
│   └── env.ts                       # withEnv(): loads env.ts under a chosen environment
│
├── unit/
│   ├── domain/value-objects/        # Domain layer - pure validation logic
│   │   ├── IPv4Address.test.ts
│   │   ├── Domain.test.ts
│   │   ├── Domain.ReDoS.test.ts     # Catastrophic-backtracking guard
│   │   └── Port.test.ts
│   ├── application/use-cases/       # Business logic, against InMemoryRuleRepository
│   │   ├── AddIpRulesUseCase.test.ts
│   │   ├── AddDomainRulesUseCase.test.ts
│   │   ├── AddPortRulesUseCase.test.ts
│   │   ├── GetRulesUseCase.test.ts
│   │   ├── RemoveRulesUseCase.test.ts
│   │   ├── UpdateRuleStatusUseCase.test.ts
│   │   └── CheckHealthUseCase.test.ts
│   ├── main/
│   │   └── env.test.ts              # ENV-keyed database selection, credential handling
│   └── adapters/database/
│       └── Database.test.ts         # Singleton guard on the connection handle
│
└── integration/adapters/in/http/
    └── api.test.ts                  # Full request/response cycle via supertest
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
