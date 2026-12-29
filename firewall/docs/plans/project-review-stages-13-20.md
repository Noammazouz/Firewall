# Project review: where the project stands before stages 13–20

This is the working copy of the review done on 2026-12-21 against the 81-page 2026 brief, updated with the
user's decisions. The plan that executes it is
[`stages13-20-ralph-plan.md`](./stages13-20-ralph-plan.md). When a spec closes a requirement (R) or a task (T),
change its status here in the same commit.

## 1. Summary

Stages 1–12 are strong and mostly verified. Stage 13 is implemented (specs 38 to 45): the front end lists, adds, switches and deletes rules, and its full manual run
(M11) was observed by the user on 2026-12-29. Authentication and packet-capture (PCAP) analysis do not exist yet, and the kernel side still needs source ports and whitelists.

| Status | Mandatory (76) | Optional (9) |
|---|---|---|
| Complete | 56 | 1 |
| Partially Complete | 5 | 0 |
| Needs Improvement | 1 | 0 |
| Missing | 14 | 7 |
| Not Verified | 0 | 1 |

The review counted 84 mandatory requirements. Eight are closed by the decisions below, and R4 (GitHub Flow) is
now complete because this repo has merged PRs. The 14 missing ones are the front end (4: R64 and R66–R68), authentication (4),
PCAP analysis (4), the `?type=` names (R83) and separate source and destination port sets (R88).

### Decisions (user, 2026-12-21)

1. The course is finished. `Noammazouz/Firewall` is the project and the user makes every decision. Classroom
   submission, staff approval and course evidence are no longer requirements.
2. A front end is added from stage 13. This replaces the older "this project has no front end".
3. No mock data script. The project runs on Docker with real data.
4. Logs stay on the console. Docker keeps the log files (`json-file`, 10 MB x 3 per container). They are lost when
   the container is removed.
5. Work follows the brief's stage order, 13 to 20. Existing code is improved when a stage needs it.

### What was run for the review

Tests ran in scratch copies and throwaway containers. The dev database and the CloudAMQP queue were not changed.

| Check | Result |
|---|---|
| Node type-check, lint, tests | Pass; 0 lint errors, 10 warnings; 585/585 tests in 41 suites; 100% statement coverage |
| Python unit tests, mypy | 613/613; no type errors |
| Python integration tests on a clean Postgres | 40/40 |
| Node system test on an isolated stack | Pass |
| Agent build and unit tests on Ubuntu 26.04 | 64 tests, 0 failures |
| Kernel module build against 7.0 headers | Compiles, with and without the self-test |
| Offline consumer, duplicate and malformed messages | Handled correctly |
| Secret scan of git history | No leaks found |
| Dependency audits | 0 in production Node and Python packages; 19 moderate in Node dev tools |

**Not run:** loading the module, packet drops, reboot behaviour, live CloudAMQP writes, the Postman collection and
a production start. For kernel behaviour the review relies on saved output, marked "recorded" below.

---

## 2. Requirements

**M** = mandatory, **O** = optional. Where stages conflict, the later one wins, so 202 replaces 201. The "12 [Old]"
section of the brief is superseded and left out. "Ran" means the behaviour was observed during the review.

### Process and AI use
| # | Requirement | M/O | Status | Evidence | What is missing |
|---|---|---|---|---|---|
| R1 | Load a restricting instruction set in the AI chat for each stage | M | Closed | [tutor.mdc](../../.cursor/rules/tutor.mdc) | User decision 2026-12-21: the user owns the project; no course evidence is needed |
| R2 | Submit AI chats using the tool's direct export | M | Closed | [AI convestion.txt](<../../docs/AI convestion.txt>), [AI convertion.txt](<../../../kernel/Docs/AI convertion.txt>) | User decision 2026-12-21: as R1 |
| R3 | GitHub Classroom repo | M | Closed | Both course repos exist | User decision 2026-12-21: the combined repo is the project |
| R4 | GitHub Flow with PRs | M | Complete | 3 PRs merged in `Noammazouz/Firewall` | – |
| R5 | LeetCode and tutorials | M | Closed | Outside the repo | User decision 2026-12-21: course finished |

### Stages 1–5: Node, environment, database, Docker, tests
| # | Requirement | M/O | Status | Evidence | What is missing |
|---|---|---|---|---|---|
| R6 | Hexagonal TypeScript/Express project | M | Complete | [src](../../node-service/src) | – |
| R7 | `POST /ips`, `/domains`, `/ports` | M | Complete | Ran: 202, row stored | – |
| R8 | `DELETE /rules` | M | Complete | Ran in the system test | – |
| R9 | `GET /rules` with `?type=ip\|domain\|port` | M | Complete | Ran | – |
| R10 | `PATCH /rules/status` | M | Complete | Ran | – |
| R11 | Numeric IDs, active by default, JSON, request logging | M | Complete | Ran | – |
| R12 | Input validation | M | Complete (spec 39) | [Domain.ts](../../node-service/src/domain/value-objects/Domain.ts) | Both services refuse IPv4-like and hyphen-edged domains; bad ports answer `INVALID_PORT` |
| R13 | Status codes and error format | M | Needs Improvement | [requestHelpers.ts:5](../../node-service/src/adapters/in/http/utils/requestHelpers.ts#L5) | `X-User-Id: 1.5` returns 500 on reads |
| R14 | Required folder structure | M | Complete | `domain`, `application`, `adapters`, `main` | – |
| R15 | Validated `env.ts`, separate dev and prod databases | M | Complete | [env.ts](../../node-service/src/main/env.ts) | – |
| R16 | Winston singleton, log levels, console override | M | Complete | [Logger.ts](../../node-service/src/main/Logger.ts) | – |
| R17 | Production logs to a file | M | Closed | [Logger.ts:97](../../node-service/src/main/Logger.ts#L97) uses the console | User decision 2026-12-21: logs stay on the console; Docker keeps the files (json-file, 10 MB x 3) |
| R18 | Postgres through Drizzle | M | Complete | `PostgresRuleRepository.ts` | – |
| R19 | Stop-and-wait reconnect | M | Complete | [connectWithRetry.ts](../../node-service/src/adapters/database/connectWithRetry.ts) | – |
| R20 | Exponential backoff | O | Complete | Same file | – |
| R21 | Front-end Dockerfile and `.dockerignore` | M | Complete (spec 41) | [Dockerfile](../../frontend/Dockerfile), [.dockerignore](../../frontend/.dockerignore) | None |
| R22 | Backend Dockerfile | M | Complete | [Dockerfile](../../node-service/Dockerfile) | – |
| R23 | Dev and prod compose for backend and database | M | Complete | [docker-compose.prod.yml](../../docker-compose.prod.yml); config validates | – |
| R24 | Front end in both compose files | M | Complete (spec 41) | [docker-compose.dev.yml](../../docker-compose.dev.yml), [docker-compose.prod.yml](../../docker-compose.prod.yml) | None; the prod stack was built, not started |
| R25 | Backend env files | M | Complete | `.env.example` tracked, real files ignored | – |
| R26 | Postman test per endpoint | M | Complete | [Collection](../../docs/postman/firewall.postman_collection.json): 15 requests, all with tests (not run) | – |
| R27 | `scripts/mock_data_population.ts`, 10 of each | M | Closed | Dropped by your decision | User decision 2026-12-21: dropped: Docker with real data |
| R28 | Jest/supertest cases and fixtures | M | Complete (spec 39) | 633 tests pass; at least 4 success cases per endpoint, counted in spec 39's log entry | None |
| R29 | One happy-flow system test | M | Complete | [happyFlow.test.ts](../../node-service/tests/system/happyFlow.test.ts); ran | – |
| R30 | 100% statement coverage | M | Complete | Ran | – |

### Stages 6–9: Python and messaging
| # | Requirement | M/O | Status | Evidence | What is missing |
|---|---|---|---|---|---|
| R31 | Service structure, immutable settings, structlog, errors, ports | M | Complete | [settings.py:56](../../python-rule-service/src/main/settings.py#L56) | – |
| R32 | Unit and integration tests | M | Complete | Ran | – |
| R33 | Result, Option, NonEmptyList | M | Complete | [non_empty_list.py](../../python-rule-service/src/domain/non_empty_list.py) | – |
| R34 | Exchange, queue, routing config, no credentials in Git | M | Complete | [BROKER_SETUP.md](../../docs/BROKER_SETUP.md) | – |
| R35 | Publisher port with a reused confirm channel | M | Complete | `RabbitMqCommandPublisher.ts` | – |
| R36 | 400/202/503/500 responses | M | Complete | Observed 400, 202 and 503 | – |
| R37 | Acknowledge only after commit | M | Complete | [handler.py](../../python-rule-service/src/adapters/inbound/rabbitmq/handler.py) | – |
| R38 | Offline consumer catches up | M | Complete | Ran: queued messages applied on restart | – |
| R39 | Idempotency ledger | M | Complete | Ran: duplicate gave one row | – |
| R40 | Malformed and infrastructure failures | M | Complete | Malformed message ran; outage covered by tests | – |
| R41 | Three commands, precise types, atomic use cases | M | Complete | [dispatch.py](../../python-rule-service/src/adapters/inbound/rabbitmq/dispatch.py) | – |
| R42 | Every Node write is published | M | Complete | `noRuleWrites.test.ts` | – |
| R43 | Authenticate and authorize requests | M | Partially Complete | [requestHelpers.ts](../../node-service/src/adapters/in/http/utils/requestHelpers.ts) | The header is trusted without proof |
| R44 | Command-flow drawing and explanation | M | Complete | [ARCHITECTURE.md](../../docs/ARCHITECTURE.md) | – |
| R45 | CloudAMQP inspection exercise | O | Not Verified | Needs the console | – |

### Stages 10–12: kernel and agent
| # | Requirement | M/O | Status | Evidence | What is missing |
|---|---|---|---|---|---|
| R46 | Saved strace and explanations | M | Complete | [task1 write-up](../../../kernel/Docs/task1_common_syscalls_explained.md) | – |
| R47 | Module, Makefile, exact log lines, `.gitignore` | M | Complete | [firewall_module.c](../../../kernel/kernel/firewall_module.c); builds | – |
| R48 | Stub module written by you, not generated | M | Closed | AI log suggests you wrote it; commits `97fa764` and `c416e1b` credit Claude as co-author | User decision 2026-12-21: course finished |
| R49 | Network identity, ping captures, packet paths | M | Closed | Mentioned in the AI log | User decision 2026-12-21: course finished |
| R50 | Safe `PRE_ROUTING` hook, bounded logs | M | Complete | `firewall_hook_func` | – |
| R51 | Separate source and destination IP lists, empty lists | M | Complete | Code, self-test; recorded | – |
| R52 | Versioned, bounded Netlink protocol | M | Complete | [firewall_protocol.h](../../../kernel/kernel/firewall_protocol.h) | – |
| R53 | Safe atomic replacement | M | Complete | RCU swap in `firewall_ruleset_install` | – |
| R54 | One-shot sync, polling, keeps last rules on failure | M | Complete | [main.c](../../../kernel/firewall-agent/src/main.c); unit tests ran | – |
| R55 | Boot loading, single systemd instance | M | Complete | [deploy](../../../kernel/deploy); recorded | – |
| R56 | Eight verification steps including reboot | M | Complete | [stage12_verification.md](../../../kernel/Docs/stage12_verification.md) §10; recorded | – |
| R57 | Agent unit tests and system test | M | Complete | Unit ran; system recorded | – |
| R58 | Skip unchanged rulesets by hash | O | Missing | Each poll reinstalls the set | Hash comparison |

### Stages 13–14: front end
| # | Requirement | M/O | Status | Evidence | What is missing |
|---|---|---|---|---|---|
| R59 | Next.js project with zod `env.ts` | M | Complete (spec 40) | [env.ts](../../frontend/src/server/env.ts) | A wrong setting stops `npm run dev` and `npm start` with exit code 1 |
| R60 | Winston logger through `instrumentation.ts` | M | Complete (spec 40) | [Logger.ts](../../frontend/src/server/Logger.ts), [instrumentation.ts](../../frontend/src/instrumentation.ts) | None |
| R61 | Navbar, footer, tabs, main view | M | Complete (spec 42) | [layout/](../../frontend/src/components/layout), [page.tsx](../../frontend/src/app/page.tsx) | None |
| R62 | Add-rule component | M | Complete (spec 44) | [AddRuleForm.tsx](../../frontend/src/components/rules/AddRuleForm.tsx), [actions/rules.ts](../../frontend/src/server/actions/rules.ts) | None; checked in a browser (M10, 2026-12-28) |
| R63 | Rules list with toggle and delete | M | Complete (specs 43, 44) | [RuleList.tsx](../../frontend/src/components/rules/RuleList.tsx), [RuleControls.tsx](../../frontend/src/components/rules/RuleControls.tsx) | None; checked in a browser (M10, 2026-12-28) |
| R64 | Logs & Testing tab showing filter logs | M | Missing | The tab says that no log source is connected and shows the command for the VM (spec 43) | A log source; planned for stage 19 |
| R65 | Front-end env files | M | Complete (spec 40) | [.env.example](../../frontend/.env.example) | None; `.env.dev` and `.env.prod` are ignored by git |
| R66 | Tailwind and shadcn | M | Missing | – | All |
| R67 | `/profile` | M | Missing | – | All |
| R68 | `/settings` with SettingsMenu | M | Missing | – | All |
| R69 | Light/dark theme | O | Missing | – | – |
| R70 | Responsive design | O | Missing | – | – |
| R71 | English and Hebrew | O | Missing | – | – |
| R72 | Logo, favicon, Google Fonts | O | Missing | – | – |
| R73 | Alert prompt, loaders | O | Missing | – | – |
| R74 | Starred items, filter bar | O | Missing | – | – |

### Stage 15: authentication and cap files
| # | Requirement | M/O | Status | Evidence | What is missing |
|---|---|---|---|---|---|
| R75 | Sign-up | M | Missing | `/api/users` returns 404 | All |
| R76 | Login with JWT | M | Missing | `/api/login` returns 404 | All |
| R77 | Salted password hashes | M | Missing | [seed.ts:36](../../node-service/scripts/seed.ts#L36) stores plaintext | Hashing |
| R78 | User and admin authorization | M | Missing | The role column exists; nothing reads it | Role checks |
| R79 | `POST /analyze-cap` with optional `rule_ids` | M | Missing | No such route | All |
| R80 | `pass.cap`, `fail.cap`, URLs, summary | M | Missing | – | All |
| R81 | Tests with Wireshark samples | M | Missing | – | All |
| R82 | Store filtered-packet data | M | Missing | No such table | All |

### Stages 17–20
| # | Requirement | M/O | Status | Evidence | What is missing |
|---|---|---|---|---|---|
| R83 | `?type=ips\|urls\|ports` | M | Missing | `?type=ips` returns 400 live | Accept these names too |
| R84 | Run the project in the VM | M | Partially Complete | Agent and module run there | The Docker stack ran on Windows |
| R85 | C program that turns API IP rules into structs | M | Complete | [rules.c](../../../kernel/firewall-agent/src/rules.c) | – |
| R86 | Block multiple source and destination IPs, log drops | M | Complete | Module; recorded | – |
| R87 | Drop if source **or** destination port matches | M | Partially Complete | `firewall_match_port` checks `dest` only | Source ports |
| R88 | Different source and destination port sets | M | Missing | One port list | Second set |
| R89 | Runtime IP and port rules | M | Complete | Netlink; recorded | – |
| R90 | Source/destination distinction for addresses and ports | M | Partially Complete | Addresses only | Ports |
| R91 | Load rules from the database | M | Complete | Through the Node API, as stage 12 requires | – |
| R92 | Whitelist and blacklist filtering | M | Partially Complete | Whitelists are stored; the agent counts and skips them | Enforcement |
| R93 | System test including the kernel | M | Complete | [system_test.py](../../../kernel/tests/system_test.py); recorded pass | – |

---

## 3. Open tasks

**A** = required by the brief, **S** = suggested improvement. **Stage** says when the task is planned. T5, T25, T26, T30 and T33–T35 are closed by the decisions above.

### Missing mandatory functionality
| ID | Task and why | Covers | Where | Verify by | Stage |
|---|---|---|---|---|---|
| T1 (A) | Sign-up, login, JWT and roles. Everything per-user depends on it | R43, R75–78 | New auth routes, use cases and middleware; `requestHelpers.ts`; `seed.ts` | No token 401; wrong role 403; hashes differ for equal passwords | 15 |
| T2 (A) | Next.js app: layout, rules tab, profile, settings, styling | R59–63, R65–68 | New `firewall/frontend/` | Add, toggle and delete a rule in the browser — **stage 13 part done (specs 40–44)** | 13, 14 |
| T3 (A) | Filter logs in the UI. Drops never leave the VM today | R64 | Front end, plus a new path from the agent to the API | A blocked ping appears in the tab | 19 |
| T4 (A) | PCAP analysis and filtered-packet storage | R79–82 | New route, use case, Alembic migration, download route | Packet totals match Wireshark for a sample | 15 (cap files) |

### Incomplete or incorrect functionality
| ID | Task and why | Covers | Where | Verify by | Stage |
|---|---|---|---|---|---|
| T6 (A) | Source ports and separate port sets | R87, R88, R90 | Protocol v3, module, `rules.c`, both services, one migration | Source-port rule drops; control port passes | 19 |
| T7 (A) | Enforce whitelists. Let a whitelist match win over a blacklist match; that needs no connection tracking | R92 | Same files as T6 | Whitelisted IP passes on a blocked port | 19 (brief: 20) |
| T8 (A) | Accept `ips`, `urls`, `ports` as aliases | R83 | [RulesController.ts:42](../../node-service/src/adapters/in/http/controllers/RulesController.ts#L42) | Both spellings return 200 | 17 |
| T9 (A) | Return `INVALID_PORT` with the brief's message — **done in spec 39** | R13 | `schemas.ts`, error mapping | Post port 70000 | 13 |
| T10 (A) | Reject IPv4-like domains and hyphen-edged labels in both services — **done in spec 39** | R12 | `Domain.ts`, `domain.py`, shared contract cases | `999.999.999.999` returns 400 | 13 |
| T11 (S) | `direction` on a port rule is dropped silently and still returns 202 — **done in spec 39** | – | Strict objects in `schemas.ts` | Returns 400 until T6 lands | 13 |

### Architecture and code quality
| ID | Task and why | Where | Verify by | Stage |
|---|---|---|---|---|
| T12 (S) | Remove or wire up `CheckHealthUseCase` (unused) and `MAX_REQUEST_SIZE` (10mb, never applied) | `src/main/env.ts`, use cases | Search finds no unused symbol | close-out |
| T13 (S) | Filtered reads use the key `ip`; unfiltered reads use `ips` | `GetRulesUseCase.ts` | Same key both ways | 17 |

### Security
| ID | Finding | Severity | Impact | Fix | Stage |
|---|---|---|---|---|---|
| T14 (A) | `X-User-Id` is trusted | **High** | Anyone who can reach port 3000 can read, change or delete any user's rules, including those your VM enforces | Take the ID from a verified JWT; give the agent its own read-only token | 15 |
| T15 (A) | Plaintext seed password for an admin | Medium | Becomes a working admin login once login exists | Hash it, read it from the environment | 15 |
| T16 (S) | Dev API and Postgres listen on all interfaces ([compose:210](../../docker-compose.dev.yml#L210)) | Medium | Others on your network may reach them; makes T14 worse | Bind Postgres to `127.0.0.1`, the API to localhost and `192.168.56.1` | 15 |
| T17 (S) | Header accepts `1.5`, `-4`, `Infinity` | Medium | 500 on reads such as `1.5`; writes return 202, then are discarded | Require an integer from 1 to 2147483647 | 15 |
| T18 (S) | No Helmet, `X-Powered-By` sent, no TLS | Low now, High with login | Passwords and tokens would travel in clear text | Helmet, plus a TLS proxy in production | 15 |
| T36 (S) | `express.json()` runs before the rate limiters, so a request with broken JSON is never counted | Medium | Unlimited requests; with login, a weaker guard against guessing passwords | Limiters first, and a stricter one for login | 15 |

All open security work, with its order: [`security-improvements.md`](./security-improvements.md).

The brief's `GET /api/users/{user_name}` **returns the password hash**, which lets anyone collect hashes to crack offline. Recommended instead: `POST /login`. The user decides at the start of stage 15.

### Database
| ID | Task and why | Where | Verify by | Stage |
|---|---|---|---|---|
| T19 (A) | Unique usernames, needed for login | Alembic migration, `schema.ts` | Second sign-up is refused | 15 |
| T20 (S) | `updated_at` never changes; confirmed after a status change | `set_status_owned` in `postgres_rule_repository.py` | Timestamp moves after PATCH | close-out |
| T21 (S) | `expires_at` can't be set and isn't enforced | Implement or drop the column | Chosen behaviour is tested | close-out |

### Testing and debugging
| ID | Task and why | Covers | Verify by | Stage |
|---|---|---|---|---|
| T22 (A) | Tests for each new feature, keeping 100% statement coverage | R28, R30, R81 | Coverage run passes | every stage |
| T23 (S) | Add CI for lint, types and tests; there is none — **workflow written in spec 46, to be seen on a pull request (M12)** | – | Checks appear on a PR | spec 46, before 14 |
| T24 (S) | `system_test.py` still hints at the old 100-request limit; reads now allow 1000 | – | Hint matches `env.ts` | 20 |

### Documentation
| ID | Task and why | Covers | Verify by | Stage |
|---|---|---|---|---|
| T27 (S) | [SECURITY_AUDIT.md](../../docs/SECURITY_AUDIT.md) says "ready for public production deployment" and marks authentication N/A | – | Text matches T14 | 15 |

### Deployment and configuration
| ID | Task and why | Covers | Verify by | Stage |
|---|---|---|---|---|
| T28 (A) | Front-end image in both compose files — **done in spec 41** | R21, R24 | One command starts everything | 13 |
| T29 (A) | Production has no user, so every write returns 202 and is then rejected with `USER_NOT_FOUND`. I reproduced this with an unknown user | R75 | Fresh prod start, sign up, add a rule | 15 |
| T31 (A) | Run the Docker stack inside the VM once and record it | R84 | Saved output | 17 |
| T32 (S) | `/health` returned OK while RabbitMQ was down | – | Separate readiness check fails when the broker is down | close-out |

### Smaller findings without a task number

| Finding | Where | Planned |
|---|---|---|
| The agent reinstalls the ruleset on every poll, even when nothing changed (R58) | `kernel/firewall-agent/src/sync.c` | Optional, stage 19 |
| Creating a rule that already exists with the other mode is skipped silently; the caller still gets 202 | `postgres_rule_repository.py` (`ON CONFLICT DO NOTHING`) | Done in spec 44: the page says that the value exists already, and as what |
| `connectWithRetry` does not close a client that failed to connect | `node-service/src/adapters/database/connectWithRetry.ts` | Close-out |
| A comment says the dev database has no healthcheck; it has one | `python-rule-service/src/main/__main__.py` | Close-out |

---

## 4. Keep, fix or replace

| Component | Decision | Why |
|---|---|---|
| Node structure, publisher, error handling | **Keep** | Clean layers; broker failure behaves correctly |
| Python service | **Keep** | The strongest part: atomic, idempotent, well typed |
| Database and Alembic | **Keep, extend** | Needs new tables, T19 and T20 |
| `extractUserId` | **Replace** (stage 15) | A trusted header cannot be hardened into authentication |
| Zod schemas, domain rule | **Fix** (stage 13) | Small, local changes |
| Kernel module and Netlink | **Keep, extend** (stage 19) | Safe replacement works; add port sets and whitelists |
| Agent and systemd unit | **Keep, extend** (stages 15, 19) | Needs a token and the new protocol fields |
| Compose files | **Fix** (stages 13, 15) | Add the front end, then narrow the published ports |

## 5. Design warnings to carry into the specs

- **Protect the agent.** A change to the response of `GET /api/firewall/rules` needs the agent's fixture and tests
  updated in the same spec.
- **Change the kernel protocol once.** Port direction and whitelists touch the same files, so both ship in
  protocol version 3.
- **Source-port rules also match reply traffic.** A source-port rule on 3000 would cut the agent off from the API.
- **A whitelist match wins over a blacklist match.** That needs no connection tracking and no default-deny.
- **Writes are asynchronous.** The API answers 202 before the rule exists, so the UI has to read the rules again.
- **Until stage 15 there is no login.** Anyone who can reach the API or the front end can change rules, so the front
  end is published on `127.0.0.1` only.
