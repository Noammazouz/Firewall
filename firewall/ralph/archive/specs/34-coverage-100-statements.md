# Spec 34 — Item 7, second half: 100% Jest statement coverage

**Completion promise:** emit literally `<promise>COVERAGE-100-COMPLETE</promise>` — the tags are required.
· **Max iterations:** 30

**Depends on spec 33, Reviewed.**

## Why this exists

Plan of record, item 7: *"Stage 5 asks for 100% statements. Measured now: **85.47%** (`npx jest
--coverage`, 454 tests passing). Do this after items 1-6, which add code."* Specs 26–33 changed the code;
re-measure, then close every gap **with tests**. Also closes carried row 25 (`PostgresRuleRepository` reads
had no automated Node test).

Plan rulings this spec executes: **18** (tests, never exclusions), 10 (from this spec on, 100% statements is
part of G3), 29.

## Rules for this spec

- **No exclusion, no ignore.** `collectCoverageFrom` is unchanged except for the threshold below;
  `grep -rn "istanbul ignore\|c8 ignore\|v8 ignore" node-service/src` → `0`.
- **Coverage is not proof** (PROMPT.md). Every file this spec newly covers gets **one mutation** that
  turns one of the new tests red. A test that only executes a line without asserting its effect is a
  finding.
- **Production code does not change to make it testable**, except a seam that is the minimum needed (e.g.
  an injectable clock or `Database` factory) — each listed under G9 with why, and none changes behaviour
  (existing tests unchanged).
- New tests only; no existing test edited.

## What to cover — re-measure first, then the plan's table

Run `npx jest --coverage 2>&1` and paste the per-file table. The plan's gaps (8 Dec; line numbers will
have moved — use the fresh table):

| File | How to cover (plan) |
|---|---|
| `adapters/out/persistence/PostgresRuleRepository.ts` | `jest.mock` the `Database` module so `select().from().where()` returns rows; test `findAll`, `findByType`, the port-to-number conversion in `toDomain`, and (spec 32) `direction` |
| `adapters/database/connectWithRetry.ts` | Mock `postgres`; fail N times, then succeed; Jest fake timers; cover the backoff branch and the give-up path |
| `adapters/database/db.ts` | Same mock; cover init and `getInstance` before init |
| `adapters/database/QueryLogger.ts` | Call its `logQuery` directly — and assert it logs **no parameter values** (the P8 "plaintext passwords in query logs" bug — `CLAUDE.local.md`) |
| `main/Logger.ts` | Load it under `ENV=production` via `tests/fixtures/env.ts`; call each overridden `console.*`, `restoreConsole`, and `formatMessage` with a circular object (fails `JSON.stringify`); restore the console after every test |
| `adapters/in/http/middleware/errorHandler.ts` | Specs 26, 27, 33 should have closed it — confirm |
| `main/env.ts` | Spy on `process.exit` and load with an invalid `PORT` to hit the ZodError path |
| `server.ts` CORS branch, `RulesController.ts`, `RabbitMqCommandPublisher.ts`, `domain/errors/*` | CORS rejection with a foreign `Origin`; the remaining controller branches; the publisher error paths |

**CORS rejection:** today `callback(new Error('Not allowed by CORS'))` reaches `errorHandler`'s generic
branch — so a foreign `Origin` probably gets **500**. Pin what it does today in the test; if it is a 500,
write a **Question** (a 403 `CORS_ORIGIN_DENIED` is the usual answer) — do **not** change it in this spec.

## The threshold

Add `coverageThreshold: { global: { statements: 100 } }` to `node-service/jest.config.js` — the **only**
change to that file (`git diff <start>..HEAD -- node-service/jest.config.js` shows that one block). From now
on `npx jest --coverage` fails below 100 and G3 runs it.

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 33 Reviewed (paste the line).
2. ☐ Fresh per-file table at the start (paste) and at the end.
3. ☐ `npx jest --coverage 2>&1 | grep "All files"` → `All files | 100 |` in the `% Stmts` column (paste the
   line exactly).
4. ☐ `npx jest --coverage --coverageThreshold='{"global":{"statements":100}}'` exit 0; **mutation of the
   gate:** comment out one new test → exit ≠ 0 with `Jest: Coverage for statements (NN%) does not meet "global"
   threshold (100%)` (this Jest version's wording; amended by the spec 34 review, 2026-12-13); revert.
5. ☐ `grep -rn "istanbul ignore\|c8 ignore\|v8 ignore" node-service/src | wc -l` → `0`;
   `git diff <start>..HEAD -- node-service/jest.config.js` → only `coverageThreshold` (paste).
6. ☐ **One mutation per newly covered file** (table: file · one-line mutation · the test that went red ·
   green after revert); `git diff --stat` clean after each.
7. ☐ `QueryLogger` logs no parameter values: the test passes a parameter list containing a password-like
   string and asserts it is absent from every logged argument (paste the test name and its pass).
8. ☐ Every seam added to production code listed (G9) — or "none" with `git diff <start>..HEAD --stat -- node-service/src` pasted.
9. ☐ `git diff <start>..HEAD -- '*test*' | grep -E '^-[^-]'` → empty (new tests only).
10. ☐ The CORS result pinned, and the Question written if it is a 500.
11. ☐ `docs/TESTING.md` and README state 100% statements and the new counts; every subtotal re-added.
12. ☐ Full gates G3 **including `npx jest --coverage`**, audits vs the phase baseline; G1–G10.

## Out of scope

Branch / function / line coverage targets (the plan asks for statements); Python coverage; changing CORS
behaviour (Question only); `tests/system/` (spec 35).

## If blocked

A file cannot reach 100% without changing behaviour or adding an exclusion → Question + Blocked, naming
the line and why.
