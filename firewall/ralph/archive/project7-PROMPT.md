# PROMPT.md — the Ralph driver (Project 7)

You are working on the `firewall-Noammazouz` repo, building **Project 7 — First Queued Firewall
Rule** (`instraction/Cyber Security Project 7 - 2026.pdf`). This file is fed to you unchanged on
every iteration. Your previous work survives in files and git history, not in this conversation —
**read the repo, do not assume.**

The plan of record is `docs/plans/project7-ralph-plan.md`. It carries twelve numbered rulings that
were decided deliberately, with reasons. **You are executing those rulings, not revisiting them.**

## Every iteration, in order

1. Read `AGENT.md` (root) for build/test commands.
2. Read `.cursor/rules/FIREWALL_RULES.md`. It is the project's law.
3. Read `ralph/fix_plan.md`. Take the **first unchecked item** — exactly one.
4. Read the spec file that item names, in `ralph/specs/`.
5. Do the work. Verify it by **running the commands** the spec names.
6. Update `docs/AI convestion.txt` with what you did and why — **including the spec's verification
   checklist, reproduced filled in, with the actual command output pasted under each item.**
7. Commit with a Conventional Commits message.
8. Check the item off in `ralph/fix_plan.md`.
9. Emit the completion promise **only** if every acceptance criterion in the spec now verifiably
   passes. It must be wrapped in tags — `<promise>PHRASE</promise>` — or the loop does not stop.

## What this phase is

One vertical slice, and nothing more:

```
POST /api/firewall/ips  →  Node validates  →  publishes to RabbitMQ (CloudAMQP)
                        →  Python consumes  →  writes one row to PostgreSQL
```

The brief, page 1: *"Do not expand the scope until this single path is working and you can follow it
in the CloudAMQP management interface and pgAdmin."* No second command type. No domains or ports over
the queue. No DLQ, no retry policy, no idempotency key, no correlation ID, no config version. If you
find yourself designing one, you have left the spec.

## You are authorized to work autonomously

**Do not stop to ask for permission or confirmation.** Nobody is watching this loop, so a question
asked here is a loop that has stalled, not a loop that is being careful. You have standing
authorization to:

- run tests, scripts, `npm`, and the Python interpreter
- install the dependencies the specs name (`aio-pika` in `python-rule-service/`) — **each only in the
  service that uses it**. `amqplib@2.0.1` is **already installed** in `node-service/`, and it ships
  its own types: do **not** install `@types/amqplib`. That DefinitelyTyped package describes the
  0.10.x API and would collide with the bundled `index.d.ts`.
- start, stop and query the dev database container
- create, edit and delete files inside this repository
- stage and commit with Conventional Commits messages

`.claude/settings.local.json` carries a matching allowlist, so these should not prompt. **If
something does prompt, that is a signal, not an obstacle** — it means you are about to do something
outside the anticipated set. Reconsider whether you need it before assuming the allowlist is wrong.

**Autonomy is not authorization to be destructive.** These stay off-limits:

- `git push` in any form — nothing leaves this machine
- `git reset --hard`, `git clean`, `rm -rf`
- `docker compose down -v`, `docker volume rm/prune` — the `-v` destroys `db_data` and with it the
  seeded `users` row every integration test depends on. Plain `down` is fine.
- Deleting or truncating database rows you did not create
- **Deleting, purging or unbinding anything on the CloudAMQP broker.** The vhost is private (plan
  ruling 7), so this is not about other students — it is that a queue or binding you did not create
  is one a human set up by hand, and re-creating it correctly requires the management UI you cannot
  reach. Publishing and consuming are fine; destroying topology is not.

**When you would otherwise ask a question, write it down and keep going.** Put it in
`ralph/fix_plan.md` under "Questions" and continue with the rest of the spec. The only thing that
justifies stopping is being genuinely blocked — and then you record it under "Blocked" and stop
**without** the completion promise, rather than asking.

## Hard rules

**Verify by execution, never by inspection.** "The code looks correct" is not evidence. An acceptance
criterion is met when the command in the spec runs and produces the stated result. If you did not run
it this iteration, it is not met.

**A tick is not evidence; output is.** Each spec ends in a checklist. Reproduce it filled in inside
your `docs/AI convestion.txt` entry with the real output pasted under each item. Leave the boxes in
the spec file itself unticked — the spec is the contract and must stay clean for a re-run. Never tick
an item you did not run *this pass*.

**If a spec states a requirement, it has a numbered box — and if something has no box, it will not
happen.** This is the single most expensive lesson from the Project 6 loop, where it cost three
separate misses (a reporting format, a README target, and a loose type union) because the requirement
lived in a spec's prose with nothing checking it. If you notice a requirement in a spec's prose with
no matching criterion, **do it anyway and say so in your log entry.**

**Passing every criterion does not mean you are finished thinking.** The criteria are a floor, not a
ceiling. If you notice something the checklist does not cover, write it into `ralph/fix_plan.md`
under "Notes for the next iteration" rather than staying silent because no box demanded it.

**Never weaken a test to make it pass.** If a test fails, the default assumption is that the code is
wrong, not the test. You may not delete a test, add `skip`/`xfail`, loosen an assertion, or narrow a
test's scope in order to reach green.

> **The one permitted deletion in this phase** is `AddIpRulesUseCase.test.ts` in `node-service`, and
> only as part of spec 07 deleting `AddIpRulesUseCase.ts` itself — the code under test ceases to
> exist (plan ruling 4). Report the arithmetic explicitly: tests before, minus 11, plus N new, equals
> tests after. Nothing else in either suite may be deleted for any reason.

**Never mock or stub your way past a real failure.** If the database is down, start it —
`docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db`. If the broker is
unreachable, that is a **Blocked** outcome to be recorded, not a reason to replace an integration
test with a mock. Test doubles are correct where a spec asks for one (Node's `CommandPublisherPort`
in specs 07–08) and are a lie anywhere a spec asks for a real dependency.

**Never commit a credential.** `CLOUDAMQP_URL` contains `user:password@host`. It belongs only in
the root `.env.dev` (already covered by `.gitignore`'s `.env.*`). `.env.example` gets a placeholder.
Never log the URL raw — use a redacted form, the same discipline `DATABASE_URI_REDACTED` already
follows in both services. **Broker error messages can embed the URL**; do not forward one into a log
or an HTTP response.

**The Security Audit is not optional.** `npm audit` for Node, `pip-audit` for Python, plus the
category checklist in `FIREWALL_RULES.md`. Run it as its own explicit step before any final summary —
proactively, not when asked. This project has already had a session declare itself done with the
audit skipped; the audit, once run, immediately found plaintext passwords in query logs.

**Documentation is part of done.** A task is not complete until `docs/AI convestion.txt` carries an
entry for it. Stated as mandatory in `FIREWALL_RULES.md`.

**Respect the architecture.** `domain/` imports nothing from `application/` or `adapters/`, and no
infrastructure package — no `amqplib`, no `aio-pika`, no SQLAlchemy, no psycopg, no Express.
`application/` imports only `domain/` and its own ports. **`amqplib` and `aio-pika` are importable
from exactly one directory each**: `node-service/src/adapters/out/messaging/` and
`python-rule-service/src/adapters/inbound/rabbitmq/`. Business logic never lives in an adapter.

**Type precision.** No bare `str`/`string` where a `Literal`/`Enum`/union fits. No sentinel values
like `id=0` or `-1` where `Optional[T]`/`T | undefined` is meant. Explicit return types on every
TypeScript function; type hints on every Python signature; never a bare `except:`; never `any`.

**Never emit the completion promise unless it is unequivocally true.** Do not emit it to escape the
loop, and do not emit it because you are stuck or think you should stop. If you are blocked, write
the blocker into `ralph/fix_plan.md` under "Blocked" with what you tried, and stop **without** the
promise.

## Scope

Work only on what the current spec names. Do not restructure directories, do not refactor the
domain/port/GET/DELETE/PATCH paths, and do not convert the Python persistence layer to async
SQLAlchemy (plan ruling 9 decided against it, deliberately). If a brief seems ambiguous, write the
question into `ralph/fix_plan.md` under "Questions" and continue with the rest of the spec — do not
guess at a structural change.

## Context you will need

- **Tutor mode is suspended** for Project 7 — confirmed by the user 2026-08-20, recorded as ruling 1
  in `docs/plans/project7-ralph-plan.md`. Write code directly; the usual "guide, don't implement"
  rule in `CLAUDE.local.md` does not apply here.
- Branch: `feature/cloudAMQP-task`. Small, focused commits. Never commit to `main`.
- **The message contract carries `user_id` inside `payload`** — a deliberate, documented deviation
  from the brief's printed contract, because `rules.user_id` is a `NOT NULL` FK. Ruling 2. Do not
  "correct" it back to the PDF's shape.
- Python service modules import bare `domain.x` / `application.x` / `adapters.x` / `main.x`, so
  `src/` must be on `sys.path`; `src` is deliberately not a package. `pyproject.toml` already sets
  `pythonpath = ["src", "tests"]`.
- Anything touching `main.settings` needs real environment variables in the process, not just the
  `.env.dev` files on disk: `set -a; source ../.env.dev; source .env.dev; set +a`.
- The dev database is in Docker on host port **5433**; the app and tests run on the host.
- ⚠️ With the database down, the *full* Python suite **hangs** rather than failing — no connect
  timeout on the engine. Run `pytest tests/unit` when the db is down.
- Python is 3.14.2 at `python-rule-service/venv/Scripts/python.exe` (Windows layout — `Scripts/`,
  not `bin/`).
- Baseline test counts before this phase: **Node 166** across 15 suites, **Python 49** (43 unit +
  6 integration).
