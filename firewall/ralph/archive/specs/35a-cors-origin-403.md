# Spec 35a — (A) a foreign `Origin` is a 403, not a 500 · (B) system-test hardening

**Completion promise:** emit literally `<promise>CORS-403-COMPLETE</promise>` — the tags are required.
· **Max iterations:** 20

**Depends on spec 35, Reviewed.** Part A needs no broker. **Part B needs Docker Desktop (H3), the dev stack up
and the queue checked empty with the bindings present (H4) — it publishes and consumes real messages**, like
spec 35. No VM, no manual check. Written 2026-12-13 by the reviewer (Opus) after the user ruled Q16 (A) ("about
Q16 do A"); part B added the same day at the user's request ("why not just put it in spec 35a?") — the spec 35
review notes N1-N4, which had been placed on spec 35 after it was already Reviewed. **Needs the user's approval**
before the loop may start it.

Do part A first, then part B: the system test sends no `Origin`, so part A cannot change its outcome, and part B's
live runs then prove both on the final code.

## Why this exists

`ralph/fix_plan.md` Q16 (found by spec 34, criterion 10). `server.ts:29-41` refuses an origin outside
`CONSTANTS.ALLOWED_ORIGINS` with `callback(new Error('Not allowed by CORS'))`. That plain `Error` reaches
`errorHandler`'s generic branch (`errorHandler.ts:54-59`), so:

- a browser on a foreign site gets **500 `INTERNAL_SERVER_ERROR`**, as if the server had crashed. It is the
  client's mistake, so it should be a **403**;
- each one is logged at **`error` with a stack** (`logger.error('Unexpected error', { error, stack })`), so any
  page anywhere can fill the error log;
- it happens on **every method, the preflight `OPTIONS` included**. Reviewer probe at 891c122, real backend:
  `GET` / `POST` / `OPTIONS /health` with `Origin: https://evil.example.test` -> `500`, no
  `Access-Control-Allow-Origin`; body `{"status":"error","code":"INTERNAL_SERVER_ERROR","message":"An unexpected error occurred"}`;
  `logs backend | grep -c "Not allowed by CORS"` -> 4.

Requests with **no** `Origin` (curl, the VM agent, the system test, Postman) never reach this branch and do
not change.

## What to build

### 1. The error — an HTTP-adapter concern

CORS is HTTP, so the error does **not** go in `domain/errors/` (that layer has no HTTP concepts). Put it beside
`bodyParserErrors.ts`, the existing pattern for an Express-level client error:

- `node-service/src/adapters/in/http/middleware/corsErrors.ts`: `class CorsOriginDeniedError extends Error`
  (`name`, `Object.setPrototypeOf`, the `NotFoundError.ts` shape), plus the constants
  `CORS_ORIGIN_DENIED_CODE = 'CORS_ORIGIN_DENIED'` and `CORS_ORIGIN_DENIED_MESSAGE` (fixed text, e.g.
  `'Cross-origin request not allowed'`). The constructor takes **no argument**: the origin is client input and
  must never be stored in the error, its message or a log.
- `server.ts:40`: `callback(new CorsOriginDeniedError())`. Nothing else in `server.ts` changes; the order of
  `cors()`, the limiters and `express.json()` stays as it is (carried row 12, Q11).

### 2. The response and the log

`errorHandler.ts` gets one branch, **before** the generic 500:

- `403` `{ status: 'error', code: CORS_ORIGIN_DENIED_CODE, message: CORS_ORIGIN_DENIED_MESSAGE }`;
- `logger.warn('Rejected cross-origin request', { code })` — **warn**, code only: no origin, no stack, no
  `err.message`;
- still **no** `Access-Control-Allow-Origin` header (the browser must still block the page from reading it).

### 3. Tests — one named replacement, the rest new

**Named replacement (PROMPT.md "spec 35a addendum"):** `tests/integration/adapters/in/http/getRulesAndCors.test.ts:67-73`
*"answers a foreign Origin with the generic 500 today, granting it no CORS header"* → expected status
`500` → `403`, plus `expect(response.body.code).toBe(CORS_ORIGIN_DENIED_CODE)` and the import it needs; title
updated (e.g. *"answers a foreign Origin with 403 CORS_ORIGIN_DENIED, granting it no CORS header"*); the
`describe` title at :49 drops "pins today's behaviour; see Question Q16". Its **input** (`GET /health`,
`Origin: FOREIGN`) stays identical. The no-echo test at :75-80 is **unchanged** and must still pass.

**New tests** (new `it` blocks or a new file):

- a foreign-Origin `OPTIONS` preflight and a foreign-Origin `POST` write → 403 `CORS_ORIGIN_DENIED`, no
  `Access-Control-Allow-Origin`, nothing published (`FakeCommandPublisher` empty);
- the log: a spy on the logger shows **one `warn`**, **no `error`**, and neither the origin nor
  `Not allowed by CORS` in any logged argument;
- `CorsOriginDeniedError` unit: `instanceof` holds, `name`, the fixed message.

Coverage stays **100 % statements** (`jest.config.js` `coverageThreshold`).

### 4. Part B — harden the system test (spec 35 review notes N1-N4)

Only `node-service/tests/system/happyFlow.test.ts` changes. Its fixture IP (`203.0.113.110`), its three request
payloads and its assertions stay; nothing is removed (PROMPT.md "spec 35a addendum").

- **B1 — a hint per step (N1).** Today `pollRule` always ends "is python-rule-service running and bound to the
  queue?". Under the spec 35 review's mutation R23 (Node's status route always sends `active: true`) the run failed
  at `deactivate` with that text, though Python was up and had just applied the create. Each poll step gets its own
  hint, as a named constant: `self-heal` and `create` keep the Python hint; `deactivate` and `delete` say the
  consumer already applied the create, so the command was published or applied wrongly, and to look for that
  `operation_id` in the backend and `python-rule-service` logs. So the step's 202 `operation_id` goes into the
  message (`readOperationId`'s return value is used, not dropped).
  *Amended by Q20 (B), user 2026-12-13: the `deactivate` / `delete` hint points at the **python-rule-service** logs only and says the
  backend logs the request line, not the id (the backend never logs the `operation_id`).*
- **B2 — a timeout per request (N2).** `request()` calls `fetch` with no `signal`, so a gateway that accepts the
  connection and never answers ends in jest's bare timeout, which spec 35 §2 forbids. Every `fetch` gets
  `AbortSignal.timeout(REQUEST_TIMEOUT_MS)` (a named constant); on timeout the test fails with a message naming the
  method, the path and "the gateway did not answer within N s", not a bare `AbortError`. `JEST_TIMEOUT_MS` is
  recomputed to exceed the worst case (the polls plus the per-request timeouts), with the sum in its comment.
- **B3 — Prettier (N3).** The file is formatted (`happyFlow.test.ts:193` today). Only this file; the 8 older test
  files that fail `prettier --check` are not this spec's.
- **B4 — precise types (N4).** `IpRule.mode: RuleMode` and `.direction: RuleDirection`, imported from
  `src/domain/enums/`; `isIpRule` checks each value against its enum (`Object.values(RuleDirection).includes(…)`),
  so a rule with an unknown value is not taken for the test rule. Every arrow function has an explicit return type
  (five lack one today: `grep -nE "\b[a-z]+ =>" tests/system/happyFlow.test.ts` -> lines 117, 172, 183, 194, 198 at
  891c122). The assertions use the enums (`toBe(RuleMode.BLACKLIST)`, `toBe(RuleDirection.ANY)`).

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 35 Reviewed (paste the line).
2. ☐ **Before** (start commit, real app): the three probes above (`GET`, `POST`, `OPTIONS` with a foreign
   `Origin`) → `500` each, and a no-`Origin` `GET /health` → `200`. Paste the status lines. Use a `buildTestApp`
   probe, or the running backend; paste the probe's source inline.
3. ☐ **After**, the same probes → `403` each with code `CORS_ORIGIN_DENIED` and no
   `Access-Control-Allow-Origin`; no-`Origin` `GET /health` → `200`; allowed `Origin`
   (`CONSTANTS.ALLOWED_ORIGINS[0]`) → `200` with the header echoed.
4. ☐ **Differential:** every route of the Express app with **no** `Origin` and with the **allowed** `Origin`,
   before vs after (status and body) → identical. Only foreign-`Origin` rows differ (500 → 403). Paste the table.
5. ☐ **No echo, no stack:** `grep -c "evil.example.test"` and `grep -c "Not allowed by CORS"` on the response
   bodies **and** on the logger spy output → `0`; the logged level is `warn`.
6. ☐ **Mutations**, each red then green, `npx tsc --noEmit` 0 on each (spec 34 re-review N1): (a) drop the new
   `errorHandler` branch → the replaced test fails on `403`; (b) log at `error` instead of `warn` → the log test
   fails; (c) put the request's `origin` into the error message → the no-echo test or the log test fails.
   Restore each file with `git checkout -- <file>`, then `git ls-files --eol node-service | grep -c "w/crlf"` → `0`.
7. ☐ `npm test` count = 569 + the new tests (measured); `npx jest --coverage 2>&1 | grep "All files"` →
   `All files | 100 |`.
8. ☐ **Docs:** README:698 (*"the CORS rejection of a foreign `Origin`, pinned as 500 today"*),
   `docs/API_EXAMPLES.md:381` (*"foreign-`Origin` 500"*), and every other mention found by
   `grep -rnE "foreign.?Origin|Not allowed by CORS|CORS.*500|500.*CORS" README.md AGENT.md docs/*.md`
   → say 403 `CORS_ORIGIN_DENIED`. Add a `403` row to README's HTTP status-code table. Paste the grep before
   and after, and grep every doc for the old Node test count.
9. ☐ Q16 in `ralph/fix_plan.md` marked done by this spec (ruling text unchanged).
10. ☐ Full gates G3 (incl. `npx jest --coverage`), audits vs the phase baseline (no new dependency:
    `git diff <start>..HEAD -- node-service/package.json node-service/package-lock.json` → empty); G1–G10.

**Part B** (stack up, queue checked first with `queue_status.py` → `messages=0`):

11. ☐ **Still passes, twice in a row:** `npm run test:system` → `Tests: 1 passed` twice; summary and wall time
    pasted; afterwards `GET /api/firewall/rules?type=ip` has **0** rules with `203.0.113.110` (count pasted).
12. ☐ **B1:** (a) `python-rule-service` stopped → exit ≠ 0, fails at `create` with the Python hint (pasted),
    then started again, `service.ready`, the test passes; (b) R23 (`RulesController.ts` status call →
    `execute(ids, true || active, userId)`, tsc 0, wait for `/health` after the edit — nodemon restarts the
    backend) → fails at `deactivate` with the new hint **and** the status step's `operation_id` (pasted); restore
    with `git checkout -- <file>`, `/health`, green.
13. ☐ **B2:** a silent server, started in the background and stopped after:
    `node -e "require('net').createServer(() => {}).listen(3999)"`; then
    `SYSTEM_TEST_BASE_URL=http://localhost:3999 npm run test:system` → exit ≠ 0 within `REQUEST_TIMEOUT_MS` + 10 s,
    with the named message; `grep -c "Exceeded timeout"` on its output → `0` (pasted).
    *Q19 (A), user 2026-12-13: "within" is the test's own duration (`-- --json --outputFile=…`, `duration` ≤ `REQUEST_TIMEOUT_MS` + 10 s),
    not the wall clock, which includes jest / ts-jest start-up.*
14. ☐ **B3 + B4:** `npx prettier --check tests/system/happyFlow.test.ts` → `All matched files use Prettier code
    style!`; `grep -nE "(mode|direction): string" tests/system/happyFlow.test.ts` → no output;
    `grep -nE "\b[a-z]+ =>" tests/system/happyFlow.test.ts` → no output (all pasted).
15. ☐ **Nothing weakened:** `git diff <start>..HEAD -- node-service/tests/system/happyFlow.test.ts | grep -E
    "^-.*(expect|toBe|TEST_IP|values:|mode:|ids:|active:)"` — each removed line pasted with the line that replaces
    it (a `toBe('any')` → `toBe(RuleDirection.ANY)` swap is the same value); no `expect` lost; `TEST_IP` and the
    three payloads identical. C8 with spec 35's fetch tap (`NODE_OPTIONS=--require <scratch>/tap_fetch.js`, source in
    the "SPEC 35 REVIEW" log entry) → the three 202 ids = the three `message.persisted` ids.

## Out of scope

Changing `ALLOWED_ORIGINS` or making it configurable; mounting `cors()` after the limiters, or any other
middleware reorder (Q11, carried row 12); a body for `OPTIONS` other than the 403 JSON; anything in Python;
changes to the system test beyond B1-B4 (no new step, no second IP, not in `test-all`); Postman (spec 36).

## If blocked

Part A needs nothing external. If a test outside the named replacement goes red, it is an alarm (PROMPT.md "A red
existing test"): run the real app on its input, paste the outcome, and write a Question. Never edit the test.
Part B: broker unreachable or bindings gone → **Blocked** with the redacted error (H4), as in spec 35; never mock
the stack.
