# Spec 38 — Working environment, baseline and the audit script

**Completion promise:** `<promise>BASELINE-COMPLETE</promise>` · **Max iterations:** 10

**Depends on:** H1–H3 in `ralph/fix_plan.md`. **Plan rulings:** 20–23.

## Why

The combined checkout has no Python `venv/` and `node_modules/` holds production packages only, so no suite can run.
Later specs compare against numbers that must be measured here. In the last phase, hand-written audit tables were the
most common reason a spec was sent back. A script makes them reproducible.

## What to do

1. Install: `npm ci` in `node-service/`; `python -m venv venv` and `venv/Scripts/python -m pip install -r
   requirements.txt` in `python-rule-service/`; `pip-audit` in the same venv if the requirements do not include it.
2. Run every gate that exists today and write the results as a **Baseline** table in `ralph/fix_plan.md`: test counts,
   suites, coverage, lint warnings, mypy, the three audits, `alembic current`, `node --version`, `python --version`.
3. Write `scripts/audit-g6.sh <base>`:
   - Runs `npm audit` and `npm audit --omit=dev` in `node-service/`, the same in `frontend/` when that folder exists,
     and `pip-audit -r requirements.txt`, **all at the same time**. Prints one summary line for each.
   - Prints one row for each of the 12 categories in `FIREWALL_RULES.md` "Security Checklist". Each row shows the exact
     pattern, the number of matching **added lines** in `git diff <base>`, and a **control**: the same pattern run
     where it must match. A control that finds nothing makes the script fail, because the pattern is then broken.
   - The diff excludes `docs/AI convestion.txt`, `ralph/` and the script itself, which quote the patterns.
   - Secrets: reads the values of `CLOUDAMQP_URL` and `POSTGRES_PASSWORD` from `.env.dev` and `.env.prod` at run time and
     counts them in tracked files and in the diff. It prints **counts only**, never a value. Any count above 0 fails.
     A value equal to the one in `.env.example` is a placeholder, not a secret: the script says "placeholder" and does not count
     it. (`.env.prod`'s `POSTGRES_PASSWORD` is one today; replacing it is planned for stage 15.)
   - Exit code: 0 when every control matched and no secret was found, otherwise 1. Matches in other rows do not fail the
     script; the person reading judges them.
   - A missing or unknown `<base>` prints a usage line and exits 2.
4. Document the script in `AGENT.md`, and correct what the baseline shows to be outdated there and in the comments of
   `scripts/test-all.*` (both say "29 Python integration tests").

## Acceptance criteria

1. ☐ `npm ci` and the venv install finish with exit code 0; `git status --short` shows neither folder.
2. ☐ All full gates pass; summary lines pasted. `./scripts/test-all.sh` exits 0.
3. ☐ The Baseline table is in `fix_plan.md`. Every number comes from this pass.
4. ☐ `bash scripts/audit-g6.sh HEAD~1` prints the audits and 12 rows, and exits 0. Output pasted whole.
5. ☐ `bash scripts/audit-g6.sh` and `bash scripts/audit-g6.sh nosuchref` both exit 2.
6. ☐ Mutation: break one row's pattern so its control matches nothing → exit 1. Restored → exit 0.
7. ☐ Secret check proven without printing one: in a scratch file inside the repo, staged but **never committed**, write a
   line containing the real `POSTGRES_PASSWORD` value through a shell variable → the script exits 1 and its output
   does not contain the value (`grep -cF` → 0). Unstage and delete the file → exit 0.
8. ☐ The script finishes in about a minute (paste `time`).
9. ☐ `grep -rn "29 " scripts/test-all.sh scripts/test-all.ps1 AGENT.md` shows no outdated test count.
10. ☐ G1–G10.

**Commit:** `chore: add a reproducible security audit script and measure the stage 13 baseline`

## Out of scope

Fixing audit findings; changing any product code; CI (close-out).

## If blocked

A suite fails on the untouched code → write the exact failure under "Blocked". Do not fix it here.
