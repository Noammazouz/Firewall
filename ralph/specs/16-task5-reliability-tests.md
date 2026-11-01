# Spec 16 — Task 5: the reliability test suite

**Completion promise:** emit literally `<promise>RELIABILITY-TESTS-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 20

**Depends on specs 13, 14 and 15.**

## Why this exists

Brief, Task 5 — five bullets:

1. *A message is acknowledged only after successful persistence.*
2. *The same operation_id processed twice creates one effect.*
3. *Malformed queue input creates no database effect.*
4. *RabbitMQ publication failure is surfaced as 503 by Node.js.*
5. *A temporary database failure does not silently lose the command.*

Specs 13–15 proved most of these in passing, mostly with fakes. Like spec 08 did for Project 7, this
spec makes them **one deliberate, named suite**, puts every Python bullet against the **real dev
database**, and proves each test can fail. A reliability test that only ever talks to a fake proves
the fake is reliable.

## What to build

### Python — `tests/integration/test_reliability.py` (real dev DB, no broker)

Feed messages straight into `handle_message` with the **real** `App` session factory and use-case
factory (as `test_rabbitmq_handler_integration.py` does), and a fake message object recording
`ack`/`nack`. Fixture IPs **`203.0.113.51`–`.59`**, fresh `uuid4()` per test, assert absence first,
`try/finally` cleanup of `rules` (by id) and `processed_operations` (by `operation_id`).

| Bullet | Test | Assertions |
|---|---|---|
| 1 | ack only after persistence | when `ack` is called, a **separate** session already sees the committed row (check inside the fake's `ack`); and with a failing persistence path, `ack` is never called |
| 2 | same `operation_id` twice → one effect | one `rules` row, one `processed_operations` row; outcomes `APPLIED` then `DUPLICATE`; both acked |
| 2b | same `operation_id`, redelivered after a temporary failure | first attempt fails temporarily (bullet 5's setup) → requeued; second attempt applies; a **third** delivery → `DUPLICATE`; still one row |
| 3 | malformed input → no effect | for malformed JSON, schema-invalid, `INVALID_IPV4`: `REJECTED`, `nack(requeue=False)`, and `count(*)` of **both** tables unchanged (measure before/after in the test) |
| 5 | temporary DB failure → not lost | handle the message with a session factory bound to an engine pointing at `127.0.0.1:1` (nothing listens — `OperationalError` fast; set `connect_timeout` low) → `REQUEUED_TEMPORARY`, `nack(requeue=True)`, **no ack**, no row; then the **same message bytes** through the real factory → `APPLIED`, exactly one row |

The unreachable engine is built in the test from the real settings with only host/port replaced —
do not hand-write a URL containing the real password into the test file; derive it from `Settings`
and never print it.

### Node — `tests/integration/.../reliability` or extend the existing publisher suites

Bullet 4, deliberately and completely:

- `FakeCommandPublisher` in failing mode → 503 `MESSAGE_BROKER_UNAVAILABLE`, body leaks nothing.
- The **real** `RabbitMqCommandPublisher` over a mocked amqplib whose `connect` rejects (degraded) →
  503 through the full HTTP stack.
- The real adapter whose `waitForConfirms` rejects (negative confirm) → 503, never 202.

If spec 07/08/15 tests already cover one of these exactly, reference that test by name in the log
instead of duplicating it — the point is a complete mapping, not a second copy.

### The mapping

`docs/TESTING.md` gains a "Reliability (Project 8, Task 5)" section: each of the five bullets → the
test name(s) that prove it, Python and Node.

## Constraints

- Python reliability tests need the **database**, never the broker:
  `grep -n "aio_pika\|connect_robust" tests/integration/` returns no match.
- No production code changes in this spec. If a test exposes a bug, write it under "Notes", fix it
  in the smallest way, and call it out explicitly in the log — the reviewer will check it.
- Test-file basenames stay globally unique.

## Acceptance criteria — commands

> Reproduce this checklist **filled in** in your `docs/AI convestion.txt` entry with the actual
> output under each item. Leave the boxes unticked.

- [ ] **1.** `python -m pytest tests/unit -q` passes with the database **down** (the new file did not
      leak into the unit suite); `python -m pytest -q` passes with it **up**. Paste counts and delta.
- [ ] **2.** `npm test` passes. Paste count and delta.
- [ ] **3.** Bullet 1 test and its "separate session sees the row inside `ack`" assertion. Paste.
- [ ] **4.** Bullet 2 and 2b tests. Paste, plus a by-hand SQL count of both tables before and after
      the run.
- [ ] **5.** Bullet 3 tests with their before/after counts of **both** tables. Paste.
- [ ] **6.** Bullet 4: the three Node cases, by test name and result.
- [ ] **7.** Bullet 5 test. Paste, including the outcome sequence `REQUEUED_TEMPORARY` → `APPLIED`.
- [ ] **8.** The new Python tests pass with `CLOUDAMQP_URL=amqps://nobody:placeholder@127.0.0.1:1/none`
      (no broker involved) and `grep -n "aio_pika\|connect_robust" tests/integration/` is empty.
- [ ] **9.** **Mutation — every bullet can fail:** (1) ack before `to_thread` → bullet 1 red;
      (2) `record_if_new` always `True` → bullet 2 red; (3) skip validation (call the use case on the
      raw payload) → bullet 3 red; (4) catch and swallow in `publish()` → bullet 4 red; (5) treat
      `OperationalError` as permanent → bullet 5 red. Paste each failure, revert, paste green.
- [ ] **10.** `grep -rn "create_all" tests/` returns no match; `select count(*)` of `rules` and
      `processed_operations` identical before and after the whole suite. Paste.
- [ ] **11.** `docs/TESTING.md` has the bullet → test mapping. Paste it. Test counts updated
      everywhere (grep for the old numbers in README, AGENT.md, TESTING.md, `scripts/test-all.*`).
- [ ] **12.** `"C:/Program Files/Git/bin/bash.exe" ./scripts/test-all.sh` (or `test-all.ps1`) exits 0.
      Paste totals.
- [ ] **13.** `docs/AI convestion.txt` maps each bullet to its tests and records the mutation results.
- [ ] **14.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item.

- [ ] **G.** `ralph/PROMPT.md`'s **mandatory gate checklist G1–G10** is reproduced in the
      `docs/AI convestion.txt` entry with evidence on every line — including **G6, the full Security
      Audit** (`npm audit`, `npm audit --omit=dev`, `pip-audit` + all 12 `FIREWALL_RULES.md`
      categories). Applies to every pass, re-runs included; never deferred to a later spec.

## If blocked

Database down → start it. Nothing here needs the broker. If bullet 1's "inside `ack`" check is
impossible with the current fake, extend the fake — do not drop the check.
