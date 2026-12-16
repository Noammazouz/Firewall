# Spec 37 — Item 10: README for setup from zero, and the phase close-out

**Completion promise:** emit literally `<promise>CLOSEOUT-COMPLETE</promise>` — the tags are required.
· **Max iterations:** 20

**Depends on specs 26–36, all Reviewed, every manual check in REVIEW §7 observed (M1–M4), and the user's
rulings on the two open Questions (H6: item 11 AI records; the version number).** If any is still open,
write it under Blocked and do not emit the promise.

## Why this exists

Plan of record, item 10: *"someone with a fresh clone should be able to run the stack. It is also where the
decisions above get written down once."* Plus the phase's own close-out: CHANGELOG (once, here), the
architecture doc's quoted lines re-checked after eleven specs moved them, the plan's closing section.

Plan rulings this spec executes: **21**, 1–6 (written down), 22, 29.

## What to do

### Part A — README (keep today's detail; these go near the top)

1. **Run order from zero**, as one numbered list a newcomer can follow: prerequisites (Docker Desktop,
   Node/Python versions only if the host flow needs them); env files from `.env.example` and each
   service's example (name every file, never a value); `docker compose --env-file .env.dev -f
   docker-compose.dev.yml up -d --build` (the `migrate` service runs itself — spec 29); the users seed
   (`npm run db:seed`, from where, and whether it is needed — **use what M1 found**, REVIEW §7); the health
   check; where to go next (API examples, Postman, tests).
2. **The agent URL the VM uses:** `http://192.168.56.1:3000/api/firewall/rules` — exactly this string, with
   one sentence on what `192.168.56.1` is (the host-only adapter address seen from the VM) and the
   read-limit note from spec 30.
3. **Decisions / deviations** — one table, the seven rows the plan lists, each with *what* and *why* in one
   line and a link to where it lives:

   | Decision | Row must say |
   |---|---|
   | 202 + `operation_id` instead of 201 | writes are accepted, not committed (`docs/ARCHITECTURE.md` "Why 202 ≠ committed") |
   | `user_id` in the command payload | Python scopes every rule SQL by it |
   | `DATABASE_URI` built from parts | `env.ts` / `settings.py` assemble it from `POSTGRES_*` + `DB_HOST`/`DB_PORT` |
   | stdout logging | ruling 2; Docker json-file rotation 10 MB × 3 |
   | `ip` / `domain` / `port` spelling | ruling 1; `?type=` values |
   | mock data dropped | ruling 3 |
   | direction semantics | ruling 4–6: `src`/`dst`/`any`, default `any`; domain/port always `any`; ports match destination only; one IP = one rule |

4. **Production warning**, visible: production must not be deployed while the carried 🚫 blockers are open
   (`X-User-Id` unauthenticated; identity before format) — link the carried list.
5. Every relative link in the README resolves.

### Part B — Close-out

6. **`docs/ARCHITECTURE.md`**: every quoted `file:line` re-checked with `sed -n` (specs 26, 27, 30, 32,
   33 moved lines in `server.ts`, `errorHandler.ts`, controllers, repositories); the diagram gains the
   catch-all 404, the two limiters and the `migrate` step where they belong; §5's failure table gains
   `INVALID_JSON` (400), `PAYLOAD_TOO_LARGE` (413), `ROUTE_NOT_FOUND` (404), the read/write 429s.
7. **`CHANGELOG.md`** — one entry for the phase, version **as the user ruled (H6)**: added (`direction`,
   migrate service, read limiter, system test, Postman), changed (400/413/404 JSON, Node 24 image, write
   limit scope), removed (`ConflictError`, `seed.ts` path). `package.json` version to match.
8. **`docs/plans/closeout-ralph-plan.md`** — closing section "How the loop actually went" in
   `project9-ralph-plan.md`'s format: per spec, passes, what reviews found, why the loop missed it; what to
   keep / change.
9. **The carried list** in `docs/plans/project9-ralph-plan.md` "After Project 9": mark the rows this phase
   closed, each with the spec that closed it — row 12's "500" half (spec 26), row 13 (specs 27 + 33), row
   19's `toDomain` `any` (spec 32), row 25 (spec 34) — and leave the rest open. Re-check each by grep or
   test name, pasted. Rows 1 and 1a stay 🚫.
10. **Item 11:** apply the user's H6 ruling (keep the compiled `docs/AI convestion.txt`, or start
    `docs/ai/` from this point — never rewrite past entries). If the ruling is "drop the rule", that is a
    rules-file change for the user, not the loop — write it as a Note.

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Specs 26–36 Reviewed and M1–M4 observed (paste the `fix_plan.md` lines); H6 rulings pasted.
2. ☐ `grep -c "http://192.168.56.1:3000/api/firewall/rules" README.md` → ≥ `1`.
3. ☐ Decisions table: for each of the seven rows, `grep -n` of a word unique to it in the README (paste
   seven lines); the table sits before the first "API" heading (`grep -n "^## " README.md` pasted).
4. ☐ Run order: `grep -n "migrate\|db:seed\|.env.example" README.md` (paste); no instruction to run
   `alembic upgrade head` by hand in the compose flow.
5. ☐ Links: a one-liner that extracts every relative link from README.md and tests each path exists → `0
   missing` (paste the command and output).
6. ☐ `ARCHITECTURE.md`: every `file:line` pair re-checked (`sed -n` per pair, count pasted: N checked, N
   match).
7. ☐ CHANGELOG entry and `package.json` version match H6; `grep -rn "5\.0\.0" README.md AGENT.md docs/*.md`
   → only dated history.
8. ☐ Carried-list rows marked, each with its evidence command (paste).
9. ☐ Stale-doc grep for every count and name the phase changed (test counts, `ConflictError`, `seed.ts`,
   `node:20`, `RATE_LIMIT`, `500` for malformed JSON) across README, `AGENT.md`, `docs/*.md`,
   `scripts/test-all.*` → only dated history (paste); every subtotal re-added against its total.
10. ☐ Full gates G3 (incl. `npx jest --coverage` = 100, `npm run test:system` with the stack up),
    `"C:/Program Files/Git/bin/bash.exe" ./scripts/test-all.sh` → exit 0; audits vs the phase baseline,
    and a **whole-phase** secret count (tree + history + `git diff <phase start>..HEAD` for both passwords,
    same-pattern control in `.env.dev`); G1–G10.

**Manual — not a loop criterion (REVIEW §7 M5):** someone follows only the README on a clean machine (or
a fresh clone with a fresh volume) and the stack comes up.

## Addendum — Q26 (A), user ruling 2026-12-16 (spec 37a review): "Accept, carry to 37"

The containerised Node suite (`docker compose … run --rm test`) is **not reliably green on Windows bind mounts**: three full runs in
spec 37a gave 584/585, 580/584, 584/585 — wall-clock timeouts only, each failing suite green alone, same on the pre-fix lockfile
(fix_plan Notes, "From the spec 37a review"). README.md (the lines advertising `run --rm test` as the full test suite, at the spec 37a
review: 271 and 712) and `docs/QUICK_START.md` (144) must not promise a green run from it: say the host `npm test` (or
`scripts/test-all.*`) is the gate, and that the container run can show timeouts under load. **No change to the compose command or to
any test** (that needs its own ruling). Evidence in criterion 9's stale-doc grep: `grep -nE "run --rm test" README.md docs/QUICK_START.md`
pasted with the wording next to each hit.

## Out of scope

Any code change (if the README cannot be made true without one, that is a Question); the production
blockers (carried); the kernel repo's README.

## If blocked

Any dependency of this spec open (a spec not Reviewed, an M-check not observed, an H6 ruling missing) →
Blocked, no promise.
