# Spec 33 — Item 7, first half: remove `ConflictError`, move `seed.ts` out of `src/`, seed dev automatically

**Completion promise:** emit literally `<promise>COVERAGE-CLEANUP-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 20

**Depends on spec 32, Reviewed** (ruling 10: coverage work starts after every code-adding item).

> **Amended 2026-12-09** for two user rulings in `ralph/fix_plan.md`: **Q9 (A)** — the seed and
> `test:connection` scripts run with `ts-node` (already a devDependency), not `tsx` (in no `package.json`
> since 0af42cc, so `npm run db:seed` fails on any fresh install); **Q10 (A)** — a **dev-only** one-shot
> `seed` compose service, after `migrate`, so a from-zero `up` needs no manual step; `seed.ts` becomes
> idempotent first. Sections 3 and 4 and criteria 10–14 are new; §2 and criteria 3 and 6 changed. Max
> iterations 15 → 20.

## Why this exists

Plan of record, item 7: Stage 5 asks for 100% statements; two of the gaps are not missing tests but code
that should not be measured:

- *"`ConflictError` is never thrown anywhere (duplicates are Python's job now): delete it and its
  branch"* — carried row 13's other half (spec 27 gave `NotFoundError` its thrower).
- *"`adapters/database/seed.ts` | 0% | It is a script, not server code: move it to
  `node-service/scripts/seed.ts` (outside `collectCoverageFrom`)."*

Doing these two **structural** changes in their own spec keeps spec 34 to tests only. Plan rulings: **18**,
10, 29.

Because this spec already moves `seed.ts` and edits `db:seed`, the user put the two seed rulings here
(Q9, Q10). The M1 run (spec 29 re-review) found that a from-zero start leaves the `users` table empty:
every write is then accepted with 202, but the database refuses the rule (`rules.user_id` references
`users.id`) and Python only logs `USER_NOT_FOUND`. In dev, the seed fixes that — today by hand, after this
spec by compose. **Production is not in this spec:** the seed user has a fixed test password and must
never exist there (no seed service, no migration, no image change).

## What to do

### 1. Delete `ConflictError`

- `grep -rn "ConflictError" node-service/src node-service/tests` (today: the class file and
  `errorHandler.ts` only — re-run and paste). Delete `src/domain/errors/ConflictError.ts`, its import and
  its 409 branch in `errorHandler.ts`. Nothing else in `errorHandler.ts` changes.
- Prove nothing raises it: the grep after → `0` in `src` and `tests`.
- Docs: grep README, `AGENT.md`, `docs/*.md` (not the dated AI log, not CHANGELOG history) for
  `ConflictError` and `409`, update current-tense text. **Do not edit `.cursor/rules/FIREWALL_RULES.md`**
  (it lists `ConflictError` as an example) — write a Note for the user instead.

### 2. Move `seed.ts`, run the scripts with `ts-node` (Q9)

- `git mv node-service/src/adapters/database/seed.ts node-service/scripts/seed.ts`; fix its imports
  (`../src/...`).
- `package.json` (Q9 ruling, the command people type does not change):
  `"db:seed": "ts-node <…> scripts/seed.ts"`, `"test:connection": "ts-node <…> scripts/test-connection.ts"`.
  No `tsx` anywhere: `grep -c "tsx" node-service/package.json` → `0`. No new package (ruling 28).
- **They must be type-checked, linted, and actually run.** `tsconfig.json` has `"rootDir": "./src"` and
  `include: ["src/**/*"]`; `ts-node` type-checks, so it can refuse a file outside `rootDir` (TS6059) —
  `tsx` never type-checked, which is why this never showed. Pick one and say why:
  - (a) add a `tsconfig.scripts.json` that `extends` the base, sets `rootDir: "."`, `include: ["src/**/*",
    "scripts/**/*"]`, `noEmit: true`; both scripts use `ts-node -P tsconfig.scripts.json`; the type-check
    command is `npx tsc -p tsconfig.scripts.json`;
  - (b) change the base `tsconfig.json` — only if `npm run build`'s `dist/` layout does not change (paste
    `ls dist/main` before/after).
  ESLint (`eslint . --ext .ts`) already covers `scripts/` — paste it.
- **The architecture guard keeps its teeth.** `tests/unit/architecture/noRuleWrites.test.ts` scans `src/`
  and allows exactly `adapters/database/seed.ts: insert(usersTable)`. After the move that allowance
  matches nothing and its test "finds exactly the one allowed write" goes red. **Named replacement
  (PROMPT.md, spec 33):** the guard also scans `node-service/scripts/`, and the allowed entry becomes
  `scripts/seed.ts: insert(usersTable)` — the same claim (one allowed write, the dev-user seed), new path.
  Nothing else in that file changes. (The seed's new read in §3 is a `select`, which the guard does not
  count.)
- Docs that name the old path or the command: `docs/QUICK_START.md`, `docs/ARCHITECTURE.md`,
  `docs/SECURITY_AUDIT.md`, README, `AGENT.md` (grep `seed.ts\|db:seed\|tsx`, update current-tense lines;
  `SECURITY_AUDIT.md` is a dated snapshot — leave its body, as its header says).

### 3. Make the seed idempotent (Q10, precondition)

Today every run inserts another `Test User` (users 2, 3, …). A compose service runs it on **every** `up`,
so it must become "create user 1 if it is missing":

- One named constant `SEED_USER_ID = 1` (the id every integration test and `X-User-Id: 1` example uses).
- Read first: if a `users` row with `id = SEED_USER_ID` exists → log one fixed line
  (`Seed: user 1 already present - nothing to do`) and exit **0**. Write nothing.
- Otherwise insert as today (same name, role, and the explicit `.returning({ id, name, role })` — never a
  bare `.returning()`, which would fetch the password). If the returned id is **not** `SEED_USER_ID`
  (the table is empty but its sequence has moved on), log a fixed line saying so and exit **1** — never
  leave a user under a different id silently. No sequence manipulation, no explicit id insert.
- Any error → log a fixed message plus the error's `name`/`code` only (never `err.message`, which can carry
  driver text, and never `DATABASE_URI`) and exit **1**, so compose sees the failure. No unhandled
  promise: the top-level call has a `.catch`.
- Explicit return types; no `any`. Logging stays `console` (the script runs outside the app's logger
  setup; the existing lint warnings on this file may stay, but none may be added).

### 4. Dev-only `seed` compose service (Q10)

In `docker-compose.dev.yml` only:

- A `seed` service, modelled on `migrate` (spec 29) and Docker's init-container pattern: the **same build
  as `backend`** (`context: ./node-service`, `target: builder` — the second build is a cache hit; paste
  its time), the **same two volumes** as `backend` (`./node-service:/app` and `/app/node_modules` — the
  `builder` image does not contain `scripts/`, the bind mount provides it), the same `env_file` and
  `DB_HOST`/`DB_PORT`, `command: npm run db:seed`, `restart: "no"`, `logging: *default-logging`,
  `depends_on: migrate: service_completed_successfully` (and `db: service_healthy`). **No ports.**
- `backend` gains `seed: condition: service_completed_successfully` — a failed seed keeps the backend down,
  visibly, as a failed migrate does. Nothing else in `backend` changes.
- A comment above the service: why it exists, why dev only (fixed test password), why idempotent.
- The two services may share their build/env/volume keys through a YAML anchor **only if** `backend`'s
  resolved config is unchanged except the new `depends_on` entry (prove it with an inline `python -c`
  checker over `config --format json` that prints key names and booleans only — **never print `config`
  output**; PROMPT.md "Never print a secret").
- `docker-compose.prod.yml`, both Dockerfiles: **no change**.

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 32 Reviewed (paste the line).
2. ☐ `grep -rn "ConflictError" node-service/src node-service/tests | wc -l` → `0`; `grep -n "409" node-service/src/adapters/in/http/middleware/errorHandler.ts | wc -l` → `0`.
3. ☐ `test -f node-service/src/adapters/database/seed.ts; echo $?` → `1`; `test -f node-service/scripts/seed.ts; echo $?` → `0`;
   `grep -n "db:seed\|test:connection" node-service/package.json` → both `ts-node`; `grep -c "tsx" node-service/package.json` → `0`.
4. ☐ The type-check of `scripts/` (the command you chose) → 0 errors; `npm run lint` → 0 errors,
   warnings ≤ the post-spec-32 count; `npm run build` → `dist/` layout unchanged (paste).
5. ☐ `npx jest tests/unit/architecture/noRuleWrites.test.ts --verbose` green; the named replacement's diff
   pasted; **mutation:** add a `rulesTable` insert to `scripts/seed.ts` → red; revert.
6. ☐ **Seed idempotency on a probe database** (never the dev database's users): create a probe database you
   own in the dev `db` container (e.g. `closeout_seed_probe`, created with `psql` inside the container,
   credentials from the container's own env, never echoed), then:
   `docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm --no-deps -e POSTGRES_DB_DEV=closeout_seed_probe migrate`
   → exit 0; the same with `seed` → exit 0, `SELECT count(*), min(id) FROM users` → `1|1`; `seed` **again** →
   exit 0, the "already present" line, count still `1|1`. Drop the probe; paste `SELECT count(*) FROM
   pg_database WHERE datname='closeout_seed_probe'` → `0`.
7. ☐ `npx jest --coverage 2>&1 | grep "All files"` → paste the new `% Stmts` (higher than the spec 26
   baseline; not yet 100 — spec 34).
8. ☐ Docs grep before/after (`ConflictError`, `409`, `seed.ts`, `db:seed`, `tsx`) pasted; the FIREWALL_RULES
   Note written in `fix_plan.md`.
9. ☐ Full gates G3, audits vs the phase baseline; G1–G10. G6 **Sensitive Data** row: the seed logs no
   password and no connection string (grep of the script's log calls, pasted); `seed` exists only in the dev
   compose file (`grep -c "seed" docker-compose.prod.yml` → `0`, control on the dev file ≥ 1).
10. ☐ `npm run test:connection` runs (host, dev db up) → its normal success output, exit 0.
11. ☐ **Mutations** (red → revert → green, `git diff --stat` clean): (a) remove the "already present" check
    → criterion 6's second `seed` run leaves count `2` (red); (b) make the seed exit 0 on an error →
    a `run --rm --no-deps -e POSTGRES_DB_DEV=<a database that does not exist> seed` exits 0 (red: must be non-zero);
    (c) `backend`'s new `depends_on` condition → `service_started` → the inline checker prints the wrong
    condition (red).
12. ☐ On the dev stack (user 1 already there): `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build`
    → `ps -a seed` shows **exited (0)**, `logs seed` shows the "already present" line, `backend` running, and
    `SELECT count(*) FROM users` is the same number before and after (paste both).
13. ☐ The inline checker over `config --format json` (source pasted in the log): `seed` has no `ports`,
    `restart` = `no`, depends on `migrate` with `service_completed_successfully`; `backend` depends on
    `seed` with `service_completed_successfully`; the prod file's config has no `seed` service.
14. ☐ `python -m pytest -q -rw` (db up) → 653 passed (was "611", which predated specs 31/32; corrected by the spec 33 review) — the integration tests still find user 1.

**Manual — not a loop criterion (REVIEW §7 M6):** from zero (`down -v`), `up -d --build` alone leaves
user 1 (`seed exited (0)`), `pytest -q` green with no manual step; a second `up` adds no user.

## Out of scope

New tests for coverage (spec 34); excluding any other file from coverage; editing `.cursor/rules/`.
**A seed, or any way of creating users, in production** (users and authentication belong with the
carried 🚫 rows 1/1a); replacing the seed's `console` calls with the app logger; a seed for any table but
`users`; any change to the Dockerfiles or `docker-compose.prod.yml`; `down -v` (REVIEW §7 M6 is the user's).

## If blocked

`seed.ts` cannot move without changing the production image's start command (it does not today — prove
it with `grep -n seed node-service/Dockerfile`) → Question + Blocked. `ts-node` cannot run the scripts with
either tsconfig option of §2 without a new package → Question + Blocked (never add `tsx` back).
