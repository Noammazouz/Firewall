# Spec 24 — Task 5: the test suite the brief asks for

**Completion promise:** emit literally `<promise>TASK5-TESTS-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 20

**Depends on spec 23, Reviewed** (Part B recorded).

## Why this exists

Brief, Task 5:

1. *"Every write endpoint rejects malformed input before RabbitMQ publication."*
2. *"Every successful publication returns 202 and operation_id."*
3. *"Create, delete and status commands are routed to the expected Python use case."*
4. *"Expected semantic failures are structured and do not terminate the consumer."*
5. *"Repeated delivery remains idempotent for every supported command family."*
6. *"Node.js no longer writes firewall configuration changes directly to PostgreSQL."*

Specs 19–22 already wrote tests as they went. This spec makes the brief's list **complete and
auditable**: every bullet has named tests in both services where it applies, every bullet is proven
able to fail, and `docs/TESTING.md` maps bullet → test → mutation. Expect mostly mapping and a few
gap-fills, not a rewrite. **No test is deleted or weakened** in this spec; no production code changes
unless a gap reveals a bug — then stop and write it under "Blocked".

## What to do

### 1. Traceability first

Build the table in `docs/TESTING.md` → new section "Project 9 — Task 5":
`Bullet | Service | Test (file::name) | What it would catch | Mutation that turns it red`. Fill it from
the existing suites (`--collect-only` / `jest --listTests` and reading) **before** writing anything new.
Every empty cell is a gap.

### 2. Gaps to close (check each; write only what is missing)

| Bullet | Must exist |
|---|---|
| 1 | One **table-driven** Node test over all five write routes × their malformed cases asserting 400 **and** zero publishes, plus a positive control per route (one publish). |
| 2 | One table-driven Node test over the five routes: 202, body exactly `{status, operation_id}`, `operation_id` a UUID v4, equal to the published command's, a fresh id per request. |
| 3 | Python: each trusted command reaches **only** its use case (dispatch with three recording fakes). Node: each route publishes its `command_type` on its routing key. Cross-service: `contracts/commands/valid/` and `contracts/routing-keys.json` tests in both suites. The outcome table (`test_handler_outcome_table.py`, spec 19 §6) — every contract file through `handle_message`, completeness enforced, stored rule type = payload type — is the end-to-end row for this bullet; cite it, do not duplicate it. |
| 4 | Python, consumer level: through `RabbitMqConsumer._on_message` (fakes), a sequence `RULES_NOT_FOUND` → `INVALID_MESSAGE` → `INVALID_DOMAIN` → valid create; each rejected one `nack(requeue=False)` with a structured log (`code`, `operation_id`, `command_type` where known); the last one applied; the consumer still consuming (no pause, no stop). |
| 5 | Python **integration**, real DB: the **same bytes** delivered twice for create-ip, create-domain, create-port, delete, status → first `APPLIED`, second `DUPLICATE`, ack both, exactly one effect and one ledger row each. One parametrized test. |
| 6 | Node: `noRuleWrites.test.ts` (spec 22) plus the port type check; this spec adds nothing unless the mutation below survives. |

### 3. Prove each bullet can fail

For each bullet, one mutation in **production code** (not the test), run, red, revert, green,
`git diff --stat` clean. Minimum set:

1. remove the Zod parse from `DomainController` (publish raw body) → bullet 1 red;
2. return 200 instead of 202 in `sendAcceptedResponse` → bullet 2 red;
3. swap delete/status in Python `dispatch` → bullet 3 red; swap two suffixes in Node's routing table →
   bullet 3 red (both the Node test and the routing-keys contract);
4. make the handler re-raise `ApplicationError` instead of nacking → bullet 4 red;
5. drop `record_if_new` from the status use case → bullet 5 red;
6. add a `rulesTable` update to `PostgresRuleRepository` → bullet 6 red.

Paste each red line and each green line. The column in the table records which mutation proves which test.

## Acceptance criteria

1. ☐ Spec 23 Reviewed, Part B recorded (paste the line).
2. ☐ Traceability table in `docs/TESTING.md`, no empty cell; counts per bullet.
3. ☐ Gap tests written (list them) or "already covered by …" per row with the test name.
4. ☐ Six (seven with the Node routing mutation) mutations red → reverted → green, pasted.
5. ☐ `git diff <start>..HEAD -- '*test*'`: additions only — no assertion removed or changed (paste the
   `grep '^-.*\(assert\|expect\)'` count → 0).
6. ☐ Counts measured (`--collect-only`, jest summary), totals and subtotals re-added; README,
   `AGENT.md`, `docs/TESTING.md`, `scripts/test-all.*` grepped for old counts (paste).
7. ☐ Full gates G3 green incl. mypy, no new warnings; audits vs baseline; G1–G10 in the log.

## Out of scope

Production code changes (stop and block instead); live broker runs; CHANGELOG.
