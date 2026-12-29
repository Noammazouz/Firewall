# Spec 27 — Item 2: JSON 404 for unknown routes

**Completion promise:** emit literally `<promise>JSON-404-COMPLETE</promise>` — the tags are required.
· **Max iterations:** 10

**Depends on spec 26, Reviewed.**

## Why this exists

Plan of record, item 2: *"`GET /api/firewall/nope` currently returns Express's **HTML** 404 page."* Every
response must be JSON `{status, code, message}`. `NotFoundError` already exists in
`node-service/src/domain/errors/` but is never thrown (carried row 13, the `NotFoundError` half).

Plan rulings this spec executes: **13** (the catch-all is in scope — P9's "no new endpoint" fence is
lifted for this one middleware), 29.

## What to do

### 1. The catch-all — `node-service/src/adapters/in/http/server.ts`

- After `app.use('/api/firewall', firewallRoutes)` and **before** `app.use(errorHandler)`, add one
  middleware that calls `next(new NotFoundError(<message>, 'ROUTE_NOT_FOUND'))`. Read
  `NotFoundError`'s constructor and pass its arguments in its order.
- The message is **fixed text** (`Route not found`). It must not contain the path or the method — the path
  is client input (XSS / log-injection shape; carried rows 15, 17).
- `'ROUTE_NOT_FOUND'` is a named constant, not a literal repeated in code and tests.
- Explicit return type; no `any`. Placing it in `server.ts` is enough; if you extract it, it goes in
  `adapters/in/http/middleware/` (FIREWALL_RULES utility placement).
- It covers **every** unmatched request (inside and outside `/api/firewall`, any method), because it is
  app-level after the routers.
- The `NotFoundError` branch of `errorHandler` is unchanged (it already logs `code` + `message` at
  `warn`; the message is fixed, so nothing client-supplied is logged).

### 2. Tests — new file `node-service/tests/integration/adapters/in/http/unknownRoute.test.ts`

Through the real app:

- `GET /api/firewall/nope` → **404**, `content-type` matches `/application\/json/`, body exactly
  `{status: "error", code: "ROUTE_NOT_FOUND", message: <the constant>}`.
- Also 404 JSON for: `POST /api/firewall/nope`, `GET /nope` (outside the prefix), and an existing path
  with a method it does not have (`PUT /api/firewall/rules`).
- **No echo:** `GET /api/firewall/%3Cscript%3E` → the response text does not contain `<script>` or
  `%3Cscript`.
- **Positive controls:** `GET /health` → 200 `{status:"ok"}`; `GET /api/firewall/rules` → 200 (unchanged).
- `FakeCommandPublisher` sees zero publishes across the file.

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 26 Reviewed (paste the `fix_plan.md` line).
2. ☐ `npx jest tests/integration/adapters/in/http/unknownRoute.test.ts --verbose` → all pass (paste).
3. ☐ Before/after probe (scratchpad script, real app): `GET /api/firewall/nope` at the start commit →
   `404 text/html`; at HEAD → `404 application/json ROUTE_NOT_FOUND`. Paste both.
4. ☐ `sed -n` of `server.ts` around the catch-all: it sits after the firewall router and before
   `errorHandler` (paste the lines with numbers).
5. ☐ **Mutations** (red → revert → green, `git diff --stat` clean): (a) remove the catch-all → red;
   (b) move it **above** `app.use('/api/firewall', …)` → the positive control `GET /api/firewall/rules`
   red; (c) put `req.originalUrl` in the message → the no-echo test red.
6. ☐ `grep -rn "ROUTE_NOT_FOUND" src` → one definition + its uses (paste).
7. ☐ Docs: `docs/API_EXAMPLES.md` and README error codes list `ROUTE_NOT_FOUND`; grep pasted.
8. ☐ Full gates G3, no new lint warning, audits vs the phase baseline; G1–G10; G6 with all 12 rows.

## Out of scope

`ConflictError` removal (spec 33); the rate limiters (spec 30 — note: unknown routes go through the
current limiter, which stays as is here); any route rename.

## If blocked

Spec 26 not Reviewed → Blocked.
