# Spec 13 — Task 2b: one transaction, insert-first idempotency

**Completion promise:** emit literally `<promise>IDEMPOTENCY-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 30

**Depends on spec 12** (the `processed_operations` table and `ProcessedOperationRow` must exist, and
the dev database must be at head).

## Why this exists

Brief, Task 2: *"Persist processed operation IDs so that the same `operation_id` cannot produce a
second database effect. Use a database uniqueness constraint and keep the duplicate check and the
rule mutation inside one transaction."*

- *First delivery of operation_id applies the rule and records the operation.*
- *A redelivery of the same operation_id does not insert the rule again.*
- *A successfully recognized duplicate is acknowledged because its intended effect is already present.*

**Today this is impossible:** `PostgresRuleRepository.save_many` calls `session.commit()` itself
(`postgres_rule_repository.py:41-46`), so nothing can share its transaction. Plan rulings 6, 7 and 8
fix the design; this spec implements them. **Failure classification and pausing are spec 14** — leave
the handler's existing `except` branches behaving as they do now, apart from what this spec names.

## What to build

### 1. Domain and application

- `domain/enums.py`: `class CommandType(str, Enum): CREATE_RULES = "create_rules"` (match the style of
  the existing enums in that file).
- `application/ports/processed_operation_repository_port.py`: a `Protocol`
  `ProcessedOperationRepositoryPort` with
  `record_if_new(self, operation_id: UUID, command_type: CommandType) -> bool` — `True` if this call
  recorded it, `False` if it was already recorded. Docstring: must run inside the caller's
  transaction; never commits.
- `application/use_cases/apply_create_rules_command_use_case.py`:
  - `@dataclass(frozen=True) class CommandResult: status: Literal["applied", "duplicate"];
    rules_saved: int`
  - `class ApplyCreateRulesCommandUseCase` taking `ProcessedOperationRepositoryPort` and
    `AddIpRulesUseCase`. `execute(operation_id: UUID, values: list[IPv4Address], mode: RuleMode,
    user_id: int) -> CommandResult`: `record_if_new` **first**; `False` →
    `CommandResult("duplicate", 0)` **without calling** the rule use case; `True` → delegate and
    return `CommandResult("applied", len(saved))`.
  - Docstring: why insert-first (ruling 6 — the concurrent-delivery reasoning, in two sentences), and
    that the transaction belongs to the caller.
- **`add_ip_rules_use_case.py` is not modified.** Its `find_duplicate` pre-check stays.

### 2. Adapters — repositories stop owning the transaction (ruling 7)

- **New** `adapters/outbound/persistence/postgres_processed_operation_repository.py`:
  `record_if_new` executes `insert(ProcessedOperationRow).values(...).on_conflict_do_nothing(
  index_elements=["operation_id"]).returning(ProcessedOperationRow.operation_id)` (from
  `sqlalchemy.dialects.postgresql`) and returns whether a row came back. No commit, no rollback.
- **`PostgresRuleRepository.save_many`** changes in exactly three ways:
  1. no `commit()` and no `rollback()` — the caller's transaction owns both;
  2. the insert becomes `insert(RuleRow).values([...]).on_conflict_do_nothing(index_elements=["user_id",
     "type", "value"]).returning(RuleRow)` — only actually-inserted rows come back, a conflicting
     value is skipped (ruling 7's batch-loss reasoning);
  3. `IntegrityError` is still translated by `_translate_error` and raised (FK →
     `USER_NOT_FOUND`); it no longer rolls back itself.
  Keep `find_duplicate` and `_to_domain` as they are. Keep the empty-list short-circuit.
- **Note the `ON CONFLICT` target is a unique *index*, not a named constraint** (spec 12, criterion 6
  of `0001_baseline`). `index_elements` is the form that works with an index; `constraint=` would not.

### 3. The transaction boundary — in `handler.py`

`persist_command` becomes the one place a transaction opens:

```python
with session_factory() as session, session.begin():
    use_case = use_case_factory(session)
    return use_case.execute(command.operation_id, values, payload.mode, payload.user_id)
```

- `parse_ip_values` stays **before** the `with` — a malformed address must not even open a
  transaction.
- `UseCaseFactory` now builds `ApplyCreateRulesCommandUseCase`; `persist_command` returns
  `CommandResult`.
- In `handle_message`, after the `to_thread` call returns: log `message.persisted` with
  `status=result.status` and `rules_saved=result.rules_saved`, then `await message.ack()` — for
  **both** `applied` and `duplicate`. The `ack()` stays the first statement after the persistence
  call and outside every `try` that could swallow it; Task 6 points at this line.
- Comment above the `with`: *this* is the transaction; the ack below happens only after it commits.

### 4. Composition root

`main/app.py`: `App.apply_create_rules_command_use_case(session)` builds both repositories on the
**same** session and wires the use case; `__main__.py` passes it to the consumer. Keep
`add_ip_rules_use_case` if anything else still uses it (grep), otherwise remove it.

### 5. Callers that relied on the repository committing

Grep for every caller of `save_many` / `AddIpRulesUseCase` / `add_ip_rules_use_case` outside the
handler — at least `scripts/verify_task4.py` and the integration tests. Each must now own a
transaction (`with session.begin():` or `session.commit()` in its setup). **Assertions do not
change.**

- `tests/integration/test_postgres_rule_repository.py`: wrap the inserting setup in a transaction;
  assertions unchanged — **except** the one permitted replacement below.
- **Permitted replacement (PROMPT.md):** `test_unique_violation_surfaces_as_duplicate_rule_error`
  becomes a test of the new contract — saving an existing `(user_id, type, value)` returns `[]` for
  that value, raises nothing, and the table still holds exactly one such row. Same file, fresh
  fixture values, `try/finally` cleanup by id.

### 6. Unit tests (no database)

- A `FakeProcessedOperationRepository` in `tests/fixtures/` recording every `record_if_new` call,
  returning `False` for an id it has seen.
- Use case: first call → `applied`, rule use case called once; second call with the same id →
  `duplicate`, rule use case **not** called again (assert on `FakeRuleRepository.received_batches`).
- Use case: `record_if_new` is called **before** any rule-repository call (record call order).
- Handler: a `duplicate` result is **acked** exactly once and never nacked.

### 7. Integration tests (real dev DB)

Fixture IPs **`203.0.113.41`–`.44`**, a fresh `uuid4()` per test, cleanup in `try/finally` of both the
`rules` rows (by id) and the `processed_operations` row (by `operation_id`). Assert absence first
(Project 7 pattern) so cleanup can never delete data it did not create.

- The same message handled twice through `handle_message` with the **real** session factory →
  exactly **one** `rules` row, exactly **one** `processed_operations` row, both calls acked, second
  outcome logged as `duplicate`.
- **Atomicity:** a message whose `user_id` does not exist (`NONEXISTENT_USER_ID`) → the FK fails →
  **no** `processed_operations` row was left behind (the insert-first row rolled back with it).
- **Batch race repaired:** a rule for `203.0.113.43` already exists (inserted by the test), then a
  message carrying `["203.0.113.43", "203.0.113.44"]` → `.44` is inserted, `.43` still one row,
  message acked.

## Constraints

- No commit or rollback anywhere in `adapters/outbound/persistence/` (`grep` proves it).
- `domain/` and `application/` import nothing from `sqlalchemy`, `psycopg`, `pydantic`, `aio_pika`.
- No second idempotency key; `operation_id` only.
- Do not change the failure classification (spec 14) beyond what is written here.

## Acceptance criteria — commands

> Reproduce this checklist **filled in** in your `docs/AI convestion.txt` entry with the actual
> output under each item. Leave the boxes unticked.

- [ ] **1.** `python -m pytest tests/unit -q` passes with the database **down**; `python -m pytest -q`
      passes with it **up**. Paste both counts and the arithmetic: before (from spec 12's measured
      end), −1 replaced, +N new, = after.
- [ ] **2.** `grep -rn "commit()\|rollback()" python-rule-service/src/adapters/outbound/` returns **no
      match**. `grep -n "session.begin()" python-rule-service/src/adapters/inbound/rabbitmq/handler.py`
      returns exactly **one** match.
- [ ] **3.** `grep -n "on_conflict_do_nothing" -r python-rule-service/src/adapters/outbound/persistence/`
      shows it in **both** repositories, with `index_elements`.
- [ ] **4.** `grep -rE "sqlalchemy|psycopg|pydantic|aio_pika" python-rule-service/src/domain python-rule-service/src/application`
      returns no match.
- [ ] **5.** `git diff <spec-12-end>..HEAD -- python-rule-service/src/application/use_cases/add_ip_rules_use_case.py`
      is **empty**.
- [ ] **6.** Unit: same `operation_id` twice → `applied` then `duplicate`, rule use case called once.
      Paste test names and results.
- [ ] **7.** Unit: `record_if_new` precedes every rule-repository call. Paste the order assertion.
- [ ] **8.** Integration: same message twice → one `rules` row, one `processed_operations` row, two
      acks. Paste the test, and **also** run the two SQL counts by hand (before/after) and paste them.
- [ ] **9.** Integration: FK failure leaves **no** `processed_operations` row. Paste the assertion.
- [ ] **10.** Integration: the batch-race test — pre-existing `.43`, message `[.43, .44]` → `.44`
      inserted, still one `.43`, acked.
- [ ] **11.** **Mutation, prove the guard is load-bearing:** (a) make `record_if_new` always return
      `True` → the duplicate tests go **red**; (b) move `record_if_new` *after* the rule insert →
      the order test goes **red**; (c) remove `session.begin()` (go back to no transaction) → the
      FK-atomicity test goes **red**. Paste each failure, `git checkout` each file, paste green.
- [ ] **12.** The permitted replacement: `git diff` on `test_postgres_rule_repository.py` shows the
      old DUPLICATE_RULE test replaced by the new-contract test and **every other test's assertions
      unchanged** (setup-only diffs). Paste the diff.
- [ ] **13.** `scripts/verify_task4.py` still runs successfully against the dev DB and cleans up.
      Paste its output.
- [ ] **14.** Grep docs for anything describing `save_many` as committing or raising
      `DUPLICATE_RULE` on a duplicate (`grep -rn "DUPLICATE_RULE\|save_many" --include=*.md .`) and fix
      or justify each hit. Update test counts everywhere they appear (README, AGENT.md,
      `docs/TESTING.md`, both `scripts/test-all.*`) — grep for the old number.
- [ ] **15.** `docs/AI convestion.txt` explains insert-first vs select-first (with the concurrent
      interleaving), why the transaction moved to the handler, why rules use `ON CONFLICT DO
      NOTHING`, and that the duplicate is acked.
- [ ] **16.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item.

- [ ] **G.** `ralph/PROMPT.md`'s **mandatory gate checklist G1–G10** is reproduced in the
      `docs/AI convestion.txt` entry with evidence on every line — including **G6, the full Security
      Audit** (`npm audit`, `npm audit --omit=dev`, `pip-audit` + all 12 `FIREWALL_RULES.md`
      categories). Applies to every pass, re-runs included; never deferred to a later spec.

## If blocked

No broker needed. Database down → start it. If an existing integration test cannot be repaired by
setup alone, write what you found under "Notes" and keep solving it in setup — never in assertions.
