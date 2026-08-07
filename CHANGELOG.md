# Changelog

All notable changes to this project will be documented in this file.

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
