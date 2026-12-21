# Spec 26 — Item 1: JSON 400 for a malformed request body

**Completion promise:** emit literally `<promise>JSON-400-COMPLETE</promise>` — the tags are required.
· **Max iterations:** 15

**Depends on spec 25 (Project 9 close-out), Reviewed** — it is (`ralph/archive/project9-fix_plan.md`,
2026-12-03). This is the first spec of the phase, so it also **measures the baseline** (criterion 0).

## Why this exists

Plan of record, item 1: *"the spec says every response is JSON with `{status, code, message}` and
malformed input gets 400. Today a broken body such as `{"values": [` reaches the generic branch of
`errorHandler` and returns **500 INTERNAL_SERVER_ERROR**."* It is also logged as "Unexpected error" with a
stack trace, which makes a client mistake look like a server bug. Closes the "500" half of carried row
10/12 (`project9-ralph-plan.md` "After Project 9"); the "skips the limiter" half stays carried.

Plan rulings this spec executes: **12**, 29.

## What to do

### 1. Recognise body-parser errors — `node-service/src/adapters/in/http/middleware/errorHandler.ts`

- Before the generic 500 branch, recognise the errors `express.json()` raises: `type ===
  'entity.parse.failed'` (status 400) and `type === 'entity.too.large'` (status 413). Use a **type guard**
  (`isBodyParserError(err): err is …`) — no `any`, no cast without a check. The guard reads `type` and
  `status` only.
- Answer with that status and a stable code: **`INVALID_JSON`** (400) and **`PAYLOAD_TOO_LARGE`** (413).
  Codes and messages are named constants (not literals repeated in tests and code).
- The **message is fixed text** (e.g. `Request body is not valid JSON`). Never `err.message`:
  body-parser's message quotes the input (`Unexpected token j in JSON at position 12`, and Node 22+ quotes
  the surrounding text) — that is an echo of client input (XSS/log-injection shape, carried row 17).
- Log at **`warn`** with the code only — no `stack`, no `err.message`, no body.
- This stays in the HTTP adapter (it is an Express concern). Do not add a domain error class for it.
- Every other branch (`ValidationError`, `NotFoundError`, `ConflictError`, `ServiceUnavailableError`,
  generic 500) is **frozen** — spec 27 and spec 33 change those.

### 2. Tests — new file `node-service/tests/integration/adapters/in/http/malformedBody.test.ts`

Through the real app (`tests/fixtures/buildTestApp.ts`, `FakeCommandPublisher`):

- `{"values": [` with `Content-Type: application/json` on **each of the five write routes** (POST
  `/ips`, `/domains`, `/ports`, DELETE `/rules`, PATCH `/rules/status`) → **400**, body **exactly**
  `{status: "error", code: "INVALID_JSON", message: <the constant>}`, `content-type` JSON, and
  `publisher.calls.length === 0`.
- A body larger than Express's default limit (101 KB of valid JSON) → **413**, `code:
  "PAYLOAD_TOO_LARGE"`, zero publishes.
- **No echo:** a malformed body containing `<script>alert(1)</script>` and a newline → the response text
  contains neither `<script>` nor the newline payload.
- **Log level:** spy on the logger: `warn` called once with the code; `error` **not** called; no logged
  argument contains a `stack` key or the body text.
- **Positive control:** the same route with a valid body → 202 (unchanged).
- **The 500 branch still works:** an error that is not a body-parser error (throw a plain `Error` from a
  test-only route or a publisher fake that throws a non-domain error — pick one, say which) → 500
  `INTERNAL_SERVER_ERROR` with the existing fixed message, unchanged.

### 3. Named replacement (PROMPT.md permitted list, spec 26)

`tests/integration/adapters/in/http/api.test.ts:330` *"should handle unexpected errors with 500"* sends
`{"invalid": json}` and asserts 500 / `INTERNAL_SERVER_ERROR`. That is exactly the behaviour ruling 12
changes. Change **that test only**: its expected status → 400, code → `INVALID_JSON`, message → the
constant, and its title → describe the 400. The **input stays identical**. The 500 path keeps its own test
(§2 last bullet). List the before/after in the log. Nothing else in `api.test.ts` changes; the next test,
"should not leak stack traces", must still pass unchanged.

### 4. Docs

`docs/API_EXAMPLES.md` (error responses), README error-code list if it has one, `docs/TESTING.md` count.
Grep and paste: `grep -rn "INTERNAL_SERVER_ERROR\|entity.parse\|INVALID_JSON" README.md docs/*.md AGENT.md`.

## Acceptance criteria (each needs pasted output in the log)

0. ☐ **Baseline, measured before any change** (start commit named): `npx jest 2>&1 | tail -5` (tests /
   suites), `npm run lint 2>&1 | tail -3` (errors / warnings), `npx jest --coverage 2>&1 | grep "All
   files"`, `python -m pytest --collect-only -q | tail -1` (unit and full), `npm audit 2>&1 | tail -3`,
   `npm audit --omit=dev 2>&1 | tail -1`, `pip-audit -r requirements.txt`. Written into the log as "Phase
   baseline 2026-12-…" — every later spec compares against it.
1. ☐ `npx jest tests/integration/adapters/in/http/malformedBody.test.ts` → all pass, 0 failed (paste the
   summary and the per-route table from `--verbose`).
2. ☐ Before/after through the real app — one supertest probe script in the scratchpad (not committed),
   `POST /api/firewall/ips` with body `{"values": [`: at the start commit → `500 INTERNAL_SERVER_ERROR`;
   at HEAD → `400 INVALID_JSON`. Paste both lines.
3. ☐ `grep -n "err.message\|error.message" src/adapters/in/http/middleware/errorHandler.ts` — paste; the
   new branch uses none (point at its lines with `sed -n`).
4. ☐ **Mutations** (paste red, revert, paste green, `git diff --stat` clean): (a) delete the new branch →
   the new tests red; (b) answer 500 instead of `err.status` → red; (c) return `err.message` as the message
   → the no-echo test red; (d) log at `error` → the log-level test red.
5. ☐ The named replacement (§3) diff pasted: `git diff <start>..HEAD -- tests/integration/adapters/in/http/api.test.ts`
   — only the expected status/code/message and the title change; `git diff <start>..HEAD -- '*test*' |
   grep -E '^-' | grep -v '^---'` lists nothing else.
6. ☐ Full gates G3 green, no new lint warning (4 at baseline), audits vs the phase baseline; G1–G10 in
   the log; G6 with all 12 rows.

## Out of scope

The body-parser / limiter **order** (`express.json()` before the limiter — carried row 12, stays); the
body size limit itself (Express's default 100 KB stays); the 404 catch-all (spec 27); `ConflictError`
(spec 33); any Python change.

## If blocked

Express's installed `body-parser` does not set `type` on its errors (cite
`node_modules/body-parser/lib/read.js` or the installed version's equivalent) → Blocked; do not match on
the message text instead.
