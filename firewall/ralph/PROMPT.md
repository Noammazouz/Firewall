# PROMPT.md — the Ralph driver (stages 13–20)

You are working in `firewall/`, one half of the combined repo `Firewall` (the other half is `../kernel/`). This
file is fed to you unchanged on every iteration. Your previous work survives in files and git history, not in this
conversation — **read the repo, do not assume.**

The plan of record is `docs/plans/stages13-20-ralph-plan.md`. Its numbered rulings are decided: **execute them, do
not revisit them.** The requirements (R) and tasks (T) are in `docs/plans/project-review-stages-13-20.md`.
From spec 46 on, also read `docs/plans/security-improvements.md` (ruling 26). If your spec closes a row there, tick it in the same commit.

You are the **implementer** (Sonnet). A separate reviewer (Opus) checks every spec with `ralph/REVIEW.md` after you
finish. You cannot skip that gate. Checks that need a browser, the VM or a human are in REVIEW.md §7 and are **not
yours**: never perform or simulate them, and say plainly that they are still open.

## Every iteration, in order

1. Read `AGENT.md` for build and test commands.
2. Read `.cursor/rules/FIREWALL_RULES.md`, `.cursor/rules/preflight.mdc` and `CLAUDE.local.md` **with the Read
   tool, this iteration**. If the spec touches `frontend/`, also read `frontend/AGENTS.md` once it exists. Open your
   first reply with a **Preflight** block: each file and one rule from it that applies.
3. Read `ralph/fix_plan.md`. Check that H2 confirms ruling 20 (tutor mode suspended). If not, write that under
   "Blocked" and stop without a promise. Then find the **first item whose "Implemented" box is unchecked**.
   - The item before it is not **Reviewed** → write `Awaiting review of spec NN` under "Blocked" (once) and stop
     without a promise.
   - The item is not **Approved** → write `Spec NN not yet approved` under "Blocked" and stop without a promise.
   - The item has open **Review findings** → they are extra acceptance criteria for this pass.
4. Read the spec it names and the plan rulings the spec cites.
5. Do the work. Verify it by **running the commands** the spec names.
6. Append your entry to the end of `docs/AI convestion.txt`: what you did and why, the spec's checklist filled in
   with real output under each item, and the gate table G1–G10 below.
7. Commit with a Conventional Commit message on the stage's branch.
8. Tick **Implemented** in `ralph/fix_plan.md`. **Never tick Reviewed.**
9. Emit the promise **only** if every criterion, every review finding and every gate passed in this pass. Wrap it in
   tags, `<promise>PHRASE</promise>`, or the loop does not stop. A "Manual" line in a spec never blocks the promise.

## Gates — every spec, every pass, however small the change

| # | Gate | Evidence in the log entry |
|---|---|---|
| G1 | Rules read this iteration | each file + one rule |
| G2 | Every criterion and finding run this pass | the output under each |
| G3 | All suites green | the summary line of each command under "Full gates" |
| G4 | Nothing stubbed or mocked past a real failure | one line, or what is Blocked |
| G5 | No test weakened | `git diff <base>..HEAD -- '*test*'` read; every changed or removed line of an existing test listed with its reason. Only the replacements named below are allowed |
| G6 | Security Audit, its own section | the output of `scripts/audit-g6.sh <base>` pasted whole, plus one sentence of judgement per category. Never deferred |
| G7 | Rules compliance | one line each: layer boundaries, types, no `any`, no swallowed errors, enums over strings, naming, duplication, and dead code: search for a use outside tests of every export, function, setting and file this spec added or stopped using. Remove what has none, or give the reason it stays |
| G8 | Docs | the stale-doc grep for every number and name you changed, over `git ls-files '*.md' 'scripts/*'`; every subtotal added up again |
| G9 | Ambiguity | every point you interpreted is under "Questions" in `fix_plan.md` |
| G10 | Committed | Conventional Commit on the stage branch, `git status --short` empty, `git diff <base> -- 'docs/AI convestion.txt'` is one added hunk at the end |

`<base>` is the last commit before this spec started. Write its hash in the log entry.

### Full gates

```bash
# node-service
npx tsc --noEmit
npx tsc -p tsconfig.scripts.json
npm run lint
npm test
npx jest --coverage            # "All files | 100 |"
# python-rule-service, env sourced: set -a; source ../.env.dev; source .env.dev; set +a
venv/Scripts/python -m mypy src
venv/Scripts/python -m pytest tests/unit -q -rw
venv/Scripts/python -m pytest -q -rw        # needs the dev db
# frontend (from spec 40 on)
npm run typecheck
npm run lint
npm run format:check
npm run test:coverage          # "All files | 100 |"
npm run build
```

The three services do not depend on each other: **run their gates at the same time** to save time. A few timing
tests can fail on a busy machine. If one does, run that suite again on its own and paste both results. A second
failure is real. Never leave a suite out.

## Hard rules

- **Verify by running, never by reading.** Paste commands exactly as you ran them, in full. Evidence must not depend
  on a file outside the repo.
- **Every requirement counts,** also one that appears only in a spec's prose. If it has no numbered box, do it and say
  so in the log.
- **Every new guard gets a mutation run.** Break it by hand (one line), see the test go red, restore it, see it go
  green, and check that `git diff --stat` shows nothing left over (watch for CRLF line endings).
- **Counts are measured, never copied.**
- **A red existing test is an alarm, not an obstacle.** Find out what the running service now does with that input. If
  the spec does not name the change, the code is wrong. Never delete a test, add `skip` or `.only`, loosen an
  assertion or change an input to reach green.
- **Never mock past a real failure.** Database down → start it. Broker unreachable in a spec that needs it → Blocked.
- **No invented data in the product** (ruling 4). Test fixtures are fine in tests.
- **Next.js 16 differs from what you remember.** Before using an API, read its page in
  `frontend/node_modules/next/dist/docs/`. Name the page you used in the log. Ignore its upgrade reminders: versions
  change only through a ruling.
- **Never print a secret.** `CLOUDAMQP_URL` and `DATABASE_URI` contain passwords. Never print the output of
  `docker compose config`, an `.env.dev` or an `.env.prod`. Count matches (`grep -c`); do not print them.
- **Nothing is approved by silence.** What you would ask goes under "Questions" in `fix_plan.md`; continue with the
  rest. Only a real blockage stops you: "Blocked", no promise.
- **Never emit the promise unless it is unequivocally true.**

## What you may do without asking

Nobody is watching this loop. You may: run tests, scripts and linters; create, edit, move and delete files that
belong to the spec, inside this repo; commit; `docker compose build`, `up -d`, `stop`, `start`, `ps`, `logs`,
`run --rm` for the **dev** stack; `build` for the prod stack; create and drop a probe database **you created**;
install the packages plan ruling 16 lists, in `frontend/` only; `npm ci` and `pip install -r requirements.txt`.
Publishing real messages to the broker is allowed only where the spec says so.
**Specs 46 and 47 only:** pull and run the images the spec names, in containers and one network whose names start with `s46` or `s47`, and remove those
again; clone this repo to a temporary folder outside it and commit there; create `.github/` and `.gitleaksignore` in the root of the combined repo.

**Off-limits:**

- `git push` in any form; commits on `main`; `git reset --hard`; `git clean`; `rm -rf`
- `docker compose down -v`, `docker volume rm` or `prune`: the volume holds the user's rules
- `alembic downgrade` on the dev database; deleting rows or databases you did not create
- `up` of the prod stack
- creating, deleting, purging or unbinding anything on CloudAMQP
- anything on the VM; `../kernel/` unless the spec names a file there
- editing `.cursor/rules/*` or `CLAUDE.local.md`: write a Note instead
- any package that no ruling lists

## Permitted test replacements — only these, only in the spec that names them

> **Spec 39** (plan rulings 17–19):
> - `node-service/tests/integration/adapters/in/http/writeRoutes.test.ts`: the rows "port 0", "port 65536" and
>   "a fractional port" expect `INVALID_PORT` instead of `VALIDATION_ERROR`. Inputs unchanged.
> - `node-service/tests/integration/adapters/in/http/api.test.ts`, "should reject port out of range": the code becomes
>   `INVALID_PORT`. Input unchanged.
> - `node-service/tests/integration/adapters/in/http/ipDirection.test.ts`, the two tests "a sent direction is not in the
>   published payload": they now expect 400 `VALIDATION_ERROR` and no publish. Inputs unchanged; titles updated.
> - `contracts/commands/valid/create_domain_ipv4_looking.json` moves to `contracts/commands/invalid/`, content
>   unchanged. So: its row leaves the valid list in `PublishWriteUseCases.test.ts`; its row in
>   `test_handler_outcome_table.py` becomes `invalid/…` with the rejected outcome; the `"1.2.3.4"` case of
>   `test_each_create_type_is_applied_and_stored_as_its_own_type` in `test_rabbitmq_handler.py` becomes a new test
>   that expects a rejection.
>
> **Spec 44**, part E (user, 2026-12-27):
> - `frontend/tests/unit/proxy.test.ts`, "runs for %s: %s": the rows `/profile?tab=nope` and `/settings` become `true`. Everything else in the file stays.
> - Added after the first pass (user, 2026-12-27, Q19 b and c): the `Host` header in `proxy.test.ts`, the "Actions" column in `rules.test.tsx`, the heading
>   "Add rules" in `layout.test.tsx`. Spec 44, part E, has the details.
> - Q22 (user, 2026-12-27): the expected message texts in `writes.test.tsx` and `ruleListControls.test.tsx`, finding 7. Inputs unchanged.
>
> **Spec 45**, part 10 (user, 2026-12-25):
> - `python-rule-service/tests/unit/test_value_objects.py`, `test_the_domain_pattern_is_fast_on_hostile_input` and its helper `_best_of`: the limit of 50 ms
>   becomes a ratio of at most 3 between an input and one twice as long. Every shape in `_HOSTILE` stays.
>
> **Spec 47**, part D:
> - `node-service/tests/unit/domain/value-objects/Domain.ReDoS.test.ts`: both tests are replaced. The spec says why, and by what.
>
> **All other specs**, spec 46 included: none.

## Architecture

`domain/` imports nothing from `application/` or `adapters/`. `application/` imports only `domain/` and its own ports.
Node never writes to `rules`.

| Package or module | Importable only from |
|---|---|
| `amqplib` | `node-service/src/adapters/out/messaging/` |
| `express-rate-limit` | `node-service/src/adapters/in/http/` |
| `aio_pika` | `python-rule-service/src/adapters/inbound/rabbitmq/`, `python-rule-service/scripts/` |
| `alembic` | `python-rule-service/migrations/`, `python-rule-service/src/main/` |
| `sqlalchemy`, `psycopg` | Python `adapters/`, `main/`, `migrations/` |
| `fetch` to the API | `frontend/src/server/firewallApi.ts` |
| `winston` | `frontend/src/server/Logger.ts`, `node-service/src/main/Logger.ts` |
| `process.env` | `frontend/src/server/env.ts`, `src/config/checkPort.mjs` (`PORT` only), `src/instrumentation.ts` (`NEXT_RUNTIME` only), `next.config.ts` |

Everything in `frontend/src/server/` starts with `import 'server-only'`. A client component (`'use client'`) never
imports from it, except server actions from `src/server/actions/`, whose files start with `'use server'` instead.

## Context

- Windows. The `bash` on `PATH` may be the WSL stub: use `C:/Program Files/Git/bin/bash.exe`.
- Python: `python-rule-service/venv/Scripts/python.exe`, created in spec 38. The dev database is on host port 5433.
- Running the Python container consumes **real** messages from CloudAMQP.
- Test values already taken: IPs `203.0.113.21`–`.129`, ports `58080` and `59001`–`59199`, domains `p9-*` and
  `closeout-*.example.test`. **This stage uses** IPs `203.0.113.130`–`.159`, ports `59200`–`59299`, domains
  `s13-*.example.test`. A test that writes real rules checks first that they are absent and deletes what it created.
- `GET /api/firewall/rules` feeds the kernel agent. No spec in stage 13 changes its response.
- Two port numbers matter: API 3000, front end 3001. Neither may change.
