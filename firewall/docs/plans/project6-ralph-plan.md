# Project 6 — plan of action, executed as a Ralph loop

Companion to [`pdf-compliance-plan.md`](./pdf-compliance-plan.md), which tracks the whole repo
against all four briefs in [`instraction/`](../../instraction/). This document covers **only the
remaining Project 6 work** and how it will be executed.

**Created: 2026-08-19. Closed: 2026-08-19 — all five specs complete, Project 6 done.**

---

## Context

Projects 2, 3 and 4 are effectively closed. Project 6 is not.

| Project 6 task | State |
|---|---|
| 0 Environment, 1 Structure, 2 Config, 3 Logger | ✅ done |
| 4 PostgreSQL repository | ⚠️ classes exist, but **nothing can build a `Session`** — never executed |
| 5 pytest tests | ❌ **zero test files, pytest not installed** |
| 6 Architecture check | ❌ not produced |

Two convention violations sit inside Task 4's slice: `AddIpRulesUseCase.execute(values: list[str], …)`
is verbatim the **"Too Loose"** column of Project 6's own page-4 table, and `FirewallRule` uses an
`id=0` sentinel with `value: str | int`, which cannot distinguish a port from an IP.

**Outcome:** Project 6 closed — Add IP proven end-to-end against Postgres, a pytest suite covering
all four Task 5 bullets, the Task 6 trace written, and trusted types replacing the loose ones.

---

## Rulings taken (2026-08-19)

1. **Tutor mode is SUSPENDED for all of Project 6.** Precedent exists — it was suspended for
   `[2.13.0]`–`[2.17.0]` and the Phase C cleanup. This supersedes the note at the end of
   `pdf-compliance-plan.md` stating that tutor mode still governs Project 6's graded exercises.
2. **Strict brief order: Task 4 → 5 → 6, then the type refactors.** Refactors last is the one
   deliberate deviation from the task numbering, and it is the brief's own instruction — page 5,
   convention 5: *"Refactor only after the behavior is protected."* The Task 5 suite is that
   protection.
3. **Plan items 2b, 2c and 7 are not PDF requirements.** A sweep of all four briefs found no
   mention of `||` fallbacks, "config holds only connection values", or a Python `console.log`
   override — that last is a Project 2 *Node* requirement; Project 6 Task 3 asks only for structlog
   + `ApplicationError`. → **2b and 7 close as "no action, not required."** **2c gets a written
   answer only**, since Project 2 page 2 does pose it in bold.
4. **Stay on `featuer/python-task`.** Small, focused commits per Ralph iteration.
5. **Model split: plan on Opus 5, implement on Sonnet 5.**

---

## The Ralph setup

**Mechanism:** the official **`ralph-loop`** plugin (`claude-plugins-official` marketplace — the
name is `ralph-loop`, not `ralph-wiggum`; the latter is the technique's name upstream), run as **one
`/ralph-loop` per spec file, each in a fresh Claude Code session.** That gives a fresh context per
task — state carries in files and git, not in the conversation — with in-task iteration until the
completion promise.

```
/plugin install ralph-loop@claude-plugins-official
```

**Prerequisites, both discovered the hard way on 2026-08-19:**

1. **`/plugin` is not available in the VSCode extension.** Plugin management is a terminal-CLI
   feature. Run `claude` from a terminal to install or enable a plugin; the extension can then use
   it. The plugin's files download to `~/.claude/plugins/marketplaces/claude-plugins-official/`
   regardless.
2. **`jq` must be installed.** `hooks/stop-hook.sh` calls it six times — session-id matching,
   transcript parsing, and building the block-decision JSON. Without it the hook fails on its first
   real statement and **silently allows the session to exit**, so the loop appears to start and then
   simply does not loop. Installed here via `winget install jqlang.jq` (1.8.2). `perl` is also
   required, for the `<promise>` extraction; Git Bash ships 5.38, which is fine.

This is *not* the plugin's in-session default: its Stop hook refeeds the prompt into the **same**
context, which accumulates across iterations. Starting a new session per spec is what produces the
per-task fresh context.

**Two mechanics that bite if missed:**

- **The promise must be wrapped in tags** — `<promise>TASK4-COMPLETE</promise>`. A bare phrase does
  not terminate the loop, so a spec whose work is genuinely finished would keep iterating.
- **There is no manual stop.** Per the plugin's own help: *"Only by reaching `--max-iterations` or
  detecting `--completion-promise`. No manual stop — Ralph runs infinitely by default!"* Always pass
  `--max-iterations`. `/cancel-ralph` is the escape hatch, and loop state lives in
  `.claude/ralph-loop.local.md` — check progress with `grep '^iteration:' .claude/ralph-loop.local.md`.

### Files — `ralph/` at repo root

> **Paths as they were during the loop (2026-08-19).** They no longer resolve. When Project 7's loop
> was set up on 2026-08-20, `PROMPT.md` and `fix_plan.md` moved to `ralph/archive/project6-*.md` and
> `ralph/PROMPT.md` / `ralph/fix_plan.md` were rewritten for Project 7; the five spec files were
> deleted once every item was complete. All of it remains in git history — recover any of them with
> `git log --diff-filter=D --name-only -- ralph/specs/` and `git show <commit>^:<path>`.

| File | Role | Now |
|---|---|---|
| `ralph/PROMPT.md` | The stable father driver. Never changes between iterations. | `ralph/archive/project6-PROMPT.md` |
| `ralph/fix_plan.md` | Ordered queue. Ralph pops **one** unchecked item per pass and checks it off. | `ralph/archive/project6-fix_plan.md` |
| `ralph/specs/01-task4-repository.md` | Sub-plan per task | deleted 2026-08-20 |
| `ralph/specs/02-task5-tests.md` | | deleted 2026-08-20 |
| `ralph/specs/03-task6-architecture.md` | | deleted 2026-08-20 |
| `ralph/specs/04-trusted-types.md` | | deleted 2026-08-20 |
| `ralph/specs/05-closeout.md` | | deleted 2026-08-20 |
| `AGENT.md` (root) | Build/test/lint commands, so each fresh context verifies without rediscovery. | unchanged |

### `PROMPT.md` must encode the project's mandatory gates

This repo has already been burned by exactly the failure a Ralph loop makes *more* likely. Per
`CLAUDE.local.md`: an entire session of Docker work was declared done with the mandatory Security
Audit skipped — and the audit, once finally run, immediately found plaintext passwords in query
logs. With no human inside the iteration, the gates become hard completion conditions:

- Read `.cursor/rules/FIREWALL_RULES.md` before acting.
- **A task is not complete until `docs/AI convestion.txt` is updated** in the same pass.
- The Security Audit (`pip-audit` + the category checklist) is its own explicit step, run
  proactively before any final summary — never skipped, never deferred.
- Hexagonal boundaries hold: `domain/` imports nothing infrastructural; no SQLAlchemy or psycopg in
  `domain/` or `application/`.
- Never emit the completion promise unless it is unequivocally true.

### Model policy — Opus plans, Sonnet implements

| Work | Model | Where |
|---|---|---|
| This plan; authoring `PROMPT.md`, `fix_plan.md`, all five specs; reviewing Ralph's output between tasks | **Opus 5** | Planning session |
| Executing each spec — code, tests, docs | **Sonnet 5** | Each fresh Ralph session |

The spec files are the handoff boundary: everything requiring judgment is decided in Opus and
written down, so the Sonnet loop executes a defined contract rather than making architectural calls.
Set the model **before** starting the loop in each fresh session:

```
/model sonnet
/ralph-loop Read ralph/PROMPT.md and ralph/specs/01-task4-repository.md, then complete every
acceptance criterion in that spec. Verify by running the commands it names, not by inspection.
Emit the completion promise named in that spec only when all six criteria verifiably pass.
--completion-promise TASK4-COMPLETE --max-iterations 25
```

**The invocation must contain no shell metacharacters.** `$ARGUMENTS` reaches
`scripts/setup-ralph-loop.sh` through a bash command line, and both plausible substitution
semantics break on them — verified empirically, not assumed:

| In the command | What happens |
|---|---|
| `<promise>X</promise>` | Under textual substitution, `<` and `>` parse as redirections: `bash: promise: No such file or directory`. Setup dies. |
| `--completion-promise 'X'` | Under variable expansion, the **single quotes survive into the value**. The hook strips only *double* quotes (`sed 's/^"\(.*\)"$/\1/'`), so it compares `X` against `'X'`, never matches, and **the loop cannot stop** — it runs to `--max-iterations`. |

So: no angle brackets and no quotes in the invocation. The promise phrase is a single word, so it
needs none. The `<promise>…</promise>` tag form still matters — but it belongs in the **spec file**,
which the agent reads directly, never on the command line.

**This raises the bar on the specs.** A weaker model iterating unattended is likelier to take the
shortcut — weaken an assertion, skip the audit, mark a bullet done on inspection rather than a run.
So every acceptance criterion must be a **command with an observable result**, not a description of
intent. "Tests pass" is not a criterion; `python -m pytest tests/unit -v` exiting 0 with no database
running is. Opus reviews each task's diff before the next session starts.

`--max-iterations` is the real safety mechanism; the promise is exact-string-matched and cannot
express a "blocked" outcome. Each spec ends with a fallback: *after N iterations, if not complete,
write what is blocking into `ralph/fix_plan.md` and stop.*

---

## Spec 01 — Task 4: finish the PostgreSQL repository

Task 4 is the unfinished one, so it goes first. The brief demands more than classes: *"insert one
rule through the Python application use case, verify it in PostgreSQL, and clean up the test data
afterwards."*

**Blockers this spec must clear:**

- **No engine or session factory exists.** No `create_engine`, no `sessionmaker`, no entry point
  anywhere in the service. `PostgresRuleRepository.__init__` demands a `Session` nothing can build.
  Belongs in `main/` — *"configuration, dependency wiring, and startup"* — never in `domain/` or
  `application/`.
- **`settings.py:133` runs `load_settings()` at import time and `sys.exit(1)` on failure.** Move the
  call into the new `main/` entry point. That is its natural home, and it is also what makes Task
  5's first bullet testable at all.

**Acceptance:** one rule inserted through `AddIpRulesUseCase` against the dev database, the row
observed in Postgres, the test data removed, and the run logged through structlog with no
credentials in the output.

## Spec 02 — Task 5: the pytest suite

**Blockers this spec must clear:**

- **`src/` is not importable.** Modules import bare `domain.x`, `application.x`, `main.x`, so `src/`
  must be on `sys.path` — and `src` is deliberately not a package. No `pyproject.toml`, `pytest.ini`
  or `conftest.py` exists anywhere. Use pytest's `pythonpath = src` ini option.
- **pytest is not a dependency.** `requirements.txt` is 5 unpinned lines with no test runner.
- **`tests/` will vanish on a fresh clone.** `tests/unit`, `tests/integration` and `tests/fixtures`
  are completely empty, and git cannot track empty directories — `git ls-files python-rule-service`
  returns 21 paths, none under `tests/`. Project 6 Task 1 requires that structure.

**Bullets 1–3 — unit tests, no PostgreSQL:**

| Cover | Why it needs no database |
|---|---|
| `Settings` rejects bad `ENV`, missing `POSTGRES_DB_DEV`, out-of-range `DB_PORT`, unsafe `DB_HOST` | Constructed with kwargs |
| `dev` and `production` resolve to **different** `database_name` | This is *"development must never accidentally connect to production resources"* (p7) |
| `DATABASE_URI_REDACTED` never leaks the password | Redaction by construction |
| `IPv4Address` rejects leading-zero octets, raises `ApplicationError(code="INVALID_IPV4")` | Pure value object |
| `AddIpRulesUseCase` stores a valid rule via a **fake** repository | Task 5 bullet 2, without Postgres |

`RuleRepositoryPort` is a structural `Protocol`, not an ABC — the fake needs only matching
signatures, no inheritance. It belongs in `tests/fixtures/`.

**Bullet 4 — integration test.** Three traps in `models.py` rule out the easy path:
`ForeignKey("users.id")` targets a table **not declared on this `Base`** (`create_all` raises
`NoReferencedTableError`); `postgresql.dialects.ENUM` is Postgres-only, so **SQLite is out**; and
`created_at`/`updated_at` are `nullable=False` with no Python-side default, relying on the Drizzle
migration's DB defaults. So this runs against the real dev database — which is what the brief asked
for. The FK also means a rule needs a real `users` row.

**Acceptance:** `pytest tests/unit` passes with **no database running**; the full suite passes with
the dev db up; and the suite is mutation-tested — break `database_name` so both environments return
the dev name, and confirm the ENV-selection tests go red. A suite that cannot fail proves nothing.

## Spec 03 — Task 6: architecture check

Trace Add IP from the entry point to the database, into `docs/AI convestion.txt`. Page 8 requires:
which code is domain / application / adapter / main; **why SQLAlchemy does not belong inside the
domain**; and what stays in Node.js until Phase 7. The brief says *"be able to explain"* — verbal,
so writing it down is our interpretation, not a literal demand.

Fold the **2c answer** in here: *"what if a table needs to be changed but still preserve the
flexibility and selection privilege of the ENV?"* Argue reading 1 — a table change means a
migration, and it must target the ENV-selected database; `migrate.ts` already uses
`config.DATABASE_URI`, so this is satisfied and the deliverable is the written answer — then close
the item.

## Spec 04 — trusted types (compliance items 6b, 6c)

Now protected by Spec 02's tests.

- **`add_ip_rules_use_case.py:11`** — `values: list[str]` is the "Too Loose" column against
  `NonEmptyList<RuleValue>`. Two distinct defects: no non-empty guarantee (FIREWALL_RULES prescribes
  `conlist(min_length=1)` or an explicit boundary check), and **validate-then-discard** — line 16
  builds `IPv4Address(value)` purely for its exception side effect, drops the object, and passes the
  raw `str` on. The brief: *"After validation, convert raw input into trusted domain objects."*
- **`entities.py:9,13`** — `id=0` is exactly the sentinel FIREWALL_RULES forbids; `value: str | int`
  makes a port and an IP indistinguishable by type.

**Acceptance:** the full suite still green after the refactor, with tests updated to the new shape.

## Spec 05 — close-out — ✅ DONE 2026-08-19

Non-negotiable per `CLAUDE.local.md` and `FIREWALL_RULES.md`:

1. **Security audit as its own explicit step** — `pip-audit` (already in the venv) plus the full
   category checklist. Standing finding to rule on: `requirements.txt` has **zero version pins**, so
   no audit result is reproducible.
2. **`docs/AI convestion.txt`** — session entries.
3. **Criteria self-check table** against Project 6 Tasks 0–6.
4. **Update `pdf-compliance-plan.md`** — mark 6a/6b/6c/8a; record 2b/2c/7 closed with the
   not-a-PDF-requirement finding; record the tutor-mode suspension.
5. Node side still green: `npx tsc --noEmit && npm test` → 159/159 across 14 suites.

Completed in one iteration. `pip-audit` and `npm audit` both run and pasted
verbatim; `npm audit` surfaced a pre-existing moderate `esbuild`/`drizzle-kit`
finding (dev-tooling only, ruled out of scope — Node was untouched all
loop, confirmed by `git status --short` never showing a `node-service/`
change across specs 01–05). `requirements.txt` pinned to the exact
versions `pip-audit` verified clean. The `value: str | int` union (the one
item spec 04 left unruled) got its written deferral here, per criterion 10
— see `docs/AI convestion.txt` Session 48 for the full reasoning. All five
documentation targets in section 3 updated and diffed. Full detail:
`docs/AI convestion.txt`, Session 48.

---

## How the loop actually went (recorded 2026-08-19, after spec 05)

All five specs completed, mostly within their first iteration:

- **Specs 01, 02, 04 finished cleanly on the first pass** — no iteration
  needed beyond the initial run, per their own Session entries and the
  Opus reviews after each (Sessions 41/42/46/47/49 in
  `docs/AI convestion.txt`).
- **Spec 03 needed a follow-up commit.** Its first pass wrote the
  architecture trace as prose without reproducing the spec's own
  acceptance checklist in the numbered, evidence-per-item format the other
  specs used — the reporting requirement lived in `PROMPT.md`'s preamble,
  not in a criterion spec 03 itself enumerated, so it was missed rather
  than skipped deliberately. Fixed in a later commit
  (`07f2784 docs: make the reporting and README requirements checkable`).
- **Spec 04 left one criterion-shaped gap that spec 05 had to close.**
  Problem 2 in spec 04's own prose named two defects (the `id=0` sentinel
  and the `value: str | int` union) but spec 04's numbered acceptance
  criteria only covered the sentinel. The union slipped through
  undetected until the Opus review after spec 04 (Session 47) caught it
  and spec 05 was given an explicit criterion (10) to force a ruling.
- **The general pattern, worth carrying into any future spec-writing:**
  three separate instances of the same failure shape — a requirement
  stated in a spec's prose with no matching numbered criterion getting
  silently dropped (spec 03's checklist format, spec 05's README target
  nearly, and the `value: str | int` union). Named explicitly in Session
  47 as the working rule for the rest of the loop: *if a spec states a
  requirement, it needs a box; if it has no box, assume it will not
  happen.* Worth stating directly in `PROMPT.md` itself for the next Ralph
  loop this repo runs, rather than relying on each spec author to
  remember it independently.
- **No spec hit its `--max-iterations` limit, and no spec used the
  "Blocked" escape hatch in `ralph/fix_plan.md`** — every acceptance
  criterion across all five specs was eventually met and verified by
  command, not by inspection.

---

## Files in play

| Path | Change |
|---|---|
| `ralph/` + `AGENT.md` *(new)* | Loop scaffolding |
| `python-rule-service/src/main/` *(new)* | Engine, session factory, entry point |
| `python-rule-service/src/main/settings.py:117-133` | Move `load_settings()` out of module scope |
| `python-rule-service/pyproject.toml` *(new)* | pytest config, `pythonpath = src` |
| `python-rule-service/tests/{conftest.py,unit,integration,fixtures}` | Spec 02 |
| `python-rule-service/requirements.txt` | pytest; consider pins |
| `.../application/use_cases/add_ip_rules_use_case.py:11-16,27` | Spec 04 |
| `.../domain/entities.py:9,13` | Spec 04 |
| `docs/AI convestion.txt`, `docs/plans/pdf-compliance-plan.md` | Throughout |

**Out of scope, flagged:** `python-rule-service` has no Dockerfile and appears in neither compose
file, despite `README.md:105` claiming every service owns one — Project 6 never asks for it, so it
is Phase 7 territory. Also a stale `src/domain/__pycache__/_scratch_test_module.cpython-314.pyc`
with no corresponding source file.

## Verification

```bash
cd python-rule-service
python -m pytest tests/unit -v            # must pass with NO database running
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db
python -m pytest -v                       # full suite incl. integration
pip-audit -r requirements.txt
cd ../node-service && npx tsc --noEmit && npm test   # expect 159/159, 14 suites
```

Then prove the suite can fail — break `settings.py` so `database_name` returns the dev name for both
environments, re-run the unit tests, confirm the ENV-selection tests go red, then `git checkout` it.

## Risks of running this unattended

- **Ralph declares done without the security audit.** Exactly the documented past failure. Mitigated
  only by encoding it as a completion condition in `PROMPT.md`.
- **Integration tests need Postgres up.** If the container is down, Ralph may "fix" the failure by
  weakening or skipping the test. The spec must forbid that explicitly.
- **`--max-iterations` is the real stop.** The completion promise cannot express "blocked".
