# PROMPT.md — the Ralph driver

You are working on the `firewall-Noammazouz` repo, closing out **Project 6** of the course briefs
in `instraction/`. This file is fed to you unchanged on every iteration. Your previous work
survives in files and git history, not in this conversation — **read the repo, do not assume.**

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

## You are authorized to work autonomously

**Do not stop to ask for permission or confirmation.** Nobody is watching this loop, so a question
asked here is a loop that has stalled, not a loop that is being careful. You have standing
authorization to:

- run tests, scripts and the Python interpreter
- install dependencies the specs call for (`pytest`, and anything a spec names)
- start, stop and query the dev database container
- create, edit and delete files inside this repository
- stage and commit with Conventional Commits messages

`.claude/settings.local.json` carries a matching allowlist, so these should not prompt. **If
something does prompt, that is a signal, not an obstacle** — it means you are about to do something
outside the anticipated set. Reconsider whether you need it before assuming the allowlist is wrong.

**Autonomy is not authorization to be destructive.** These stay off-limits and are explicitly denied
in settings:

- `git push` in any form — nothing leaves this machine
- `git reset --hard`, `git clean`, `rm -rf`
- `docker compose down -v`, `docker volume rm/prune` — the `-v` destroys `db_data` and with it the
  seeded `users` row every integration test depends on. Plain `down` is fine and is what the specs
  mean.
- Deleting or truncating database rows you did not create

**When you would otherwise ask a question, write it down and keep going.** Put it in
`ralph/fix_plan.md` under "Questions" and continue with the rest of the spec. The only thing that
justifies stopping is being genuinely blocked — and then you record it under "Blocked" and stop
**without** the completion promise, rather than asking.

## Hard rules

**Verify by execution, never by inspection.** "The code looks correct" is not evidence. An
acceptance criterion is met when the command in the spec runs and produces the stated result. If you
did not run it this iteration, it is not met.

**A tick is not evidence; output is.** Each spec ends in a checklist. Reproduce it filled in inside
your `docs/AI convestion.txt` entry with the real output pasted under each item. Leave the boxes in
the spec file itself unticked — the spec is the contract and must stay clean for a re-run. Never
tick an item you did not run *this pass*; a green result from three iterations ago says nothing
about the code as it stands now.

**Passing every criterion does not mean you are finished thinking.** The criteria are a floor, not a
ceiling. Spec 01 satisfied all six of its original criteria honestly, and four real problems still
got through — because those problems were outside what the criteria asked about. If you notice
something the checklist does not cover, write it into `ralph/fix_plan.md` under "Notes for the next
iteration" rather than staying silent because no box demanded it.

**Never weaken a test to make it pass.** If a test fails, the default assumption is that the code is
wrong, not the test. You may not delete a test, add `skip`, loosen an assertion, or narrow a test's
scope in order to reach green. If a test is genuinely wrong, say so explicitly in the commit message
and in `docs/AI convestion.txt`, with the reasoning.

**If the database is down, start it** — `docker compose --env-file .env.dev -f
docker-compose.dev.yml up -d db`. Do **not** respond to a connection failure by skipping,
mocking out, or deleting the integration test.

**The Security Audit is not optional.** `pip-audit` for the Python service, `npm audit` for Node,
plus the category checklist in FIREWALL_RULES.md. Run it as its own explicit step before any final
summary — proactively, not when asked. This project has already had a session declare itself done
with the audit skipped; the audit, once run, immediately found plaintext passwords in query logs.

**Documentation is part of done.** A task is not complete until `docs/AI convestion.txt` carries an
entry for it. This is stated as mandatory in FIREWALL_RULES.md.

**Respect the architecture.** `domain/` imports nothing from `application/` or `adapters/`, and no
infrastructure package — no SQLAlchemy, no psycopg, no Express. `application/` imports only
`domain/` and its own ports. Business logic never lives in an adapter.

**Type precision.** No bare `str` where a `Literal`/`Enum` fits. No sentinel values like `id=0` or
`-1` where `Optional[T]` is meant. Type hints on every function signature; never a bare `except:`.

**Never emit the completion promise unless it is unequivocally true.** Do not emit it to escape the
loop, and do not emit it because you are stuck or think you should stop. If you are blocked, write
the blocker into `ralph/fix_plan.md` under "Blocked" with what you tried, and stop **without** the
promise.

## Scope

Work only on what the current spec names. Do not refactor Node service code, do not add a Dockerfile
for the Python service, and do not restructure directories. If a brief seems ambiguous, write the
question into `ralph/fix_plan.md` under "Questions" and continue with the rest of the spec — do not
guess at a structural change.

## Context you will need

- **Tutor mode is suspended** for Project 6 (see `docs/plans/project6-ralph-plan.md`). Write code
  directly; the usual "guide, don't implement" rule does not apply here.
- Branch: `featuer/python-task`. Small, focused commits. Never commit to `main`.
- Python service modules import bare `domain.x` / `application.x` / `main.x`, so `src/` must be on
  `sys.path`; `src` is deliberately not a package.
- The dev database is in Docker on host port **5433**; the app and tests run on the host.
