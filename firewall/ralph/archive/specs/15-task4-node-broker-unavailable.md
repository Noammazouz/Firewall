# Spec 15 — Task 4 (Node): an unavailable broker is a degraded start and a 503

**Completion promise:** emit literally `<promise>NODE-DEGRADED-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 25

**Depends on spec 14** being Reviewed (queue order), though it touches only `node-service/`.

## Why this exists

Brief, Task 4: *"Use invalid/unavailable RabbitMQ configuration in Node.js and verify the API returns
503 instead of 202."* Task 5: *"RabbitMQ publication failure is surfaced as 503 by Node.js."*

Today that test **cannot run**: `index.ts:76` awaits `commandPublisher.connect()` before
`app.listen`, and a failure ends in `main().catch` → `process.exit(1)`. With a bad broker URL the API
never answers at all — not 503, not anything. Separately, the publisher registers **no** `error` /
`close` listeners (Project 7's open gap): a broker drop mid-life leaves stale handles, and an
unhandled `error` event on an `EventEmitter` can crash the process through `reportFatal`.

Plan ruling 13 decides the fix. Read it before starting.

## What to build

### 1. Degraded start — `src/main/index.ts`

- Wrap `await commandPublisher.connect()` in a `try/catch`. On failure: log a **warning** —
  `'Message broker unavailable at startup - starting degraded'` with `{ broker:
  config.CLOUDAMQP_URL_REDACTED }` — and **continue** to `app.listen`. The adapter already converts
  amqplib's error into a fixed-message `ServiceUnavailableError`; log only that fixed message, never
  the error object.
- **Missing or malformed broker settings still fail fast.** `config.CLOUDAMQP_URL` etc. throw from
  `requireBrokerSettings` *before* the adapter is constructed — that path is unchanged and must stay
  outside the new `try`. Say so in a comment.
- Graceful shutdown is unchanged; `close()` must be safe in the degraded state (it already is — keep
  the test that proves it).

### 2. Lazy, single-flight reconnect — `RabbitMqCommandPublisher`

- A private `ensureChannel(): Promise<ConfirmChannel>`: returns the open channel; if none, starts
  **one** connection attempt and stores its promise so concurrent callers **await the same attempt**
  (single-flight); clears the stored promise when it settles, success or failure.
- `connect()` passes `{ timeout: CONSTANTS.BROKER_CONNECT_TIMEOUT_MS }` (add the constant, 5000, to
  `CONSTANTS` in `env.ts`) as amqplib's socket options — `SocketOptions.timeout` in
  `node_modules/amqplib/lib/properties.d.ts:112`. Without it, an unreachable host holds the request
  for the OS TCP timeout.
- `publish()` calls `ensureChannel()` first. Any failure → `ServiceUnavailableError` → 503, exactly as
  today. **One attempt per request; no loop, no timer, no delay.**
- **Do not use amqplib's `recovery` option.** `RecoveryOptions` in `node_modules/amqplib/index.d.ts:137`
  is exponential backoff with jitter (`initialDelay`, `maxDelay`, `factor`, `jitter`, `maxRetries`) —
  literally the "retry backoff infrastructure" the brief forbids. Say so in a comment where `connect`
  is called.

### 3. Connection and channel events

On both the connection and the channel, register `error` and `close` listeners that:

- set the matching handles to `null` (a closed connection also invalidates the channel);
- log a **warning** with `{ broker: this.urlRedacted }` and, at most, the error's `constructor.name` —
  **never** `error.message` (amqplib's text can embed the URL);
- do not throw, and do not reconnect by themselves — the next `publish()` does (section 2).

Listeners are registered on every successful `connect()`, and our own `close()` must not log a
spurious "connection lost" warning (mirror the Python consumer's `_stopping` flag).

### 4. Tests

Extend `tests/unit/adapters/out/messaging/RabbitMqCommandPublisher.test.ts` (mocked `amqplib`, as
today):

- `connect()` rejects → a later `publish()` makes **one** new connect attempt; if it succeeds, the
  publish proceeds and confirms.
- **Single-flight:** with no channel and a connect that resolves after a tick, **three** concurrent
  `publish()` calls cause **exactly one** `connect` call, and all three complete.
- Reconnect fails → `publish()` rejects with `ServiceUnavailableError` and the rejection's message
  contains no URL, no `amqp`, no password. Assert **equality** with the fixed message, not merely
  absence (Project 7 lesson).
- `connect` is called with socket options containing `timeout: CONSTANTS.BROKER_CONNECT_TIMEOUT_MS`.
- Emitting `error` then `close` on the mocked connection does **not** throw, clears the handles, and
  the next `publish()` reconnects. Emitting `error` with a message containing a fake password → the
  logged warning (spy on the logger) does **not** contain it.
- Our own `close()` → no "connection lost" warning.

And an HTTP-level test (supertest, `FakeCommandPublisher` in failing mode, or the real adapter over a
mocked amqplib whose `connect` always rejects): the app built **without** a successful connect still
answers `POST /api/firewall/ips` with **503** `MESSAGE_BROKER_UNAVAILABLE`, and the body leaks no
broker detail.

For the startup path itself, prefer extracting the "connect-or-start-degraded" step into a small,
exported, testable function in `main/` over spawning the real process in a unit test. If you do
spawn it, it must not need a real broker or database.

## Constraints

- `amqplib` only under `src/adapters/out/messaging/`.
- No new dependency. No `recovery` option. No `setTimeout`/`setInterval` retry loop in the adapter.
- Domain, application, and the HTTP contract (400/202/503/500) are unchanged.
- Spec 08's tests must all still pass unmodified.

## Acceptance criteria — commands

> Reproduce this checklist **filled in** in your `docs/AI convestion.txt` entry with the actual
> output under each item. Leave the boxes unticked.

- [ ] **1.** `npx tsc --noEmit` clean; `npm run lint` 0 errors; `npm test` passes. Paste the count and
      the arithmetic from 233.
- [ ] **2.** `grep -n "recovery" -r src/` returns only the explanatory comment (paste it);
      `grep -nE "setTimeout|setInterval" src/adapters/out/messaging/` returns no match.
- [ ] **3.** `grep -n "\.on('error'\|\.on('close'\|\.on(\"error\"\|\.on(\"close\"" src/adapters/out/messaging/RabbitMqCommandPublisher.ts`
      shows listeners on both connection and channel.
- [ ] **4.** Single-flight test: paste it and the assertion `connect` called exactly once for three
      concurrent publishes.
- [ ] **5.** Reconnect-after-failed-startup test and reconnect-after-`close`-event test. Paste.
- [ ] **6.** Timeout option test. Paste.
- [ ] **7.** The logged warning on a connection `error` contains no password from the error message.
      Paste the test and its assertion.
- [ ] **8.** HTTP: without a successful connect the API answers 503 `MESSAGE_BROKER_UNAVAILABLE`.
      Paste the response body and confirm no URL / `amqp` / host / stack frame.
- [ ] **9.** **Missing config still fails fast:** with `RABBITMQ_QUEUE` unset, starting the app (or the
      extracted startup function) throws from `requireBrokerSettings` before any connect attempt.
      Paste the evidence.
- [ ] **10.** **Real process, no broker:** start the built server with `CLOUDAMQP_URL` pointing at
      `amqps://nobody:placeholder@127.0.0.1:1/none` and the other settings from `.env.dev`; paste the
      degraded-start warning line; `curl -i -X POST http://localhost:3000/api/firewall/ips -H
      'Content-Type: application/json' -H 'X-User-Id: 1' -d '{"values":["1.1.1.1"],"mode":"blacklist"}'`
      returns **503** within ~`BROKER_CONNECT_TIMEOUT_MS`. Paste the full `curl -i` output and the
      elapsed time; then stop the server cleanly (SIGINT) and paste the shutdown lines.
      *(Node needs the database to start — `Database.init`; have the dev DB up.)*
- [ ] **11.** **Mutation:** (a) remove the single-flight promise → the single-flight test goes **red**;
      (b) remove the `try/catch` around startup connect (or make the extracted function rethrow) →
      the degraded-start test goes **red**; (c) log `error.message` in the `error` listener → the
      no-password test goes **red**. Paste, revert, paste green.
- [ ] **12.** `npm audit --omit=dev` returns 0; paste full `npm audit`.
- [ ] **13.** Update the docs that describe startup and failure behaviour — README's description of
      broker failure, AGENT.md if it says the service refuses to start without a broker — and test
      counts everywhere (grep for the old number).
- [ ] **14.** `docs/AI convestion.txt` explains why degraded start (the brief's test is otherwise
      impossible), why missing config still fails fast, why lazy single-flight reconnect is not
      backoff infrastructure, and why amqplib's `recovery` option is forbidden.
- [ ] **15.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item.

- [ ] **G.** `ralph/PROMPT.md`'s **mandatory gate checklist G1–G10** is reproduced in the
      `docs/AI convestion.txt` entry with evidence on every line — including **G6, the full Security
      Audit** (`npm audit`, `npm audit --omit=dev`, `pip-audit` + all 12 `FIREWALL_RULES.md`
      categories). Applies to every pass, re-runs included; never deferred to a later spec.

## If blocked

No real broker is needed (criterion 10 deliberately points at a dead address). If the mocked amqplib
cannot emit events, make the mock an `EventEmitter` — do not skip the event tests.
