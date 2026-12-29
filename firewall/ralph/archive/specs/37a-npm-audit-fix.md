# Spec 37a — Q23: `npm audit fix` (no `--force`), accept the rest

**Completion promise:** emit literally `<promise>AUDIT-FIX-COMPLETE</promise>` — the tags are required.
· **Max iterations:** 10

**Depends on spec 36, Reviewed.** Placed before spec 37 so the close-out audit starts from the lower count.

## Why this exists

Spec 36's run found full `npm audit` at **20 moderate** (phase baseline 19): a new `semver` advisory
(GHSA-rfgr-cjwv-66j6, ReDoS in range parsing, 6.0.0–6.3.1 || 7.0.0–7.8.5), dev-only, lockfile untouched —
advisory-database drift. The reviewer then found (2026-12-16, read-only `npm audit --json`) that `semver` and
most of the older advisories (`glob`, `test-exclude`, the jest chain) report `fixAvailable: true` — **no**
`--force` needed; only `nodemon` → `minimatch` reports `isSemVerMajor: true`. `semver` 7.8.6 is published.

**User ruling Q23 (2026-12-16):** *"Q23: npm audit fix without --force in a spec 37a, accept the rest"*. This
spec executes that ruling. It is the **one** dependency change this phase allows (ruling 28 is satisfied by the
ruling); nothing beyond what `npm audit fix` itself writes.

Reviewer's dry-run at bc44a13 (`npm audit fix --dry-run`, lockfile unchanged after it):
`added 31 packages, changed 3 packages, and audited 585 packages`. The 31 are transitive (lockfile only); this
spec makes the implementer **name** them and prove production is untouched.

## What to do

1. In `node-service/`: record BEFORE (criterion 1), then run **`npm audit fix`** — exactly that, **no
   `--force`**, no other flag, no manual edit of `package.json` or `package-lock.json`.
2. Prove what changed (criteria 2–4) and that nothing else did (criteria 5–7).
3. **Accept the rest, in writing:** every advisory still reported after the fix gets one line in
   `ralph/fix_plan.md` "Notes for the next iteration" under "Accepted (Q23)": package, advisory id, dependency
   path, why it is not reachable in production (`--omit=dev` count), and why its fix is breaking
   (`fixAvailable.isSemVerMajor`). Spec 37's CHANGELOG and close-out audit use this list.
4. Update the **"Audit baseline"** paragraph in `ralph/fix_plan.md` (below the "Human / pre-loop prerequisites"
   table): add a dated line "re-measured in spec 37a (Q23): full `npm audit` **N moderate** …, `--omit=dev` **0**,
   `pip-audit` **clean**" with the measured N. Do not delete the earlier text (history).

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 36 Reviewed (paste the line). BEFORE, in `node-service/`, pasted verbatim:
   `npm audit 2>&1 | tail -1`;
   `npm audit --json | node -e "<prints one line per vulnerability: name, severity, isDirect, fixAvailable>"` (source inline);
   `npm ls semver --all` (versions only);
   `npm ls --omit=dev --all --parseable | sort > <scratch>/prod.before` and its line count.
2. ☐ `npm audit fix` output, verbatim (its `added / changed / removed` summary line at least). Then
   `git diff --stat -- node-service/package.json node-service/package-lock.json` (paste).
3. ☐ **`package.json`:** `git diff -- node-service/package.json` pasted. If it changed: no dependency **name**
   added or removed in `dependencies` / `devDependencies` (show it with a `node -e` comparing the key sets before
   and after — source inline), and every changed range stays in its **major**. Any other change → revert
   (criterion "If blocked").
4. ☐ **Lockfile, every change named:** a `node -e` (source inline) that reads
   `git show <start>:node-service/package-lock.json` and the working file and prints, per `packages` entry,
   `added <path>@<v>`, `removed <path>@<v>` or `changed <path> <old> -> <new>`, plus a line flagging any change
   that crosses a major version. Paste the full output; its counts match criterion 2's summary line. Every
   added entry is **dev** (`"dev": true` in the lockfile) — print the count of added entries without it → `0`.
5. ☐ **Production tree unchanged:** after the fix, the same `npm ls --omit=dev --all --parseable | sort` →
   `diff <scratch>/prod.before <scratch>/prod.after` → **no output** (paste the command and the empty result).
   `npm audit --omit=dev` → `found 0 vulnerabilities`.
6. ☐ **AFTER:** `npm audit 2>&1 | tail -1` (the new count N, pasted); the same per-vulnerability `node -e` as
   criterion 1; `npm ls semver --all` → every `semver` 7.x is **≥ 7.8.6** (or the advisory is otherwise gone —
   say which). GHSA-rfgr-cjwv-66j6 no longer listed: `npm audit 2>&1 | grep -c "GHSA-rfgr-cjwv-66j6"` → `0`
   (control: the same grep on criterion 1's saved BEFORE output → ≥ 1). N ≤ 19.
7. ☐ **Nothing else changed:** `git diff --stat <start>..HEAD -- . ':!node-service/package-lock.json'
   ':!node-service/package.json' ':!docs/AI convestion.txt' ':!ralph/fix_plan.md'` → no output (paste).
8. ☐ **The toolchain still works on the new lockfile:** `npx tsc --noEmit`; `npx tsc -p tsconfig.scripts.json`;
   `npm run lint` (0 errors, warnings ≤ 10, the baseline); `npm test` → 585 / 41 suites (unchanged — no test
   file touched); `npx jest --coverage` → `All files | 100 |`; with the stack up, `npm run test:system` → pass.
   In a container: `docker compose --env-file .env.dev -f docker-compose.dev.yml build backend` succeeds, and
   `docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm test` → 585 passed (the image's `npm ci`
   uses the new lockfile). Python unchanged: `pip-audit -r requirements.txt` clean, `pytest tests/unit -q` 613.
9. ☐ "Accepted (Q23)" notes written (What to do §3) and the "Audit baseline" paragraph updated (§4) — paste both
   as committed.
10. ☐ G1–G10. G6 with **every command and every same-pattern control written out in full on its own line**,
    exactly as run, with its count and the commit it was taken at (spec 36 review finding 2); row 7 pastes the
    full body of its count-only secrets script; row 10 (Dependencies) is this spec's criteria 1–6. No evidence
    may refer to a file outside the repo (a scratchpad file's **content** is pasted, not its name).

Commit: `chore(deps): npm audit fix, lockfile only (spec 37a, Q23)` for the lockfile (+ `package.json` only if
criterion 3 allowed it), then `docs(ralph): …` for the log and `fix_plan.md`.

## Addendum — Q25 (A), user ruling 2026-12-16: "Q25 A"

Criterion 8's container run cannot reach 585 without a `docs` mount (spec 36's `postmanCollection.test.ts` reads `../docs/postman`).
The **one** permitted change outside the package files: `docker-compose.dev.yml` — `./docs:/docs:ro` (+ one comment line) on the `test`
and `test-debug` services, next to the `./contracts:/contracts:ro` line (the Q5 shape). Criterion 7 therefore also excludes
`docker-compose.dev.yml`, and its diff must show only those 4 added lines (`git diff <start>..HEAD -- docker-compose.dev.yml | grep -E '^[+-][^+-]'`).
Criterion 8's `run --rm test` → 585 passed is then measured on the plain command (no `-v`).

## Addendum — Q26 (A), user ruling 2026-12-16 (spec 37a review): "Accept, carry to 37"

The full `run --rm test` is not reliably green on this machine for a reason outside this spec: wall-clock test timeouts under the
container's bind-mount load (spec 28 review N1), reproduced on an image built from the **pre-fix** lockfile. Criterion 8's container
line is therefore met when: the plain command runs **all 41 suites / 585 tests** (no ENOENT, no suite missing); every failure is a
`Exceeded timeout` or a teardown error; **each failing suite passes when run alone** with `run --rm test npx jest <file>`; and the same
failure class is shown on the pre-fix lockfile. The flake is carried 🟡 to spec 37 (its addendum Q26).

## Out of scope

`npm audit fix --force`; upgrading `nodemon` or any other package by hand; changing any range in
`package.json` yourself; `npm update`; Python dependencies (`pip-audit` is clean); the Dockerfile; any test or
`src/` change. A test that goes red after the fix is **not** fixed in the test — see below.

## If blocked

If `npm audit fix` changes a dependency name in `package.json`, crosses a major anywhere, adds a non-dev
package, changes the production tree (criterion 5), or turns any gate red: restore with
`git checkout -- node-service/package.json node-service/package-lock.json` then `npm ci`, confirm
`npm test` 585 again, write the exact output under **Blocked** and a Question under **Questions**, and stop
without the promise. Never `--force`, never edit a test to fit.
