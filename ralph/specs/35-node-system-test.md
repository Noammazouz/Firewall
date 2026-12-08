# Spec 35 — Item 8: a Node-side happy-flow system test

**Completion promise:** emit literally `<promise>SYSTEM-TEST-COMPLETE</promise>` — the tags are required.
· **Max iterations:** 20

**Depends on spec 34, Reviewed.** Needs Docker Desktop (H3), the dev stack up through spec 29's compose
flow, and the queue checked empty with the bindings present (H4). **This spec publishes and consumes real
messages.**

## Why this exists

Plan of record, item 8: *"Stage 5 asks for one happy-flow system test, and Stage 20 asks for one in the
Node code. The kernel repo's `tests/system_test.py` covers the kernel end; the firewall repo has none of
its own."*

Plan rulings this spec executes: **19**, 29.

## What to build

### 1. Placement and scripts

- `node-service/tests/system/happyFlow.test.ts`.
- `node-service/jest.config.js`: `testPathIgnorePatterns: ['/node_modules/', '/tests/system/']` so
  `npm test` never runs it.
- `package.json`: `"test:system"`. **Note:** `testPathIgnorePatterns` from the config also applies to an
  explicit path on the CLI, so the plan's literal `jest tests/system --runInBand` would find **0 tests**.
  The script must override the ignore list for this run — `jest tests/system --runInBand
  --testPathIgnorePatterns=/node_modules/` — prove it with criterion 3. (Same intent as the plan, the
  working form.)
- Coverage: `tests/system/` is not under `src/`, and `npm test` does not run it, so spec 34's 100% is
  unaffected — prove it (criterion 4).

### 2. The test — against the running stack

Base URL from `SYSTEM_TEST_BASE_URL` (default `http://localhost:3000`), user from `SYSTEM_TEST_USER_ID`
(default `1`, the seeded user). One IP from this phase's fixture range (PROMPT.md), a named constant.

1. **Self-heal first:** if a rule with that IP already exists (a previous run that failed while Python was
   down, whose create was applied later), delete it and poll until it is gone.
2. `POST /api/firewall/ips` → expect **202** and a UUID `operation_id`.
3. Poll `GET /api/firewall/rules?type=ip` until the rule appears (Python applied it); assert `active:
   true`, `mode`, and `direction: "any"` (spec 32).
4. `PATCH /api/firewall/rules/status {ids:[id], active:false}` → 202; poll until `active: false`.
5. `DELETE /api/firewall/rules {ids:[id]}` → 202; poll until it is gone.

- **Polling is bounded:** one helper, a named deadline (e.g. 30 s) and interval (e.g. 500 ms). On timeout it
  fails with a message that names the step and the likely cause — `rule 203.0.113.x did not appear within
  30 s — is python-rule-service running and bound to the queue?` — never a bare jest timeout. The jest
  timeout for the test is larger than the sum of the deadlines, stated.
- **Clean up even on failure:** `afterAll` deletes the rule if its id is known (best effort, logged, never
  masks the original failure). A create still queued while Python is down cannot be deleted by id — step 1
  is what cleans that up on the next run; say so in a comment.
- Use Node's built-in `fetch` (no new dependency). Explicit return types; no `any`; the response bodies are
  narrowed with type guards.

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 34 Reviewed (paste the line).
2. ☐ `npx jest --listTests | grep -c "tests/system"` → `0` (excluded from the default run).
3. ☐ `npm run test:system -- --listTests | grep -c "happyFlow"` → `1` (the override works).
4. ☐ `npm test` count unchanged from spec 34; `npx jest --coverage 2>&1 | grep "All files"` → still
   `All files | 100 |`.
5. ☐ **Stack up:** `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build`; `ps -a`
   pasted (`migrate exited 0`, the rest running); `SYSTEM_TEST_BASE_URL=http://localhost:3000 npm run test:system`
   → **1 passed**; paste the summary and its wall time. Run it **twice in a row** — both pass (self-heal and
   cleanup work).
6. ☐ **Fails clearly, does not hang:** `docker compose … stop python-rule-service`; `time npm run test:system`
   → exit ≠ 0, the failure message names the step and the cause (paste), wall time < the stated jest
   timeout. Then `docker compose … start python-rule-service`; wait for `service.ready`; run the test again →
   passes, and afterwards `GET /api/firewall/rules?type=ip` contains **no** rule with the test IP (paste the
   count `0`).
7. ☐ **Mutation:** make step 3 poll for a different IP → the run fails at that step with the clear message
   (not a jest timeout); revert.
8. ☐ The python-rule-service log for the passing run shows three `message.persisted` lines (create, status,
   delete) with `operation_id`s matching the 202 bodies (paste `operation_id` fields only).
9. ☐ Docs: `docs/TESTING.md` and README "Testing" describe `npm run test:system`, its env vars and that it
   needs the stack; `AGENT.md` command list. Grep pasted.
10. ☐ Full gates G3 (incl. `npx jest --coverage`), audits vs the phase baseline (no new dependency —
    `git diff <start>..HEAD -- node-service/package.json` shows only the script); G1–G10.

## Out of scope

A Python-side system test; the kernel end (kernel repo); running the system test in `test-all.sh` (it needs
the live stack — mention it in TESTING.md instead); Postman (spec 36).

## If blocked

The broker is unreachable or the bindings are gone (CloudAMQP idle expiry) → Blocked with the redacted
error; the user re-creates them (H4). Never mock the stack for this test.
