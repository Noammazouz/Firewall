# Spec 33 — Item 7, first half: remove `ConflictError`, move `seed.ts` out of `src/`

**Completion promise:** emit literally `<promise>COVERAGE-CLEANUP-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 15

**Depends on spec 32, Reviewed** (ruling 10: coverage work starts after every code-adding item).

## Why this exists

Plan of record, item 7: Stage 5 asks for 100% statements; two of the gaps are not missing tests but code
that should not be measured:

- *"`ConflictError` is never thrown anywhere (duplicates are Python's job now): delete it and its
  branch"* — carried row 13's other half (spec 27 gave `NotFoundError` its thrower).
- *"`adapters/database/seed.ts` | 0% | It is a script, not server code: move it to
  `node-service/scripts/seed.ts` (outside `collectCoverageFrom`)."*

Doing these two **structural** changes in their own spec keeps spec 34 to tests only. Plan rulings: **18**,
10, 29.

## What to do

### 1. Delete `ConflictError`

- `grep -rn "ConflictError" node-service/src node-service/tests` (today: the class file and
  `errorHandler.ts` only — re-run and paste). Delete `src/domain/errors/ConflictError.ts`, its import and
  its 409 branch in `errorHandler.ts`. Nothing else in `errorHandler.ts` changes.
- Prove nothing raises it: the grep after → `0` in `src` and `tests`.
- Docs: grep README, `AGENT.md`, `docs/*.md` (not the dated AI log, not CHANGELOG history) for
  `ConflictError` and `409`, update current-tense text. **Do not edit `.cursor/rules/FIREWALL_RULES.md`**
  (it lists `ConflictError` as an example) — write a Note for the user instead.

### 2. Move `seed.ts`

- `git mv node-service/src/adapters/database/seed.ts node-service/scripts/seed.ts`; fix its imports
  (`../src/...`); `package.json` `"db:seed": "tsx scripts/seed.ts"`.
- **It must still be type-checked and linted.** `tsconfig.json` includes `src/**/*` only (and
  `scripts/test-connection.ts` is in the same position today). Either add `scripts/**/*` to `include` —
  only if `npm run build`'s `dist/` layout does not change (paste `ls dist/main` before/after) — or add a
  `tsconfig.scripts.json` that extends the base and is checked by a named command. Say which and why.
  ESLint (`eslint . --ext .ts`) already covers `scripts/` — paste it.
- **The architecture guard keeps its teeth.** `tests/unit/architecture/noRuleWrites.test.ts` scans `src/`
  and allows exactly `adapters/database/seed.ts: insert(usersTable)`. After the move that allowance
  matches nothing and its test "finds exactly the one allowed write" goes red. **Named replacement
  (PROMPT.md, spec 33):** the guard also scans `node-service/scripts/`, and the allowed entry becomes
  `scripts/seed.ts: insert(usersTable)` — the same claim (one allowed write, the dev-user seed), new path.
  Nothing else in that file changes.
- Run the seed: read `seed.ts` first. If it is idempotent against an existing user (upsert / existence
  check), run `npm run db:seed` against the dev db (exit 0, paste). If it is not, do **not** run it —
  state why, and prove it loads with `npx tsx --eval "import('./scripts/seed.ts')"` only if that does not
  execute the insert; otherwise type-check only.
- Docs that name the old path or the command: `docs/QUICK_START.md`, `docs/ARCHITECTURE.md`,
  `docs/SECURITY_AUDIT.md`, README, `AGENT.md` (grep `seed.ts\|db:seed`, update current-tense lines).

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 32 Reviewed (paste the line).
2. ☐ `grep -rn "ConflictError" node-service/src node-service/tests | wc -l` → `0`; `grep -n "409" node-service/src/adapters/in/http/middleware/errorHandler.ts | wc -l` → `0`.
3. ☐ `test -f node-service/src/adapters/database/seed.ts; echo $?` → `1`; `test -f node-service/scripts/seed.ts; echo $?` → `0`;
   `grep -n "db:seed" node-service/package.json` → `tsx scripts/seed.ts`.
4. ☐ The type-check of `scripts/seed.ts` (the command you chose) → 0 errors; `npm run lint` → 0 errors,
   warnings ≤ the post-spec-32 count; `npm run build` → `dist/` layout unchanged (paste).
5. ☐ `npx jest tests/unit/architecture/noRuleWrites.test.ts --verbose` green; the named replacement's diff
   pasted; **mutation:** add a `rulesTable` insert to `scripts/seed.ts` → red; revert.
6. ☐ §2 seed run (or the reason it was not run) pasted.
7. ☐ `npx jest --coverage 2>&1 | grep "All files"` → paste the new `% Stmts` (higher than the spec 26
   baseline; not yet 100 — spec 34).
8. ☐ Docs grep before/after (`ConflictError`, `409`, `seed.ts`, `db:seed`) pasted; the FIREWALL_RULES
   Note written in `fix_plan.md`.
9. ☐ Full gates G3, audits vs the phase baseline; G1–G10.

## Out of scope

New tests for coverage (spec 34); excluding any other file from coverage; editing `.cursor/rules/`.

## If blocked

`seed.ts` cannot move without changing the production image's start command (it does not today — prove
it with `grep -n seed node-service/Dockerfile`) → Question + Blocked.
