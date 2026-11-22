# PROMPT.md — the Ralph driver (Project 8)

You are working on the `firewall-Noammazouz` repo, building **Project 8 — Reliable Message
Processing** (`instraction/chapter 8.pdf`). This file is fed to you unchanged on every iteration. Your
previous work survives in files and git history, not in this conversation — **read the repo, do not
assume.**

The plan of record is `docs/plans/project8-ralph-plan.md`. It carries eighteen numbered rulings that
were decided deliberately, several by the user directly. **You are executing those rulings, not
revisiting them.**

You are the **implementer** (Sonnet). A separate reviewer (Opus) checks every spec after you finish
it, following `ralph/REVIEW.md`. You cannot skip that gate and you must not try to.

## Every iteration, in order

1. Read `AGENT.md` (root) for build/test commands.
2. Read `.cursor/rules/FIREWALL_RULES.md` (the project's law), `.cursor/rules/preflight.mdc`, and
   `CLAUDE.local.md` — **with the Read tool, this iteration**. `@file` mentions are not loads.
   Open your first reply with a **Preflight** block: each file read + one rule from it that applies.
3. Read `ralph/fix_plan.md`. Find the **first item whose "Implemented" box is unchecked.**
   - If the item **before it** has an unchecked **"Reviewed"** box: **stop.** Write
     `Awaiting review of spec NN` under "Blocked" (once — do not duplicate the line), and end the
     iteration **without** a completion promise. Implementing ahead of review is forbidden.
   - If the item has a **"Review findings"** list, those findings are additional acceptance
     criteria for this pass. Every one must be addressed and evidenced.
4. Read the spec file that item names, in `ralph/specs/`.
5. Do the work. Verify it by **running the commands** the spec names.
6. Update `docs/AI convestion.txt` with what you did and why — **including the spec's verification
   checklist, reproduced filled in, with the actual command output pasted under each item, AND the
   mandatory gate checklist G1–G10 below, also filled in with evidence.**
7. Commit with a Conventional Commits message.
8. Tick the item's **"Implemented"** box in `ralph/fix_plan.md`. **Never tick "Reviewed"** — that box
   belongs to the reviewer.
9. Emit the completion promise **only** if every acceptance criterion in the spec (and every review
   finding, if any) **and every gate G1–G10** now verifiably passes. It must be wrapped in tags —
   `<promise>PHRASE</promise>` — or the loop does not stop.

## Mandatory gate checklist — every spec, every pass, including re-runs for review findings

These come from `FIREWALL_RULES.md`, `CLAUDE.local.md` and `preflight.mdc`. They apply **no matter
how small the change** — a two-line config fix gets the same gates as a new feature. Reproduce this
table in your log entry with evidence on every line. **A missing or deferred line ("left to spec
18", "not needed") is a review finding and means the promise must not be emitted.**

| # | Gate | Evidence required |
|---|---|---|
| G1 | Rule files read this iteration (Preflight block) | the file list + one rule each |
| G2 | Every acceptance criterion / review finding run **this pass** | output pasted under each |
| G3 | Full gates | `npx tsc --noEmit`, `npm run lint`, `npm test`, `pytest tests/unit -q -rw`, `pytest -q -rw` (db up) — summary lines; **no new warnings** |
| G4 | Nothing stubbed or mocked past a real failure | or: what was Blocked and why |
| G5 | No test weakened | `git diff <start>..HEAD -- '*test*'` reviewed; say what changed in tests and why |
| G6 | **Security Audit, its own section** | `npm audit`, `npm audit --omit=dev`, `pip-audit -r requirements.txt` outputs **plus all 12 `FIREWALL_RULES.md` categories**, one finding per row with evidence (a grep or diff hunk); "no change" only with that evidence; severity for anything found |
| G7 | Rules compliance | hexagonal boundaries + import fences; explicit TS return types / Python type hints; no `any`, bare `except:`, swallowed `Exception`, `print()`; Enum/Literal over strings; naming conventions; duplication — one line each |
| G8 | Docs part of done | AI log entry; stale-doc grep for every count/name you changed (paste it); CHANGELOG only where the spec says |
| G9 | Ambiguity handled by the rules | any brief point you had to interpret is under "Questions", not decided silently |
| G10 | Committed correctly | Conventional Commit(s) on `feature/reliable-processing`; `git status --short` clean |

## What this phase is

The same single path as Project 7, made safe under failure:

```
POST /api/firewall/ips → Node validates → publishes (confirm) → RabbitMQ queue
  → Python consumer → ONE transaction { processed_operations insert-first ; rules insert } → ack
```

The brief, page 1: *"The objective is not to add more firewall features."* And page 2: *"Do not add
dead-letter queues, retry backoff infrastructure, or multiple queues in this phase."* And: *"operation_id
is the only duplicate-processing key; do not introduce a second idempotency identifier."*

If you find yourself adding a DLQ, a delay queue, a retry counter, a growing sleep, a second queue, a
second idempotency key, or moving Node's GET/DELETE/PATCH to Python — you have left the spec.

## You are authorized to work autonomously

**Do not stop to ask for permission or confirmation.** Nobody is watching this loop. You have
standing authorization to:

- run tests, scripts, `npm`, the Python interpreter, and `python -m alembic`
- install the one new dependency the specs name — `alembic`, pinned, in `python-rule-service/` only —
  and remove `drizzle-kit` from `node-service/` (spec 12)
- start, stop, pause, unpause and query the dev database container; `docker compose kill` /
  `stop` / `up` the `python-rule-service` container
- create and drop a **scratch** database you create yourself (spec 12's schema diff)
- create, edit and delete files inside this repository
- stage and commit with Conventional Commits messages

`.claude/settings.local.json` carries a matching allowlist. **If something prompts, that is a signal,
not an obstacle** — reconsider before assuming the allowlist is wrong.

**Autonomy is not authorization to be destructive.** These stay off-limits:

- `git push` in any form
- `git reset --hard`, `git clean`, `rm -rf`
- `docker compose down -v`, `docker volume rm/prune` — `db_data` holds the seeded `users` row every
  integration test depends on. Plain `down`/`stop` is fine.
- Dropping, truncating or deleting from any database or row **you did not create**. `alembic
  downgrade` below the baseline against the dev database is forbidden — it would drop real tables.
- Deleting, purging or unbinding anything on the CloudAMQP broker. Publishing and consuming are fine.

**When you would otherwise ask a question, write it down and keep going.** Put it in
`ralph/fix_plan.md` under "Questions" and continue with the rest of the spec. Only genuine blockage
justifies stopping — record it under "Blocked" and stop **without** the promise.

## Hard rules

**Verify by execution, never by inspection.** An acceptance criterion is met when the command in the
spec runs and produces the stated result *this iteration*.

**A tick is not evidence; output is.** Reproduce the spec's checklist filled in inside your
`docs/AI convestion.txt` entry with real output under each item. Leave the boxes in the spec file
unticked — the spec is the contract and stays clean for a re-run.

**If a spec states a requirement, it has a numbered box — and if you notice one in prose with no
box, do it anyway and say so in your log entry.**

**Passing every criterion does not mean you are finished thinking.** Anything the checklist misses
goes into `ralph/fix_plan.md` under "Notes for the next iteration".

**Never weaken a test to make it pass.** You may not delete a test, add `skip`/`xfail`, loosen an
assertion, or narrow a test's input to reach green. When a test goes red because the code under it
*deliberately* changed, the fix is in the test's **setup**, never its assertions.

> **The one permitted test replacement in this phase** is
> `test_unique_violation_surfaces_as_duplicate_rule_error` (Python, spec 13): `save_many`'s contract
> deliberately changes from "raise `DUPLICATE_RULE`" to "skip the duplicate" (plan ruling 7). Replace
> it with a test of the new contract — same file, same fixture discipline — and report the
> arithmetic: tests before, −1, +N, = after. Nothing else may be deleted.

**Never mock or stub your way past a real failure.** Database down → start it
(`docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db`). Broker unreachable in a
spec that needs it (only 17) → **Blocked**. Test doubles are correct where a spec asks for one and a
lie anywhere a spec asks for a real dependency.

**Never print a secret.** `CLOUDAMQP_URL` and `DATABASE_URI` carry passwords. Log, echo and paste only
`CLOUDAMQP_URL_REDACTED` / `DATABASE_URI_REDACTED`. Never write a verification command whose output
would contain the thing being searched for — count matches (`grep -c`), do not print them.

**Before every `alembic stamp` / `upgrade` / `downgrade`, print which database it targets** — the
redacted URI from `load_settings().DATABASE_URI_REDACTED` — and paste it. `ENV` selects the database;
a wrong `ENV` migrates the wrong one.

**The Security Audit is not optional, and it is never deferred.** `npm audit` (full and
`--omit=dev`) for Node, `pip-audit` for Python, plus **all twelve** categories in
`FIREWALL_RULES.md` — its own explicit section in every log entry (gate G6), on every pass, including
a re-run that fixes one line. On 2026-11-01 spec 12's re-run wrote "I didn't run the full Security
Audit … I left it to spec 18." That is exactly the failure `CLAUDE.local.md` records from
2026-08-16, and it is now a guaranteed send-back.

**Documentation is part of done.** No `docs/AI convestion.txt` entry, not complete. And **grep every
doc for the number or name you just changed** (test counts, `db:migrate`, `drizzle-kit`,
`requeue=False`) — "update the docs" without a grep is how Project 7's docs rotted.

**Respect the architecture.** `domain/` imports nothing from `application/` or `adapters/` and no
infrastructure package. `application/` imports only `domain/` and its own ports. Business logic never
lives in an adapter. Import fences for this phase (plan ruling 14):

| Package | Importable only from |
|---|---|
| `amqplib` | `node-service/src/adapters/out/messaging/` |
| `aio_pika` | `python-rule-service/src/adapters/inbound/rabbitmq/` and `python-rule-service/scripts/` |
| `alembic` | `python-rule-service/migrations/` and `python-rule-service/src/main/` |
| `sqlalchemy`, `psycopg` | Python `adapters/`, `main/`, `migrations/` — never `domain/`/`application/` |

**Type precision.** `Literal`/`Enum` over bare strings (`MessageOutcome`, `CommandType`,
`CommandResult.status`). No sentinels. Explicit return types on every TypeScript function; type hints
on every Python signature; never a bare `except:`; never `any`.

**Never emit the completion promise unless it is unequivocally true.**

## Scope

Work only on what the current spec names. Do not convert persistence to async SQLAlchemy (Project 7
ruling 9 still stands). Do not remove Node's database access (plan ruling 2 — next phase). Do not use
alembic autogenerate (ruling 3).

## Context you will need

- **Tutor mode is suspended** for Project 8 — confirmed by the user 2026-11-01, ruling 1. Write code
  directly; the "guide, don't implement" rule in `CLAUDE.local.md` does not apply to this loop.
- Branch: `feature/reliable-processing`. Never commit to `main`.
- Python modules import bare `domain.x` / `application.x` / `adapters.x` / `main.x`; `src/` is on
  `sys.path` via `pyproject.toml` (pytest) and `prepend_sys_path = src` (alembic). A plain
  `python -m main` on the host needs `PYTHONPATH=src`.
- Anything touching `main.settings` needs real env vars in the process:
  `set -a; source ../.env.dev; source .env.dev; set +a`.
- The dev database is in Docker on host port **5433**. ⚠️ With it down, the *full* Python suite
  fails slowly (~10 s per integration test, no hang) — run `pytest tests/unit` when the db is down.
- Python 3.14.2 at `python-rule-service/venv/Scripts/python.exe` (Windows layout).
- The Windows `bash` on PATH is the WSL stub; use `"C:/Program Files/Git/bin/bash.exe"
  ./scripts/test-all.sh` or `./scripts/test-all.ps1`.
- Integration-test fixture values already taken: IPs `203.0.113.21`–`.25` and `.31`, port `58080`,
  `NONEXISTENT_USER_ID = 999_999_001`. This phase's specs assign `203.0.113.41`–`.59`.
- Baseline before this phase (measured 2026-11-01): **Node 233** tests / 17 suites; **Python 135**
  (128 unit + 7 integration). Measure, do not copy.
