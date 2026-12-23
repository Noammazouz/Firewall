# fix_plan.md — the work queue (stages 13–20)

Take the **first item whose "Implemented" box is unchecked**, if the item before it is **Reviewed**. The implementer ticks **Implemented**, the reviewer
ticks **Reviewed**, the user approves.

Plan: `docs/plans/stages13-20-ralph-plan.md`. Requirements and tasks: `docs/plans/project-review-stages-13-20.md`. The close-out's queue is
`ralph/archive/closeout-fix_plan.md`; specs 06–37a are in `ralph/archive/specs/`.

```text
# implement: new terminal in firewall/, Claude Code with Sonnet
/ralph-loop:ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "<PHRASE>" --max-iterations <N>

# review: new VS Code chat with Opus
Review spec NN per ralph/REVIEW.md.
```

---

## Stage 13 — branch `feature/stage-13-front-end`

- **38** — Environment, baseline, audit script → `ralph/specs/38-baseline-and-audit-script.md`
Promise: `<promise>BASELINE-COMPLETE</promise>` · max iterations 10
  - [x] Approved (user, 2026-12-22)
  - [x] Implemented
  - [x] Reviewed (2026-12-23, pass; C1-C4 carried, see Q2 and Q4)
- **39** — API input fixes and success tests (R28) → `ralph/specs/39-api-input-fixes.md`
Promise: `<promise>API-INPUT-COMPLETE</promise>` · max iterations 15
  - [x] Approved (user, 2026-12-22) — includes ruling 18, which makes `1.2.3.4` an invalid domain
  - [ ] Implemented
  - [ ] Reviewed
- **40** — Front-end project → `ralph/specs/40-frontend-project.md`
Promise: `<promise>FRONTEND-PROJECT-COMPLETE</promise>` · max iterations 20
  - [x] Approved (user, 2026-12-22) — includes the packages in ruling 16
  - [ ] Implemented
  - [ ] Reviewed
- **41** — Image and compose → `ralph/specs/41-frontend-docker.md`
Promise: `<promise>FRONTEND-DOCKER-COMPLETE</promise>` · max iterations 15 · needs H3, H4
  - [x] Approved (user, 2026-12-22)
  - [ ] Implemented
  - [ ] Manual M8 observed (user)
  - [ ] Reviewed
- **42** — Layout → `ralph/specs/42-layout.md`
Promise: `<promise>LAYOUT-COMPLETE</promise>` · max iterations 15
  - [x] Approved (user, 2026-12-22)
  - [ ] Implemented
  - [ ] Manual M9 observed (user)
  - [ ] Reviewed
- **43** — API client and read-only tabs → `ralph/specs/43-api-client-and-read-tabs.md`
Promise: `<promise>READ-TABS-COMPLETE</promise>` · max iterations 20
  - [x] Approved (user, 2026-12-22)
  - [ ] Implemented
  - [ ] Reviewed
- **44** — Add, switch and delete rules → `ralph/specs/44-write-rules.md`
Promise: `<promise>WRITE-RULES-COMPLETE</promise>` · max iterations 20 · needs H3, H4
  - [x] Approved (user, 2026-12-22)
  - [ ] Implemented
  - [ ] Manual M10 observed (user)
  - [ ] Reviewed
- **45** — Stage close-out → `ralph/specs/45-stage-13-closeout.md`
Promise: `<promise>STAGE-13-COMPLETE</promise>` · max iterations 10
  - [x] Approved (user, 2026-12-22)
  - [ ] Implemented
  - [ ] Manual M11 observed (user) — with the full stage run; needs the VM
  - [ ] Reviewed

Stages 14–20 have no specs yet. Opus writes them at the end of the stage before (outline in the plan).

## Human prerequisites

| # | Step | Status |
|---|---|---|
| H1 | Stage branch exists, planning files committed | ✅ 2026-12-22, `feature/stage-13-front-end` from `dev/feature` |
| H2 | Approve each spec (tick "Approved") **and confirm ruling 20: tutor mode is suspended for this loop** | ✅ ruling 20 confirmed by the user 2026-12-22 ("tutor mode off") · specs 38-45 all approved 2026-12-22 |
| H3 | Docker Desktop is running | ⏳ each session |
| H4 | Before specs 41 and 44: the queue in the CloudAMQP console is empty and has its bindings | ⏳ |
| H5 | Manual checks M8–M11 | ⏳ |
| H6 | Answer Q1 before spec 45 | ✅ 2026-12-22: A, stage 19 |

## Baseline

Measured in spec 38 on 2026-12-23, on the product code of `46e8f12` (Windows host, dev database in Docker).

| Measure | Value |
|---|---|
| `node --version` / `python --version` (venv) | v22.21.0 / 3.14.10 |
| Node `tsc --noEmit`, `tsc -p tsconfig.scripts.json` | both exit 0 |
| Node `npm run lint` | 0 errors, 10 warnings (`no-console`, in `scripts/`) |
| Node `npm test` | 41 suites, 585 tests passed |
| Node `jest --coverage` | statements 100, branches 94.97, functions 99.42, lines 100 |
| Python `mypy src` | no issues, 45 source files |
| Python `pytest tests/unit` / full `pytest` | 613 passed / 653 passed (40 integration), no warnings summary |
| `alembic current` | `0003_rule_direction` (head) |
| `npm audit` (node-service) | 19 moderate, all in dev dependencies (advisories in `glob` and `minimatch`) |
| `npm audit --omit=dev` | 0 vulnerabilities |
| `pip-audit -r requirements.txt` | no known vulnerabilities |
| frontend | does not exist yet |

## Blocked

*(empty)*

## Questions

- **Q1 — answered by the user 2026-12-22: A.** "build the filter logs in stage 19". Until then the "Logs & Testing" tab says that no log source is connected.
- **Q2 (spec 38).** `audit-g6.sh` follows the spec's exit rule: audit findings, and also an audit that could not run (printed as
  `NO RESULT`), leave the exit code at 0. Should `NO RESULT` fail the script?
  Reviewer: yes, and a missing `.env.dev` too. In the review `pip-audit` failed and the script still ended in `RESULT: OK`, exit 0 (C2).
- **Q3 (spec 38), interpretations.** (a) The category rows read the diff of the whole combined repo, `kernel/` included.
  (b) The three exclusions apply to the category rows only; the secret count reads the whole diff. (c) The XSS pattern
  counts every response write, `res.json` included, because the API has no `res.send` that a control could match.
- **Q4 (review of spec 38), for the user.** The spec lets `audit-g6.sh` miss some things: a secret committed and removed again before the audit
  (C1, Medium: the repo is public and a push sends both commits), the broker password without its URL or in a UTF-16 file (C3, Low), and typical
  Next.js code such as `formData.get`, `searchParams`, `NEXT_PUBLIC_` (C4, Low). May the script be extended, as a small spec 38a before
  spec 40? C1 must be closed before the stage branch is pushed.

## Notes for the next iteration

- The repo is public. Nothing under `ralph/` or in the AI log may contain an env value, a private address beyond the documented `192.168.56.1`, or personal data.
- Spec 38: `.claude/ralph-loop.local.md` at the repo root is excluded in the local `.git/info/exclude` (the root `.gitignore` does not cover it), so `git status` stays clean during a loop.
- Spec 38: `mypy` comes from `requirements-dev.txt`, so the venv needs both requirement files.
- Spec 38: `npm test` passes but prints "A worker process has failed to exit gracefully". Present on the untouched code; not fixed here.
- Spec 38: the dev `db`, `backend` and `python-rule-service` containers were already running and were left running.
- Review of spec 38: `test_the_domain_pattern_is_fast_on_hostile_input` (limit 50 ms) fails while Jest runs beside it and passes alone. Run the Python suites again alone before calling it red.
