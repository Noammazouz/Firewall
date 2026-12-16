# Spec 36 — Item 9: Postman collection

**Completion promise:** emit literally `<promise>POSTMAN-COMPLETE</promise>` — the tags are required.
· **Max iterations:** 15

**Depends on spec 35, Reviewed.**

## Why this exists

Plan of record, item 9: *"Stage 5 Task 1. No collection is committed."* Every endpoint gets at least one
request with a test script; writes assert 202 + `operation_id`; one negative case asserts 400 + `code`.

Plan rulings this spec executes: **20** (no `newman` — the Collection Runner is the user's manual check
M4), 27, 28, 29.

## What to build

### 1. `docs/postman/firewall.postman_collection.json`

Postman Collection **v2.1** (`info.schema` =
`https://schema.getpostman.com/json/collection/v2.1.0/collection.json`). `{{baseUrl}}` and `{{userId}}`
from the environment; every `/api/firewall/*` request sends `X-User-Id: {{userId}}`. Folders, in this
order (the Runner executes top to bottom):

1. **Health** — `GET {{baseUrl}}/health` → 200, `status === "ok"`.
2. **Create** — `POST /api/firewall/ips` (with `"direction": "src"`), `POST /domains`, `POST /ports` →
   each 202, `status === "accepted"`, `operation_id` is a UUID. Use values from this phase's fixture range
   (PROMPT.md) so they never collide with real rules.
3. **Read** — `GET /api/firewall/rules` (200, an object grouped by type and mode — Q22 A, 2026-12-16; was "array") and `GET /api/firewall/rules?type=ip` (200, every
   rule `type === "ip"`). The IP request **waits for the async create**: a bounded retry (e.g. up to 10
   tries, 500 ms apart, via `pm.execution.setNextRequest` on the same request or `setTimeout` +
   `pm.sendRequest` — name the mechanism) until the created IP appears; then it stores its id in a
   collection variable `ruleId` and asserts `direction === "src"`. On the last try it **fails with a
   message**, it does not loop forever.
4. **Update** — `PATCH /api/firewall/rules/status {"ids":[{{ruleId}}],"active":false}` → 202 + UUID.
5. **Delete** — `DELETE /api/firewall/rules {"ids":[{{ruleId}}]}` → 202 + UUID; then delete the domain and
   port rules the collection created (look them up the same bounded way) so the Runner leaves nothing
   behind.
6. **Negative** — `POST /api/firewall/ips {"values":["999.1.1.1"],"mode":"blacklist"}` → **400** and a
   `code` (assert the exact code the API returns — run it and read it); plus `GET /api/firewall/nope` →
   404 `ROUTE_NOT_FOUND` (spec 27) and a malformed body → 400 `INVALID_JSON` (spec 26).

Every request has a `test` event script using `pm.test(…)` with at least one `pm.expect`.

### 2. `docs/postman/dev.postman_environment.json`

Two values: `baseUrl` = `http://localhost:3000`, `userId` = `1`. **No secret of any kind** (no broker URL,
no database credentials).

### 3. A structure test that runs in `npm test` — `node-service/tests/unit/docs/postmanCollection.test.ts`

Reads both files (fixed paths, no user input) and asserts: valid JSON; the v2.1 schema URL; the
environment has exactly `baseUrl` and `userId`; the collection covers **every route `firewallRoutes`
registers plus `/health`** (read the route list from the router or a shared constant, not a hand-copied
list — so a new route without a request fails the test); every request has a `test` script containing
`pm.test`; every POST/PATCH/DELETE request's script checks `202` and `operation_id`; at least one request
checks `400` and `code`; no value matches `/amqps?:\/\/|password|secret/i`.

### 4. README

A short "Postman" section: where the files are, **how to import** (Postman → Import → both files; select
the `dev` environment), that the stack must be up (`docker compose … up -d`), and to run the folder order
with the Collection Runner. (Plan item 9 "Done when: The README says how to import it.")

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 35 Reviewed (paste the line).
2. ☐ `node -e "JSON.parse(require('fs').readFileSync('docs/postman/firewall.postman_collection.json','utf8'));JSON.parse(require('fs').readFileSync('docs/postman/dev.postman_environment.json','utf8'));console.log('ok')"`
   (from the repo root) → `ok`.
3. ☐ `npx jest tests/unit/docs/postmanCollection.test.ts --verbose` → all pass (paste).
4. ☐ **Mutations** (red → revert → green): (a) delete the PATCH request → the route-coverage test red;
   (b) remove the `202` check from the DELETE script → red; (c) add `"password": "x"` to the environment →
   red.
5. ☐ `grep -ciE "amqps?://|password|secret" docs/postman/*.json` → `0` each, with a same-pattern control on
   `.env.example` (`≥ 1`).
6. ☐ **Each request's behaviour reproduced without Postman** — the loop cannot run the Runner: with the
   stack up, the same calls by `curl` in folder order (paste request + status + the field each test
   asserts), ending with the cleanup leaving **0** rules with the collection's values. This proves the
   expectations are right; the Runner run itself is M4.
7. ☐ README section present: `grep -n "Postman" README.md` (paste) and the import steps.
8. ☐ Counts: `npm test` arithmetic, `docs/TESTING.md` updated; coverage still `All files | 100 |`.
9. ☐ Full gates G3, audits vs the phase baseline (no new dependency); G1–G10; G6 Path Traversal row: the
   structure test reads two fixed paths only (paste the lines).

**Manual — not a loop criterion (REVIEW §7 M4):** Collection Runner, `dev` environment, whole
collection → all green, nothing left behind.

## Out of scope

`newman` or any CLI runner (new dependency — Question if wanted); a production environment file (no prod
queue exists — carried row 6); authentication headers beyond `X-User-Id`.

## If blocked

The route list cannot be read from the router without changing production code → use a shared exported
constant of route paths **only if** the router already builds from one; otherwise Question + continue with a
hand list marked as such in the test (a Note, not a silent choice).
