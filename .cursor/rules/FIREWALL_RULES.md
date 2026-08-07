# Firewall Project Development Rules

> **Never mark work complete without updating `docs/AI convestion.txt` unless the change is typo-only.**

## Documentation Is Part of Done (MANDATORY)

A change is NOT complete until documentation is updated in the same session.
**Do not wait for the user to ask.**

### Before saying "done" / committing / moving on, the agent MUST:

1. **Chat explanation** (major changes): What / Why / Best practice
2. **AI conversation log**: Append an entry to `docs/AI convestion.txt`
3. **Commit docs with the code** when possible (or immediately after in the same turn)

### Applies to (not only big PDF tasks):
- New features / refactors
- Bug fixes that change behavior or tooling
- New scripts (e.g. smoke tests)
- Config / structure / docs layout changes
- Anything the user will need to understand later

### Exception (skip only if ALL are true):
- Typo-only or pure formatting
- No behavior / workflow / file structure change
- User explicitly said "no docs"

### Self-check before finishing:
| Item | Done? |
|------|-------|
| Explained What / Why / Best practice (if major) | ☐ |
| Updated `docs/AI convestion.txt` | ☐ |
| CHANGELOG updated (if release-worthy) | ☐ |
| Docs committed with related code | ☐ |

If any required box is unchecked → do that first, then finish.

## PDF Requirements Clarification (MANDATORY)

**CRITICAL RULE:** When there is ambiguity or multiple interpretations about what a PDF requirement means, the agent MUST:

1. **STOP** before making any structural changes
2. **ASK THE USER** for clarification about the intended interpretation
3. **EXPLAIN** the different possible interpretations you see
4. **WAIT** for user confirmation before proceeding

### Examples of When to Ask:
- ❓ "Should we restructure the entire project or just adjust specific folders?"
- ❓ "Does 'significant deviation' mean architectural or structural differences?"
- ❓ "Is this requirement mandatory or optional based on the task wording?"
- ❓ "Should we interpret this spec literally or as a guideline?"

### Process:
```markdown
**Ambiguity Detected:**
- Requirement says: "If there are any deviations that are significant..."
- Interpretation A: [Explain first interpretation]
- Interpretation B: [Explain second interpretation]
- Question: Which interpretation should I follow?

[Wait for user response before proceeding]
```

**Why This Matters:** Project requirements can be interpreted differently. Getting user input ensures we're solving the right problem and not over-engineering or making unnecessary changes.

## AI Conversation Log

**IMPORTANT:** After every significant development session, update `docs/AI convestion.txt` with:
- User questions and requests
- Major changes implemented
- Key decisions made
- Problems solved

This maintains project history and helps team members understand the evolution of the codebase.

## Major Change Explanations (Required)

After every major change (new feature, endpoint, architecture decision, dependency, or refactor), the agent MUST explain in the chat:

1. **What we did** — Concrete files/behavior changed (be specific about which files, classes, functions)
2. **Why we did it** — Requirement from spec, bug fix, design improvement, or best practice
3. **Is it best practice?** — Yes/No/Partial, with a short reason and any known gaps or trade-offs

Also append a summary entry to `docs/AI convestion.txt` for that session.

### Examples of Major Changes
- Adding a new API endpoint
- Changing architecture or folder structure
- Adding a new dependency
- Refactoring core logic
- Modifying validation rules
- Changing error handling approach

### What to Include in Explanation
```markdown
**What:** Created AddIpRulesUseCase, IpController, and POST /api/firewall/ips endpoint
**Why:** Task 3 requirement for IP blacklist/whitelist management
**Best Practice:** Yes - follows hexagonal architecture, domain validation in value objects, 
                    Zod validation at HTTP boundary. Known gap: no duplicate detection yet.
```

## Criteria Self-Check (Required)

Before claiming a task/feature is done, the agent MUST self-check against the relevant criteria (e.g., Task 3 from project PDF, user requirements) and report:

| Criteria | Status | Notes |
|----------|--------|-------|
| Example: In-memory storage | ✅ Met | InMemoryRuleRepository uses Map |
| Example: Unique IDs | ✅ Met | Auto-increment in getNextId() |
| Example: 404 for missing IDs | ⚠️ Partial | Returns 200 with empty array instead |

**Rules:**
- ✅ Met = Fully implemented and tested
- ⚠️ Partial = Working but has known gaps or limitations
- ❌ Missing = Not implemented yet

**Process:**
1. Do not say "done" or "complete" unless every required criterion is ✅ Met or explicitly marked ⚠️ Partial with a follow-up plan
2. Always verify against the spec/PDF, actual code, and tests (not memory alone)
3. If anything is ❌ Missing or ⚠️ Partial, list the next fix before moving to another task
4. Run tests to verify claims: `npm test`
5. Check actual behavior, not just implementation (test manually if needed)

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

## Security Audit (MANDATORY)

Before marking any feature complete, releasing, or merging to main, the agent MUST perform a security audit:

### Security Checklist

| Category | What to Check | Status |
|----------|--------------|--------|
| **Input Validation** | All user inputs validated (Zod + value objects) | ☐ |
| **ReDoS** | No catastrophic backtracking in regex patterns | ☐ |
| **Error Leakage** | No stack traces or internal details exposed to clients | ☐ |
| **Injection** | No command/SQL/NoSQL injection vectors | ☐ |
| **Path Traversal** | No unvalidated file paths from user input | ☐ |
| **XSS** | No unescaped user content in responses | ☐ |
| **Sensitive Data** | No secrets/keys/passwords in code or logs | ☐ |
| **Rate Limiting** | API endpoints protected from abuse | ☐ |
| **CORS** | CORS configured appropriately for environment | ☐ |
| **Dependencies** | No known vulnerabilities (`npm audit`) | ☐ |
| **Authentication** | Auth/authz properly implemented (if applicable) | ☐ |
| **Logging** | No sensitive data logged (passwords, tokens, PII) | ☐ |

### When to Run Security Audit
- ✅ Before every major feature completion
- ✅ Before every release/version bump
- ✅ When adding new dependencies
- ✅ When modifying validation or error handling
- ✅ When user explicitly requests security check
- ✅ After refactoring authentication/authorization code

### Process
1. Run automated checks: `npm audit`
2. Review code against checklist above
3. Document findings in `docs/AI convestion.txt`
4. Fix critical/high severity issues immediately
5. Log medium/low issues for future improvement

### Severity Levels
- 🔴 **Critical**: Exploitable now, fix immediately
- 🟠 **High**: Likely exploitable, fix before release
- 🟡 **Medium**: Harder to exploit, plan fix
- 🟢 **Low**: Minor issue, document for future

## Code Quality & Architecture Compliance (MANDATORY)

Before completing any code change, the agent MUST verify alignment with hexagonal architecture and best practices.

### Hexagonal Architecture Boundary Check

| Layer | Can Import From | Cannot Import From |
|-------|-----------------|-------------------|
| Domain | Nothing (pure) | Application, Adapters, External libs |
| Application | Domain only | Adapters, HTTP/DB frameworks |
| Adapters | Application, Domain | Nothing restricted |

**Quick Check:**
- [ ] Domain layer has NO imports from `adapters/` or `application/`
- [ ] Use cases import only from `ports/` and `domain/`
- [ ] Controllers contain NO business logic (only parsing + calling use cases)

### Code Duplication Assessment

**Before finishing, ask:** "Is there duplicated logic that should be extracted?"

| Duplication Type | Action |
|------------------|--------|
| 3+ files with identical logic blocks | ⚠️ Extract to shared utility |
| Similar use cases per type (IP/Domain/Port) | ✅ OK - intentional separation |
| Similar controllers per type | ✅ OK - thin adapters |
| Repeated response formatting | ⚠️ Extract to `adapters/in/http/utils/` |
| Repeated error handling patterns | ⚠️ Use centralized middleware |

### Utility Function Placement

When extracting shared code, place utilities in the correct layer:

```
src/
├── domain/utils/           # Pure domain helpers (no external deps)
├── application/utils/      # Business logic helpers
├── adapters/in/http/utils/ # HTTP response/request helpers
└── adapters/out/utils/     # Persistence/external service helpers
```

**Rule:** Utilities must NOT cross layer boundaries (e.g., domain utils cannot import from adapters).

### Self-Check Before Completing

| Check | Status |
|-------|--------|
| Follows hexagonal architecture? | ☐ |
| No business logic in controllers? | ☐ |
| Duplicated logic extracted to utilities? | ☐ |
| Utilities in correct layer? | ☐ |
| Would a change require identical edits elsewhere? | ☐ (should be No) |

### Examples

**Bad - Duplicated response logic in 3 controllers:**
```typescript
// IpController, DomainController, PortController all have this:
if (rules.length === 0) {
  res.status(200).json({ type: 'ip', ... });
} else if (rules.length < values.length) {
  res.status(201).json({ ... });
}
```

**Good - Extracted to shared utility:**
```typescript
// In adapters/in/http/utils/responseHelpers.ts
sendAddRulesResponse(res, 'ip', mode, rules, values.length);
```

**Acceptable - Separate use cases (intentional):**
```typescript
// AddIpRulesUseCase and AddDomainRulesUseCase are similar
// but remain separate for type safety and independence
```

## Code Review Standards
- Check layer boundaries are not violated
- Verify validation is at correct layer
- Ensure errors are properly typed
- Confirm consistent naming conventions
- Look for potential security issues (see Security Audit section)
- Check for unnecessary code duplication (see Code Quality section)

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
