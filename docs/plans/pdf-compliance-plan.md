# Closing the gaps against Project 2 & Project 3 PDFs

> **How to read this file.** The **Progress checklist** immediately below is
> authoritative and current. Everything from [Context](#context) down is the *original
> plan as written on 2026-08-18*, kept for the reasoning behind each decision — it is
> written in the present tense but much of it describes problems that have since been
> fixed. Stale sections are flagged inline. **Where the two disagree, the checklist wins.**

## ✅ Progress checklist

**Last scanned: 2026-08-18** (after closing A-gap-2). Update this block on every scan.
`Code` = the change is written. `Verified` = it was actually exercised and observed, not
assumed. An item is only Done when both are ✅. Re-run commands are in
[Re-verify](#re-verify) at the bottom.

### Phase A — Node service (Projects 2 & 3) — ⚠️ NOT COMPLETE

| # | Item | Code | Verified | Notes |
|---|---|---|---|---|
| 1 | dotenv load order / env files | ✅ | ✅ | `env.ts` loads both `../.env.dev` and `.env.dev`, skipped under `NODE_ENV=test`. Proven end-to-end: host `npm run dev` against the containerised db connects to `firewall_dev` on attempt 1. |
| 2 | `env.ts` around components | ✅ | ✅ | Percent-encoding + host allow-list verified with a `p@ss:w/rd` password. |
| 2b | Remove `\|\|` fallbacks | ⚠️ | — | `PORT`, `DB_CONNECTION_INTERVAL`, `DB_MAX_RETRIES` still use `process.env.X \|\| '...'` (`env.ts:197,204,205`). Defensible defaults, but never explicitly ruled on. |
| 2c | Config holds more than connection values | ❌ | — | The PDF's *"what if a table needs to be changed but still preserve the selection privilege of the ENV?"* was never answered. No table/schema config exists. See A-gap-3. |
| 3 | Consumers on validated config | ✅ | ✅ | All five read `config`. `drizzle.config.ts` imports `env.ts` deliberately, reason written in-file. Host-side scripts now work, since `env.ts` loads the env files itself. |
| 4 | Environment contract | ✅ | ✅ | Compose interpolation confirmed: `POSTGRES_DB: firewall_dev` resolves for the `db` container. |
| 5 | Credentials out of logs | ✅ | ✅ | Redaction by construction. Also found+fixed a real leak: `seed.ts` bare `.returning()` logged `password`. |
| — | ENV-keyed db selection | ✅ | ✅ | `tests/unit/main/env.test.ts`, 13 tests, no Docker/server/`.env`. **Mutation-tested**: flipping `selectDatabaseName` to always return the dev name fails 5 of them, so they are not vacuous. |
| — | `DATABASE_URI` naming | ✅ | ✅ | Renamed in node-service; Python already matched. |
| — | getter no longer `process.exit`s | ✅ | ✅ | Throws; named error observed for a missing `POSTGRES_DB_PROD`. |

### Open Phase A gaps

- **A-gap-1 — dotenv is a no-op everywhere, and the host scripts have no config source.**
  Two separate facts, found by inspection rather than assumed:
  1. **dotenv has never done anything in this repo.** `import 'dotenv/config'` reads a
     file named `.env`. `node-service/` has only `.env.dev`/`.env.prod` on the host, and
     `node-service/.dockerignore` excludes `.env` / `.env.*` from the image (keeping only
     `.env.example`) — so no `.env` exists in the container either. It is also in
     `dependencies`, not `devDependencies`: a production runtime dep that does nothing in
     production. Item 1's "fix" ordered a call that was already a no-op — the reasoning
     was right in the abstract and irrelevant in fact.
  2. **The host-side npm scripts have no config source at all.** Compose injects env vars
     into the *backend container*; `npm run db:generate` on the host is not in it.
     Confirmed: exits with *"missing: POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB_DEV,
     DB_HOST, DB_PORT"*. `db:migrate`, `db:seed`, `test:connection` and a non-Docker
     `npm run dev` fail identically. Removing dotenv makes this explicit but does not
     fix it — the scripts need to run where the config lives.

  ✅ **CLOSED 2026-08-18.** Resolved as **hybrid**: Docker is the reference environment and
  the only production-shaped one, and the app may additionally run on the host against the
  containerised database. Decided on measured evidence — the same 155 tests take **107s on
  the host vs 433s in the container** (4x), because of Windows bind-mount I/O.

  Implementation: `env.ts` calls `dotenv.config({ path: ['../.env.dev', '.env.dev'] })`,
  loading the shared credentials and this service's location settings without merging them
  (which would duplicate the password). It is skipped when `NODE_ENV === 'test'`, and
  `tests/fixtures/env.ts` re-adds `NODE_ENV: 'test'` after wiping the environment —
  **verified load-bearing by mutation: removing the guard fails 3 of the 13 config tests**,
  because dotenv would repopulate the very variables those tests withhold.

  The bind mount means `/app/.env.dev` exists inside the dev container carrying
  `DB_HOST=localhost`, which is wrong there. dotenv's non-override behaviour is what keeps
  that harmless — Compose sets `DB_HOST=db` first. Commented in `env.ts`; never add
  `override: true`.

  **Verified end-to-end:** `docker compose ... up -d db` then host `npm run dev` connects on
  attempt 1 and logs `postgresql://postgres:****@localhost:5433/firewall_dev` — correct
  database, password redacted.

  **Also fixed:** the README documented `exec -w /app/node-service`, which cannot work — the
  mount is `./node-service:/app`, so `/app` *is* the service directory and no `-w` is needed.

  **Sub-question, still open:** `drizzle-kit generate` reads the schema and writes SQL — it
  never connects. But `drizzle.config.ts` reads `config.DATABASE_URI` at module level, so
  `db:generate` demands a full database configuration for a task that does not use one.
  Which drizzle-kit commands actually need `dbCredentials`?
- ~~**A-gap-2 — the ENV-selection unit test does not exist.**~~ ✅ **CLOSED 2026-08-18.**
  `tests/unit/main/env.test.ts` (13 tests) plus `tests/fixtures/env.ts`. Covers the pure
  `selectDatabaseName`, the *wiring* (that `config.DATABASE_URI` actually goes through
  it), missing-variable errors, percent-encoding of a hostile password, and
  `ENV_WAS_DEFAULTED`. Runs with no Docker, no server and no `.env`. Verified non-vacuous
  by mutation (see the checklist row). Also closes Phase C item 9 — `tests/fixtures/`
  now exists and is used.
- **A-gap-3 — item 2c above**, the PDF's table-flexibility question. Still open.

### Never run

`npm run docker:dev` end-to-end (healthy backend against the new contract),
`db:migrate` / `db:seed` against a live database.

### Phase B — Python (Project 6) — ❌ NOT STARTED

| # | Item | Code | Verified | Notes |
|---|---|---|---|---|
| 6 | Python config mirrors Node | ✅ | ✅ | Done early, out of sequence, because the root `.env` contract changed under it. `database_name` property + `model_validator`; `repr()` confirmed password-free. |
| 6a | pytest + Task 5 suite | ❌ | — | Not in `requirements.txt`, not installed, zero test files. **Largest remaining gap.** |
| 6b | Trusted types in use case | ❌ | — | `values: list[str]` is verbatim Project 6's "Too Loose" column; `IPv4Address` built then discarded. |
| 6c | `id=0` sentinel | ❌ | — | Also `entities.py:13` `value: str \| int`. |
| 7 | `print`/logging interception | ❌ | — | No counterpart to `Logger.ts`'s `console.*` override. |

### Project 4 (Dockerization) — ✅ COMPLETE

Scanned 2026-08-18 from `instraction/Cyber Security Project 4 - 2026 (1).pdf`.

| Task | Status |
|---|---|
| 0 — Install Docker | ✅ |
| 1, 2, 4 — Front end Dockerfile, run its image, add it to compose | **N/A** — user confirmed this project has no front end |
| 3 — Backend Dockerfile + compose + Postgres container | ✅ |
| 5 — Backend `.env.dev`, `.env.prod`, `.env.example` | ✅ all three in `node-service/` |
| 6 — Root `docker-compose.dev.yml` + `.prod.yml` with `env_file:` | ✅ both |

The brief's four "crucial points" for the compose files are all present: spawn order
(`depends_on`, gated on a `pg_isready` healthcheck in prod), which env files are used,
port/variable forwarding, and attached volumes (`db_data`).

**This settled the root-`.env` question.** Task 5/6 describe "`.env` files for development
and production", so renaming root `.env.dev` → `.env` for Compose convenience was dropped
in favour of keeping the dev/prod pair and passing both flags explicitly.

### Phase C — remaining — mostly ❌ NOT STARTED

| # | Item | Code | Verified | Notes |
|---|---|---|---|---|
| 8 | `db.ts` singleton | ✅ | ✅ | `Database` class, private constructor, idempotent `init()`, `getInstance()` that throws by name. 4 new unit tests for the guard, **plus** a real end-to-end run — the repository has no test coverage, so the suite alone would have proved nothing. |
| 8a | Project 6 Task 6 write-up | ❌ | — | Graded deliverable, not code. |
| 9 | Node `tests/fixtures/` | ✅ | ✅ | Created by A-gap-2: `tests/fixtures/env.ts` holds the shared env fixtures and the `withEnv` isolated-reimport helper. |
| 10 | Committed build output | ✅ | ✅ | 30 stale `*.test.js` / `*.test.d.ts` / `*.test.js.map` untracked and deleted; `.gitignore` rule verified against a real file. Only `.ts` sources remain under `tests/`. |
| 11 | Docker log rotation | ✅ | ✅ | `x-logging` anchor (json-file, 10m x 3) applied to `backend` and `db` in both compose files. Verified on a **running** container, not just rendered YAML: `docker inspect` reports `{"Type":"json-file","Config":{"max-file":"3","max-size":"10m"}}`. |
| 12 | Jest worker not exiting cleanly | ❌ | — | Seen once in a container run: *"A worker process has failed to exit gracefully and has been force exited."* See below. |
| 13 | `tests/` is outside the tsconfig program | ❌ | — | **NEW, found doing item 10.** `tsconfig.json` is `include: ["src/**/*"]`, so `tsc --noEmit` never typechecks test files — only ts-jest does, at run time. Needs a user decision; see below. |

### Decision revisions

- **Decision 3 was withdrawn.** "ENV required, no default" rested on a misapplied PDF
  quote — a dev default cannot route traffic *to* production. The real risk is the
  reverse: a production deploy missing `ENV` writing into the **dev** database.
  Replaced by keeping `.default('dev')` plus the `ENV_WAS_DEFAULTED` startup warning.
  Sections below still contain the original wording; this block is authoritative.
- **Decision 6 (sequencing) was broken deliberately.** Phase B item 6 (Python config) was
  done during Phase A, because the root `.env` contract changed underneath it and leaving
  it would have broken the Python service. The rest of Phase B is genuinely not started.
- **Tutor mode was suspended** for the `[2.13.0]` and `[2.14.0]` work at the user's
  explicit request. The Context section below still says Claude does not write the code;
  that was true when written and is no longer.

### Re-verify

```bash
cd node-service && npx tsc --noEmit && npm test          # expect clean, 159/159
npx jest tests/unit/main/env.test.ts                      # expect 13/13
npm run db:generate                                       # A-gap-1: currently FAILS
docker compose --env-file .env.dev -f docker-compose.dev.yml config | grep POSTGRES_DB
```
Mutation check — the ENV tests must fail when the selection is broken:
```bash
sed -i "s/return env === 'production' ? prodName : devName;/return devName;/" src/main/env.ts
npx jest tests/unit/main/env.test.ts                      # expect 5 failures
git checkout src/main/env.ts
```
Manual ENV check (no Docker), both services — expect two different database names:
```bash
env POSTGRES_USER=u POSTGRES_PASSWORD='p@ss:w/rd' POSTGRES_DB_DEV=firewall_dev \
    POSTGRES_DB_PROD=firewall_prod DB_HOST=localhost DB_PORT=5433 \
    DB_CONNECTION_INTERVAL=1000 DB_MAX_RETRIES=10 ENV=production \
    npx tsx -e "import {config} from './src/main/env'; console.log(config.DATABASE_URI_REDACTED)"
```

---

## Context

> ⚠️ **Historical from here down.** Written 2026-08-18 before any of the work was done.
> Retained for the reasoning; see the checklist above for current state.

A scan of `Cyber Security Project 2 - 2026.pdf` (Environment Configuration) and
`Cyber Security Project - 2026-3.pdf` (Database) against the current repo found that
most requirements are met, but **Project 2 Task 3's core requirement — "two databases,
selected by the `ENV` variable" — is wired to nothing.** The validated config path and
the actual connection path are two disconnected systems, and a module load-order bug
means the validated one has never actually worked outside Docker.

~~**Tutor mode applies.** This is a worklist for *the user* to implement, with Claude
guiding Socratically. Claude does not write the project code.~~ — **superseded:** tutor
mode was suspended at the user's request for the `[2.13.0]` and `[2.14.0]` work.

---

## Decisions locked in (user, this session)

1. **`POSTGRES_*` components are the source of truth.** No whole-URL input variable.
   `env.ts` validates the parts and derives the connection URL. Rationale: the `db`
   container needs the components regardless and cannot consume a URL, so a separate
   `DATABASE_URL` input is duplicated state with nothing detecting drift — and
   components make safe logging structural rather than parse-to-redact.
2. **Config comes from the environment only.** `env.ts` never selects a `.env` file.
   Selecting a file is not the same as selecting a database; if the DB choice were a
   side effect of which file loaded, `env.ts` could not validate or test it. This also
   matches how the compose files already inject config, and mirrors the reasoning
   already recorded in `python-rule-service/src/main/settings.py:10-12`.
3. ~~**`ENV` is required — no default.** A missing `ENV` halts startup, per the PDF's
   error-and-halt rule, rather than silently running dev logging against a dev database.~~
   **WITHDRAWN** — see Decision revisions in the checklist. Kept `.default('dev')` plus an
   `ENV_WAS_DEFAULTED` startup warning.
4. **`ENV`-keyed database selection lives inside `env.ts`**, where it is visible and
   unit-testable without Docker.
5. **The config object exposes a field literally named `DATABASE_URI`**, derived from the
   validated components. Resolves the conflict with Project 6 Task 2 / Project 2 Task 3,
   both of which name `DATABASE_URI`: those are read as describing what configuration
   *provides*, not which env var must exist — backed by Project 2's own phrasing,
   *"its **derivatives** that were selected and validated at env.ts."* Applies to both
   services (`config.DATABASE_URI` in Node, `settings.DATABASE_URI` in Python). Keeps the
   safe-logging and drift properties while satisfying the specs' vocabulary.
6. **Sequencing: all Node items first (Phase A), then the Python block (Phase B).**
   Python config and its pytest suite are built together, after Node is coherent.

---

## Root cause: two config paths, and only the unvalidated one works — ✅ FIXED in `[2.13.0]`

> This section describes the state *before* the fix. Line references are to the old
> `env.ts` and no longer resolve. All four consequences below are resolved.

| Path | Where | Validated? | Actually connects? |
|---|---|---|---|
| `DATABASE_URL` | `index.ts:24`, `drizzle.config.ts:9`, `migrate.ts:7`, `seed.ts:8`, `scripts/test-connection.ts:7` | ❌ raw `process.env`, cast `as string` | ✅ **yes** |
| `DATABASE_URI_DEV`/`_PROD` → `config.DATABASE_URI` | `env.ts:12-13,38-39,46-47` | ✅ zod | ❌ **no** — only read at `index.ts:54`, in a log line |

**The load-order bug that hid this.** `tsconfig.json` is `"module": "commonjs"`, so
`index.ts` compiles its imports to `require()` calls in source order:

- Line 1 — `import { config } from './env'` → runs `loadConfig()` immediately
- Line 18 — `import "dotenv/config"` → populates `process.env` **afterward**

So under `npm run dev`, `env.ts` reads `process.env` *before* dotenv loads the `.env`
file, sees nothing, and every value falls through to a default. That is why the wrong
`mongodb://` defaults went unnoticed — **they are what the app has been running on.**
Meanwhile `process.env.DATABASE_URL` at `index.ts:24` is read inside `main()`, after all
imports resolve, so it *does* see the file. Hence the split.

**Consequences to fix:**
1. The `ENV`-based ternary at `env.ts:46-47` computes a value that never reaches `initDb()`.
2. `index.ts:54` logs `config.DATABASE_URI` — the unused mongodb default — while the
   process is connected to Postgres. The startup log actively lies.
3. Nothing halts. `process.env.DATABASE_URL as string` yields `undefined` when unset;
   `.optional().default()` and `process.env.X || '...'` (`env.ts:37-41`) mean no missing
   variable ever stops startup.
4. 🔴 **Security:** once the log line reports the *real* URI it prints
   `postgresql://user:PASSWORD@db:5432/...` — same class as the already-fixed
   plaintext-passwords-in-query-logs bug. Component-based config prevents this by design.

---

## Worklist

> ⚠️ **Status markers below (🔴/🟠/🟡/🟢) are the original priorities, not current state.**
> Phase A items 1–5 are all implemented as of `[2.13.0]`; item 1 turned out to be
> misdiagnosed (see A-gap-1) and item 2's "ENV required" bullet was withdrawn. The
> checklist at the top of this file is the authoritative status.

## Phase A — Node service (Projects 2 & 3)

### 1. Fix dotenv load order — 🔴 do this first
Nothing else can be verified while config silently reads empty. Candidate approaches to
choose between and justify:
- `dotenv.config()` at the top of `env.ts` itself, before the schema runs — makes any
  consumer that imports `env.ts` get fully-loaded config regardless of import order.
- `import "dotenv/config"` as the literal first import of `index.ts`, before `./env`.
- Node's native `--env-file` flag (check the version support) or `-r dotenv/config` in
  the npm scripts.

**Prompt:** Which of these still works when `migrate.ts` or `seed.ts` is the entry point
instead of `index.ts`? That question mostly answers it.

### 2. Rebuild `env.ts` around components — 🔴
- Validate `POSTGRES_HOST`, `POSTGRES_PORT` (range-checked), `POSTGRES_USER`,
  `POSTGRES_PASSWORD`, `POSTGRES_DB` individually. Drop `DATABASE_URI_DEV`/`_PROD` and
  their `mongodb://` defaults entirely.
- Derive and export the connection URL. **Percent-encode** the fields that need it —
  a password like `p@ss:word` breaks a naive template literal. Work out which fields
  require `encodeURIComponent` and why.
- `ENV` required, no default. Remove the `process.env.X || '...'` fallbacks at
  `env.ts:37-41`; keep only defaults that are genuinely safe (`PORT=3000` is defensible,
  a database is not).
- Remove the `as string` casts at every `process.env` read site — that cast is what
  silences the type system.
- Implement the `ENV`-keyed database selection here.

**Prompt:** The PDF asks *"What if a table needs to be changed but still preserve the
flexibility and selection privilege of the ENV?"* — what does that suggest config should
hold *besides* the connection values?

### 3. Point every consumer at validated config — 🔴
`index.ts:24`, `migrate.ts:7`, `seed.ts:8`, `scripts/test-connection.ts:7` read from
`env.ts`, not raw `process.env`.

**Open question — `drizzle.config.ts:9`.** The `drizzle-kit` CLI (`npm run db:generate`)
never boots your app. Can it import `env.ts`, or must it stay on `process.env`? Decide
deliberately and write down the reason.

### 4. Reconcile the environment contract — 🟠
`DATABASE_URL` disappears as an input, so update `node-service/.env.example`,
`docker-compose.dev.yml:37`, and `docker-compose.prod.yml:21` (both currently assemble
the URL in YAML — that job moves into `env.ts`). Root `.env.example` already holds the
`POSTGRES_*` components and becomes the single contract.

### 5. Stop logging credentials — 🔴 security
`index.ts:54` must not emit a password. With components this is easy: log host, port,
and database name. Compare with `QueryLogger.ts`, which already solves the analogous
problem by logging parameter *count*, not values.

---

## Phase B — Python service (Project 6). Start only after Phase A is coherent.

### 6. Python service: mirror the config decisions — ✅ DONE in `[2.13.0]`
> Done out of sequence, during Phase A: the root `.env` contract changed underneath the
> Python service, so leaving this would have broken it. Text below is the original ask.

`settings.py` currently takes a flat `DATABASE_URI` env var and has **no `ENV`-keyed
selection**. Per decision 5, invert it: take `POSTGRES_*` components as the validated
inputs and expose a derived, immutable `settings.DATABASE_URI`. Add the `ENV`-keyed
selection Project 6 Task 2 requires (*"Select the correct environment-specific
resources"*; *"Development must never accidentally connect to production resources"*).
`frozen=True` and the no-`os.environ`-after-startup property already satisfy the rest of
Task 2 — keep them.

### 6a. Python: pytest and the Task 5 test suite — 🔴 NEW, from Project 6
`pytest` is **not in `requirements.txt`, not installed, and there are zero test files**;
`tests/unit`, `tests/integration`, `tests/fixtures` exist but are empty. Project 6 Task 5
requires all four of:
- Invalid environment configuration prevents startup
- The application use case can store a valid rule through the repository port
- Domain and application tests do **not** require PostgreSQL
- The database adapter is covered by an integration test against the dev/test database

The first bullet tests exactly the config work in item 6, so build them together.

### 6b. Python: trusted types in the use case — 🔴 NEW, from Project 6
`add_ip_rules_use_case.py:11` is `execute(self, values: list[str], ...)` — this is
verbatim the **"Too Loose"** column of Project 6's own table (page 4), which names
`values: NonEmptyList<RuleValue>` as Expected and `values: RuleValue[]` as Too Loose.
Two distinct problems:
- **No non-empty guarantee.** FIREWALL_RULES already prescribes the Python form:
  `conlist(min_length=1)` or an explicit boundary check.
- **Validate-then-discard.** Line 16 constructs `IPv4Address(value)` purely for its
  exception side effect and throws the object away, then passes the raw `str` on to
  `FirewallRule`. Project 6: *"After validation, convert raw input into trusted domain
  objects."* The trusted object is built and dropped on the floor.

**Prompt:** If `execute` took already-validated `IPv4Address` objects, where would the
validation move to — and is that the boundary Project 6 means?

### 6c. Python: `id=0` sentinel and loose entity typing — 🟡 NEW
`add_ip_rules_use_case.py:28` passes `id=0` with the comment "Postgres auto-generates
this", against `entities.py:9` `id: int`. FIREWALL_RULES explicitly forbids this:
*"A value that may legitimately be absent uses `Optional[T]`/`T | None` rather than a
sentinel like `-1` or `\"\"`."* Also `entities.py:13` is `value: str | int`, loose enough
that a port number and an IP are indistinguishable by type.

**Prompt:** What distinguishes a rule that hasn't been persisted yet from one that has?
Should those be the same type?

### 7. Python service: the `console.log` override equivalent (Task 4.2) — 🟡
`logger.py` has no counterpart to `Logger.ts`'s `console.*` interception.
**Prompt:** What's the Python equivalent of "everything printed goes through my logger"?
Does `PrintLoggerFactory` help or hinder? What about libraries using stdlib `logging`
rather than `print` — does `structlog` document a way to absorb those?

---

## Phase C — remaining gaps, either service

### 8. `db.ts` singleton (Project 3 theory) — ✅ DONE (2026-08-18)
`export let db` replaced by a `Database` class with a private constructor and static
state. Both briefs name Singleton as the pattern for "a single instance of an object is
needed", and a pooled connection is the textbook case — a second pool opened because two
modules each initialised one wastes connections against a server with a hard limit.

Two concrete defects fixed, not just a pattern applied:
- `db` was `undefined` until `initDb()` resolved and nothing stopped earlier use. The
  failure read *"Cannot read properties of undefined (reading 'insert')"* from inside a
  repository — the symptom, with the cause hidden. `getInstance()` now throws
  *"Database has not been initialised. Call Database.init() during startup…"*.
- Calling the initialiser twice silently replaced the handle and leaked the first pool.
  `init()` is idempotent.

10 call sites in `PostgresRuleRepository`, plus `index.ts` and `seed.ts`.

**Verification mattered here more than usual: `PostgresRuleRepository` has no test
coverage** — the suite runs against `InMemoryRuleRepository` throughout, so a green
155/155 would have said nothing about this change. So:
- 4 new unit tests (`tests/unit/adapters/database/Database.test.ts`) covering the guard,
  each loading its own module copy via `jest.isolateModules` since the instance is static.
- A real end-to-end run: migrate → seed → start the server → `POST /api/firewall/ips` →
  **read the row back directly out of psql**, not from the API response. Then confirmed
  the server log contains exactly one "Database connected successfully", proving `init()`
  ran once for the process.
- Test data deleted afterwards.

### 8a. Project 6 Task 6 — architecture check (written deliverable) — 🟡
Trace the migrated Add IP insertion from the Python entry point to the database and be
able to explain: which code is domain / application / adapter / main, why SQLAlchemy does
not belong in the domain, and which responsibilities stay in Node until Phase 7. Not code
— but it is a graded task, and it lands naturally in `docs/AI convestion.txt`.

### 9. `tests/fixtures/` (Node) — ✅ DONE in `[2.14.0]`
PDF Task 2's structure list names `fixtures/`. Created as a side effect of A-gap-2:
`tests/fixtures/env.ts` holds the shared environment fixtures and the `withEnv`
isolated-reimport helper. Original follow-up still open: do the *existing* tests hold
inline mock data that should move there too?

### 10. Committed build output — 🟢
`node-service/tests/` tracks compiled `*.test.js`, `*.test.d.ts`, `*.js.map` beside the
`.ts` sources. Should build artifacts be in git?

### 12. Jest worker not exiting cleanly — 🟡 NEW (2026-08-18)
A container test run ended with *"A worker process has failed to exit gracefully and has
been force exited. This is likely caused by tests leaking due to improper teardown."*
All 155 tests passed; the warning is about teardown, not assertions.

What is known, and what is not:
- First seen in a **container** run (`/app/...` paths in the stack traces).
- Did **not** appear in the next host run — but **did** appear in a later host run of the
  full suite. So it is **intermittent, not container-specific**. Earlier note to the
  contrary superseded.
- `npx jest tests/integration --detectOpenHandles` on the host reported **no** open
  handles, so the Express server and the rate-limiter timer are cleared as suspects
  there — the obvious candidates are not it.
- Intermittency plus a clean `--detectOpenHandles` on the likeliest suite suggests a race
  in teardown rather than a permanently-held handle.

Why it matters beyond tidiness: on CI a hung worker surfaces as a timeout rather than a
clear failure, and a handle leaked in tests often points at a resource production code
does not release either.

**Next step:** run the *full* suite with `--detectOpenHandles` (not just integration),
and if it stays clean on the host, run it inside the container to see whether it only
reproduces there.

### 13. `tests/` is outside the tsconfig program — 🟡 NEW (2026-08-18), needs a decision
Found while doing item 10, investigating where the stale `.js` artifacts came from.
`node-service/tsconfig.json` declares `include: ["src/**/*"]` with `rootDir: ./src`, so
**no file under `tests/` is part of the tsc program.** Consequences:

- `npx tsc --noEmit` — the command used throughout this plan as the typecheck gate —
  has never checked a single test file. Only ts-jest typechecks them, at run time.
- Editors fall back to a default config for those files, which is why editing
  `tests/fixtures/env.ts` produced *"Cannot find name 'process'"* and *"Cannot find name
  'jest'"* diagnostics while `tsc --noEmit` reported clean. Those diagnostics were real,
  not IDE noise, and were wrongly dismissed as transient at the time.
- It also explains the artifacts: they cannot have come from `npm run build` under this
  config, so they are leftovers from an older one that emitted in place.

**Not fixed here — it is a design decision, not cleanup.** The usual answer is a second
`tsconfig.test.json` extending the base with `include: ["tests/**/*", "src/**/*"]`, and a
typecheck script that runs both. That would put the test files under the same strictness
as `src`, which may surface errors that currently only ts-jest tolerates. Deciding how
strict to be about test code is the user's call.

### Performance note — tests are 4x slower in the container
Measured 2026-08-18 on the same 155 tests: **433s in the container vs 107s on the host.**
Individual tests are milliseconds; the cost is file I/O through the Windows bind mount —
the same slowness that forces `nodemon --legacy-watch` in the dev compose. The suite
needs no database (`POSTGRES_*` are optional and the config tests build their own
environment), so containerising it buys nothing. This is the concrete argument for the
hybrid local-dev path under discussion in A-gap-1.

### 11. Docker log rotation — ✅ DONE (2026-08-18)
Was the one loose end in the stdout-logging defence: the argument is *"the platform
manages the log file for us"*, which only holds if the platform is told to manage it.
Docker's default `json-file` driver has no size limit, so an unconfigured long-running
container grows its host-side log until the disk fills.

Both compose files now define an `x-logging` anchor (`json-file`, `max-size: 10m`,
`max-file: 3` — 30MB ceiling per service) applied to `backend` and `db`. An anchor rather
than four copies, since a rotation policy duplicated in four places is one that drifts.

Verified by direct observation rather than by reading the YAML back: the `db` container
was recreated and `docker inspect` reports
`{"Type":"json-file","Config":{"max-file":"3","max-size":"10m"}}`.

---

## Project 6 (Python Rule Builder Foundation) — scan result

Status against its own tasks:

| Task | Status |
|---|---|
| 0 — Python env, 3.11+, venv, deps file | ✅ Python 3.14.2, `venv/`, `requirements.txt` |
| 1 — Structure (`domain`/`application`/`adapters/outbound/persistence`/`main`, `tests/{unit,integration,fixtures}`) | ✅ all dirs present |
| 2 — `pydantic-settings`, ENV / DATABASE_URI / LOG_LEVEL, halt on invalid, no `os.environ` after | ✅ as of `[2.13.0]` — `database_name` property + `model_validator` added the ENV-keyed selection |
| 3 — `structlog` + `ApplicationError(code, message)` | ✅ `logger.py`, `errors.py` |
| 4 — SQLAlchemy repository port + adapter, insert one rule | ⚠️ code present; end-to-end insert not evidenced |
| 5 — `pytest` unit + integration tests | ❌ **entirely missing** |
| 6 — Architecture check (trace Add IP, explain layers) | ❌ written deliverable, not produced |

### ✅ RESOLVED: `DATABASE_URI` vs. decision 1

Project 6 Task 2 names **`DATABASE_URI` — "PostgreSQL connection string for the selected
environment"**, and Project 2 Task 3 says the same for Node (*"the string that is used to
connect to the database with url and port"*). Read literally, both name a whole-URL input
variable, contradicting decision 1.

Resolved by **decision 5**: components stay as the env-var inputs; each config object
exposes a derived field named `DATABASE_URI`. The specs are read as constraining what
configuration *provides*, not which env var must exist — supported by Project 2's own
word *"derivatives."* This should be stated explicitly in the docs entry so the
interpretation is on record rather than implicit.

### What Project 6 *reinforces*

- **Decisions 3 and 4 get stronger.** *"Select the correct environment-specific
  resources"* and *"Development must never accidentally connect to production resources"*
  are direct support for required-`ENV` and in-code ENV-keyed selection.
- **Decision 2 is confirmed verbatim.** *"Do not access `os.environ` throughout the
  application after the settings object has been created"* and *"Export one immutable
  configuration object"* — `settings.py` already satisfies both (`frozen=True`).

### Process requirement (Project 6, page 5)

GitHub Flow is mandated: focused branch, small commits, PR, merge only when coherent.
Current branch is `featuer/python-task` (typo in name, and broad in scope). Consider
narrower branches per worklist item rather than one omnibus branch.

---

## The production-log-file deviation — resolved as: keep stdout

PDF Task 4.1 wants prod logs in a file; both services write structured JSON to stdout.
This is the better call and stays: a file *inside* a container is lost on redeploy,
while Docker's `json-file` driver already persists stdout host-side, outside the
container lifecycle. The dev/prod split the PDF is really teaching (human-readable vs.
machine-parseable) is satisfied. Item 11 closes the only gap in that defense.

---

## Verification — original criteria, with outcomes

| Criterion | Outcome |
|---|---|
| **Load order** — config reflects the env file, not defaults | ❌ **moot and worse than expected** — dotenv reads `.env`, which exists nowhere. See A-gap-1. |
| **Halt on missing config** — clear error, non-zero exit | ✅ both services; error names the missing variable |
| **ENV selection reached** — `dev` and `production` hit different databases | ✅ both services, by hand and by test |
| **Grader test** — provable by unit test, no Docker | ✅ `tests/unit/main/env.test.ts`, mutation-verified |
| **Encoding** — password with `@` and `:` still connects | ✅ URI boundaries intact with `p@ss:w/rd#1` |
| **No credential leak** — password absent from startup output | ✅ redaction by construction; also fixed a real leak in `seed.ts` |
| **Regression** — `npm test`, `tsc --noEmit` | ✅ 159/159, clean |
| **Docker path** — `npm run docker:dev` reaches a healthy backend | ❌ **never run.** Compose interpolation checked; the stack was not started. |
| **CLI path** — `db:generate`, `db:migrate`, `db:seed` still work | ❌ **`db:generate` confirmed failing**; the other two never run. See A-gap-1. |
| **Python** — `pip-audit`, halts on missing var | ✅ both |

## Documentation (FIREWALL_RULES.md — mandatory, not optional)

Before declaring this done:
- Append a session entry to `docs/AI convestion.txt`
- `CHANGELOG.md` entry
- Run the **Security Audit** section as its own explicit step (`npm audit`, `pip-audit`,
  plus the category checklist) — item 5 is already a confirmed finding for it
