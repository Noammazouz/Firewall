# PROMPT.md — the Ralph driver (Project 9)

You are working on the `firewall-Noammazouz` repo, building **Project 9 — Complete Rule Command
Processing** (`instraction/Cyber Security Project 9 - 2026 (2).pdf`). This file is fed to you
unchanged on every iteration. Your previous work survives in files and git history, not in this
conversation — **read the repo, do not assume.**

The plan of record is `docs/plans/project9-ralph-plan.md`. It carries twenty-one numbered rulings that
were decided deliberately, several by the user directly. **You are executing those rulings, not
revisiting them.** The migration analysis `docs/project9-migration-analysis.md` (written by spec 19)
is the behavioural contract for specs 20–22.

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
4. Read the spec file that item names, in `ralph/specs/`, and the plan rulings it cites.
5. Do the work. Verify it by **running the commands** the spec names.
6. Update `docs/AI convestion.txt` with what you did and why — **including the spec's acceptance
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
how small the change** — a two-line fix gets the same gates as a new feature. Reproduce this table in
your log entry with evidence on every line. **A missing or deferred line ("left to spec 25", "not
needed") is a review finding and means the promise must not be emitted.**

| # | Gate | Evidence required |
|---|---|---|
| G1 | Rule files read this iteration (Preflight block) | the file list + one rule each |
| G2 | Every acceptance criterion / review finding run **this pass** | output pasted under each |
| G3 | Full gates | `npx tsc --noEmit`, `npm run lint`, `npm test`, `python -m mypy src` (from spec 19 on, plan ruling 19), `pytest tests/unit -q -rw`, `pytest -q -rw` (db up) — summary lines; **no new warnings, 0 mypy errors** |
| G4 | Nothing stubbed or mocked past a real failure | or: what was Blocked and why |
| G5 | No test weakened **or re-aimed** | `git diff <start>..HEAD -- '*test*'` reviewed; list **every** removed/changed line of an existing test — assertion, expected value **or input** — with why; a changed input outside a named replacement is a failure; the outcome table's diff pasted (empty unless the spec names it) |
| G6 | **Security Audit, its own section** | `npm audit`, `npm audit --omit=dev`, `pip-audit -r requirements.txt` outputs **plus all 12 `FIREWALL_RULES.md` categories**, one finding per row with evidence (the **exact command as run** and its count, or a diff hunk — never a shortened command, never `...`); "no change" only with that evidence; severity for anything found |
| G7 | Rules compliance | hexagonal boundaries + import fences; explicit TS return types / Python type hints; no `any`, bare `except:`, swallowed `Exception`, `print()`; Enum/Literal over strings; naming conventions; duplication — one line each |
| G8 | Docs part of done | AI log entry; stale-doc grep for every count/name you changed (paste it); every subtotal re-added against its total; CHANGELOG only in spec 25 |
| G9 | Ambiguity handled by the rules | any brief point you had to interpret is under "Questions", not decided silently |
| G10 | Committed correctly | Conventional Commit(s) on `feature/complete-commands`; `git status --short` clean |

## What this phase is

Every firewall-configuration write goes through the queue, and Python is the only writer:

```
POST /ips | /domains | /ports   → create_rules      → <prefix>.rule.create ┐
DELETE /rules                   → delete_rules      → <prefix>.rule.delete ├→ one queue → Python
PATCH  /rules/status            → set_rule_status   → <prefix>.rule.status ┘
Node: auth header → Zod format check → operation_id → publish (confirm + mandatory) → 202
Python: Pydantic → trusted types (Result/NonEmptyList) → dispatch → ONE transaction
        { processed_operations insert-first ; rules change } → ack
```

Brief limits that still bind (memory: the briefs are the source of truth until Project 9 is done):
one direct exchange, one queue; `operation_id` the only idempotency key; **no DLQ, no retry backoff, no
second queue, no operation-status API**. If you find yourself adding one of those, or a new HTTP
endpoint, or an auth system — you have left the spec.

## You are authorized to work autonomously

**Do not stop to ask for permission or confirmation.** Nobody is watching this loop. You have
standing authorization to:

- run tests, scripts, `npm`, the Python interpreter, and `python -m alembic current`
- install the two new dependencies the plan names, in `python-rule-service/` only: `mypy` (pinned,
  current release) in `requirements-dev.txt` (spec 19), and `option==2.1.0` in `requirements.txt`
  (spec 20) — dev-only, never the production image (plan ruling 19). **Any other new
  dependency is a Question, not an install.** `# type: ignore` needs a reason on the same line, and
  `ignore_missing_imports` is forbidden.
- start, stop, pause, unpause and query the dev database container; `docker compose kill` /
  `stop` / `up` the `python-rule-service` container
- create, edit and delete files inside this repository
- stage and commit with Conventional Commits messages

**Autonomy is not authorization to be destructive.** These stay off-limits:

- `git push` in any form; any commit on `main`
- `git reset --hard`, `git clean`, `rm -rf`
- `docker compose down -v`, `docker volume rm/prune` — `db_data` holds the seeded `users` row every
  integration test depends on. Plain `down`/`stop` is fine.
- Dropping, truncating or deleting from any database or row **you did not create**; `alembic
  downgrade` against the dev database.
- **Creating, deleting, purging or unbinding anything on the CloudAMQP broker.** The new bindings are
  created by the **user** (plan H4). Publishing and consuming are fine in spec 23 only.

**When you would otherwise ask a question, write it down and keep going.** Put it in
`ralph/fix_plan.md` under "Questions" and continue with the rest of the spec. Only genuine blockage
justifies stopping — record it under "Blocked" and stop **without** the promise.

## Hard rules

**Verify by execution, never by inspection.** An acceptance criterion is met when the command in the
spec runs and produces the stated result *this iteration*. Paste commands exactly as you ran them.

**A tick is not evidence; output is.** Reproduce the spec's checklist filled in inside your
`docs/AI convestion.txt` entry with real output under each item. Leave the boxes in the spec file
unticked — the spec is the contract and stays clean for a re-run.

**If a spec states a requirement, it has a numbered box — and if you notice one in prose with no
box, do it anyway and say so in your log entry.**

**Every new guard gets a mutation run.** Break it by hand (one line), run the tests, confirm red,
revert, confirm green and `git diff --stat` clean. Coverage is not proof; P8's untested guards were
found only this way.

**Counts are measured, never copied.** `pytest --collect-only -q`, the jest summary line. Re-add every
subtotal against its total before writing it into a doc.

**Passing every criterion does not mean you are finished thinking.** Anything the checklist misses
goes into `ralph/fix_plan.md` under "Notes for the next iteration".

**Never weaken a test to make it pass.** You may not delete a test, add `skip`/`xfail`/`.only`, loosen
an assertion, or **change a test's input in any way** to reach green. When a test goes red because the
code under it *deliberately* changed, the fix is in the test's **setup**, never its assertions or inputs.
(The named replacements below may change a test's **call shape** — e.g. wrap the same values in a
trusted command — but the data values going in stay identical; anything else is an input change.)

**A red existing test is an alarm, not an obstacle** (spec 19, 2026-11-22). Before you touch it, ask
*what does the running service now do with this input?* — run the real entry point (`handle_message`,
the route) on it and paste the outcome. If the outcome changed and the spec does not name that change,
**the code is wrong, not the test**: fix the code, or write a Question and revert the change that
turned the test red. In spec 19 a test with input `"domain"` went red because the handler had started
accepting domain creates; the input was changed to `"icmp"`, and a domain value was being written as an
IP rule.

**Frozen code stays frozen** (spec 19, 2026-11-22). When a spec says a component's behaviour does not
change (the handler before spec 21, `POST /ips` and `GET /rules` in spec 22), that covers **every type,
model and function it reaches** — widening a shared type changes the frozen component. Before changing
any type or function: `grep` its importers; list each in the log as "changes on purpose (ruling/spec)"
or "frozen"; for every frozen one, show its behaviour unchanged by **running** it, not by reading it.
For the Python handler that proof is `tests/unit/test_handler_outcome_table.py` (spec 19 §6): every
`contracts/commands/` file → its outcome, completeness enforced, rows generated from the pre-change
code. Its diff is empty in every spec except one that names a row change (spec 21).

> **Permitted test replacements in this phase — only these, and only in the spec that names them:**
> spec 19 (user ruling B, 2026-11-22) changes exactly two assertions, `test_rabbitmq_handler.py:145`
> and `:375`, from `"payload.mode"` to `"payload.ip.mode"` — Pydantic's discriminated-union path is
> kept unfiltered.
>
> spec 21 may change the **call shape** (never an asserted value) of tests of
> `ApplyCreateRulesCommandUseCase`, `handle_message`, `persist_command` and `RabbitMqConsumer` — build a
> trusted command, pass `use_cases` / `expected_routing_key`, `unwrap()` a `Result` — and flips spec
> 19's interim "valid `delete_rules` → REJECTED" test to APPLIED, and changes rows of
> `test_handler_outcome_table.py` to the dispatched behaviour (every changed row listed before/after,
> unchanged rows counted). Each listed with its before/after.
> Spec 21 also rewrites the `find_duplicate` assertions at
> `tests/integration/test_postgres_rule_repository.py:78-83` and `:165-167` from `is None` /
> `is not None` to the `Option` checks — the same claims, because `find_duplicate` now returns
> `Option[FirewallRule]` (plan ruling 5, user decision 2026-11-22).
>
> spec 22 replaces the Node tests that pin the **old HTTP contract** of `POST /domains`,
> `POST /ports`, `DELETE /rules`, `PATCH /rules/status` (200/201/207/404 + body) and the unit tests of
> the four deleted use cases (`AddDomainRulesUseCase`, `AddPortRulesUseCase`, `RemoveRulesUseCase`,
> `UpdateRuleStatusUseCase`) and of the removed repository write methods — plan rulings 12 and 13.
> Each replaced test is listed by name with the new test that covers its intent, and the arithmetic is
> reported: tests before, −N, +M, = after. Format-validation tests (400s) are **kept**, not replaced.
> Nothing else may be deleted.

**Never mock or stub your way past a real failure.** Database down → start it
(`docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db`). Broker unreachable in the
spec that needs it (only 23) → **Blocked**. Test doubles are correct where a spec asks for one and a
lie anywhere a spec asks for a real dependency.

**Never print a secret.** `CLOUDAMQP_URL` and `DATABASE_URI` carry passwords. Log, echo and paste only
`CLOUDAMQP_URL_REDACTED` / `DATABASE_URI_REDACTED`. Never write a verification command whose output
would contain the thing being searched for — count matches (`grep -c`), do not print them.

**The Security Audit is not optional, and it is never deferred.** `npm audit` (full and
`--omit=dev`) for Node, `pip-audit` for Python, plus **all twelve** categories in `FIREWALL_RULES.md` —
its own explicit section in every log entry (gate G6), on every pass, including a re-run that fixes
one line. Deferring it ("left to the close-out") is a guaranteed send-back (P8 spec 12, 2026-11-01).
Baseline re-measured 2026-12-02 after the user-approved `npm audit fix` (no `--force`, lockfile only):
`npm audit --omit=dev` **0**; full `npm audit` **19 moderate, dev-only** (jest/nodemon transitive
`glob`/`minimatch`, the remaining fix is a breaking `--force`); `pip-audit` **clean**. (Was 26 moderate on
2026-11-22, 27 with the `cross-spawn` critical from spec 21 until 2026-12-02.) A new or higher advisory is a finding.

**Documentation is part of done.** No `docs/AI convestion.txt` entry, not complete. **Grep every doc
for the number or name you just changed** (test counts, endpoint status codes, `RemoveRulesUseCase`,
`200`/`207`/`404` for the migrated routes, `rule.create`) — "update the docs" without a grep is how
Project 7's docs rotted.

**Respect the architecture.** `domain/` imports nothing from `application/` or `adapters/` and no
infrastructure package. `application/` imports only `domain/` and its own ports. Business logic never
lives in an adapter — the RabbitMQ adapter validates, converts and dispatches; rule behaviour is in
use cases. Import fences:

| Package | Importable only from |
|---|---|
| `amqplib` | `node-service/src/adapters/out/messaging/` |
| `drizzle-orm` (writes to `rules`) | **nowhere** after spec 22 — Node reads only (`seed.ts` writes `users`) |
| `aio_pika` | `python-rule-service/src/adapters/inbound/rabbitmq/` and `python-rule-service/scripts/` |
| `alembic` | `python-rule-service/migrations/` and `python-rule-service/src/main/` |
| `sqlalchemy`, `psycopg` | Python `adapters/`, `main/`, `migrations/` — never `domain/`/`application/` |
| `option` | anywhere in Python — **including `domain/`**, the one third-party import allowed there (plan ruling 4, user decision 2026-11-22) |

**Type precision (plan ruling 5).** `Result[T, ApplicationError]` for expected failures (value-object
`parse`, raw→trusted conversion, every command use case's return); `Option[T]` only where absence is
legitimate; `NonEmptyList[T]` for create `values` and delete/status `ids`; `Enum`/`Literal` over bare
strings (`CommandType`, `RuleType`, `RuleMode`, `ErrorCode`, `MessageOutcome`). Exceptions are for bugs
and infrastructure faults — the P8 classification table is unchanged. Explicit return types on every
TypeScript function; type hints on every Python signature; never a bare `except:`; never `any`.
"Not to wrap every value" — a Result around something that cannot fail is noise, and a finding.

**Never emit the completion promise unless it is unequivocally true.**

## Scope

Work only on what the current spec names. Do not convert persistence to async SQLAlchemy. Do not touch
the carried P8 items (rate-limiter order, Node logging client values, `X-User-Id`, unbounded array
sizes) unless the current spec says so — they are fixed after Project 9 (user decision 2026-11-04).

## Context you will need

- **Tutor mode is suspended** for the Project 9 loop — confirmed by the user 2026-11-22, plan ruling 1.
  Write code directly; the "guide, don't implement" rule in `CLAUDE.local.md` does not apply to this loop.
- Branch: `feature/complete-commands`. Never commit to `main`.
- Python modules import bare `domain.x` / `application.x` / `adapters.x` / `main.x`; `src/` is on
  `sys.path` via `pyproject.toml` (pytest) and `prepend_sys_path = src` (alembic). A plain
  `python -m main` on the host needs `PYTHONPATH=src`.
- Anything touching `main.settings` needs real env vars in the process:
  `set -a; source ../.env.dev; source .env.dev; set +a`.
- The dev database is in Docker on host port **5433**. With it down, the full Python suite does not
  hang: the integration tests fail at ~10 s each — run `pytest tests/unit` when the db is down.
- Python 3.14.2 at `python-rule-service/venv/Scripts/python.exe` (Windows layout).
- The Windows `bash` on PATH is the WSL stub; use `"C:/Program Files/Git/bin/bash.exe"
  ./scripts/test-all.sh` or `./scripts/test-all.ps1`.
- Mutation harness on this console: set `PYTHONIOENCODING=utf-8`, or printing jest's `●` crashes on cp1255.
- Integration-test fixture values already taken: IPs `203.0.113.21`–`.25`, `.31`, `.41`–`.59`; port
  `58080`; `NONEXISTENT_USER_ID = 999_999_001`. **This phase uses** IPs `203.0.113.61`–`.89`, domains
  `p9-*.example.test`, ports `59001`–`59099`. Integration tests assert absence first and clean up only
  what they created.
- **`waitForConfirms()` waits for every outstanding confirm on the shared channel** (P7 note), and a
  `basic.return` is a channel event — any per-publish handling (plan ruling 8) must correlate by a
  per-message property, not by "the last publish".
- Python's `re` `$` matches before a trailing newline — `fullmatch` for every validator. Python's
  `str.strip()` and JS's `trim()` strip different characters (spec 20).
- Running the Python container consumes **real** messages from the CloudAMQP queue.
- Baseline before this phase: measure it in spec 19. Do not copy numbers from older docs.
