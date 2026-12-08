# Spec 10 — Tasks 4 + 5: the complete happy flow and the Python integration test

**Completion promise:** emit literally `<promise>HAPPY-FLOW-COMPLETE</promise>` — the tags are
required, a bare phrase does not terminate the loop. · **Max iterations:** 25

**Depends on specs 07 and 09.** Both sides must exist.

> ## ⚠️ This is the only spec that needs a live broker
>
> **All four human prerequisites in `ralph/fix_plan.md` were completed on 2026-08-20** and verified
> in the management UI: exchange `firewall.commands` (direct, durable), queue `noammazouz.rules`
> (classic, durable), bound on `noammazouz.rule.create`, and `CLOUDAMQP_URL` in the root `.env.dev`.
> You should not need to create or add anything — only to source the env files.
>
> **Two facts about the live broker you must know before interpreting results.** A stray
> `{"test": 1}` message is already queued from setup (criterion 8a below), and CloudAMQP's operator
> policy expires the queue after 28 days idle — if the queue or its binding has vanished, publishes
> will still succeed and confirm while nothing is delivered. Check the UI before debugging code.
>
> **If the connection is refused, or the queue/binding does not exist: stop, record it under
> "Blocked" in `ralph/fix_plan.md` with the exact error, and do not emit the promise.** Do not mock
> the broker to get past this — the entire value of this spec is that it is the first thing proving
> the two services actually agree. A mocked version of that proves nothing.
>
> The vhost is private, so nothing here can affect another student. But never delete, purge or unbind
> topology you did not create — it was set up by hand in a UI you cannot reach.

## Part A — the Python integration test (Task 5, bullet 6)

*"A valid message consumed by Python creates the expected database row."*

Against the **real dev database**, like every other integration test in this service. It should
**not** require a live broker: spec 09 kept the handler separate from the `aio-pika` plumbing exactly
so this test can feed a valid message straight into the handler. Test the code that does the work,
not `aio-pika`'s ability to deliver bytes.

Follow the conventions Project 6 established, they are load-bearing:

- `tests/integration/conftest.py`'s `db_session` fixture already exists — use it.
- **Clean up in `try/finally`**, deleting by the id `save_many` returned. There is no session-level
  teardown; each test owns its rows.
- **Pick fresh fixture values.** Already taken under `UniqueConstraint("user_id", "type", "value")`:
  IPs `203.0.113.21`–`.25`, port `58080`, and `NONEXISTENT_USER_ID = 999_999_001`. Use a different
  IP — `203.0.113.31` is free.
- Reuse the existing user with `id = 1` for the FK. **Do not delete it.**
- **Never call `Base.metadata.create_all()`** — it now succeeds and builds a `users` table with only
  an `id` column, which disagrees with the real schema. Tests run against the real dev schema.
- Test file basenames must stay globally unique under `tests/`.

Assert the row's `user_id`, `type`, `mode`, `value` and `active` — not merely that a row exists.

## Part B — the observable end-to-end run (Task 4)

*"Run exactly one request through the complete system"* and follow it through **every** observable
boundary. The brief names four, all four are required, and the point is that you can explain each
without guessing.

```bash
# 1. database up
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db

# 2. the Python consumer, in its own terminal
cd python-rule-service
set -a; source ../.env.dev; source .env.dev; set +a
PYTHONPATH=src python -m main     # src/ is not a package; the Dockerfile sets this for the container

# 3. the Node service, in another
cd node-service && npm run dev

# 4. exactly one request
curl -i -X POST http://localhost:3000/api/firewall/ips \
  -H 'Content-Type: application/json' \
  -H 'X-User-Id: 1' \
  -d '{"values":["1.1.1.1"],"mode":"blacklist"}'
```

Use the brief's own payload — one IPv4 value, as Task 1 requires for the end-to-end test.

| # | Boundary | What to capture |
|---|---|---|
| 1 | HTTP | `202 Accepted` and the `operation_id`, recorded verbatim |
| 2 | CloudAMQP management UI | the exchange, the queue, message rate, **and a consumer registered on `noammazouz.rules`** |
| 3 | Python structured logs | **the same `operation_id`**, character for character |
| 4 | pgAdmin / psql | the row in `rules` — `value = '1.1.1.1'`, `type = 'ip'`, `mode = 'blacklist'`, `user_id = 1` |

The single `operation_id` linking steps 1, 3 and 4 **is** the deliverable. If it appears in the HTTP
response but not in the Python logs, the trace is broken even if a row somehow landed.

Steps 2 and 4 are visual and are **yours to observe** — the loop cannot log into CloudAMQP or
pgAdmin. What the loop *can* do is verify step 4 by SQL (`psql -U postgres -d firewall_dev`) and
capture steps 1 and 3 as terminal output. Write into `docs/AI convestion.txt` exactly which steps
were machine-verified and which need a human's eyes, and do not claim the human ones were done.

## Clean-up

The row you create is **real data in the dev database**. Delete it by id after verifying, and confirm
`select count(*) from rules;` returns to its pre-run value. Delete only what you created.

## The failure this run exists to catch

A routing-key or exchange mismatch **publishes successfully and confirms successfully** — the broker
accepts a message for an exchange with no matching binding and silently drops it. Node reports 202,
`npm test` is green, and nothing is wrong anywhere except that no message is ever delivered.

Nothing in specs 06–09 can detect this. **This run is the only check.** If the 202 arrives but no
Python log line ever appears, compare the publisher's routing key, the queue's binding key and the
exchange name character by character before assuming a code fault.

## Acceptance criteria — commands

> **How to report these.** Reproduce this checklist **filled in** inside your
> `docs/AI convestion.txt` entry, with the **actual command output pasted** under each item. A tick
> on its own is a claim, not evidence. Never tick an item you did not run *this pass*.
>
> Leave the boxes below unticked; this file is the contract and stays clean for re-runs.

- [ ] **1.** `python -m pytest tests/unit -v` exits 0 with the **database down** — the new
      integration test did not leak into the unit suite. Paste the count.
- [ ] **2.** With the db up, `python -m pytest -v` exits 0. Paste the count; integration tests must
      be ≥ 7 (6 existing + the new one).
- [ ] **3.** The new integration test **does not require a broker**:
      `grep -n "aio_pika\|connect_robust" tests/integration/` returns no match, and the test passes
      with `CLOUDAMQP_URL` pointing at an address where nothing listens
      (`amqps://nobody:placeholder@127.0.0.1:1/none`). Not *unset*: `CLOUDAMQP_URL` is a required
      setting (spec 06, fail fast), and every integration test gets its session from `bootstrap()`,
      which validates it. A test that tried to connect would fail or hang against that address.
- [ ] **4.** The new test asserts the persisted row's `user_id`, `type`, `mode`, `value` **and**
      `active` — paste the assertions. "A row exists" is not sufficient.
- [ ] **5.** The new test cleans up in `try/finally` and `select count(*) from rules;` is identical
      before and after the run. Paste both counts.
- [ ] **6.** The new test uses a **fresh** fixture IP not in `203.0.113.21`–`.25`. Paste the value.
- [ ] **7.** `grep -rn "create_all" tests/` returns **no match**.
- [ ] **8.** **The end-to-end run happened.** Paste the full `curl -i` output showing `202 Accepted`
      and the `operation_id`.
- [ ] **8a.** **The pre-existing `{"test": 1}` message was handled, not tripped over.** It was
      hand-published into `noammazouz.rules` during setup on 2026-08-20 and is still `Ready`, so it
      reaches the consumer **before** your real command. It must fail Pydantic validation
      (`extra="forbid"`, no `command_type`, no `operation_id`, no `payload`) and be dropped with
      `nack(requeue=False)` per ruling 10 — **the consumer must not crash, and must go on to process
      the next message normally.**
      Treat this as a free negative test of the real broker path rather than purging it: it proves
      malformed queue input is rejected at the boundary, which is precisely what the brief means by
      *"must not deserialize arbitrary JSON and pass it directly into the domain."* Paste the
      rejection log line, then the successful processing of the real message that follows it.
      Only if it blocks progress, purge the queue in the UI — and say so explicitly, because that
      converts a passing negative test into an untested path.
- [ ] **9.** Paste the Python consumer log lines for that run, showing **the same `operation_id`**.
      Put the two id strings next to each other in the log entry so the match is visible, not
      asserted.
- [ ] **10.** Paste the SQL result showing the row in `rules` with `value = '1.1.1.1'`, `type`,
      `mode` and `user_id` as expected.
- [ ] **11.** Paste the SQL confirming that row was deleted afterwards and the table count returned
      to its pre-run value.
- [ ] **12.** State explicitly which of the brief's four boundaries were **machine-verified** and
      which require **your** eyes in the CloudAMQP UI and pgAdmin. Do not tick a human step you did
      not perform; record it as outstanding instead.
- [ ] **13.** **Consumer restart survives.** Stop the consumer with Ctrl+C, publish one request
      (expect 202), start the consumer again, and confirm the message is delivered on reconnect —
      this is what the durable queue plus `persistent: true` were for. Paste the evidence. Clean up
      the row afterwards.
- [ ] **14.** `./scripts/test-all.sh` exits 0 — both suites together. Paste the totals.
- [ ] **15.** `docs/AI convestion.txt` narrates the full trace in order, with the `operation_id`
      appearing at each stage, and names anything that surprised you.
- [ ] **16.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item.

## If blocked

Criteria 1–7 need no broker; **do them regardless**, even if the broker is unavailable. If the
connection fails, complete 1–7, record 8–13 under "Blocked" in `ralph/fix_plan.md` with the exact
error and what you tried, and stop **without** the promise.

If the 202 arrives but nothing reaches Python: check the binding first (see "The failure this run
exists to catch"), then whether a consumer is actually registered on the queue in the CloudAMQP UI.
Do not "fix" it by pointing a test at a mock.
