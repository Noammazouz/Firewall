# Spec 14 — Tasks 1, 3, 4 (Python): failure classification, requeue-once, pause and resume

**Completion promise:** emit literally `<promise>FAILURE-HANDLING-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 30

**Depends on spec 13** (the handler returns a `CommandResult` from one transaction).

## Why this exists

Brief, theory: *"A malformed message will not become valid by retrying it. A temporary PostgreSQL
outage may succeed later. Your consumer should make that distinction explicitly and must avoid
acknowledging work that was not completed."*

- Task 1: *"receive a valid message and raise an exception before acknowledgement. Then verify that
  the message can be delivered again."*
- Task 3: *"A permanently malformed message should not be placed into an endless requeue loop."*
- Task 4: *"Temporarily make PostgreSQL unavailable while a valid message is being processed. Verify
  that Python does not acknowledge a database effect that never committed."*
- And: *"Do not add dead-letter queues, retry backoff infrastructure, or multiple queues."*

Today every failure is `nack(requeue=False)` (`handler.py:140-158`) — a database outage **drops**
the command. Plan rulings 9–12 decide the replacement; this spec implements them. Everything here is
verifiable with fakes; spec 17 runs it live.

## What to build

### 1. `MessageOutcome` and the classification (ruling 9)

In `adapters/inbound/rabbitmq/` (e.g. `outcomes.py`, or in `handler.py`):

```python
class MessageOutcome(str, Enum):
    APPLIED = "applied"
    DUPLICATE = "duplicate"
    REJECTED = "rejected"                       # permanent -> nack(requeue=False)
    REQUEUED_TEMPORARY = "requeued_temporary"   # temporary -> nack(requeue=True), consumer pauses
    REQUEUED_UNEXPECTED = "requeued_unexpected" # unexpected, first delivery -> nack(requeue=True)
    DROPPED_UNEXPECTED = "dropped_unexpected"   # unexpected, already redelivered -> nack(requeue=False)
```

`handle_message` returns it. A single, documented function decides temporary vs permanent for a
database error — e.g. `is_temporary_database_error(error: SQLAlchemyError) -> bool` — returning
`True` for `OperationalError`, `InterfaceError`, `sqlalchemy.exc.TimeoutError`, and any `DBAPIError`
with `connection_invalidated` true; `False` for everything else (`IntegrityError`, `DataError`,
`ProgrammingError`, …). Put the ruling-9 table in its docstring.

| Raised | Outcome |
|---|---|
| `ApplicationError` (any code) | `REJECTED` |
| `SQLAlchemyError`, temporary | `REQUEUED_TEMPORARY` |
| `SQLAlchemyError`, not temporary | `REJECTED` |
| any other `Exception`, `message.redelivered` falsy | `REQUEUED_UNEXPECTED` |
| any other `Exception`, `message.redelivered is True` | `DROPPED_UNEXPECTED` |
| none, `status == "applied"` / `"duplicate"` | `APPLIED` / `DUPLICATE` (ack) |

**Order of `except` clauses matters**: `ApplicationError` first; the repository already translates
the FK `IntegrityError` into `ApplicationError(USER_NOT_FOUND)`.

### 2. Logging (ruling 12)

- `IncomingMessage` protocol gains `redelivered` (aio-pika: `Optional[bool]`, `aio_pika/abc.py`).
- Bind `redelivered=message.redelivered` beside `operation_id` on the logger at the top of
  `handle_message`, so **every** line carries both.
- One line per outcome, with the outcome name as a field. Error lines carry the error **type** (and
  for `ApplicationError` the code, as today) — never `str(error)` for a database or unexpected error.
- `DROPPED_UNEXPECTED` logs `message.dropped_after_redelivery` at error level.
- `extract_operation_id` must still never raise (Project 7 rule for anything before the `try`).
  Reading `message.redelivered` must not raise either.

### 3. Consumer pause / probe / resume (ruling 10)

`RabbitMqConsumer` gains a `database_probe: Callable[[], bool]` constructor argument (sync; `True` if
`SELECT 1` succeeds) and a fixed `_DATABASE_PROBE_INTERVAL_SECONDS = 5.0`. In `_on_message`, when
`handle_message` returns `REQUEUED_TEMPORARY`, trigger a pause:

1. **Single-flight.** If a pause is already running, do nothing. (Ten prefetched messages failing at
   once must produce one pause.)
2. Log `consumer.paused reason=database_unavailable`. Cancel the consumer tag — no new deliveries.
   In-flight messages finish on their own and requeue themselves.
3. Loop: `await asyncio.to_thread(self._database_probe)`; on `True` break; otherwise wait
   `_DATABASE_PROBE_INTERVAL_SECONDS` **or until stop is requested, whichever is first** (wait on an
   `asyncio.Event`, not `asyncio.sleep` alone, so shutdown is prompt). The probe must not raise — a
   probe that raises counts as `False`.
4. If not stopping: re-consume (`queue.consume(...)`, store the new tag), log `consumer.resumed`.

The probe callable is built in `main/` (it may reuse the `SELECT 1` from `wait_for_database`, but one
attempt, no sleep, returning bool) and injected — `consumer.py` must not import `main`.

**No backoff.** The interval is a module constant and never changes. No attempt counter, no growing
sleep, no `x-delay`, no second queue, no DLQ. Ruling 10 records why a fixed-interval DB health probe
is not "retry backoff infrastructure"; put a two-line comment at the constant saying so.

`stop()` during a pause: the probe loop exits, no re-consume, normal close. The existing drain and
close order is unchanged.

### 4. The Task 1 demo script (ruling 14)

`python-rule-service/scripts/demo_crash_before_ack.py`, run as
`PYTHONPATH=src python scripts/demo_crash_before_ack.py`:

- bootstraps settings the same way the service does (no new config);
- connects with `aio_pika.connect`, opens a channel, `get_queue(..., ensure=True)` (passive), and
  `await queue.get(no_ack=False, fail=False)` **one** message; if the queue is empty, prints that and
  exits 2;
- logs `demo.received` with `operation_id` (via `extract_operation_id`) and `redelivered`;
- raises `RuntimeError("simulated failure before ack")` inside a `try` whose `finally` closes the
  channel and connection **without** acking or nacking — the broker returns the message to the queue
  because its channel closed with it unacked;
- logs `demo.crashed_before_ack` with the same `operation_id`, and exits 1;
- logs only `CLOUDAMQP_URL_REDACTED`; silences aio-pika/aiormq loggers the same way `consumer.py`
  does (reuse its helper if it is importable without pulling in anything else, otherwise duplicate
  the two lines with a comment pointing at the original).

It is **not** run against the broker in this spec (spec 17 does). Here: it imports cleanly, `--help`
or a dry import works, and `.dockerignore` still excludes `scripts/`.

### 5. Unit tests (no database, no broker)

Fake message with `body`, `redelivered`, `ack`, `nack` recording calls — extend the existing one in
`test_rabbitmq_handler.py`.

- Each row of the classification table → the expected outcome **and** the exact ack/nack call
  (`ack` never called on any failure; `requeue` value asserted).
- **Task 1:** a valid message whose use case raises `RuntimeError` on first delivery → no ack,
  `nack(requeue=True)`, `REQUEUED_UNEXPECTED`; the same with `redelivered=True` → `nack(requeue=False)`,
  `DROPPED_UNEXPECTED`.
- **Task 4:** a session factory whose session raises `OperationalError` → no ack,
  `nack(requeue=True)`, `REQUEUED_TEMPORARY`, and the fake repository received **nothing**.
- **Task 3:** malformed JSON, a schema-invalid body, and an `INVALID_IPV4` value → `REJECTED`,
  `nack(requeue=False)`, no repository call, no `record_if_new` call.
- `is_temporary_database_error`: one test per class in the table, both directions.
- Every log line in a handler run carries `operation_id` **and** `redelivered` (capture structlog).
- Consumer (fake queue/channel, fake probe): `REQUEUED_TEMPORARY` → consumer tag cancelled, probe
  called until it returns `True`, then `consume` called again; **two** concurrent temporary failures
  → **one** pause (probe loop entered once); `stop()` during a pause returns promptly (bounded by a
  timeout in the test) and does not re-consume; a probe that raises is treated as `False`. Use a tiny
  interval injected for the test, not 5 s.

## Constraints

- `aio_pika` only in `src/adapters/inbound/rabbitmq/` and `scripts/`.
- No production fault-injection flag, env var, or setting of any kind (ruling 14).
- Do not modify spec 13's transaction boundary or `ApplyCreateRulesCommandUseCase`.

## Acceptance criteria — commands

> Reproduce this checklist **filled in** in your `docs/AI convestion.txt` entry with the actual
> output under each item. Leave the boxes unticked.

- [ ] **1.** `python -m pytest tests/unit -q` passes with the database **down**; full suite passes with
      it **up**. Paste counts and the delta from spec 13's measured end.
- [ ] **2.** `grep -rn "requeue=" python-rule-service/src/` — paste it; every `requeue=True` maps to
      `REQUEUED_TEMPORARY` / `REQUEUED_UNEXPECTED`, every `requeue=False` to `REJECTED` /
      `DROPPED_UNEXPECTED`. No unconditional `requeue=True` anywhere.
- [ ] **3.** Classification table: paste the test names and results, one per row.
- [ ] **4.** Task 1 unit tests (first delivery requeued, redelivered dropped). Paste.
- [ ] **5.** Task 4 unit test (`OperationalError` → no ack, requeue, nothing persisted). Paste.
- [ ] **6.** Task 3 unit tests (three malformed shapes → rejected, no persistence). Paste.
- [ ] **7.** Consumer pause tests: cancel → probe → re-consume; single-flight; prompt stop; raising
      probe. Paste.
- [ ] **8.** **No backoff crept in:** `grep -rniE "backoff|x-delay|dead.?letter|dlq|retry_count|attempt" python-rule-service/src/adapters/inbound/`
      — paste it; any hit is either absent or explained (e.g. the word "backoff" only in the comment
      explaining why there is none). `grep -n "_DATABASE_PROBE_INTERVAL_SECONDS" -r python-rule-service/src/`
      shows it defined once and never reassigned or multiplied.
- [ ] **9.** A captured handler run shows `operation_id` **and** `redelivered` on every line. Paste
      two lines (one first-delivery, one redelivered).
- [ ] **10.** **Mutation:** (a) classify `OperationalError` as permanent → the Task 4 test goes
      **red**; (b) make the unexpected branch always `requeue=True` → the `DROPPED_UNEXPECTED` test
      goes **red**; (c) remove the single-flight guard → the single-flight test goes **red**. Paste,
      revert, paste green.
- [ ] **11.** `PYTHONPATH=src python -c "import importlib.util,sys; sys.path.insert(0,'scripts'); spec=importlib.util.spec_from_file_location('d','scripts/demo_crash_before_ack.py'); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m); print('imports ok')"`
      (or an equivalent that loads the module **without** running `main`) prints `imports ok`, and
      `grep -c "CLOUDAMQP_URL_REDACTED" scripts/demo_crash_before_ack.py` ≥ 1 while
      `grep -n "get_secret_value" scripts/demo_crash_before_ack.py` shows the secret used **only** for
      the connect call.
- [ ] **12.** `grep -rln "aio_pika" python-rule-service/src python-rule-service/scripts | grep -v __pycache__`
      lists only files under `src/adapters/inbound/rabbitmq/` and `scripts/`.
- [ ] **13.** `grep -rniE "fault|inject|simulate" python-rule-service/src/` returns no production
      switch (comments are fine; paste and explain any hit).
- [ ] **14.** The handler's docstring no longer says `requeue=False` is provisional / "Phase 8's
      subject"; grep the repo docs for `requeue=False` and "provisional" and update each stale
      description (README, AGENT.md, TESTING.md, `docs/plans/pdf-compliance-plan.md` if it describes
      current behaviour). Update test counts everywhere (grep for the old number).
- [ ] **15.** `docs/AI convestion.txt` explains the classification table, why pause rather than plain
      requeue, why a fixed-interval probe is not backoff infrastructure, the requeue-once rule and its
      trade-off, and the ambiguous-commit case (temporary error after a commit that did land →
      redelivery → `DUPLICATE` → ack).
- [ ] **16.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item.

- [ ] **G.** `ralph/PROMPT.md`'s **mandatory gate checklist G1–G10** is reproduced in the
      `docs/AI convestion.txt` entry with evidence on every line — including **G6, the full Security
      Audit** (`npm audit`, `npm audit --omit=dev`, `pip-audit` + all 12 `FIREWALL_RULES.md`
      categories). Applies to every pass, re-runs included; never deferred to a later spec.

## If blocked

Nothing here needs the broker. If aio-pika's API makes cancel/re-consume awkward on a robust channel,
keep the behaviour and record the API surprise under "Notes". If a design choice here seems to
contradict the brief, write it under "Questions" and continue.
