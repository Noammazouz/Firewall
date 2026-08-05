# Firewall Project Development Rules

## AI Conversation Log

**IMPORTANT:** After every significant development session, update `AI convestion.txt` with:
- User questions and requests
- Major changes implemented
- Key decisions made
- Problems solved

This maintains project history and helps team members understand the evolution of the codebase.

## Architecture Standards

### Hexagonal Architecture Principles
- **Domain layer** must NEVER import from application or adapters
- **Application layer** may only import from domain
- **Adapters layer** may import from application and domain
- Keep business logic in the domain and use cases, not in controllers

### Layer Responsibilities
- **Domain**: Entities, value objects, enums, domain errors (no framework dependencies)
- **Application**: Use cases (business logic), ports (interfaces)
- **Adapters**: Controllers (HTTP), repositories (data), middleware

## Coding Standards

### TypeScript
- Use `async/await`, never callbacks
- Always provide explicit return types for functions
- Use strict TypeScript settings
- Leverage enums for fixed sets of values

### Naming Conventions
- **Use cases**: `<Verb><Noun>UseCase` (e.g., `AddIpRulesUseCase`)
- **Controllers**: `<Noun>Controller` (e.g., `IpController`)
- **Ports**: `<Noun>Port` (e.g., `RuleRepositoryPort`, `AddRulesPort`)
- **Errors**: `<Type>Error` (e.g., `ValidationError`, `NotFoundError`)
- **Value Objects**: Descriptive nouns (e.g., `IPv4Address`, `Domain`, `Port`)

### Validation
- Validate at boundaries (controller layer with Zod)
- Domain validation in value objects (throw domain errors)
- Never expose internal implementation details in error messages

### Error Handling
- Use domain-specific errors (`ValidationError`, `NotFoundError`)
- Centralized error handler middleware
- Return standardized JSON error format:
  ```json
  {
    "status": "error",
    "code": "ERROR_CODE",
    "message": "Human-readable message"
  }
  ```

### Testing Strategy (Future)
- Unit tests for domain layer (pure logic, no dependencies)
- Integration tests for use cases (with test doubles)
- E2E tests for API endpoints

## Git Workflow

### Branch Strategy
- `main`: Production-ready code
- `feature/*`: New features (e.g., `feature/add-logging`)
- `fix/*`: Bug fixes (e.g., `fix/port-validation`)
- Never commit directly to `main`

### Commit Messages
Follow [Conventional Commits](https://www.conventionalcommits.org/):
- `feat:` New feature
- `fix:` Bug fix
- `refactor:` Code refactoring
- `docs:` Documentation only
- `test:` Adding tests
- `chore:` Tooling/config changes

Examples:
```
feat: add IP blacklist endpoint
fix: validate port range correctly
refactor: extract validation to value objects
docs: update API documentation
```

### Pull Request Checklist
- [ ] Follows hexagonal architecture
- [ ] All inputs are validated
- [ ] Error handling implemented
- [ ] No console.log (use proper logging)
- [ ] TypeScript compiles without errors
- [ ] Manually tested with curl/Postman
- [ ] README updated if needed

## Code Review Standards
- Check layer boundaries are not violated
- Verify validation is at correct layer
- Ensure errors are properly typed
- Confirm consistent naming conventions
- Look for potential security issues

## Don'ts
- ❌ Don't import Express types into domain/application layers
- ❌ Don't catch errors and silently ignore them
- ❌ Don't use `any` type
- ❌ Don't hardcode values (use constants/enums)
- ❌ Don't mix business logic with HTTP handling
- ❌ Don't return internal errors to clients

## Dependencies
- Keep dependencies minimal
- Only add well-maintained packages
- Document why each dependency is needed
- Prefer standard library when possible
