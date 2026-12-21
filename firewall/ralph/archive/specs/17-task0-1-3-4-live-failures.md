# Spec 17 — Tasks 0, 1, 3, 4 live: break the real system on purpose

**Completion promise:** emit literally `<promise>LIVE-FAILURES-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 25

**Depends on specs 12–16.** This is the only spec that needs the **live CloudAMQP broker**.

> ## ⚠️ Before anything else
>
> - **The queue must be empty** before each scenario. A stray message changes what every scenario
>   shows (Project 7, spec 10). Check with `scripts/queue_status.py` (built in Part A).
> - The queue and its binding expire after **28 days idle** (CloudAMQP policy). If publishes confirm
>   but nothing arrives, check the binding in the UI before suspecting code.
> - **Running the consumer consumes real messages.** Never delete, purge or unbind broker topology.
> - Broker unreachable or queue missing → **Blocked**, with the exact error. Never mock the broker here.

## Why this exists

The brief's tasks are hands-on: *"Stop the Python service and publish… Use the CloudAMQP dashboard to
verify…"*, *"raise an exception before acknowledgement. Then verify that the message can be delivered
again"*, *"Use the CloudAMQP management interface to publish a deliberately malformed message"*,
*"Temporarily make PostgreSQL unavailable while a valid message is being processed"*. Specs 13–16
proved the logic against fakes and a real database. This spec proves RabbitMQ actually behaves the way
that logic assumes.

Split in two because a loop cannot click in a web UI:

- **Part A — the loop runs it.** Every scenario, with machine evidence: `curl -i`, structured logs,
  SQL counts, and queue depth from the broker itself.
- **Part B — the human sees it.** The CloudAMQP UI observations and the UI-published malformed
  message. Done by the user during the Opus review session, which walks them through it.

## Part A — two small dev scripts first

In `python-rule-service/scripts/` (dev tooling; never shipped — `.dockerignore` excludes it):

- `queue_status.py` — passive-declares `RABBITMQ_QUEUE` and prints `messages=<n> consumers=<n>` from
  the declare-ok. Read-only. This is machine evidence for "the message remains in the queue while no
  consumer is processing it".
- `publish_raw.py <file>` — publishes the file's bytes, unchanged, to `RABBITMQ_EXCHANGE` with
  `RABBITMQ_ROUTING_KEY`, `delivery_mode=2`, with publisher confirms; prints only the byte count and
  the redacted broker URL. Used to publish a malformed body and to re-publish an exact duplicate
  through the **real exchange and binding**.

Both log only `CLOUDAMQP_URL_REDACTED`, silence aio-pika/aiormq loggers, and use `get_secret_value()`
only in the connect call.

## Part A — the scenarios

Setup common to all: dev DB up and at alembic head; Node on the host (`npm run dev`); the consumer
in its container (`docker compose --env-file .env.dev -f docker-compose.dev.yml up -d
python-rule-service`, logs via `docker compose ... logs -f python-rule-service`) unless the scenario
says otherwise. Before **and** after each scenario record `select count(*) from rules;` and
`select count(*) from processed_operations;`, and delete only the rows the scenario created.

| # | Brief | Steps | Evidence |
|---|---|---|---|
| **S0** | Task 0 | `docker compose ... stop python-rule-service` → one valid `curl` → `queue_status` → start the consumer | 202 + `operation_id`; `messages=1 consumers=0`; consumer log `APPLIED` with the same id and `redelivered=False`; one row in each table |
| **S1a** | Task 1 (crash) | `docker compose ... pause db` → `curl` → wait until the consumer log shows `message.received` for that id → `docker compose ... kill python-rule-service` (SIGKILL) → `queue_status` → `unpause db` → `up -d python-rule-service` | `messages=1` after the kill; new consumer logs the same id with **`redelivered=True`** and `APPLIED`; exactly one row |
| **S1b** | Task 1 (script) | consumer stopped → `curl` → `PYTHONPATH=src python scripts/demo_crash_before_ack.py` → `queue_status` → start the consumer | script logs `demo.received` then `demo.crashed_before_ack`, exit 1; `messages=1`; consumer logs the same id with `redelivered=True`, `APPLIED`; one row |
| **S2** | Task 2 (duplicate) | after S0's message is applied, write its **exact** JSON body (same `operation_id`) to a temp file under the scratchpad and `publish_raw.py` it | consumer logs the id with `DUPLICATE` and acks; `queue_status` back to `messages=0`; both table counts **unchanged** |
| **S3** | Task 3 (machine half) | `publish_raw.py` a malformed body: `{"test": 1}`, then a body with a valid shape but `"values": ["999.1.1.1"]` | each logged `message.rejected` with code (`INVALID_MESSAGE` / `INVALID_IPV4`) and `requeue=False`; `queue_status` `messages=0` within a few seconds (no loop); counts unchanged; the consumer keeps running and the next valid `curl` is `APPLIED` |
| **S4a** | Task 4 (Node) | stop Node; restart it with `CLOUDAMQP_URL` overridden to a wrong password on the real host (derive it — do not print it) or `amqps://nobody:placeholder@127.0.0.1:1/none`; `curl`; restore the real URL; restart; `curl` | degraded-start warning; **503** `MESSAGE_BROKER_UNAVAILABLE` with no broker detail; after restore **202** |
| **S4b** | Task 4 (Postgres) | consumer running → `docker compose ... stop db` → `curl` → watch the consumer log → `queue_status` → `docker compose ... start db` → watch | `REQUEUED_TEMPORARY`, `consumer.paused`; `messages=1 consumers=0` while paused; after start: `consumer.resumed`, the same id with `redelivered=True`, `APPLIED`; **exactly one** row in each table — no duplicate |

**S1a timing note:** a paused Postgres container freezes the TCP connection, so the consumer blocks
inside the transaction — before the ack — which is exactly the window Task 1 asks about. If the
consumer logs `REQUEUED_TEMPORARY` before you kill it (a connect timeout fired first), the scenario
did not test a crash before ack; repeat it faster or say so.

**Node and the DB:** Node's startup needs the database (`Database.init`). In S4b start Node **before**
stopping `db`; its publish path does not touch the database.

## Part B — the human checklist (completed during the review session)

The loop writes this list into its log entry as **outstanding**. It must not mark any of it done.

1. S0: in the CloudAMQP UI, `noammazouz.rules` shows **Ready 1, consumers 0** while the consumer is
   stopped; after start, Ready 0 and a consumer registered.
2. S1a or S1b: after the crash, the message is back in **Ready** (Get Messages shows
   `redelivered: true`).
3. **Task 3 as the brief words it:** publish a malformed message **from the UI** ("Publish message"
   on the exchange `firewall.commands`, routing key `noammazouz.rule.create`), see the consumer's
   `message.rejected` log line, and see the queue return to 0 with no repeated delivery.
4. S4b: while Postgres is stopped, the UI shows the message **Ready** and **no consumer** (paused);
   after restart, a consumer is back and the queue drains.
5. pgAdmin/psql: `processed_operations` holds one row per applied `operation_id`; `rules` has no
   duplicate for the S2 and S4b ids.

## Constraints

- `aio_pika` only in `src/adapters/inbound/rabbitmq/` and `scripts/`.
- No code change to `src/` in this spec. If a scenario exposes a bug, record it under "Notes" and
  "Blocked" with evidence and stop — the fix goes back through a spec and a review, not a live patch.
- Every pasted log or command output must be free of credentials.

## Acceptance criteria — commands

> Reproduce this checklist **filled in** in your `docs/AI convestion.txt` entry with the actual
> output under each item. Leave the boxes unticked.

- [ ] **1.** `queue_status.py` and `publish_raw.py` exist, run, log only the redacted URL, and
      `grep -n "get_secret_value" scripts/*.py` shows it only in connect calls. Paste.
- [ ] **2.** `queue_status` shows `messages=0` before the first scenario. Paste.
- [ ] **3.** **S0** — paste the `curl -i`, the `queue_status` line, the consumer log line(s) with the
      id, and both table counts before/after.
- [ ] **4.** **S1a** — paste the `message.received` line, the kill, `queue_status` after it, and the
      redelivered `APPLIED` line. Put the two `operation_id`s side by side.
- [ ] **5.** **S1b** — paste the script's two log lines and exit code, `queue_status`, and the
      redelivered `APPLIED` line.
- [ ] **6.** **S2** — paste the `DUPLICATE` line and the unchanged counts.
- [ ] **7.** **S3** — paste both `message.rejected` lines, `queue_status` at 0, the unchanged counts,
      and the following valid request's `APPLIED` line.
- [ ] **8.** **S4a** — paste the degraded warning, the 503 `curl -i`, and the 202 after restore.
- [ ] **9.** **S4b** — paste `REQUEUED_TEMPORARY`, `consumer.paused`, `queue_status` while paused,
      `consumer.resumed`, the redelivered `APPLIED`, and the final counts showing one row.
- [ ] **10.** Every row created by S0–S4b was deleted afterwards (by id / `operation_id`) and both
      table counts are back to their pre-spec values. Paste.
- [ ] **11.** The queue ends **empty** and the consumer container is left stopped (or as found). Paste
      `queue_status`.
- [ ] **12.** The Part B human checklist is in the log entry, every item marked **outstanding**.
- [ ] **13.** `docs/AI convestion.txt` narrates each scenario in order with the `operation_id`
      visible at every stage, and names anything that surprised you.
- [ ] **14.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item.

- [ ] **G.** `ralph/PROMPT.md`'s **mandatory gate checklist G1–G10** is reproduced in the
      `docs/AI convestion.txt` entry with evidence on every line — including **G6, the full Security
      Audit** (`npm audit`, `npm audit --omit=dev`, `pip-audit` + all 12 `FIREWALL_RULES.md`
      categories). Applies to every pass, re-runs included; never deferred to a later spec.

## If blocked

Broker connection refused, credentials rejected, or the queue/binding missing → record under
"Blocked" with the exact (redacted) error and stop without the promise. Docker will not start → same.
A scenario that behaves differently from its "Evidence" column is **not** a reason to adjust the
expected evidence — it is a finding: record it and stop.
