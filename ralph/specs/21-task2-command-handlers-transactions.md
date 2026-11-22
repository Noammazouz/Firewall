# Spec 21 — Task 2: dispatch, command handlers and database transactions

**Completion promise:** emit literally `<promise>HANDLERS-TRANSACTIONS-COMPLETE</promise>` — the tags
are required. · **Max iterations:** 30

**Depends on spec 20, Reviewed.** Uses spec 19's message models, `routing_key_for`,
`check_routing_key`, `contracts/commands/`, and spec 20's trusted commands, `to_trusted_command`,
value objects, `NonEmptyList`, `ErrorCode`. The behavioural contract is
`docs/project9-migration-analysis.md` — where this spec and that file disagree, **stop and write a
Question**; do not pick one silently.

## Why this exists

Brief, Task 2: *"Implement one application handler/use case per command family and keep database
details inside the repository adapter. Each command should have a clear transaction boundary.
• Apply all database changes for one command atomically where possible. • Record operation_id in the
same transaction that creates the business effect. • Do not acknowledge the RabbitMQ message until the
command outcome that should persist has committed. • A duplicate operation_id must remain a no-op."*

Brief, Task 1 (its runtime half): *"Expected semantic failures should be represented as structured
application/domain errors and logged with operation_id. They should not crash the entire consumer
process."* Brief, "Command Routing": *"The Python consumer should dispatch a validated command to the
corresponding application use case rather than putting all rule behavior into the RabbitMQ adapter."*

After this spec the Python service accepts and applies all three command families. Node still writes
directly until spec 22 — that is expected, and nothing publishes delete/status commands yet except
tests and `scripts/publish_raw.py`.

Plan rulings this spec executes: **2, 5, 7, 9, 18, 20**.

## The flow after this spec — one path for every family

```
handle_message(message)
  operation_id ← extract_operation_id(body)               (unchanged, log-safe)
  msg   ← parse_rule_command_message(body)                 ValidationError → REJECTED  INVALID_MESSAGE (field paths only, as P8)
  check_routing_key(msg, message.routing_key, ...)         False           → REJECTED  INVALID_MESSAGE (fixed text)
  cmd   ← to_trusted_command(msg)                          Err             → REJECTED  <value-object code>
  to_thread(persist_command):
     with session_factory() as session, session.begin():   ← THE transaction
         result ← dispatch(cmd, session)                   one use case per family
         Err  → raise its ApplicationError  (inside the block → rollback, ledger row included)
  ack                                                       ← only after the block returned = committed
```

The P8 classification table (`outcomes.py`) is **unchanged**: `ApplicationError` → `REJECTED`
(`nack(requeue=False)`); temporary DB error → `REQUEUED_TEMPORARY` + pause; other DB error →
`REJECTED`; unexpected → requeue once, then `DROPPED_UNEXPECTED`; Ok → `APPLIED` / `DUPLICATE` → ack.

## What to build

### 1. Repository ports and adapter — database details stay in the adapter

`application/ports/rule_repository_port.py` gains (user-scoped, **never commit, never roll back**):

- `delete_owned(ids: NonEmptyList[RuleId], user_id: int) -> list[int]` — deletes rules whose id is in
  `ids` **and** `user_id` matches; returns the ids actually deleted.
- `set_status_owned(ids: NonEmptyList[RuleId], active: bool, user_id: int) -> list[int]` — updates
  `active` on rules whose id is in `ids` **and** `user_id` matches; returns the ids matched (a rule
  already in the requested state still counts as matched — same as Node's `updateManyStatuses`
  `RETURNING`; confirm against the migration analysis).

`PostgresRuleRepository` implements both as **one statement each**
(`DELETE … WHERE id = ANY(:ids) AND user_id = :user_id RETURNING id`,
`UPDATE … SET active = :active WHERE … RETURNING id`), built with SQLAlchemy Core — no string SQL, no
f-strings. `find_duplicate` and `save_many` keep their contracts; `save_many` already stores ports as
`str(value)`. `tests/fixtures/fake_rule_repository.py` implements the two new methods.

**Duplicate ids in one command** (`[5, 5]`): de-duplicated (order kept) **before** the statement and
before computing "not found"; the migration analysis row for `[5, 5]` is the authority — follow it.

**`find_duplicate` returns `Option[FirewallRule]`** (user decision 2026-11-22). The brief: *"use its
Rust-style Option / Result types for expected absence"* — "no existing rule with this value" is exactly
that. Change the port, `PostgresRuleRepository`, `tests/fixtures/fake_rule_repository.py` (setup) and
the callers (`AddRulesUseCase`; `AddIpRulesUseCase` delegates). Use only the `Option` API names spec 20
verified in the installed source (its log cites `file:line`). This is the **one** place `Option`
replaces `T | None` in this phase — do not convert other signatures; the brief: *"not to wrap every
value"*.

Named assertion rewrite (PROMPT.md), same claims, nothing else in those tests changes:
`tests/integration/test_postgres_rule_repository.py:78-83` and `:165-167` — `found is not None` →
the Option's is-some check; `found.id` / `found.value` → the same checks on the unwrapped value;
`missing is None` → the Option's is-none check. Paste the before/after hunk.

### 2. Use cases — one per family (ruling 9)

All three: `execute(command: <TheirCommand>) -> Result[<TheirResult>, ApplicationError]`; first line
`processed_operations.record_if_new(command.operation_id, command.command_type)`; `False` →
`Ok(<result with status="duplicate">)` without touching `rules`. Docstrings say the transaction belongs
to the caller.

| Use case | File | After the ledger insert |
|---|---|---|
| `ApplyCreateRulesCommandUseCase` (existing, re-signatured) | `apply_create_rules_command_use_case.py` | a new `AddRulesUseCase` (`add_rules_use_case.py`) applies `NonEmptyList[IPv4Address] \| [Domain] \| [Port]`: in-batch dedupe, `find_duplicate` skip, `save_many` — the logic `AddIpRulesUseCase` has today, generalised. `AddIpRulesUseCase` **stays** and delegates to it (its tests and `scripts/verify_task4.py` keep working). Result: `CreateRulesResult(status, rules_saved)` — the existing `CommandResult`, renamed only if every use is updated |
| `ApplyDeleteRulesCommandUseCase` | new `apply_delete_rules_command_use_case.py` | `delete_owned`; empty → `Err(RULES_NOT_FOUND)`; else `Ok(RuleIdsResult(status="applied", rules_affected, not_found_ids))` |
| `ApplySetRuleStatusCommandUseCase` | new `apply_set_rule_status_command_use_case.py` | `set_status_owned`; empty → `Err(RULES_NOT_FOUND)`; else `Ok(RuleIdsResult(...))` |

`RuleIdsResult`: frozen; `status: Literal["applied", "duplicate"]`, `rules_affected: int`,
`not_found_ids: tuple[int, ...]` (ids requested but not owned/existing — **missing and foreign are
indistinguishable**, ruling 2). The `RULES_NOT_FOUND` message is fixed text; the ids go in the log
line, not the error.

Imports: `application/` only `domain/` and its ports — no SQLAlchemy, no Pydantic, no aio-pika.

### 3. Dispatch — `adapters/inbound/rabbitmq/dispatch.py`

- `CommandUseCases` — a frozen dataclass of three factories `Callable[[Session], <UseCase>]`, built in
  `main/app.py` (all repositories share the one session).
- `dispatch(command: RuleCommand, session: Session, use_cases: CommandUseCases) -> Result[...]` — an
  exhaustive `match` with `assert_never`; **no rule behaviour here**, only "which use case".
- `main/app.py`: replace `apply_create_rules_command_use_case` with a `command_use_cases()` builder;
  keep `add_ip_rules_use_case` for the script. `main/__main__.py` wires it into the consumer.

### 4. Handler — `handler.py`

- `IncomingMessage` protocol gains `routing_key` — **verify the exact attribute name and type in the
  installed `aio_pika/abc.py`** and cite `file:line`.
- `handle_message(message, session_factory, use_cases, expected_routing_key: Callable[[CommandType],
  str])` follows the flow above. Routing-key mismatch → `ApplicationError(INVALID_MESSAGE, "Routing key
  does not match command_type.")` — the received key is never logged or echoed.
- `persist_command(command, session_factory, use_cases)`: inside `with session_factory() as session,
  session.begin():` call `dispatch`; on `Err`, **raise the `ApplicationError` inside the block** so the
  context manager rolls back — no manual `rollback()`. Returns the Ok value. The comment that marks
  "THIS is the transaction" stays, updated.
- Logs, every line with `operation_id` and `redelivered` (P8 ruling 12) **plus `command_type`** (from
  the validated message — an enum value, never raw input):
  - `message.persisted`: `outcome`, `status`, and per family `rules_saved` + `values_received`, or
    `rules_affected` + `not_found_count` + `not_found_ids` (ints only; at most the first 50, then
    `not_found_truncated=True`).
  - `message.rejected`: `code`; `detail` only for `INVALID_MESSAGE` from Pydantic (field paths), as P8.
- `main.boundary.parse_ip_values` is no longer used by the handler; it stays for
  `scripts/verify_task4.py`. Note it in "Notes for the next iteration".
- `RabbitMqConsumer` takes `use_cases` and `expected_routing_key` instead of `use_case_factory`;
  nothing else in the consumer changes (pause/probe/resume untouched).

### 5. Tests

- Unit (fakes): each use case — applied, duplicate (ledger False → rules repo **not called**),
  `RULES_NOT_FOUND`, partial (`not_found_ids`), `[5, 5]`; dispatch — each command reaches its use case
  and only it; handler — each family end to end with fakes, routing-key mismatch, `Err` path raises
  inside the transaction (fake session records rollback, no ack, `nack(requeue=False)`).
- **Replace spec 19's interim test** ("valid `delete_rules` → REJECTED"): its expectation becomes
  APPLIED. This is a named replacement (PROMPT.md) — report it.
- **Remove spec 19's interim guard** in `handler.parse_command` (non-IP create → `INVALID_MESSAGE`);
  dispatch replaces it.
- **Outcome table** (`test_handler_outcome_table.py`, spec 19 §6): rows change to the new behaviour as
  a named replacement. Paste a before/after line for **every** changed row and a count of unchanged
  rows; a row that changes without being in that list is a G5 failure. Every `valid/` create row asserts
  the stored rule type equals the payload `type` — in particular `create_domain_ipv4_looking.json` is
  stored as **domain** (never ip) and `create_port.json` is `APPLIED` (never requeued).
- `test_command_contract.py`: every valid example now goes through `handle_message` with fakes to
  `APPLIED`; every invalid one to `REJECTED` with its `expected_code`.
- Integration (real Postgres; IPs `203.0.113.61`–`.89`, domains `p9-*.example.test`, ports
  `59001`–`59099`; assert absence first; clean up only what you created):
  1. create domain → one row, stored **lower-cased**; create port → one row, `value` = decimal text;
     the same values again under a **new** operation_id → no second row (brief: duplicates not stored twice).
  2. delete owned → row gone **and** ledger row present, committed together (read from a second session).
  3. status → `active` flipped; ledger row present.
  4. **Ownership:** a second user created by the test with raw SQL (every NOT NULL column of
     `users` per alembic `0001`, id `999_999_101`, absence asserted first, removed in teardown with its
     rules) owns a rule; a delete and a status command from user 1 naming that id → `RULES_NOT_FOUND`,
     the other user's row **unchanged**, **no ledger row**.
  5. mixed owned + missing → owned changed, `not_found_ids` logged, ack.
  6. duplicate operation_id for **delete** and for **status** → second delivery `DUPLICATE`, ack, no
     error even though the rows are already gone / already flipped.
  7. **Atomicity:** a delete whose `delete_owned` raises after `record_if_new` (a fake injected into
     the real session's unit of work, or a DB-level failure you can trigger safely) → **neither** the
     ledger row nor any deletion persists.
  8. A semantic failure followed by a valid message on the same consumer path: the second is applied
     (the consumer is not killed by the first).

## Permitted test changes in this spec (also in PROMPT.md)

- Tests of `ApplyCreateRulesCommandUseCase` and of `handle_message` / `persist_command` /
  `RabbitMqConsumer` may change their **call shape** — build a trusted command instead of passing
  loose values, pass `use_cases` + `expected_routing_key` instead of `use_case_factory`, `unwrap()` a
  `Result` — but **every asserted value stays identical**. List each changed test with a one-line
  before/after of its call; the reviewer diffs the assertions.
- Spec 19's interim `delete_rules → REJECTED` test flips to `APPLIED` (named above).
- The outcome table's rows (named above), each changed row listed before/after.
- Nothing else — and never a changed test **input**: an input that "has to" change is a Question. Arithmetic: tests before, −0, +N, = after (replacements are edits, not deletions).

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 20 Reviewed (paste the line).
2. ☐ Ports + `PostgresRuleRepository` methods exist; `grep -n "commit\|rollback" src/adapters/outbound/persistence/` → 0 (paste); no string SQL (`grep -n "text(\|execute(f" …` → 0).
3. ☐ Three use cases, each with ledger-first; unit tests for applied / duplicate / `RULES_NOT_FOUND` /
   partial / `[5, 5]`; a test proves the rules repo is **not called** on duplicate.
4. ☐ `application/` import grep: `domain.*`, ports, stdlib, `option` only (paste).
4b. ☐ `find_duplicate` returns `Option[FirewallRule]` in the port, adapter and fake; `grep -rn
    "find_duplicate" src/` shows every caller handling the Option (no `is None` on it); the named
    assertion rewrite hunk pasted; **mutation:** make the adapter return `NONE` (or its equivalent)
    always → the integration test and a use-case test go red; revert.
5. ☐ `dispatch.py` exhaustive: dummy fourth command → mypy error at `assert_never`, revert → `Success`.
6. ☐ `routing_key` attribute cited from `aio_pika/abc.py` (`file:line`); mismatch test; a test asserts
   the received key appears in **no** log line or error.
7. ☐ `Err` path: fake session shows rollback, no commit, no ack, `nack(requeue=False)`; `grep -n
   "rollback()" src/adapters/inbound/` → 0 (the context manager does it).
8. ☐ Every log line carries `operation_id`, `redelivered`, `command_type`; `not_found_ids` capped at 50
   (test with 120 missing ids).
9. ☐ Spec 19's interim test flipped; changed-call tests listed with before/after; assertion diff
   `git diff <start>..HEAD -- '*test*' | grep '^-.*assert'` pasted and explained line by line.
10. ☐ `test_command_contract.py` through `handle_message`: counts per category pasted, all green.
10b. ☐ Outcome table: every changed row before/after + unchanged count pasted; interim guard gone
    (`grep -c "payload.type" handler.py` → 0 for the guard text); **mutation:** make `AddRulesUseCase`
    store every value as `RuleType.IP` → the `create_domain*` / `create_port` rows red; revert.
11. ☐ Integration tests 1–8 green against the real database (paste names + result); run twice in a row
    green (proves cleanup).
12. ☐ **Mutations** (paste red/green, revert, `git diff --stat` clean): (a) drop `AND user_id` from
    `delete_owned` → ownership test red; (b) same for `set_status_owned`; (c) return `Ok` instead of
    `Err(RULES_NOT_FOUND)` → red; (d) move `record_if_new` after the mutation in the delete use case →
    a test red (if none, add one); (e) ack before `to_thread(persist_command)` returns → red;
    (f) swap the delete and status entries in `dispatch` → red; (g) skip `check_routing_key` → red.
13. ☐ Consumer unchanged except the constructor: `git diff` of `consumer.py` pasted; P8 pause/resume
    tests pass unchanged.
14. ☐ `scripts/verify_task4.py` and `scripts/publish_raw.py --help` still run (paste).
15. ☐ Docs: README's "Python service" section describes three families, dispatch, ownership and
    `RULES_NOT_FOUND`; `docs/TESTING.md` / `AGENT.md` counts measured and grepped; migration analysis
    rows touched by this spec marked "implemented in spec 21".
16. ☐ Full gates G3 green (incl. mypy), no new warnings; audits vs baseline; G1–G10 in the log.

## Out of scope

Any Node change (spec 22); live broker runs (spec 23); new error-reporting channels (no status API, no
DLQ — brief); async SQLAlchemy; caps on `ids`/`values` length (carried).

## If blocked

Spec 20 not Reviewed; the migration analysis contradicts this spec; the dev database cannot start →
"Blocked" / "Questions" as appropriate; stop without the promise only for Blocked.
