# Spec 23 — Task 4 (+ optional Task 7): full-system verification against the real broker

**Completion promise:** emit literally `<promise>LIVE-VERIFICATION-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 25

**Depends on spec 22, Reviewed, and on the user's prerequisites H4 and H5** (plan): the bindings
`<prefix>.rule.delete` and `<prefix>.rule.status` exist on the exchange → queue, and the queue is
empty. This is the only spec that needs the **live CloudAMQP broker**.

> ## ⚠️ Before anything else
>
> - **Check the bindings by behaviour, not by assumption:** with the consumer stopped, one valid
>   request per family must return **202** (ruling 8 turns a missing binding into a 503). A 503 →
>   **Blocked: binding missing for <family>** — the user creates bindings, never the loop.
> - **The queue must be empty** before each scenario (`scripts/queue_status.py`). A stray message
>   changes what every scenario shows (P7 spec 10).
> - **Running the consumer consumes real messages.** Never delete, purge, bind or unbind broker topology.
> - Broker unreachable → **Blocked** with the exact (redacted) error. Never mock the broker here.

## Why this exists

Brief, Task 4: *"Use the real Node.js API and verify at least one successful example of each command
family: • Create one IP rule and verify it in PostgreSQL. • Create one domain or port rule and verify it
in PostgreSQL. • Deactivate a rule and verify its stored state changes. • Delete a rule and verify it is
removed. • Repeat one operation_id and verify that it does not create a second effect. For at least one
command, keep the CloudAMQP dashboard and pgAdmin open and trace the operation end to end."*

Brief, Task 7 (optional): *"Use the management interface to inspect bindings and publish a valid test
command manually. Compare the manually published command with one produced by Node.js, then remove any
test data you created."*

Specs 19–22 proved the logic against fakes and a real database. This spec proves the **whole system**
— real HTTP, real broker, real bindings, real consumer, real Postgres — does what that logic claims.
Split like P8 spec 17: **Part A** the loop runs with machine evidence; **Part B** the user observes in
the UIs during the review session (REVIEW.md §7).

## Part A — setup

Dev DB up and at alembic head (`python -m alembic current`); Node on the host (`npm run dev`); consumer
in its container (`docker compose --env-file .env.dev -f docker-compose.dev.yml up -d
python-rule-service`; logs via `docker compose … logs -f python-rule-service`). Before **and** after
each scenario record `select count(*) from rules;` and `select count(*) from processed_operations;`.
Values: IPs `203.0.113.61`–`.89`, domains `p9-live-*.example.test`, ports `59001`–`59099`, seeded user
1 (`X-User-Id: 1` — confirm the seeded id from `seed.ts`).

**Cleanup** at the end: delete — through the API (a `DELETE /rules` that the consumer applies) wherever
possible, otherwise by `psql` restricted to the exact ids/values this spec created — every rule and
ledger row this spec created; paste the counts back at the starting values.

## Part A — the scenarios

| # | Brief | Steps | Evidence |
|---|---|---|---|
| **L1** | create IP | `curl -i -X POST /api/firewall/ips` | 202 + `operation_id`; consumer log `command_type=create_rules outcome=applied` with that id; `select … from rules where value='203.0.113.61'` → one row; ledger row with that id |
| **L2** | create domain **and** port | one `POST /domains` (send `P9-Live-A.Example.Test` with a trailing space), one `POST /ports` | 202 each; rows with value **lower-cased, trimmed** domain and port as decimal text |
| **L3** | deactivate | `PATCH /rules/status` `{ids:[<L1 id>], active:false}` | 202; log `command_type=set_rule_status rules_affected=1`; `active=false` in Postgres; `GET /rules` (Node read path) shows `active:false` |
| **L4** | delete | `DELETE /rules` `{ids:[<L2 port id>]}` | 202; log `rules_affected=1`; row gone; `GET /rules` no longer lists it |
| **L5** | repeat operation_id | take L1's (or L4's) exact command: rebuild the JSON from the 202's `operation_id` and the same payload; `scripts/publish_raw.py --command-type … <file>` through the real exchange | log `outcome=duplicate` with the **same** id; row counts and the rule's state unchanged; ledger still one row for that id |
| **L6** | semantic failure, consumer survives | `DELETE /rules` `{ids:[2147483000]}` (no such rule) → then a valid `POST /ips` | first: 202 (Node cannot know) and log `outcome=rejected code=RULES_NOT_FOUND`, no ledger row; second: applied by the **same** container (same start time in `docker inspect`) |
| **L7** | one queue, three keys | `stop python-rule-service` → one request per family → `queue_status` → `up -d` | `messages=3 consumers=0`; after start, three `applied` lines, one per `command_type` |
| **L8** | unroutable → 503 | run a second Node on another port with `RABBITMQ_ROUTING_PREFIX` set to an **unbound** dev prefix (e.g. `noammazouz-unbound`; check `env.ts` accepts it in dev) → one valid `POST /ips` | **503**, fixed body; log `Command was not routed to any queue`; `queue_status` unchanged; no row |
| **L9** | ownership, live | rule created by user 1 (L1/L2); `DELETE /rules` with `X-User-Id` of a user that does not own it | 202; log `RULES_NOT_FOUND`; the rule still present |

For every scenario paste: the `curl -i` status line and body, the consumer log line(s) **filtered by
that operation_id** (`grep -c` for counts, the lines themselves are safe — they carry no secrets), the
SQL output, and `queue_status` where listed.

## Part B — the human checklist (done with the user in the review session, REVIEW.md §7)

1. **H5 seen:** in the CloudAMQP UI, *Queues → the queue → Bindings*: three bindings, routing keys
   `<prefix>.rule.create|delete|status`, from the direct exchange. Record what the user reads.
2. **End-to-end trace (brief Task 4)** — one command, CloudAMQP dashboard **and** pgAdmin open:
   stop the consumer → `PATCH /rules/status` → the user sees *Ready 1* on the queue and, via *Get
   messages* (Ack mode: **Nack message requeue true**), the body with its `operation_id` and the
   routing key → start the consumer → *Ready 0*, *Unacked* back to 0 → in pgAdmin the rule's `active`
   changed and `processed_operations` has the id → the consumer log line with the same id.
3. **Optional Task 7:** in *Exchanges → the exchange → Publish message*, the user publishes a valid
   `create_rules` command by hand (routing key `<prefix>.rule.create`, a fresh UUID, a value from the
   reserved range, delivery mode 2) → the consumer applies it → compare it field by field with a
   Node-produced command (from step 2's *Get messages*) → remove the rule it created (through the API)
   → confirm no test data remains. If the user skips Task 7, record "skipped (optional)".

The loop prepares Part B: a short checklist in the log with the exact values to use, and leaves the
Implemented box ticked only when Part A is complete. The reviewer does not tick Reviewed until Part B is
recorded.

## Acceptance criteria — commands

1. ☐ Spec 22 Reviewed (paste the line); H4 confirmed by the four 202s in the binding check.
2. ☐ L1–L9 each with the evidence listed (pasted).
3. ☐ Every operation_id in L1–L9 appears in the consumer log with the expected `outcome`; no
   `dropped_unexpected`, no `pause_crashed`, no traceback in the whole run
   (`docker compose … logs python-rule-service | grep -c Traceback` → 0).
4. ☐ No secret in anything pasted: `grep -c` for the broker password and the DB password across this
   spec's log entry → 0 (count only).
5. ☐ Cleanup: counts back to the starting values; the queue empty (`queue_status`).
6. ☐ Part B checklist written for the review session with concrete values.
7. ☐ G1–G10 in the log, Security Audit included (this spec changes no code; the audit rows still need
   their command and count — "no change" with evidence).

## Constraints

No code changes except a bug found by a scenario — and then **stop**: write it under "Blocked" with the
evidence; a fix needs its own review. Scripts in `python-rule-service/scripts/` may gain flags if a
scenario needs one (documented, tested by `--help`).

## If blocked

Broker or bindings missing, queue not empty and the leftover not created by this spec, a scenario
contradicting a spec → "Blocked" with evidence; stop without the promise.
