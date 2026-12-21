# Spec 30 — Item 5: separate read and write rate limits

**Completion promise:** emit literally `<promise>RATE-LIMITS-COMPLETE</promise>` — the tags are required.
· **Max iterations:** 15

**Depends on spec 29, Reviewed.**

## Why this exists

Plan of record, item 5: *"`server.ts` applies one limiter to every route, 100 requests per 15 minutes per
IP (`CONSTANTS.RATE_LIMIT` in `src/main/env.ts`). The kernel repo's agent polls `GET
/api/firewall/rules` every 10 s, which is 90 requests per 15 min from the VM's IP. Any extra traffic from
that IP … pushes it over. The agent then gets 429s, keeps the old kernel rules, and new rules silently
stop reaching the kernel."*

Plan rulings this spec executes: **16** (a second limiter is in scope), 27 (the 20-minute agent run is
manual — REVIEW §7 M2), 29.

## What to do

### 1. Constants — `node-service/src/main/env.ts` (`CONSTANTS.RATE_LIMIT`, today `:559-562`)

Replace the flat pair with two named groups, one window each:

- `RATE_LIMIT.WRITE`: `WINDOW_MS: 15 * 60 * 1000`, `MAX_REQUESTS: 100` (today's numbers, unchanged).
- `RATE_LIMIT.READ`: `WINDOW_MS: 15 * 60 * 1000`, **`MAX_REQUESTS: 1000`**. Why 1000 (write it in the
  comment): the agent at `POLL_INTERVAL_SECONDS=5` makes 180 GETs / 15 min; 1000 leaves more than 5×
  that for the system test, manual curls and a shorter poll, while still bounding a runaway client to
  ~1.1 requests/s.
- Grep every importer of `RATE_LIMIT` (`grep -rn "RATE_LIMIT" src tests`) and list each in the log.

### 2. Two limiters — `node-service/src/adapters/in/http/server.ts`

- `writeLimiter` (the strict one) and `readLimiter` (the high one), **each its own `rateLimit(…)`
  instance** — two instances mean two independent counters (two memory stores). Never share a store.
- **Read** = `GET` and `HEAD`. **Write** = every other method (POST, PATCH, DELETE, and anything else,
  including unknown methods). Use each limiter's `skip` option (`skip: req => !isReadRequest(req)` /
  `skip: isReadRequest`), with **one** small `isReadRequest(req): boolean` helper — explicit return
  type; the method list is a constant, not two literals.
- Both mount **where the current limiter is** (after `express.json()` and `requestLogger`). Do **not**
  reorder the body parser — carried row 12, out of scope.
- Both answer 429 with the existing JSON body (`RATE_LIMIT_EXCEEDED`, the same message), the same
  `standardHeaders: true, legacyHeaders: false`. The body constant is defined once and used by both.
- `/health` and unknown GET routes are reads — they count against the read limit. State it in a comment.

### 3. Tests — new file `node-service/tests/integration/adapters/in/http/rateLimits.test.ts`

A **fresh app per test** (`buildTestApp`) so counters do not leak between tests:

- The plan's criterion: **101 GETs → none is 429**, while **the 101st POST is 429** (with a valid body, so
  the first 100 are 202s from `FakeCommandPublisher`).
- **Independent counters:** after 100 POSTs, a GET is still 200; after 101 GETs, a POST is still 202.
- **Read limit reached:** `READ.MAX_REQUESTS + 1` GETs → the last is 429 with body exactly `{status:
  "error", code: "RATE_LIMIT_EXCEEDED", message: …}` and a `RateLimit-*` header. Read the number from
  `CONSTANTS`, never a literal 1000.
- **Each write method counts as a write:** 100 POSTs then a PATCH (and, in a separate app, a DELETE) →
  429.
- The constants: `RATE_LIMIT.WRITE.MAX_REQUESTS === 100`, `RATE_LIMIT.READ.MAX_REQUESTS === 1000`,
  `READ > 5 * 180` (the agent arithmetic) — pinned in a unit test next to the existing `env` tests.

Existing tests that make many requests against one app must still pass **unchanged**. If one goes red,
PROMPT.md "a red existing test is an alarm" applies.

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 29 Reviewed (paste the line).
2. ☐ `npx jest tests/integration/adapters/in/http/rateLimits.test.ts --verbose` → all pass (paste, with
   the run time — the 1001-request test must finish inside jest's default timeout or set its own,
   stated).
3. ☐ Before/after probe (scratchpad, real app): 101 GETs then 1 POST at the start commit → the 101st GET is
   429; at HEAD → no GET 429, POST 202. Paste both summaries.
4. ☐ `grep -rn "RATE_LIMIT\." src` → the two groups and their uses only; `grep -c "rateLimit(" src/adapters/in/http/server.ts` → `2`.
5. ☐ **Mutations** (red → revert → green, `git diff --stat` clean): (a) one shared limiter for both
   (revert to today's single one) → the 101-GET test red; (b) `readLimiter` without `skip` (counts writes
   too) → the independent-counters test red; (c) `isReadRequest` treats `DELETE` as a read → the
   DELETE-counts-as-write test red; (d) `READ.MAX_REQUESTS` 1000 → 150 → the constants test red.
6. ☐ Docs: README / `docs/API_EXAMPLES.md` / `AGENT.md` state both limits (grep `100 requests\|RATE_LIMIT\|429`
   before/after, pasted).
7. ☐ Full gates G3, no new lint warning, audits vs the phase baseline; G1–G10; G6 **Rate Limiting** row
   states the new read/write split with the exact numbers and the carried body-parser order.

**Manual — not a loop criterion (REVIEW §7 M2):** the agent runs 20 minutes at
`POLL_INTERVAL_SECONDS=5` with no `429` in `journalctl -u firewall-agent`.

## Out of scope

Rate-limit keying (still per IP; no `trust proxy` change); the body-parser order (carried row 12); a
shared store (Redis) for multiple instances.

## If blocked

The installed `express-rate-limit` has no `skip` option (cite its version and `index.d.ts`) → use
two routers per method family only if that needs no change to `firewallRoutes`' public shape; otherwise
Blocked + Question.
