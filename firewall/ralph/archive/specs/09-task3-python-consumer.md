# Spec 09 — Task 3: the Python RabbitMQ consumer

**Completion promise:** emit literally `<promise>CONSUMER-COMPLETE</promise>` — the tags are
required, a bare phrase does not terminate the loop. · **Max iterations:** 30

**Depends on spec 06** (settings) and **spec 07** (the contract Node actually publishes). Do not
start until both are checked off.

## Why this exists

Brief, Task 3: *"Install `aio-pika`… create an inbound RabbitMQ adapter. Connect using
`CLOUDAMQP_URL`, consume messages from your student queue, validate the message structure with
Pydantic and then call the existing application use case."*

And the sentence that shapes the whole design:

> *"Although Node.js validates normal HTTP traffic, RabbitMQ is still an external system boundary.
> The Python consumer must not deserialize arbitrary JSON and pass it directly into the domain."*

`AddIpRulesUseCase` and `PostgresRuleRepository` **already exist and already work** (Project 6, 49
tests). This spec builds the adapter that feeds them. **Do not modify the use case or the
repository.**

## What to build

### 1. `src/adapters/inbound/` — the service's first inbound adapter

The directory does not exist yet. `adapters/outbound/` is the naming precedent; follow it:
`src/adapters/inbound/__init__.py`, `src/adapters/inbound/rabbitmq/__init__.py`.

### 2. Message models — `src/adapters/inbound/rabbitmq/messages.py`

Pydantic, strict, and typed to make an invalid message unrepresentable:

- `command_type: Literal["create_rules"]` — not `str`.
- `payload.type: Literal["ip"]` — not `str`. Only IP exists this phase; an unknown type must be a
  validation failure, not a silent skip.
- `payload.mode: RuleMode` — the existing **domain** enum. An adapter may import from `domain/`; the
  reverse is what is forbidden.
- `payload.values: conlist(str, min_length=1)` — `FIREWALL_RULES.md` prescribes exactly this for a
  list that must not be empty.
- `payload.user_id: int` with a positive constraint.
- `operation_id: UUID`.
- **`model_config = ConfigDict(extra="forbid")`** — an unexpected field means the producer and
  consumer disagree about the contract, and finding that out loudly at the boundary is the entire
  point of validating here. Spec 08 criterion 9 asserts the producer sends nothing extra.

### 3. The handler — the seam that makes this testable

Keep the **message-handling logic** separate from the **aio-pika plumbing**. A function that takes
already-decoded bytes (or a validated model) plus a session factory and does the work, with the
`aio-pika` callback being a thin wrapper around it, is what lets spec 10 write an integration test
without a live broker.

The path a message takes:

```
raw bytes → Pydantic model (adapter)
          → parse_ip_values(...) from main/boundary.py  → list[IPv4Address]
          → AddIpRulesUseCase.execute(values, mode, user_id)
          → PostgresRuleRepository.save_many  → committed
          → ack
```

**Reuse `parse_ip_values` from `main/boundary.py`.** Project 6's own notes anticipated this exact
caller: it is the documented conversion point for raw external input into trusted domain objects. Do
not reimplement IPv4 conversion inside the adapter. Note that `parse_ip_values` raises
`ApplicationError(code="INVALID_IPV4")` for a bad address, and that the empty-batch check lives in
`AddIpRulesUseCase.execute` — so a caller that reaches the use case is protected on both.

### 4. Session lifetime

One session **per message**, not one per process — a message is the unit of work, exactly as
`main/app.py:16-19` already documents for scripts and requests. Use `App.add_ip_rules_use_case(session)`;
it exists for this.

### 5. Async/sync bridge (ruling 9)

`aio-pika` is async; the whole persistence layer is sync and tested. **Do not convert it to
`AsyncSession`** — that is a large untested change the brief never asks for.

Wrap the session-plus-use-case call in `await asyncio.to_thread(...)`. Blocking the event loop
directly means missed AMQP heartbeats, and the broker dropping the connection — a failure that looks
like a network fault and is not.

### 6. Acknowledgement (ruling 10)

- **No `no_ack=True`**, and **no `async with message.process()`** auto-ack wrapper — it acks on scope
  exit regardless of whether the row committed.
- Explicit `await message.ack()` **after** the `to_thread` call returns successfully.
- On `ApplicationError` or `SQLAlchemyError`: log a structured error carrying `operation_id`, then
  `await message.nack(requeue=False)`.
- **`requeue=False` is deliberate and provisional.** Requeueing a deterministically-failing message
  produces an infinite redelivery loop. The brief says redelivery is next phase's topic; record the
  decision in your log entry and add a Phase 8 follow-up note to `ralph/fix_plan.md`.
- Set a **`prefetch_count`** (10 is fine) on the channel, so one process is not handed the whole
  queue at once.

### 7. Logging — `operation_id` is not optional

Task 4 requires *"Find `operation_id` in the Python structured logs."* Every log line the consumer
emits about a message — received, persisted, failed — carries `operation_id` as a structlog field.
That is what makes one request followable across the queue boundary, and spec 10 grades it.

**Never log the broker URL.** Use `CLOUDAMQP_URL_REDACTED` from spec 06. `aio-pika` connection errors
can embed the URL — do not forward the raw exception text into a log.

### 8. `src/main/__main__.py` becomes async

It currently idles on a `threading.Event` with the comment *"Phase 7 replaces the idle with a
RabbitMQ consumer loop"*. This is that replacement. Keep `bootstrap()`, keep `wait_for_database()`
(proving Postgres is reachable before consuming is still right), replace the idle with the consumer.

> ⚠️ **The Windows trap.** `loop.add_signal_handler` raises `NotImplementedError` on Windows, which
> is the development host (Python 3.14.2, `venv/Scripts/`). The existing `signal.signal` handler at
> `__main__.py:71-83` works on both Windows and Linux. Keep that approach — bridge into asyncio with
> `loop.call_soon_threadsafe(event.set)` rather than calling `asyncio.Event.set()` directly from a
> signal handler. **Verify on Windows by actually pressing Ctrl+C**, not by reading the code.

On shutdown: cancel the consumer, close the aio-pika channel and connection, log `service.stopped`,
exit 0.

## Constraints

- `aio-pika` goes in `python-rule-service/requirements.txt` **pinned** (that file is fully pinned —
  keep it that way) and **only** there. Never in `node-service`.
- `grep -rn "aio_pika" src/` must match only under `src/adapters/inbound/rabbitmq/`.
- `domain/` and `application/` import nothing from `aio_pika`, `sqlalchemy`, `psycopg` or `pydantic`.
- Type hints on **every** signature, including async ones. No bare `except:`. No untyped `def`.
- **Do not modify** `add_ip_rules_use_case.py`, `postgres_rule_repository.py`, `entities.py` or
  `models.py`. If you believe one must change, that is a Question for `ralph/fix_plan.md`.
- Unit tests must pass with **no database and no broker**.

## Acceptance criteria — commands

Run from `python-rule-service/` with env sourced
(`set -a; source ../.env.dev; source .env.dev; set +a`).

> **How to report these.** Reproduce this checklist **filled in** inside your
> `docs/AI convestion.txt` entry, with the **actual command output pasted** under each item. A tick
> on its own is a claim, not evidence. Never tick an item you did not run *this pass*.
>
> Leave the boxes below unticked; this file is the contract and stays clean for re-runs.

- [ ] **1.** `python -m pytest tests/unit -v` exits 0 with **the database down and no broker
      reachable**. Paste the count; it must be ≥ 43 + the new tests.
- [ ] **2.** `grep -rn "aio_pika" src/` matches **only** under `src/adapters/inbound/rabbitmq/`.
- [ ] **3.** `grep -rE "aio_pika|sqlalchemy|psycopg|pydantic" src/domain/ src/application/` returns
      **no matches**.
- [ ] **4.** Pydantic rejects each of these, with a unit test per case, **without touching the
      database**: unknown `command_type`; unknown `payload.type`; `mode: "greylist"`; `values: []`;
      missing `user_id`; **an extra unexpected field**; malformed `operation_id`. Paste each test
      name and result.
- [ ] **5.** A malformed IPv4 inside an otherwise-valid message raises
      `ApplicationError(code="INVALID_IPV4")` and **nothing is written**. Test it with the existing
      `FakeRuleRepository` and assert `received_batches` is empty.
- [ ] **6.** The handler calls `AddIpRulesUseCase` with **trusted `IPv4Address` objects**, not raw
      strings — a test asserts the type of what the use case received. `grep -n "parse_ip_values"
      src/adapters/inbound/rabbitmq/` confirms `main/boundary.py` is reused rather than
      reimplemented.
- [ ] **7.** **Ack happens only after success.** A unit test with a fake message object and a
      repository that raises asserts `ack` was **not** called and `nack(requeue=False)` **was**.
      A second test asserts the success path calls `ack` exactly once. Paste both.
- [ ] **8.** `grep -rn "no_ack\|message.process()" src/` returns **no match** — neither auto-ack form
      is in use.
- [ ] **9.** `grep -n "to_thread" src/adapters/inbound/rabbitmq/` shows the sync persistence call is
      off the event loop, and `grep -rn "AsyncSession\|create_async_engine" src/` returns **no
      match** (ruling 9 was not quietly reversed).
- [ ] **10.** `grep -n "prefetch" src/adapters/inbound/rabbitmq/` shows a QoS prefetch is set.
- [ ] **11.** Every consumer log line carries `operation_id`. Prove it by running the handler against
      a valid message with a fake repository, capturing structlog output, and pasting a line that
      contains the id.
- [ ] **12.** **No credential in logs.** `grep -rn "CLOUDAMQP_URL" src/` shows every use is the
      redacted property or the connection call itself — never a log argument. Paste the grep.
- [ ] **13.** `git diff --stat` shows **no change** to `add_ip_rules_use_case.py`,
      `postgres_rule_repository.py`, `entities.py` or `models.py`.
- [ ] **14.** `requirements.txt` pins `aio-pika`, and `pip-audit -r requirements.txt` runs clean —
      paste the full output.
- [ ] **15.** **Ctrl+C on Windows produces a clean exit.** Start `python -m main` (broker credentials
      absent is fine — it will fail to connect; a clean, logged exit is still the required
      behavior), press Ctrl+C, and paste the log lines plus the exit code. `NotImplementedError` from
      `add_signal_handler` here means the trap above was walked into.
- [ ] **16.** `python -m pytest tests/unit -v` still passes after everything above, and **no existing
      test was deleted or weakened** — `git diff` on `tests/` shows no removed assertions, no new
      `skip`/`xfail`, no narrowed input.
- [ ] **17.** `docs/AI convestion.txt` explains the async/sync bridge decision, the ack-after-commit
      design, why `requeue=False` is provisional, and why the message model forbids extra fields.
- [ ] **18.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item.

## If blocked

**No criterion here requires a live broker.** Criterion 15 deliberately works whether or not the
connection succeeds. If you find yourself needing real credentials to satisfy a box, re-read the box
— you have drifted into spec 10.

If `aio-pika`'s API makes the handler seam awkward, keep the seam and adapt the wrapper: the seam is
what spec 10's integration test depends on, and losing it means that test needs a live broker, which
it must not. Record any API surprise in `ralph/fix_plan.md` under "Notes". Only use "Blocked" if
criteria 1–18 cannot be met at all.
