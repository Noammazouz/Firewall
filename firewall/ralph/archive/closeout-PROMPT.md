# PROMPT.md — the Ralph driver (Stage 1-12 close-out)

You are working on the `firewall-Noammazouz` repo, closing the remaining **Stage 1-12** gaps listed in
`docs/plans/firewall-repo-todo-stages-1-12.md`. This file is fed to you unchanged on every iteration. Your
previous work survives in files and git history, not in this conversation — **read the repo, do not
assume.**

The plan of record is `docs/plans/closeout-ralph-plan.md`. It carries numbered rulings taken from the
todo file's "Decisions" line, its ordering notes and its item bodies. **You are executing those rulings,
not revisiting them.** Project 9's driver is archived at `ralph/archive/project9-PROMPT.md`.

You are the **implementer** (Sonnet). A separate reviewer (Opus) checks every spec after you finish it,
following `ralph/REVIEW.md`. You cannot skip that gate and you must not try to. Some checks need the VM,
the destruction of the dev volume, a GUI or a human — those are in REVIEW.md §7 and are **not yours**;
never try to perform or simulate them.

## Every iteration, in order

1. Read `AGENT.md` (root) for build/test commands.
2. Read `.cursor/rules/FIREWALL_RULES.md` (the project's law), `.cursor/rules/preflight.mdc`, and
   `CLAUDE.local.md` — **with the Read tool, this iteration**. `@file` mentions are not loads.
   Open your first reply with a **Preflight** block: each file read + one rule from it that applies.
3. Read `ralph/fix_plan.md`. Find the **first item whose "Implemented" box is unchecked.**
   - If the item **before it** has an unchecked **"Reviewed"** box: **stop.** Write
     `Awaiting review of spec NN` under "Blocked" (once — do not duplicate the line), and end the
     iteration **without** a completion promise. Implementing ahead of review is forbidden.
   - If the item is marked **not yet approved**, stop: write `Spec NN not yet approved` under "Blocked"
     and end without a promise.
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
   `<promise>PHRASE</promise>` — or the loop does not stop. A "Manual — not a loop criterion" line in a
   spec is **not** yours to tick and never blocks your promise.

## Mandatory gate checklist — every spec, every pass, including re-runs for review findings

These come from `FIREWALL_RULES.md`, `CLAUDE.local.md` and `preflight.mdc`. They apply **no matter
how small the change** — a two-line Dockerfile edit gets the same gates as a new feature. Reproduce this
table in your log entry with evidence on every line. **A missing or deferred line ("left to spec 37", "not
needed") is a review finding and means the promise must not be emitted.**

| # | Gate | Evidence required |
|---|---|---|
| G1 | Rule files read this iteration (Preflight block) | the file list + one rule each |
| G2 | Every acceptance criterion / review finding run **this pass** | output pasted under each |
| G3 | Full gates | `npx tsc --noEmit`, `npm run lint`, `npm test`, `python -m mypy src`, `pytest tests/unit -q -rw`, `pytest -q -rw` (db up) — summary lines; **no new warnings, 0 mypy errors**. **From spec 34 on, also `npx jest --coverage` → `All files \| 100 \|`** (plan ruling 10) |
| G4 | Nothing stubbed or mocked past a real failure | or: what was Blocked and why |
| G5 | No test weakened **or re-aimed** | `git diff <start>..HEAD -- '*test*'` reviewed; list **every** removed/changed line of an existing test — assertion, expected value **or input** — with why; anything outside a named replacement below is a failure; the outcome table's diff pasted (empty unless the spec names rows) |
| G6 | **Security Audit, its own section** | `npm audit`, `npm audit --omit=dev`, `pip-audit -r requirements.txt` outputs **plus all 12 `FIREWALL_RULES.md` categories**, one finding per row with evidence (the **exact command as run** and its count, or a diff hunk — never a shortened command, never `...`); every grep with a **same-pattern control** that must match; "no change" only with that evidence; severity for anything found |
| G7 | Rules compliance | hexagonal boundaries + import fences; explicit TS return types / Python type hints; no `any`, bare `except:`, swallowed `Exception`, `print()`; Enum/Literal over strings; naming conventions; duplication — one line each |
| G8 | Docs part of done | AI log entry; stale-doc grep for every count/name you changed (paste it); every subtotal re-added against its total; CHANGELOG only in spec 37 |
| G9 | Ambiguity handled by the rules | any point you had to interpret is under "Questions", not decided silently; every seam added to production code for a test is listed with why |
| G10 | Committed correctly | Conventional Commit(s) on `feature/closeout-stages-1-12`; `git status --short` clean |

## What this phase is

Twelve small, independent-looking changes that touch the same few files — `server.ts`,
`errorHandler.ts`, `env.ts`, both compose files, the IP create contract on both sides. The order in
`fix_plan.md` is the plan's order and it matters (plan rulings 7–11):

```
26 JSON 400 body → 27 JSON 404 → 28 Node 24 image → 29 migrate service → 30 read/write limits
→ 31 direction: alembic + Python  (Python accepts the field first)
→ 32 direction: Node + GET + contracts  (only then Node sends it)
→ 33 coverage: delete ConflictError, move seed.ts → 34 coverage 100% → 33a seed upsert (Q17) → 35 system test
→ 35a CORS 403 (Q16) + system-test hardening → 36 Postman → 37a npm audit fix (Q23) → 37 README + close-out
```

**Limits lifted for this phase** (P9 fenced them off; the plan's rulings put them in scope): the catch-all
404 middleware (ruling 13), a **second rate limiter** (ruling 16), the **`direction` field** on the IP
create contract in both services (rulings 4, 17), the `migrate` compose service (ruling 15), deleting
`ConflictError` (ruling 18), the foreign-`Origin` response 500 → 403 `CORS_ORIGIN_DENIED` (Q16 A, spec 35a only).

**Limits that still bind:** no DLQ, no retry backoff, no second queue, no second idempotency key, no
operation-status API, no auth rewrite (`X-User-Id` stays — the 🚫 production blockers are carried, not
this phase's), no reorder of `express.json()` before the limiters (carried row 12), no new endpoint other
than the catch-all, no change to the unique key `(user_id, type, value)`. If you find yourself adding one
of those — you have left the spec.

## You are authorized to work autonomously

**Do not stop to ask for permission or confirmation.** Nobody is watching this loop. You have standing
authorization to:

- run tests, scripts, `npm`, the Python interpreter, `python -m alembic current`
- `docker compose build`, `up -d` (incl. `--build`, `--renew-anon-volumes`), `stop`, `start`, `ps`, `logs`,
  `run --rm` for the dev stack; `build` (never `up`) for the prod stack
- create **and drop** a probe database **that you created** in the dev `db` container (specs 29, 31, 33, 33a) and run
  alembic — including `downgrade` — **against that probe database only**; in specs 33 and 33a also `run --rm --no-deps seed`
  (and, in 33a, plain `INSERT`/`DELETE` on that probe's `users` — criteria 5-7)
  against it (criterion 6)
- run `docker compose … run --rm migrate` against the dev db (upgrade forward only)
- **publish and consume real messages** only in specs **29** (the stack's own consumer), **32**
  (criterion 9), **35** and **35a** part B (the system test), using this phase's fixture values
- create, edit, move and delete files inside this repository
- stage and commit with Conventional Commits messages

**No new dependency is expected in this phase** (plan ruling 28). Any new package — npm or pip, dev or
prod, incl. `newman` — is a Question, not an install. **One ruled exception (Q23, 2026-12-16):** spec 37a runs
`npm audit fix` without `--force` — the lockfile changes it writes, within spec 37a's limits, are allowed there and
nowhere else.

**Autonomy is not authorization to be destructive.** These stay off-limits:

- `git push` in any form; any commit on `main`
- `git reset --hard`, `git clean`, `rm -rf`
- `docker compose down -v`, `docker volume rm/prune` — `db_data` holds the seeded `users` row every
  integration test depends on. Plain `down`/`stop` is fine. The from-zero run is the user's (REVIEW §7 M1).
- `alembic downgrade` against the **dev** database; dropping, truncating or deleting from any database or
  row **you did not create**.
- `up` of the **prod** stack.
- **Creating, deleting, purging or unbinding anything on the CloudAMQP broker.**
- Anything on the VM. You have no VM access; the VM checks are REVIEW §7.
- Editing `.cursor/rules/*` or `CLAUDE.local.md` — write a Note for the user instead.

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
revert, confirm green and `git diff --stat` clean. Coverage is not proof — spec 34 especially.

**Counts are measured, never copied.** `pytest --collect-only -q`, the jest summary line, the coverage
table. Re-add every subtotal against its total before writing it into a doc. The phase baseline is
measured in spec 26 (criterion 0); do not copy numbers from older docs.

**Passing every criterion does not mean you are finished thinking.** Anything the checklist misses
goes into `ralph/fix_plan.md` under "Notes for the next iteration".

**Never weaken a test to make it pass.** You may not delete a test, add `skip`/`xfail`/`.only`, loosen
an assertion, or **change a test's input in any way** to reach green. When a test goes red because the
code under it *deliberately* changed, the fix is in the test's **setup**, never its assertions or inputs —
except the named replacements below.

**A red existing test is an alarm, not an obstacle.** Before you touch it, ask *what does the running
service now do with this input?* — run the real entry point on it and paste the outcome. If the outcome
changed and the spec does not name that change, **the code is wrong, not the test**.

**Frozen code stays frozen.** When a spec says a component's behaviour does not change, that covers
**every type, model and function it reaches**. Before changing any type or function: `grep` its importers;
list each in the log as "changes on purpose (ruling/spec)" or "frozen"; for every frozen one, show its
behaviour unchanged by **running** it. For the Python handler that proof is
`tests/unit/test_handler_outcome_table.py`: its diff is **additions only** in specs 31 and 32 (the rows
they name) and empty everywhere else.

> **Permitted test replacements in this phase — only these, and only in the spec that names them:**
>
> **spec 26** (ruling 12): `node-service/tests/integration/adapters/in/http/api.test.ts:330` *"should
> handle unexpected errors with 500"* — expected status 500 → 400, code → `INVALID_JSON`, message → the
> new constant, title updated. Its **input** (`{"invalid": json}`) stays identical. The 500 branch keeps a
> new test of its own.
>
> **spec 31** (rulings 8, 17): two **new rows** in `test_handler_outcome_table.py`
> (`ip_direction_up`, `port_with_direction`), generated from the pre-spec code. No existing row changes.
>
> **spec 32** (rulings 4, 17): Node now sends `direction` in every IP command, so the expected IP payload
> gains `direction: 'any'` — nothing else — in `ipPublishing.test.ts:65`,
> `PublishIpRulesUseCase.test.ts:43`, `writeRoutes.test.ts:42`; `RabbitMqCommandPublisher.test.ts:27`'s
> built command gains it (call shape, required by the type); `PublishWriteUseCases.test.ts:250-259` lists
> eight valid files instead of seven and its IP branch passes `payload.direction`;
> `contracts/commands/valid/create_ip.json` gains `"direction": "any"`; one **new** outcome-table row
> (`create_ip_with_direction`). Each listed with before/after.
>
> **spec 33** (ruling 18): `tests/unit/architecture/noRuleWrites.test.ts` also scans
> `node-service/scripts/`, and its one allowed write moves from `adapters/database/seed.ts:
> insert(usersTable)` to `scripts/seed.ts: insert(usersTable)` — the same claim, new path.
>
> **spec 31 addendum** (Q12, user ruling 2026-12-09): `test_main_entrypoint.py` expects head `0003_rule_direction`;
> `test_rabbitmq_handler.py`'s `_SpyUseCase.execute` gains a defaulted `direction` parameter it forwards. Nothing else.
>
> **spec 32 addendum** (Q13, user ruling 2026-12-09): `GetRulesUseCase.test.ts` and `api.test.ts` seed fixtures gain `direction: RuleDirection.ANY` (additions only); `PublishIpRulesUseCase.test.ts`'s five `execute` calls gain the 4th argument; `ipPublishing.test.ts:89`'s key list gains `'direction'`; Python `test_rule_direction.py`'s create_ip.json test strips `direction` before sending. Nothing else.
>
> **spec 32 addendum 2** (Q14, user ruling 2026-12-09): `api.test.ts:44` — the expected payload of "should accept a valid request, publish it and return 202" gains `direction: RuleDirection.ANY` (an addition to a `toMatchObject` expectation, not a seed fixture). Nothing else.
>
> **spec 35a addendum** (Q16 A, user ruling 2026-12-13): `getRulesAndCors.test.ts:67-73` — expected status 500 → 403, plus an
> added `code` expectation (`CORS_ORIGIN_DENIED_CODE`) and its import; title updated; the `describe` title at :49 drops "pins
> today's behaviour; see Question Q16". Its input (`GET /health`, `Origin: FOREIGN`) stays identical; the no-echo test at :75-80
> is unchanged. **Part B:** `tests/system/happyFlow.test.ts` changes as spec 35a B1-B4 say (per-step hints, per-request timeout,
> Prettier, enum types); `TEST_IP`, the three payloads and every `expect` stay (`toBe('any')` -> `toBe(RuleDirection.ANY)` and
> `toBe('blacklist')` -> `toBe(RuleMode.BLACKLIST)` are the same values). Nothing else.
>
> **spec 35a addendum 2** (Q21 A, user ruling 2026-12-13): `getRulesAndCors.test.ts:14-16`, the header comment's point 2 (the CORS
> rejection "pinned, not endorsed … answers 500 … Question Q16 … this spec does not change it") is rewritten to say what is true now:
> a foreign `Origin` is answered 403 `CORS_ORIGIN_DENIED` (spec 35a, Q16 A). **Comment lines only** - no assertion, no input, no
> `describe` / `it` title, no import changes. Nothing else.
>
> Nothing else may be deleted or changed.

**Never mock or stub your way past a real failure.** Database down → start it
(`docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db`). Broker unreachable in a spec
that needs it (29, 32, 35, 35a part B) → **Blocked**. Test doubles are correct where a spec asks for one and a lie
anywhere a spec asks for a real dependency.

**Never print a secret.** `CLOUDAMQP_URL` and `DATABASE_URI` carry passwords. Log, echo and paste only
`CLOUDAMQP_URL_REDACTED` / `DATABASE_URI_REDACTED`. **`docker compose config` expands `env_file` into
`environment` — never print its output**; pipe it into a checker that prints names and booleans only.
`docker inspect` → single fields with `--format`. Never write a verification command whose output would
contain the thing being searched for — count matches (`grep -c`), do not print them.

**The Security Audit is not optional, and it is never deferred.** `npm audit` (full and `--omit=dev`) for
Node, `pip-audit` for Python, plus **all twelve** categories in `FIREWALL_RULES.md` — its own explicit
section in every log entry (gate G6), on every pass, including a re-run that fixes one line. Deferring it
("left to the close-out") is a guaranteed send-back (P8 spec 12, 2026-11-01; `CLAUDE.local.md`). Baseline:
re-measured in spec 26 and again in spec 37a (Q23) — the current value is `ralph/fix_plan.md` "Audit
baseline"; last known before spec 37a (2026-12-02) `npm audit --omit=dev` **0**, full `npm audit` **19
moderate, dev-only**, `pip-audit` **clean**. A new or higher advisory is a finding.

**Documentation is part of done.** No `docs/AI convestion.txt` entry, not complete. **Grep every doc
for the number or name you just changed** (test counts, status codes, `ConflictError`, `seed.ts`,
`node:20`, `RATE_LIMIT`, `direction`) — "update the docs" without a grep is how Project 7's docs rotted.

**Respect the architecture.** `domain/` imports nothing from `application/` or `adapters/` and no
infrastructure package. `application/` imports only `domain/` and its own ports. Express concerns (body
parser errors, the catch-all, limiters) stay in `adapters/in/http/`. Import fences:

| Package | Importable only from |
|---|---|
| `amqplib` | `node-service/src/adapters/out/messaging/` |
| `drizzle-orm` (writes to `rules`) | **nowhere** — Node reads only (`scripts/seed.ts` writes `users`, from spec 33) |
| `express-rate-limit` | `node-service/src/adapters/in/http/` |
| `aio_pika` | `python-rule-service/src/adapters/inbound/rabbitmq/` and `python-rule-service/scripts/` |
| `alembic` | `python-rule-service/migrations/` and `python-rule-service/src/main/` |
| `sqlalchemy`, `psycopg` | Python `adapters/`, `main/`, `migrations/` — never `domain/`/`application/` |
| `option` | anywhere in Python — **including `domain/`** (P9 ruling 4) |

**Type precision.** `RuleDirection` is an enum on both sides (Python `StrEnum`, Node enum) and a `Literal` /
`z.enum` at each boundary — never a bare string. Explicit return types on every TypeScript function;
type hints on every Python signature; never a bare `except:`; never `any`.

**Never emit the completion promise unless it is unequivocally true.**

## Scope

Work only on what the current spec names. Do not touch the carried production blockers (`X-User-Id`,
identity before format), the body-parser order, or any other carried row unless the current spec names it.

## Context you will need

- **Tutor mode is suspended for this loop only if the user confirmed plan ruling 23 at H2** — check
  `ralph/fix_plan.md` "Human / pre-loop prerequisites" H2. If it is not confirmed, write `Tutor-mode
  suspension (ruling 23) not confirmed` under Blocked and stop without a promise.
- Branch: `feature/closeout-stages-1-12` (H1). Never commit to `main`.
- Python modules import bare `domain.x` / `application.x` / `adapters.x` / `main.x`; `src/` is on
  `sys.path` via `pyproject.toml` (pytest) and `prepend_sys_path = src` (alembic). A plain
  `python -m main` on the host needs `PYTHONPATH=src`.
- Anything touching `main.settings` needs real env vars in the process:
  `set -a; source ../.env.dev; source .env.dev; set +a`. The database name comes from `POSTGRES_DB_DEV`
  (`settings.py:114`) — that is how a probe database is selected (`-e POSTGRES_DB_DEV=<probe>`).
- The dev database is in Docker on host port **5433**. With it down, run `pytest tests/unit` only.
- Python 3.14.2 at `python-rule-service/venv/Scripts/python.exe` (Windows layout).
- The Windows `bash` on PATH is the WSL stub; use `"C:/Program Files/Git/bin/bash.exe"
  ./scripts/test-all.sh` or `./scripts/test-all.ps1`.
- Mutation harness on this console: set `PYTHONIOENCODING=utf-8`, or printing jest's `●` crashes on cp1255.
- Integration-test fixture values already taken: IPs `203.0.113.21`–`.25`, `.31`, `.41`–`.89`; port
  `58080`, `59001`–`59099`; domains `p9-*.example.test`; `NONEXISTENT_USER_ID = 999_999_001`. **This phase
  uses** IPs `203.0.113.90`–`.129`, domains `closeout-*.example.test`, ports `59100`–`59199`. Tests assert
  absence first and clean up only what they created.
- Node's contract test pins the **exact** list of `contracts/commands/valid/*.json`
  (`PublishWriteUseCases.test.ts`); Python's outcome table enumerates **every** contract file. A new
  contract file is therefore a named change in both — see the permitted list.
- `waitForConfirms()` waits for every outstanding confirm on the shared channel (P7 note).
- Running the Python container consumes **real** messages from the CloudAMQP queue.
- Express `express.json()` errors carry `type` (`entity.parse.failed`, `entity.too.large`) and `status`;
  their `message` quotes the input — never return or log it.
