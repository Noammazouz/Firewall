# PDF compliance — status and remaining work

Tracks this repo against the four course briefs in [`instraction/`](../../instraction/).

`Code` = the change is written. `Verified` = it was exercised and observed, not assumed.
An item is Done only when both are ✅. Commands to re-check everything are at the bottom.

**Last updated: 2026-12-03.**

> **Project 9 Tasks 0–7 are complete (2026-12-03, spec 25 awaiting review)** — see the Project 9 section below.
> Four write endpoints now answer `202` and Python is the only writer (`CHANGELOG.md` `[5.0.0]`, breaking for
> clients). Executed via [`project9-ralph-plan.md`](./project9-ralph-plan.md).

> **Project 8 Tasks 0–6 are complete (2026-11-04)** — see the Project 8 section below. No HTTP contract
> change; alembic now owns the schema (`CHANGELOG.md` `[4.0.0]`, breaking for operators). Executed via
> [`project8-ralph-plan.md`](./project8-ralph-plan.md).

> **Project 7 Tasks 0–6 are complete (2026-10-14)** — see the Project 7 section below. It changed
> the Add IP write contract (**201 → 202**) and carries one deliberate deviation from the brief's
> printed message contract (`user_id` inside `payload`). Executed via
> [`project7-ralph-plan.md`](./project7-ralph-plan.md).

> **Project 6 Tasks 0–6 are complete (2026-08-19); the brief's page-5 process requirement is
> not** — no pull request has been opened, and the branch has 17 unpushed commits. See the
> Project 6 section below. Executed via
> [`project6-ralph-plan.md`](./project6-ralph-plan.md) as a five-spec Ralph loop covering Tasks
> 4–6 plus the trusted-type refactors and a close-out audit. Three rulings taken there changed
> this document: **items 2b and 7 are closed as "not a PDF requirement"** (a sweep of all four
> briefs found no mention of `||` fallbacks or a Python `console.log` override), **2c is
> downgraded to a written answer only**, and **tutor mode was suspended for all of Project 6** —
> superseding the note at the end of this file. One item was ruled deferred rather than fixed:
> `domain/entities.py`'s `value: str | int` union (part of 6c) — see that item below for the
> reasoning.

---

## Status

### Projects 2 & 3 — Node service

| # | Item | Code | Verified | Notes |
|---|---|---|---|---|
| 1 | Env files load | ✅ | ✅ | `env.ts` loads `../.env.dev` + `.env.dev`, skipped under `NODE_ENV=test`. Host `npm run dev` against the containerised db connects to `firewall_dev` on attempt 1. |
| 2 | `env.ts` built from components | ✅ | ✅ | Percent-encoding and host allow-list verified with a `p@ss:w/rd#1` password. |
| 3 | Every consumer reads validated config | ✅ | ✅ | `index`, `migrate`, `seed`, `test-connection`, `drizzle.config`. |
| 4 | Environment contract | ✅ | ✅ | Compose interpolation resolves `POSTGRES_DB: firewall_dev` for the `db` container. |
| 5 | Credentials out of logs | ✅ | ✅ | Redaction by construction. Also found and fixed a real leak: `seed.ts`'s bare `.returning()` fetched and logged `password`. |
| — | ENV selects the database | ✅ | ✅ | Task 3.3b. `tests/unit/main/env.test.ts`, 13 tests, no Docker or server needed. **Mutation-tested** — forcing `selectDatabaseName` to always return dev fails 5 of them. |
| — | `DATABASE_URI` naming | ✅ | ✅ | Matches both briefs' vocabulary; Python already used it. |
| — | `db.ts` Singleton | ✅ | ✅ | Project 3 theory. Private constructor, idempotent `init()`, `getInstance()` that throws by name. See [open risk](#known-risks) about coverage. |
| — | Log rotation | ✅ | ✅ | `x-logging` anchor (json-file, 10m × 3) on `backend` and `db` in both compose files. Confirmed via `docker inspect` on a running container. |
| — | Build output untracked | ✅ | ✅ | 30 stale `*.test.js`/`.d.ts`/`.js.map` removed; ignore rule verified against a real file. |
| — | `tests/fixtures/` exists | ✅ | ✅ | Named in Task 2's structure list. Holds `withEnv`, the isolated-reimport helper. |
| — | Jest worker exit warning | ⚠️ | ✅ | Investigated and diagnosed, deliberately not fixed — see [known risks](#known-risks). |
| 2b | `\|\|` fallbacks remain | — | — | **Closed, no action.** Not a requirement in any brief — see [open decisions](#open-decisions). |
| 2c | Config holds only connection values | — | — | **Closed as a written answer**, owed in Task 6's architecture check. Not a code change. |

### Project 4 — Dockerization — ✅ COMPLETE

| Task | Status |
|---|---|
| 0 — Install Docker | ✅ |
| 1, 2, 4 — Front end | **N/A** — this project has no front end (confirmed by the user) |
| 3 — Backend Dockerfile + compose + Postgres | ✅ |
| 5 — Backend `.env.dev` / `.env.prod` / `.env.example` | ✅ |
| 6 — Root compose files with `env_file:` | ✅ |

The brief's four "crucial points" are all present: spawn order (`depends_on`, gated on a
`pg_isready` healthcheck in prod), env files, port/variable forwarding, and the `db_data`
volume.

### Project 6 — Python service — Tasks 0–6 ✅ COMPLETE, process requirement ⚠️ OUTSTANDING

| Task | Status |
|---|---|
| 0 — Python 3.11+, venv, deps file | ✅ Python 3.14.2, `requirements.txt` pinned |
| 1 — Structure | ✅ all directories present, `tests/` git-tracked via content |
| 2 — pydantic-settings, halt on invalid, no `os.environ` after | ✅ `database_name` property + `model_validator` |
| 3 — structlog + `ApplicationError` | ✅ |
| 4 — SQLAlchemy port + adapter, insert one rule | ✅ end-to-end insert proven via `scripts/verify_task4.py`, id=92 inserted/observed/cleaned up |
| 5 — pytest unit + integration tests | ✅ 39 unit (no db) + 6 integration (db up) = 45, mutation-tested |
| 6 — Architecture check (written) | ✅ traced in `docs/AI convestion.txt` Sessions 44/47 |

**⚠️ Process requirement (page 5) is NOT met — the only thing standing between Project 6 and
genuinely done.** The brief requires GitHub Flow: *"Create a focused branch. Make small commits
with meaningful messages. **Open a pull request.** Review the design, behavior, and tests. Merge
only when the change is coherent and runnable."*

| Element | State |
|---|---|
| Focused branch | ⚠️ `featuer/python-task` carries Node config, Docker, docs and Python — not focused |
| Small commits, meaningful messages | ✅ Conventional Commits throughout |
| **Open a pull request** | ❌ **None exists.** 72 commits ahead of `main`, **17 unpushed** |
| Review, then merge | ❌ blocked on the PR |

Found by the Opus review after spec 05, not by the loop — and it was missed for two reasons, both
of them mine rather than the loop's:

1. **No spec carried a criterion for it.** The requirement lived in this file's prose. That is the
   fourth instance of the pattern recorded in `ralph/fix_plan.md`: *a requirement without a
   checkbox does not happen.*
2. **The loop could not have done it anyway.** `git push` is in the deny list in
   `.claude/settings.local.json`, deliberately — nothing should leave the machine unattended. So
   the capability was withheld and the requirement was never assigned. Opening the PR is a human
   step by design.

**Next action:** push `featuer/python-task` and open the PR against `main`.

### Project 7 — First queued firewall rule — Tasks 0–6 ✅ COMPLETE

Brief: `instraction/Cyber Security Project 7 - 2026.pdf` (four pages; unlike Project 6 it states **no**
branch / pull-request process requirement). Measured 2026-10-14: Node **218** (17 suites) and Python
**120** (113 unit + 7 integration) = **338**, no broker needed by any automated test.

| Task | Status | Where |
|---|---|---|
| 0 — CloudAMQP exchange, queue, binding; four validated settings; no credential in Git | ✅ | Exchange / queue / binding created by hand in the management UI (human prerequisite); settings in both services; `CLOUDAMQP_URL_REDACTED` for logs |
| 1 — Message contract | ✅ ⚠️ | `CommandPublisherPort.ts`, `messages.py`. **One deviation: `user_id` inside `payload`** — see below |
| 2 — Node publisher, 400 / 202 / 503 / 500, confirm channel, graceful close | ✅ | `RabbitMqCommandPublisher.ts`, `PublishIpRulesUseCase.ts`, `errorHandler.ts` |
| 3 — Python consumer, Pydantic, ack only after commit | ✅ | `adapters/inbound/rabbitmq/` |
| 4 — Happy flow through every boundary | ✅ | 202 + `operation_id` → CloudAMQP UI → Python logs → row in Postgres; the CloudAMQP and database boundaries were observed **by the user** |
| 5 — Tests | ✅ | Node: `ipPublishing.test.ts` (32) with a recording `FakeCommandPublisher`; Python: `test_rabbitmq_handler_integration.py` against real Postgres |
| 6 — Architecture check (written) | ✅ | `docs/AI convestion.txt`, "RALPH SPEC 11" |

**⚠️ Deviation from the brief — `user_id` is carried inside `payload`.** The brief prints a contract with
no user field. It cannot be used as printed: `rules.user_id` is a `NOT NULL` foreign key to `users`,
and Node already extracts the user from the `X-User-Id` header, so Python has no other way to learn
it. The contract is the brief's shape plus one field:
`{ operation_id, command_type: "create_rules", payload: { type, mode, values, user_id } }`.
*Why defensible:* the brief's "do not add" list (idempotency key, configuration version, correlation
ID, binary format, kernel-specific fields) names cross-cutting **envelope metadata**; `user_id` is
domain data the row cannot exist without. *Rejected alternative:* a `RULE_OWNER_USER_ID` in Python's
settings — it keeps the contract byte-identical to the PDF but makes every queued rule belong to one
hardcoded owner, discarding who actually asked.

**⚠️ Contract change, required by the brief:** `POST /api/firewall/ips` returns **202** with
`operation_id`, not **201** with rule ids. `CHANGELOG.md` `[3.0.0]` calls it out as breaking.

**Follow-ups carried to Phase 8** (none is a Project 7 requirement; Phase 8 spec 14 has since replaced the blanket `requeue=False` with classification): `requeue=False` dropped a message on
a *transient* failure; no dead-letter exchange; no cap on message size or `len(values)` on the
consumer side; `X-User-Id` is unauthenticated (High, pre-existing); Node logs carry no `operation_id`.


### Project 8 — Reliable message processing — Tasks 0–6 ✅ COMPLETE

Brief: `instraction/chapter 8.pdf`. Measured 2026-11-04: Node **256** (20 suites), Python **192** (173
unit + 19 integration), **448** in all; `test-all.sh` exits 0. Tasks 0, 1, 3 and 4 were also run live
against the real CloudAMQP broker (spec 17, observed with the user), not only against fakes.

| Task | Status | Evidence (AI log entry / spec) |
|---|---|---|
| 0 Delivery vs processing; redelivery visible | ✅ | spec 17 S0, S1a (same `operation_id`, `redelivered=False` then `True`) |
| 1 Controlled failure before ack → delivered again | ✅ | spec 14 unit test; spec 17 S1a (real SIGKILL) and S1b (script) |
| 2 Idempotent processing, DB uniqueness constraint | ✅ | spec 12 (`processed_operations` PK), spec 13 (insert-first, one transaction), spec 16 bullet 2 |
| 3 Permanent failure not requeued forever | ✅ | spec 14 classification; spec 17 S3 (each bad message seen once, queue 0) |
| 4 Database and broker outage | ✅ | spec 14 pause/resume; spec 15 Node 503; spec 17 S4a, S4b |
| 5 Reliability test suite | ✅ | spec 16 (`test_reliability.py`, 8 tests on real PostgreSQL) |
| 6 Delivery is not exactly-once processing | ✅ | AI log "SPEC 18" Part A, line numbers quoted from the current code |

**Interpretations recorded (decisions the brief left open):**

1. **The pause's database probe is not backoff** (plan ruling 10, chosen by the user). The brief forbids
   "retry backoff infrastructure"; a fixed 5 s `SELECT 1` probe of the *database* schedules, delays and
   counts no message, adds no queue and never grows. The message's redelivery is RabbitMQ's own
   requeue. Fallback if read differently: plain requeue without the pause (a one-line change).
2. **Node starts degraded when the broker is unreachable** (ruling 13). Task 4 asks that an unavailable
   broker give 503 rather than 202, which can only be observed if Node starts without the broker.
   Missing or malformed broker settings still fail fast; only values that parse but do not connect
   degrade. One single-flight attempt per request, no timer.
3. **Alembic owns the whole schema** (ruling 2, decided by the user). The brief asks for a database
   uniqueness constraint without saying who owns migrations; Python is the single writer, so it owns
   the shape of what it writes. Node keeps `drizzle-orm` and a hand-kept `schema.ts` until its database
   access is removed - **the next phase's first item**, not part of this one.

**Follow-ups carried forward** (none is a Project 8 requirement): no DLQ (forbidden this phase), so a
dropped message's only trace is its error log; `X-User-Id` unauthenticated (High); no cap on message or
`values` size; deterministic `OperationalError`s are classified temporary; a client's HTTP retry is a
new `operation_id`; the pause can deliver once more after `consumer.paused`.

---

### Project 9 — Complete rule command processing — Tasks 0–7 ✅ (spec 25 awaiting its review)

Brief: `instraction/Cyber Security Project 9 - 2026 (2).pdf`. Measured 2026-12-03 (spec 25): Node **454**
(22 suites), Python **611** (575 unit + 36 integration), **1065** in all; `test-all.sh` exits 0. Executed via
[`project9-ralph-plan.md`](./project9-ralph-plan.md); final flow and owners in
[`docs/ARCHITECTURE.md`](../ARCHITECTURE.md). Version **5.0.0** (`CHANGELOG.md`, breaking HTTP contract).

| Brief task | Status | Evidence (AI log entry / spec) |
|---|---|---|
| 0 Define the supported commands (`create_rules`, `delete_rules`, `set_rule_status`; `<id>.rule.create/.delete/.status`; `operation_id` on every command) | ✅ | spec 19 (`CommandType`, strict discriminated contract, `routing_key_for`, `contracts/commands/`); `contracts/routing-keys.json` checked by both suites |
| 1 Trusted command/domain models; ≥1 value / ≥1 int id; port range; IP and domain same rules as before; no duplicates stored; semantic failures structured, logged with `operation_id`, consumer survives | ✅ | spec 20 (`Result`, `Option`, `NonEmptyList`, `Domain`/`Port`/`RuleId`, shared `value-object-cases.json`), spec 21 (wiring, `ON CONFLICT`), spec 23 L6 (consumer survives `RULES_NOT_FOUND` live) |
| 2 One use case per family; DB details in the repository; one transaction; `operation_id` in the same transaction; ack after commit; duplicate = no-op | ✅ | spec 21 (`dispatch.py`, three `Apply…CommandUseCase`s, `handler.py` `session.begin()`, ledger first); spec 24 visible-replay test |
| 3 Node write endpoints publish via `CommandPublisher` (no amqplib in routes); format (Zod) → auth header (`X-User-Id`) → `operation_id` → confirmed publish → 202 (the code's order, user ruling A 2026-12-03; the brief's Task 3 list is read as steps, not a sequence; **identity-before-format is a production blocker**, see the post-P9 list); format failures sync, semantic async; AI-assisted migration workflow | ✅ | spec 19 (`docs/project9-migration-analysis.md`, rows marked by implementing spec in spec 25), spec 22 (five `Publish…UseCase`s, `mandatory` + return → 503, `noRuleWrites.test.ts`) |
| 4 Full-system verification: IP, domain/port, deactivate, delete, repeated `operation_id`; one command traced in CloudAMQP + pgAdmin | ✅ | spec 23 L1–L9 (live), Part B observed by the user 2026-12-03 |
| 5 Tests: the six bullets | ✅ | spec 24, traceability table in `docs/TESTING.md` "Task 5" (each bullet mutation-proven) |
| 6 Architecture check: flow, owners, one writer, why 202 ≠ committed | ✅ (reviewed 2026-12-03) | spec 25, `docs/ARCHITECTURE.md` (every `file:line` re-checked with `sed -n`) |
| 7 [Optional] CloudAMQP inspection: bindings, manual publish, compare, clean up | ✅ done by the user | spec 23 Part B (manual `create_rules` applied, compared field by field, test data removed) |

**Interpretations recorded (decisions the brief left open, each a user ruling on a written Question):**
"202 only when publication is confirmed" read as *confirmed and routed* (ruling 8, `mandatory`); missing /
foreign ids → partial apply, none-match = `RULES_NOT_FOUND` (ruling 2); queue messages with surrounding
whitespace rejected (`Domain.parse_trimmed`, ruling A 2026-11-23); 100 items per request on both sides
(2026-12-01); Node keeps its reads (ruling 18).

**Carried to after Project 9:** the ordered list in `project9-ralph-plan.md`, "After Project 9" (auth and
ownership first). No Question is open: `yarl` was pinned (user ruling A, 2026-12-03), and identity-before-format is a production blocker (row 1a).

---

## Remaining work

**6a, 6b, 6c and 8a below were resolved 2026-08-19 by the Project 6 Ralph
loop** (`project6-ralph-plan.md`, specs 01–05) and are kept for the
historical record.

### 6a. pytest and the Task 5 suite — ✅ RESOLVED 2026-08-19 (spec 02)
`pytest` is not in `requirements.txt`, not installed, and there are zero test files;
`tests/unit`, `tests/integration`, `tests/fixtures` exist but are empty. Task 5 requires
all four of:
- invalid environment configuration prevents startup
- the use case can store a valid rule through the repository port
- domain and application tests do **not** require PostgreSQL
- the database adapter has an integration test against the dev/test database

The first bullet tests the config work already done, so they pair naturally.

39 unit tests (no database) + 6 integration tests (real dev database) = 45,
mutation-tested (`docs/AI convestion.txt` Session 42/48).

### 6b. Trusted types in the use case — ✅ RESOLVED 2026-08-19 (spec 04)
`add_ip_rules_use_case.py:11` is `execute(self, values: list[str], ...)` — verbatim the
**"Too Loose"** column of Project 6's own table (page 4), against `NonEmptyList<RuleValue>`
as Expected. Two separate problems:
- **No non-empty guarantee.** FIREWALL_RULES prescribes `conlist(min_length=1)` or an
  explicit boundary check.
- **Validate-then-discard.** Line 16 builds `IPv4Address(value)` purely for its exception
  side effect, drops it, and passes the raw `str` on. The brief says *"After validation,
  convert raw input into trusted domain objects."*

**Resolved:** `execute` now takes `list[IPv4Address]`. Validation moved to
`main/boundary.py::parse_ip_values`, the raw-to-trusted conversion point -
answering the question above: the boundary is `main/`, not the use case
itself, since a future queue consumer will need the same conversion
without going through this particular use case's signature.

### 6c. `id=0` sentinel and loose entity typing — ✅ RESOLVED 2026-08-19 (spec 04 + spec 05), with one deferral
`add_ip_rules_use_case.py:28` passes `id=0` against `entities.py:9` `id: int`.
FIREWALL_RULES forbids exactly this: *"a value that may legitimately be absent uses
`Optional[T]`/`T | None` rather than a sentinel."* Also `entities.py:13` is
`value: str | int`, loose enough that a port and an IP are indistinguishable by type.

*What distinguishes a rule that has not been persisted from one that has? Should they be
the same type?*

**Resolved:** `FirewallRule.id` is now `int | None`; a rule with no id is a
different state from a persisted one, not a sentinel. The entity-split
question (separate types for persisted/unpersisted) was considered and
declined — only two call sites construct an unpersisted rule and no
repository method reads `rule.id` from its input, so the split had no
forcing function; `int | None` was sufficient.

**Deferred, ruled on in spec 05:** `value: str | int` is unchanged. No
`Domain` or `Port` value object exists anywhere in the codebase yet —
`AddIpRulesUseCase` is the only use case built, so fixing the union now
would mean inventing two types for features nothing constructs. Runtime
behaviour is already correct (`_to_domain` casts ports to `int`). Revisit
when a second value type is built for a real use case.

### 7. Python equivalent of the `console.log` override — ✅ CLOSED, not required
`logger.py` has no counterpart to `Logger.ts`'s `console.*` interception — and does not need one.
Overriding `console.*` is **Project 2 Task 4.2, a Node requirement**. Project 6 Task 3 asks only
to *"configure structlog … and expose one logger to the application"* plus a structured error type,
both of which are done. Closed 2026-08-19 as self-imposed scope.

### 8a. Project 6 Task 6 — architecture check (written deliverable) — ✅ RESOLVED 2026-08-19 (spec 03)
Trace the Add IP insertion from the Python entry point to the database and explain which
code is domain / application / adapter / main, why SQLAlchemy does not belong in the
domain, and what stays in Node until Phase 7. Graded, but prose rather than code — it
belongs in `docs/AI convestion.txt`.

**Resolved:** written in `docs/AI convestion.txt` Session 44, with a
superseding note added in Session 47 after spec 04's refactor changed the
`id=0` construction line the original trace quoted.

---

## Open decisions

Two remain open. **2b and 2c were resolved on 2026-08-19** and are kept below for the record.

**2b — the remaining `||` fallbacks. ✅ RESOLVED: no action.** A sweep of all four briefs found
**zero** occurrences of `||`, "fallback", or any instruction about default values — this item was
self-imposed, derived from reading the Project 2 config task strictly. `PORT`,
`DB_CONNECTION_INTERVAL` and `DB_MAX_RETRIES` keep their `process.env.X || '...'` defaults. The two
PDF-backed constraints in this area are *"the server should error and halt"* on invalid variables
(P2 Task 3) and *"development must never accidentally connect to production resources"* (P6 p7).
Neither is touched by a default on a port or a retry count — **neither is a production-resource
selector**, unlike the database name, which correctly has no default.

**2c — the brief's table-flexibility question. ✅ RESOLVED: written answer, no code.** Reading 1
below is adopted; the deliverable moves into Project 6's Task 6 architecture check. Original
analysis preserved: *"What if a table needs to be changed but
still preserve the flexibility and selection privilege of the ENV?"* Three readings:
1. **Migrations** — "changing a table" means a migration, and it must target the
   ENV-selected database. `migrate.ts` already uses `config.DATABASE_URI`, so this is
   already satisfied and the deliverable is a written answer. *(Most likely reading.)*
2. **Table names in config** — supported by the brief's *"constants and configuration
   strings"* line. But table names appear in exactly one place already
   (`schema.ts`), consumers import the Drizzle *symbol*, and making the names
   env-derived would make `drizzle-kit generate` emit environment-dependent migrations.
3. **Per-environment schemas or prefixes** — redundant once two databases exist.

**13 — `tests/` is outside the tsconfig program.** `tsconfig.json` declares
`include: ["src/**/*"]`, so **`tsc --noEmit` has never typechecked a test file** — only
ts-jest does, at run time. This also explains editor diagnostics on `tests/fixtures/env.ts`
(*"Cannot find name 'process'"*) that `tsc` did not reproduce; they were real, not noise.
The fix is a `tsconfig.test.json` extending the base, but that puts test code under `src`'s
strictness and may surface errors ts-jest tolerates — how strict to be about test code is
a decision, not cleanup.

**`drizzle-kit generate` and `dbCredentials`.** `generate` reads the schema and writes SQL;
it never connects. But `drizzle.config.ts` reads `config.DATABASE_URI` at module level, so
it demands full database configuration for a command that does not use it. It works today
(verified), so this is a design question, not a defect.

---

## Known risks

**`PostgresRuleRepository` has no test coverage.** Every suite, integration included, runs
against `InMemoryRuleRepository`. So a green run says nothing about that class, and its
Postgres-specific behaviour is unverified: unique-violation → `ConflictError`,
foreign-key-violation → `NotFoundError`, and `toDomain`'s port string-to-number conversion.
Worth knowing before treating the suite as proof that a change there is safe.

**Jest fails to exit a worker cleanly, mostly in the container.** *"A worker process has
failed to exit gracefully."* Investigated 2026-08-18; **diagnosed, not fixed.** All 159
tests pass in every case — this is about teardown, not assertions.

| Environment | Runs | Reproduced |
|---|---|---|
| Container | 2 | **2** |
| Host | ~6 | 1 |

What the evidence rules out and suggests:
- **Not a leaked handle.** The full suite under `--detectOpenHandles` reports zero open
  handles. Note that flag implies `--runInBand`, which spawns no workers at all, so it
  can never reproduce *this* warning — useful for ruling out held resources, useless for
  reproducing the symptom. Worth knowing before someone repeats the attempt.
- **Not the obvious suspects.** `express-rate-limit` is 8.6.2, which unrefs its timer;
  the integration suite specifically reports no handles.
- **Most likely a teardown race amplified by slow I/O.** The container is ~4–5x slower
  (531s vs 107s for the same suite), and the warning fires when a worker overruns Jest's
  short grace period after tests finish. Slow filesystem I/O plausibly pushes worker exit
  past that deadline — which fits the frequency: near-certain in the container, rare on
  the host.

**Practical impact is low**, because the documented workflow now runs tests on the host,
where it is rare and 4x faster anyway. If it needs addressing later: run `--runInBand` in
the container, or raise the worker idle timeout. Do **not** reach for `--forceExit` — that
hides the symptom without touching the cause. On CI a hung worker surfaces as a timeout
rather than a clear failure, so it is worth revisiting if CI is added.

---

## Decision log

1. **`POSTGRES_*` components are the source of truth.** No whole-URL input variable. The
   `db` container needs the components anyway and cannot consume a URL, so a separate
   `DATABASE_URL` would be duplicated state with nothing detecting drift — and components
   make safe logging structural rather than parse-to-redact.
2. **Config comes from the environment.** Selecting a *file* is not selecting a *database*;
   if the choice were a side effect of which file loaded, it could not be validated or
   tested. `env.ts` loads env files for local convenience but never picks a database from
   them.
3. ~~**`ENV` is required — no default.**~~ **Withdrawn.** It rested on a misapplied quote —
   a dev default cannot route traffic *to* production. The real risk is the reverse: a
   production deploy missing `ENV` writing into the **dev** database. Replaced by keeping
   `.default('dev')` plus an `ENV_WAS_DEFAULTED` startup warning.
4. **ENV-keyed selection lives in `env.ts`**, where it is visible and testable without Docker.
5. **Config exposes a field named `DATABASE_URI`**, derived from the components. Both briefs
   name `DATABASE_URI`; read as describing what configuration *provides*, not which env var
   must exist — backed by Project 2's own word *"derivatives"*. An interpretation, recorded
   deliberately rather than left implicit.
6. **Docker is the reference environment; the host is a dev convenience.** Decided on
   measurement: the same suite takes **107s on the host vs 433s in the container** (4x),
   from Windows bind-mount I/O. The suite needs no database, so containerising it buys
   nothing. Production-shaped runs stay in Docker.
7. **Production logs stay on stdout, not a file.** Task 4.1 asks for a file; a file *inside*
   a container is lost on redeploy, while Docker's `json-file` driver already persists
   stdout host-side. The dev/prod split the brief teaches (human-readable vs.
   machine-parseable) is satisfied. Rotation now caps it — see the status table.
8. **Stack commands are plain `docker compose`, not npm scripts.** They orchestrate Postgres
   and the Python service, so requiring a Node package manager to start them would make npm
   a prerequisite for something Docker exists to make self-sufficient.
9. **Sequencing** was Phase A then Phase B, deliberately broken once: the Python config was
   done during Phase A because the root `.env` contract changed underneath it.

10. **Project 6 Tasks 4–6 run in strict brief order, with the trusted-type refactors last.**
    Deferring 6b/6c past Task 5 is the brief's own instruction, page 5 convention 5:
    *"Refactor only after the behavior is protected."* The Task 5 suite is that protection.

**Tutor mode** (from `CLAUDE.local.md`) was suspended at the user's request for the
`[2.13.0]`–`[2.17.0]` work and for the Phase C cleanup loop. **As of 2026-08-19 it is also
suspended for all of Project 6**, which will be executed as a Ralph loop on Sonnet 5 — see
[`project6-ralph-plan.md`](./project6-ralph-plan.md).

---

## Re-verify

```bash
cd node-service
npx tsc --noEmit && npm test        # expect clean, 218/218 across 17 suites
npm run db:generate                 # expect "No schema changes"
docker compose --env-file .env.dev -f docker-compose.dev.yml config | grep POSTGRES_DB
```

The ENV tests must **fail** when the selection is broken — a green suite that cannot fail
proves nothing:

```bash
sed -i "s/return env === 'production' ? prodName : devName;/return devName;/" src/main/env.ts
npx jest tests/unit/main/env.test.ts   # expect 5 failures
git checkout src/main/env.ts
```

Same for the dotenv test guard:

```bash
sed -i "s/if (process.env.NODE_ENV !== 'test') {/if (true) {/" src/main/env.ts
npx jest tests/unit/main/env.test.ts   # expect 3 failures
git checkout src/main/env.ts
```

Full local stack, database in Docker and app on the host:

```bash
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db
cd node-service && npm run dev
curl -H "x-user-id: 1" http://localhost:3000/api/firewall/rules
```
