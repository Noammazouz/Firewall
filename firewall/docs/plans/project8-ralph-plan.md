# Project 8 — plan of action, executed as a Ralph loop

**Reliable Message Processing** — make the existing Add IP flow (HTTP → Node → RabbitMQ → Python →
PostgreSQL) safe when the consumer is offline, when processing fails, and when the same command is
delivered more than once.

Successor to [`project7-ralph-plan.md`](./project7-ralph-plan.md), whose loop closed on 2026-10-14.
Companion to [`pdf-compliance-plan.md`](./pdf-compliance-plan.md).

**Created: 2026-11-01.** Brief: `instraction/chapter 8.pdf` ("8. Reliable Message Processing").

---

## The one thing this phase delivers

> *"The objective is not to add more firewall features. The objective is to make the existing
> create-rule flow safe under the basic failures that naturally occur in an asynchronous system."*
> — brief, page 1

And the three explicit prohibitions that bound every design decision below:

> *"In this project operation_id is the only duplicate-processing key; do not introduce a second
> idempotency identifier."*
>
> *"Do not add dead-letter queues, retry backoff infrastructure, or multiple queues in this phase."*

No new command type, no domains/ports over the queue, no DLQ, no delay queues, no exponential
backoff, no second queue, no correlation id, no moving Node's GET/DELETE/PATCH paths to Python.

---

## Where the code stands today (verified 2026-11-01, not recalled)

| Concern | Current state | File |
|---|---|---|
| Ack/nack | Explicit `ack()` after `to_thread(persist_command)`; **every** failure → `nack(requeue=False)` (provisional, P7 ruling 10) | `python-rule-service/src/adapters/inbound/rabbitmq/handler.py:112-161` |
| Transaction | **Owned by the repository**: `save_many` calls `session.commit()` itself, and `find_duplicate` runs as a separate query before it | `.../persistence/postgres_rule_repository.py:16-50` |
| Duplicate protection | Rule-level only: `find_duplicate` pre-check + `unique_user_id_type_value` unique index. **No operation-level guard** — a redelivered message is a no-op only by accident of the rule pre-check, and a race between two operations on the same IP raises `DUPLICATE_RULE` and drops the whole batch | `add_ip_rules_use_case.py:27-29` |
| Schema owner | **Node's drizzle**: one migration `0000_curvy_quentin_quire.sql`, run by `npm run db:migrate`; `drizzle-kit` generates | `node-service/src/adapters/database/migrations/`, `migrate.ts`, `drizzle.config.ts` |
| Python schema view | `models.py` maps `rules` fully and `users` **as an `id` column only** — deliberately partial, so `create_all()` is a trap (P6) | `.../persistence/models.py:14` |
| Consumer | `RabbitMqConsumer`: robust connection, prefetch 10, passive queue check, drain on stop. **No pause/resume** | `.../rabbitmq/consumer.py` |
| Python startup | `wait_for_database` (10 × 3 s, `SELECT 1`) then consume. **No schema-version check** | `src/main/__main__.py:38-70,125-141` |
| Node broker startup | `await commandPublisher.connect()` **before** `app.listen`; a failure exits the process (`main().catch`) — so "invalid broker config → 503" is currently impossible, the API never starts | `node-service/src/main/index.ts:70-76,181-191` |
| Node publisher | One connection + confirm channel; **no `error`/`close` listeners** (P7 open gap — an unhandled `error` event can crash the process); no reconnect | `.../messaging/RabbitMqCommandPublisher.ts` |
| Tests | Node **233** (17 suites); Python **135** (128 unit + 7 integration) | measured 2026-11-01 |
| Gates | `tsc` clean; `npm run lint` 0 errors / 5 warnings (pre-existing, not this phase); `pip-audit` clean; **`npm audit --omit=dev` = 3 (2 high: `body-parser`, `zod <4.6.6`; 1 moderate: `qs`)** — new since spec 11 recorded 0 | measured 2026-11-01 |

---

## Rulings taken (2026-11-01) — decided here so the loop never has to guess

### 1. Tutor mode is SUSPENDED for all of Project 8

Confirmed by the user on 2026-11-01, same as Project 6 (ruling 1) and Project 7 (ruling 1). An
unattended Sonnet loop cannot ask per-turn permission.

### 2. Alembic owns the **entire** schema; Node keeps drizzle only as a query library

Asked and decided by the user 2026-11-01, after being shown both options. The project's direction is
that **Python becomes the only service that talks to the database** and Node becomes a client. The
service that is the single writer should own the shape of what it writes.

- Alembic gets a **baseline revision** that reproduces the current drizzle schema exactly (enums
  `rules_mode`, `rules_type`, `usersRoles`; tables `users`, `rules`; FK
  `rules_user_id_users_id_fk`; unique index `unique_user_id_type_value`), plus a second revision for
  `processed_operations`.
- The existing dev database is **stamped** at the baseline (`alembic stamp`), never recreated.
- Node loses migration authority: `migrate.ts`, `migrations/`, `drizzle.config.ts`, the
  `db:generate` / `db:migrate` scripts and the `drizzle-kit` devDependency are removed. `schema.ts`
  and `drizzle-orm` stay — GET, DELETE, PATCH and domain/port writes still use them.
- **Removing Node's database access is NOT part of Phase 8.** It is feature work the brief's first
  sentence rules out. Recorded as the next phase's first item.

**Known risk, accepted:** until Node's DB access is removed, `schema.ts` is a second, hand-kept
description of tables alembic owns. It can drift. Spec 12 adds a comment at its top naming alembic as
the owner; the risk disappears when Node stops touching the database.

### 3. Migrations are hand-written; no autogenerate

`models.py` maps `users` as one column on purpose. Pointed at it, autogenerate would propose dropping
`users.name`, `users.password`, and the rest. `env.py` sets `target_metadata = None`, and every
revision is hand-written. The baseline copies the drizzle SQL **statement for statement** (raw
`op.execute`), because "close enough" is the exact `create_all()` trap Project 6 hit.

`alembic.ini` contains **no** `sqlalchemy.url`. `env.py` reads `Settings.DATABASE_URI` — the one
source of truth for the connection string, and it keeps the password out of a committed file.
`script_location = migrations` (not `alembic/`, which would sit beside the real `alembic` package on
`sys.path`); `prepend_sys_path = src` so `env.py` can import `main.settings`.

### 4. Migrations are an explicit step; the service refuses to start on an outdated schema

`alembic upgrade head` is a deliberate command (documented in AGENT.md/README), never run
automatically at consumer start — two replicas starting together would race the migration.

But startup **must** verify the schema is at head and fail fast with `DATABASE_SCHEMA_OUTDATED`
otherwise. The reason is specific: if `processed_operations` is missing, every insert raises
`ProgrammingError`, which ruling 9 classifies as permanent — so a consumer started against an
un-migrated database would **drop every message it receives**, silently and permanently.

### 5. `processed_operations` — three columns, one constraint

| Column | Type | Note |
|---|---|---|
| `operation_id` | `uuid` | `PRIMARY KEY` — this **is** the brief's "database uniqueness constraint" |
| `command_type` | `text NOT NULL` | `'create_rules'` this phase |
| `processed_at` | `timestamptz NOT NULL DEFAULT now()` | the "basic processing metadata" |

No FK to `rules` (one operation creates zero or many rules). No second idempotency key — the brief
forbids it.

### 6. Insert-first, not select-first

Inside the transaction, **before** touching `rules`:

```sql
INSERT INTO processed_operations (operation_id, command_type) VALUES (...)
ON CONFLICT (operation_id) DO NOTHING
RETURNING operation_id
```

- A row back → first delivery → apply the rules, commit both together.
- No row back → **duplicate** → nothing to apply → transaction ends → **ack** (brief: *"A successfully
  recognized duplicate is acknowledged because its intended effect is already present."*)

Why not `SELECT` then `INSERT`: two deliveries of the same operation in flight at once (possible after
a connection drop, with prefetch 10) would both see "absent" and both apply. With insert-first, the
second `INSERT` **blocks on the primary-key index** until the first transaction finishes, then sees
the conflict. If the first rolled back, the second's insert succeeds and it applies. Correct in every
interleaving under Postgres's default READ COMMITTED, with no explicit locking.

### 7. One transaction, owned by the handler — repositories never commit

Today the repository commits. That makes ruling 6 impossible: the operation record and the rules
would commit separately. So:

- `PostgresRuleRepository` and the new `PostgresProcessedOperationRepository` **neither commit nor
  roll back**. They execute and translate errors.
- `persist_command` in `handler.py` opens **the** transaction: `with session_factory() as session,
  session.begin():` — commit on clean exit, rollback on exception.
- `await message.ack()` is the line **after** that block returns.

That pair — one `session.begin()` block, then one `ack()` — is the "exact database transaction and
acknowledgement boundary" Task 6 asks to point at. It must stay that easy to point at.

**And the rule insert becomes `ON CONFLICT (user_id, type, value) DO NOTHING`.** Today two *different*
operations racing on the same IP make the second raise `DUPLICATE_RULE`; under ruling 7 that would
roll back its whole batch — including values that were not duplicates — and drop the message. That is
a lost command, exactly what the brief says must not happen. With `ON CONFLICT DO NOTHING` the
conflicting value is skipped like the pre-check already skips it, and the rest commits. The FK
violation (`USER_NOT_FOUND`) is unaffected: `ON CONFLICT` only covers the named unique target.

This changes one existing contract: `save_many` on a duplicate no longer raises `DUPLICATE_RULE`, it
skips. **The one permitted test change in this phase** is replacing
`test_unique_violation_surfaces_as_duplicate_rule_error` with a test of the new contract (duplicate
skipped, nothing raised, no second row). Not deleted — replaced, with the arithmetic reported.

### 8. A new use case orchestrates; `AddIpRulesUseCase` is untouched

`application/use_cases/apply_create_rules_command_use_case.py` —
`ApplyCreateRulesCommandUseCase(operations: ProcessedOperationRepositoryPort, add_ip_rules:
AddIpRulesUseCase)`, `execute(operation_id: UUID, values, mode, user_id) -> CommandResult`, where
`CommandResult` is a frozen dataclass with `status: Literal["applied", "duplicate"]` and
`rules_saved: int`. It calls `operations.record_if_new(...)` first; on `False` returns `duplicate`
without calling the rule use case.

New port `application/ports/processed_operation_repository_port.py`:
`record_if_new(operation_id: UUID, command_type: CommandType) -> bool`. New domain enum
`CommandType.CREATE_RULES = "create_rules"` in `domain/enums.py`. The use case knows nothing about
transactions — it is called *inside* the caller's unit of work, and its docstring says so.

### 9. Failure classification — explicit, in one table, in code

| Class | Examples | Action | Consumer |
|---|---|---|---|
| **Permanent** | `INVALID_MESSAGE`, `INVALID_IPV4`, `EMPTY_VALUES`, `USER_NOT_FOUND`, any other `ApplicationError`; `IntegrityError`, `DataError`, `ProgrammingError` | `nack(requeue=False)`, structured error log | keeps consuming |
| **Temporary** | `sqlalchemy.exc.OperationalError`, `InterfaceError`, `sqlalchemy.exc.TimeoutError` (pool), any `DBAPIError` with `connection_invalidated=True` | `nack(requeue=True)` | **pauses** (ruling 10) |
| **Unexpected** | any other `Exception` | requeue **once** (ruling 11) | keeps consuming |
| **Duplicate** | `record_if_new` → `False` | `ack()` | keeps consuming |

`handle_message` returns a typed `MessageOutcome` enum (`APPLIED`, `DUPLICATE`, `REJECTED`,
`REQUEUED_TEMPORARY`, `REQUEUED_UNEXPECTED`, `DROPPED_UNEXPECTED`) instead of `None`, so the consumer
can act on it and tests can assert it.

**The ambiguous commit is covered by this design, not by extra code:** if `COMMIT` reaches Postgres
but the connection dies before the client sees the reply, the error is temporary → requeue → the
redelivery hits `processed_operations` → `DUPLICATE` → ack. Spec 18's Task 6 write-up must walk
through this case explicitly.

### 10. Temporary failure → requeue **and pause** (option B, decided by the user 2026-11-01)

Three options were explained to the user (plain requeue: tight redelivery loop; close the channel:
conflates a DB fault with a broker fault; requeue + pause). B was chosen:

1. `nack(requeue=True)` the message.
2. Pause: cancel the consumer tag (no new deliveries). Messages already prefetched each fail and
   requeue themselves the same way. Pausing is **single-flight** — ten failing messages cause one
   pause, not ten.
3. Probe the database at a **fixed** interval (`_DATABASE_PROBE_INTERVAL_SECONDS = 5.0`) with an
   injected sync probe (`SELECT 1`, run via `asyncio.to_thread`), until it succeeds or shutdown is
   requested.
4. Re-consume; log `consumer.resumed`.

**Interpretation recorded, because the brief forbids "retry backoff infrastructure":** a fixed-
interval health probe of the *database* is not a message-retry mechanism — no message is scheduled,
delayed or counted, no queue or exchange is added, and the interval never grows. The message's
redelivery is RabbitMQ's own requeue. If a reviewer reads it differently, the fallback is option A
(plain requeue, no pause) — a one-line change in the consumer.

Shutdown during a pause must exit promptly (the probe loop waits on the shutdown event, not on
`time.sleep`).

### 11. Unexpected exceptions requeue **once**, using RabbitMQ's own `redelivered` flag

Task 1's controlled failure — *"raise an exception before acknowledgement, then verify the message
can be delivered again"* — means an unexpected exception must **not** drop the message as today. But
requeueing a deterministic bug forever is the endless loop Task 3 forbids.

- `message.redelivered` is falsy → `nack(requeue=True)` → `REQUEUED_UNEXPECTED`.
- `message.redelivered` is `True` → `nack(requeue=False)` + error log
  `message.dropped_after_redelivery` → `DROPPED_UNEXPECTED`.

No counter, no header, no storage — the broker already tracks "has this been delivered before". The
trade-off, recorded: a message that was redelivered for an unrelated reason (e.g. a pause) and then
hits a bug gets no second chance. With no DLQ (forbidden), a dropped message is gone; the error log
with `operation_id` is the only trace. Phase 9 follow-up.

### 12. `redelivered` is logged on every message line

`handle_message` binds `redelivered=message.redelivered` beside `operation_id`. That is what makes
Task 0, Task 1 and Task 4 observable in the logs, not only in the CloudAMQP UI: the same
`operation_id` appears first with `redelivered=False`, then with `redelivered=True`. The
`IncomingMessage` protocol gains a `redelivered: bool | None` property (aio-pika's own type —
verify against the installed `aio_pika/abc.py`).

### 13. Node: an unreachable broker is a degraded start and a 503, not a crash

Task 4: *"Use invalid/unavailable RabbitMQ configuration in Node.js and verify the API returns 503
instead of 202."* Today Node exits at startup if the broker is unreachable, so the API never answers
at all. The only reading under which that test can run is that Node **starts without the broker**:

- `index.ts` catches `commandPublisher.connect()` failure, logs a redacted warning
  (`Message broker unavailable at startup - starting degraded`), and **still calls `app.listen`**.
- `publish()` calls a private `ensureChannel()`: if there is no open channel, it makes **one**
  connection attempt, **single-flight** (concurrent requests share one in-progress attempt), bounded
  by a connect timeout (`CONSTANTS.BROKER_CONNECT_TIMEOUT_MS`, 5000; verify the option name in
  `node_modules/amqplib/index.d.ts`). Failure → `ServiceUnavailableError` → 503.
- The adapter listens for `error` and `close` on **both** the connection and the channel: it clears
  the handles and logs a redacted warning. This closes Project 7's open gap (an unhandled `error`
  event could crash the process) and makes a mid-life broker drop a 503-then-recover, not a crash.
- **Missing or malformed broker settings still fail fast at startup** — that is a configuration error
  (spec 06's rule), not an outage. "Invalid configuration" in the brief's sense means wrong host,
  wrong password, wrong vhost: values that parse but do not connect.

One attempt per request, no timer, no growing delay: not retry infrastructure.

### 14. Task 1's live demo: two ways, no fault flag in production code

Decided by the user 2026-11-01:

1. **A real crash before ack.** `docker compose pause db` → publish → the consumer receives and blocks
   inside the transaction, before ack → `docker compose kill python-rule-service` (SIGKILL — the
   consumer "disappears") → UI shows the message back in **Ready** → `unpause db`, start the consumer
   → logs show the same `operation_id` with `redelivered=True`, applied once.
2. **`python-rule-service/scripts/demo_crash_before_ack.py`.** Takes one message with
   `queue.get(no_ack=False)`, logs its `operation_id` and `redelivered`, raises
   `RuntimeError("simulated failure before ack")`, and closes the connection **without** acking — the
   broker returns it to the queue. Then the real service consumes it with `redelivered=True`.

Plus the unit test (fake message, use case raises, assert no ack and `nack(requeue=True)`).

**Import-rule amendment:** `aio_pika` is importable from `src/adapters/inbound/rabbitmq/` **and**
`python-rule-service/scripts/` (dev tooling, never shipped — spec 12 verifies `.dockerignore`
excludes `scripts/`). `alembic` is importable from `migrations/` and `src/main/` (the schema check)
only.

### 15. Model split with a mandatory review gate

| Work | Model |
|---|---|
| This plan, `PROMPT.md`, `REVIEW.md`, all seven specs; **reviewing each spec before the next starts** | **Opus 5.5** |
| Executing each spec — code, tests, docs | **Sonnet 5** (the only Sonnet the user's terminal CLI offers, 2026-11-01; Sonnet 5.5 if it becomes available), one fresh `/ralph-loop:ralph-loop` session per spec in the terminal |

**Where each runs (2026-11-01):** implementation in the terminal CLI (Sonnet 5); review in the VS Code
extension, where Opus 5.5 is available. The plugin command is namespaced in this CLI version:
`/ralph-loop:ralph-loop`, and `/ralph-loop:cancel-ralph` to stop.

Project 7's headline lesson: **every one of specs 06–10 needed a second pass after the loop said it
was done.** So the review is no longer informal — it is a box in `fix_plan.md`:

- Each item has two boxes: **Implemented** (Sonnet ticks it) and **Reviewed** (Opus ticks it).
- `PROMPT.md` forbids starting item N+1 until item N's **Reviewed** box is ticked.
- The review follows `ralph/REVIEW.md`: re-run every criterion, hunt weakened tests, hostile inputs,
  stale docs, security surface. Findings are **sent back**, not silently fixed: written into
  `fix_plan.md` under the item, **Implemented** unticked, and the same spec re-run by Sonnet with the
  findings as extra criteria. Opus fixes only docs-only typos directly.

**How to operate it** (the plugin has no model flag — it is a stop hook that re-feeds a prompt into
the *current* session):

```text
# implement — fresh terminal session (Sonnet 5)
/ralph-loop:ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "IDEMPOTENCY-COMPLETE" --max-iterations 30

# review — fresh VS Code chat (Opus 5.5)
Review spec 13 per ralph/REVIEW.md.
```

The completion promise and max-iterations for each spec are in its header and in `fix_plan.md`.

### 16. Branch: `feature/reliable-processing`, cut from `feature/cloudAMQP-task`

Phase 8 builds directly on Project 7's code. Cut the branch from the tip of
`feature/cloudAMQP-task` (or from `main` if Project 7 has been merged by then). Never commit to
`main`.

### 17. Version: `4.0.0`

Removing the documented `npm run db:migrate` / `db:generate` commands and making `alembic upgrade
head` a required deployment step are breaking changes to how the system is operated, even though the
HTTP contract is unchanged. Major bump, stated as breaking in `CHANGELOG.md`.

### 18. Ralph layout continues in place; numbering continues at 12

Project 7's queue and driver are archived at `ralph/archive/project7-{PROMPT,fix_plan}.md`.

---

## Human / pre-loop prerequisites

| # | Step | Status | Why not the loop |
|---|---|---|---|
| 1 | Cut `feature/reliable-processing` | ⏳ | A branch decision |
| 2 | **Resolve `npm audit --omit=dev` (3 production advisories)** before spec 12 starts | ⏳ | Project 7 lesson: *a gate that always fails is worse than no gate.* Every spec's audit criterion would otherwise be "explained away" |
| 3 | Docker Desktop running (integration tests, `pg_dump`, `pause`) | ⏳ each session | — |
| 4 | Check the queue is empty in the CloudAMQP UI before spec 17 | ⏳ spec 17 | A stray message changes what the live runs show (P7 lesson) |
| 5 | Re-confirm `noammazouz.rules` and its binding still exist (28-day idle expiry) | ⏳ spec 17 | Needs the management UI |
| 6 | Spec 17's visual confirmations and the UI-published malformed message (Task 3) | ⏳ spec 17 | The brief asks *you* to use the management interface |

---

## The specs

| # | Spec | Brief task | Live broker? | Max iter |
|---|---|---|---|---|
| 12 | `12-task2a-alembic-schema.md` | Task 2 (alembic, table) | No | 30 |
| 13 | `13-task2b-idempotent-transaction.md` | Task 2 (idempotency) | No | 30 |
| 14 | `14-task1-3-4-failure-handling.md` | Tasks 1, 3, 4 (Python) | No | 30 |
| 15 | `15-task4-node-broker-unavailable.md` | Task 4 (Node) | No | 25 |
| 16 | `16-task5-reliability-tests.md` | Task 5 | No | 20 |
| 17 | `17-task0-1-3-4-live-failures.md` | Tasks 0, 1, 3, 4 live | **Yes** | 25 |
| 18 | `18-task6-closeout.md` | Task 6 + gates | No | 25 |

**12** — alembic installed and initialised; baseline revision = drizzle SQL; `processed_operations`
revision; dev DB stamped and upgraded; **a schema diff proving an alembic-built database equals the
drizzle-built one**; startup head check; Node's migration tooling removed.

**13** — the transaction moves to the handler; repositories stop committing; insert-first
`processed_operations`; `ON CONFLICT DO NOTHING` for rules; `ApplyCreateRulesCommandUseCase`;
duplicate → ack.

**14** — the classification table in code; `MessageOutcome`; requeue-once for unexpected; consumer
pause/probe/resume; `redelivered` logged; `scripts/demo_crash_before_ack.py` (built and unit-checked,
run live in 17).

**15** — Node degraded start, single-flight lazy reconnect with timeout, connection/channel event
listeners, 503 on unreachable broker.

**16** — Task 5's five bullets as a deliberate suite against the real database (Python) and test
doubles (Node), each proven able to fail by mutation.

**17** — every live scenario: offline consumer, crash before ack (both ways), UI-published malformed
message, Node 503 with a bad broker URL, Postgres stopped mid-processing and restored, and a manual
re-publish of the same `operation_id` showing no second row.

**18** — Task 6 write-up (at-least-once vs exactly-once; the exact transaction and ack lines), security
audit, docs, `CHANGELOG` 4.0.0, closing section of this plan.

---

## Security surface this phase opens

| Risk | Where it bites |
|---|---|
| **DB URL in alembic** | `alembic.ini` must hold no URL; `env.py` must never print or log `DATABASE_URI` — only `DATABASE_URI_REDACTED`. Alembic's own logging config must not echo it. |
| **Requeue loops** | A permanent error misclassified as temporary is an endless loop *plus* a paused consumer that resumes and pauses forever. The classification table is security-relevant, not cosmetic. |
| **Poison message after redelivery** | Ruling 11 drops it. With no DLQ, the error log is the only record — it must carry `operation_id` and the error *type*, never raw exception text. |
| **Node reconnect storm** | A broker outage under load must not open one connection per request. Single-flight is the control; spec 15 tests it. |
| **Error leakage on reconnect failure** | amqplib connect errors embed the URL. The new reconnect path is a new place that error appears — the same bindingless `catch` discipline applies. |
| **Demo script** | It connects with real credentials. It must log only the redacted URL and must not ship in the image. |
| **Dependencies** | One new: `alembic` (pinned). One removed: `drizzle-kit` (removes a dev-audit root). |

---

## Verification, end to end

```bash
# Node
cd node-service && npx tsc --noEmit && npm run lint && npm test && npm audit --omit=dev

# Python — unit tests must pass with NO database and NO broker
cd python-rule-service
set -a; source ../.env.dev; source .env.dev; set +a
python -m pytest tests/unit -q
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db
python -m alembic current          # must print the head revision
python -m pytest -q
pip-audit -r requirements.txt

# Everything
"C:/Program Files/Git/bin/bash.exe" ./scripts/test-all.sh
```

---

## Risks of running this unattended

- **The baseline migration is "close enough".** The schema-diff criterion in spec 12 is the only
  defence; a hand-reviewed migration that "looks right" is the `create_all()` trap again.
- **The loop stamps or upgrades the wrong database.** `ENV` selects the database; spec 12 requires
  printing the redacted target before every `stamp`/`upgrade`.
- **Tests weakened to absorb the transaction move.** Moving the commit out of the repository will turn
  repository integration tests red. The permitted fix is setup (wrap in a transaction), never
  assertions.
- **"Pause" quietly becomes backoff.** A growing interval, a retry counter or a delay queue would
  breach the brief. Spec 14 greps for it.
- **The review gate is skipped** because the loop "obviously" passed. Project 7 says it never does.
- **`--max-iterations` is the real stop.** The completion promise cannot express "blocked".

---

## How the loop actually went (closing section, 2026-11-04)

Seven specs (12–18), each implemented by Sonnet and then reviewed by Opus against `ralph/REVIEW.md`.
**Every spec but 17 needed at least one re-run after the implementer said it was done** — the same
lesson as Project 7, and the reason the review gate is a box rather than a courtesy.

| Spec | Passes (implement + reviews) | What the review found | Why the loop missed it |
|---|---|---|---|
| 12 alembic schema | 3 implementations, 3 reviews | R1 new `DeprecationWarning` (`path_separator`); R2 `env.py` built its engine without `connect_timeout` (silent hang on a wrong host); R3 no G1–G10 / Security Audit in the re-run log ("left to spec 18"); R4 "exact match" schema check untested (mutation survived) | warnings were not diffed against the baseline; `env.py` bypassed `build_engine`; the audit was treated as a final-spec chore; no mutation run on the new guard |
| 13 idempotent transaction | 2 + 2 | R1 TESTING.md per-file table stale; R2 README still described the old write path | docs updated from memory, not from `--collect-only` |
| 14 failure handling | 2 + 2 | R1 "stop during re-consume" guard untested; R2 a failed pause left a deaf consumer (aio-pika's `RobustQueue` does not restore a failed consume) | the happy pause path was tested, the failing-pause path was not |
| 15 Node degraded start | 2 + 2 | R1 a failed attempt leaked the connection it opened (per request, once the broker half-works); later notes L1–L3 (unbounded post-connect step, audit rows with no command) | probe with a throwaway mock found it; the implementer tested outcomes, not resource ownership |
| 16 reliability tests | 2 + 3 | R1 outage engine did not set a low `connect_timeout` while a comment claimed an instant refusal (5.2 s vs 2 s); the third review was on request and passed | a requirement in the spec's table prose with no numbered box |
| 17 live failures | 1 + 1 | none; Part B observed with the user. Process notes: audit rows cited no command; a dev Postgres password found committed in an *earlier* log entry (rotated, redacted; the retired value stays in history) | earlier audits counted the password only in files each spec changed — the whole-tree and history search is now part of this spec's G6 |
| 18 close-out | 5 implementations (first pass, re-run R1+R2, re-run R3-R6, re-run R7+R8, re-run R9+R10), 4 reviews; final outcome in `ralph/fix_plan.md` | Review 1: R1 two script comments kept old integration counts (6, 11), R2 README still named a `drizzle` config. Review 2: R3 layer subtotals did not add up to their totals (TESTING.md 80 vs 84; README rows summed to 239 vs 256), R4 README said npm scripts cover "migrations", R5 this row was stale, R6 the audit claimed a grep per row but four rows gave file:line only. Review 3: R7 five G6 rows did not reproduce as written (row 1 lacked `-E` so it printed 0; row 2 missed JS regex literals, 4 sites not 2; row 3 named 3 of 5 lines; rows 4 and 7 held a literal `...`; row 12 called `INVALID_MESSAGE` fixed text but it carries unbounded field names), R8 `AGENT.md` never said how to run `demo_crash_before_ack.py`. Review 4: R9 G6 row 12 called messages "fixed texts" that hold the HTTP client's input (a newline forges a second log line in the dev format) and accounted for 15 of its 22 hits, row 7 omitted `ralph/archive/`; R10 `AGENT.md` said all 19 integration tests fail with the db down, 18 do | the greps searched the old totals and old tool names; none summed a subtotal and none searched by topic (`migrat`, `integration`), so a total could be right while its breakdown was wrong. R7: the log commands were shortened after they were run, so the text was never run as written. R8: the requirement was a Part C table cell with no numbered box, the same cause as spec 16 R1. R9: the audit checked what each grep printed, never what the printed line's message is built from, and nobody ran the dev log format with a hostile value. R10: a total was checked against a number in the same sentence, not against the measurement in TESTING.md |

**What was missed and why, in one line each:** (1) *untested guards* — three findings (12 R4, 14 R1,
15 L1) were a branch whose removal left the suite green; mutation runs, not coverage, caught them.
(2) *prose without a box* — spec 16 R1. (3) *audit rows as claims* — specs 15, 16, 17; fixed by
requiring the grep or diff hunk on every row. (4) *a secret outside the diff* — the password in the
AI log; only a whole-tree/history count finds it.

**What to keep:** the Implemented/Reviewed pair of boxes and the rule that the implementer never
ticks Reviewed; the G1–G10 table reproduced in every log entry, re-runs included; mutation testing
for every new guard (revert with the inverse edit, confirm with `git diff --stat`); counts measured
with `pytest --collect-only`, never copied; the live-run spec with real SIGKILL and a real broker
(it turned "the fakes say so" into an observation); the "Questions" section instead of silent
interpretation. **What to change next time:** make the numbered-box rule apply to spec *prose* during
spec review, and run the whole-tree secret count in the first spec rather than the last.
