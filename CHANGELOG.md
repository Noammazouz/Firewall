# Changelog

All notable changes to this project will be documented in this file.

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
