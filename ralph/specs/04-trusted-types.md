# Spec 04 — trusted types (compliance items 6b, 6c)

**Completion promise:** emit literally `<promise>TYPES-COMPLETE</promise>` — the tags are required,
a bare phrase does not terminate the loop. · **Max iterations:** 25

**Depends on spec 02.** This is a refactor, and it runs last on purpose — brief page 5, convention
5: *"Refactor only after the behavior is protected."* The Task 5 suite is that protection. Do not
start until item 02 is checked off.

## Why this exists

Project 6 page 4 prints a table of **Expected** vs **Too Loose** types. The current use case
signature is the Too Loose column, close to verbatim:

| Expected (brief) | Too Loose (brief) | This repo |
|---|---|---|
| `values: NonEmptyList<RuleValue>` | `values: RuleValue[]` | `values: list[str]` |
| `mode: RuleMode` | `mode: string` | ✅ already `RuleMode` |

## Problem 1 — `add_ip_rules_use_case.py:11` — two distinct defects

```python
def execute(self, values: list[str], mode: RuleMode, user_id: int) -> list[FirewallRule]:
```

**a. No non-empty guarantee.** `execute([], ...)` returns `[]` silently — an empty command enters
the domain and does nothing. The brief: *"Arrays that must contain values should be represented as
`NonEmptyList`."* `FIREWALL_RULES.md` prescribes the Python form: a pydantic
`conlist(min_length=1)` or an explicit non-empty check at the boundary.

**b. Validate-then-discard.** Line 16 is `IPv4Address(value)` — it constructs a validated value
object purely for its exception side effect, **throws the object away**, and passes the raw `str`
onward. The brief: *"After validation, convert raw input into trusted domain objects. Internal
business logic should not repeatedly revalidate the same data."*

The question this raises, and which you must answer in the code: **where does validation belong?**
The brief keeps HTTP request-format validation in Node until Phase 7, so Python's boundary is the
service entry, not an HTTP handler. The use case should receive values that are already trusted
domain objects, with the conversion happening at the boundary in `main/` — the same place spec 01
put configuration loading and wiring.

## Problem 2 — `entities.py:9,13` — sentinel and loose union

```python
id: int          # receives id=0 from the use case
value: str | int # a port and an IP are indistinguishable by type
```

`add_ip_rules_use_case.py:27` passes `id=0` with the comment *"Postgres auto-generates this"*.
`FIREWALL_RULES.md` forbids exactly this: *"a value that may legitimately be absent uses
`Optional[T]`/`T | None` rather than a sentinel like `-1` or `""`."* The brief agrees: *"Use
`Option<T>` when a value may legitimately be absent."*

`id=0` is a lie about the data. A rule that has not been persisted **has no id**, and that is a
different state from having id 0.

Resolve it deliberately. `Optional[int]` with `None` before persistence is the minimum. Consider
whether an unpersisted rule and a persisted one should be the same type at all — but if you split
them, the whole call chain including `_to_domain` and `save_many` must stay coherent, and the
existing tests must be updated rather than weakened. **Prefer the smaller change if the larger one
starts cascading**; note the reasoning either way in `docs/AI convestion.txt`.

## Constraints

- **`domain/` stays pure.** If you reach for pydantic to express the non-empty rule, it belongs at
  the boundary in `main/`, not inside `domain/`. Pydantic is not SQLAlchemy, but the domain having
  no framework dependency is the rule the brief states.
- **Preserve existing behavior**: in-batch duplicate skipping, storage duplicate skipping, and
  `ApplicationError(code="INVALID_IPV4")` on a bad address. Error **codes** must not change —
  the brief says codes are what callers and tests depend on.
- **Update tests to the new shape; never delete one to avoid updating it.** If a test no longer
  compiles against the new signature, it needs rewriting, not removing. Test count should go up,
  not down: add coverage for the empty-list rejection and for the id being absent before persistence.
- `scripts/verify_task4.py` from spec 01 calls this use case. Keep it working.

## Acceptance criteria — commands

Run from `python-rule-service/`.

> **How to report these.** Reproduce this checklist **filled in** inside your
> `docs/AI convestion.txt` entry, with the **actual command output pasted** under each item. A tick
> on its own is a claim, not evidence. Never tick an item you did not run *this pass*.
>
> Leave the boxes below unticked; this file is the contract and stays clean for re-runs.

- [ ] **1.** `grep -n "list\[str\]" src/application/use_cases/add_ip_rules_use_case.py` returns **no
      match** for the `execute` signature — it takes trusted domain objects.
- [ ] **2.** `grep -rn "id=0" src/ tests/ scripts/` returns **no matches**. **The scope matters.**
      Spec 02 added a second copy of the sentinel in a test helper
      (`tests/integration/test_postgres_rule_repository.py`, `_new_rule`), so a grep limited to
      `src/` would report success while the sentinel survives. Worse, it survives *silently*: once
      `id` becomes `Optional[int]`, `id=0` still type-checks, because `0` is a valid `int`. Nothing
      fails — you would simply be left with a test helper asserting the design you just removed.
- [ ] **3.** Calling the use case with an empty collection **raises** rather than returning `[]`, and
      a test asserts it.
- [ ] **4.** With the db down, `python -m pytest tests/unit -v` exits 0. With it up,
      `python -m pytest -v` exits 0.
- [ ] **5.** The test count is **greater than or equal to** the count at the end of spec 02. Paste
      both numbers. A refactor that shrinks the suite has deleted coverage, whatever the reason
      given.
- [ ] **6.** **No test was weakened to fit the new signature.** `git diff` on `tests/` shows no
      deleted assertions, no new `skip`/`xfail`, and no test narrowed to a smaller input. Rewriting a
      test for a changed signature is expected; removing what it checked is not.
- [ ] **7.** `python scripts/verify_task4.py` still exits 0 and still cleans up — spec 01's
      end-to-end proof must survive the refactor. Confirm `select count(*) from rules;` is unchanged
      after the run.
- [ ] **8.** `grep -rE "sqlalchemy|psycopg|pydantic" src/domain/` returns no matches. Note
      **`pydantic` is included** here: if the non-empty rule is expressed with `conlist`, that lives
      at the boundary in `main/`, never in the domain.
- [ ] **9.** **No regressions.** Every module under `src/` still imports cleanly.
- [ ] **10.** `docs/AI convestion.txt` explains what moved, why, and how the validation boundary was
      chosen — plus, if the entity split was taken in its smaller form, why.
- [ ] **11.** **The spec 03 trace is now stale.** Specifically, `docs/AI convestion.txt` Session 44
      quotes `FirewallRule(id=0, user_id=user_id, ...)` from `add_ip_rules_use_case.py:27` as
      current code, and this spec deletes that sentinel. Correct the quote, or append a superseding
      note — do not leave it standing.
- [ ] **12.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item. A requirement that lives only in the preamble
      is one that gets skipped — that is what happened on spec 03's first run.

## If blocked

If the entity split starts cascading beyond the use case, the repository and the tests, **take the
smaller change** — `Optional[int]` for the id, non-empty enforcement plus trusted `IPv4Address`
objects at the boundary — and record the larger refactor as a follow-up in `ralph/fix_plan.md` under
"Notes". That is a complete outcome, not a blocked one. Only use "Blocked" if criteria 1–12 cannot be
met at all.
