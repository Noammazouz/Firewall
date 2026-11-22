# Spec 20 — Task 1: strengthen the Python domain and application layer

**Completion promise:** emit literally `<promise>DOMAIN-TYPES-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 30

**Depends on spec 19, Reviewed.** Uses its message models, `CommandType`, `contracts/commands/`,
mypy gate and `docs/project9-migration-analysis.md`.

## Why this exists

Brief, Task 1: *"Create trusted command/domain models for the three command families. Validate raw
queue messages with Pydantic, then convert them to precise internal types before calling the
application use case. A create command must contain at least one value. A delete/status command must
contain at least one integer rule ID. Port values must remain within the supported range. IP and
domain values must follow the same business rules used by the existing application. Duplicate rules
must not be stored twice."*

Brief, "Precise Domain Types": *"Install the option package and use its Rust-style Option / Result
types … Implement NonEmptyList as a small domain type when needed. … The goal is not to wrap every
value in a custom type."*

This spec builds the trusted types and the pure conversion from spec 19's messages into them. **The
handler still does not use them** (plan ruling 20). Frozen means frozen: before changing any type or
function, grep its importers — if the handler, consumer or `main/` reaches it, list it in the log and
show the outcome table unchanged (PROMPT.md "Frozen code stays frozen") — spec 21 wires dispatch, use cases, transactions
and the logging of semantic failures. "Duplicate rules must not be stored twice" is already true for
IP (`ON CONFLICT DO NOTHING` + in-batch dedupe, P8); spec 21 proves it for domain and port.

Plan rulings this spec executes: **3, 4, 5, 10**.

## What to build

### 1. `option` — install and prove it on Python 3.14 (ruling 3)

- `option==2.1.0` in `python-rule-service/requirements.txt` (fully pinned — keep it so), installed
  into `venv`.
- **Prove, don't assume.** Last release 2022-04-18, classifiers stop at 3.10; we run 3.14.2.
  `tests/unit/test_option_dependency.py` exercises exactly the API this phase uses — `Ok`, `Err`,
  `is_ok`/`is_err` (or the package's equivalents), `unwrap`/`unwrap_err`, `map`, and
  `Option`/`Some`/`NONE` if used. **Read the installed source** under `venv/Lib/site-packages/option/`
  and cite the `file:line` of each name you rely on. Use nothing you have not found there.
- **Typed?** `ls venv/Lib/site-packages/option/py.typed`. If absent, mypy sees every `Result` as `Any`
  — **stop under "Questions"**; do not silence it, do not write stubs on your own (plan ruling 19).
- If it fails to install, import, or behave on 3.14 → **Blocked**. **Never swap to another library on
  your own** (ruling 3).

### 2. Rule amendment (ruling 4)

- One dated line in `.cursor/rules/FIREWALL_RULES.md` under "Don'ts", directly after the SQLAlchemy
  line: *"Exception (2026-11-22, Project 9 ruling 4): the `option` package (pure Option/Result types,
  no I/O) is the one third-party import allowed in Python `domain/`."*
- Grep `domain/` imports and paste: stdlib, `option`, `domain.*` only.

### 3. `domain/non_empty_list.py` — `NonEmptyList[T]`

- Frozen, generic; holds `head: T` and `tail: tuple[T, ...]` (a tuple — a `list` inside a frozen
  dataclass is still mutable).
- `NonEmptyList.from_sequence(items: Sequence[T], empty_error: ApplicationError) ->
  Result[NonEmptyList[T], ApplicationError]` — the only way to build one from external data. The caller
  chooses the code (`EMPTY_VALUES` vs `EMPTY_IDS`).
- `__iter__`, `__len__`, `to_list() -> list[T]`. No `__getitem__` — `head` always exists; that is the point.

### 4. `domain/errors.py` — `ErrorCode` StrEnum (no hardcoded strings)

- `class ErrorCode(StrEnum)` with **every** code the Python service raises today (grep `code=` under
  `src/`, paste the list) plus `INVALID_DOMAIN`, `INVALID_PORT`, `EMPTY_IDS`, `INVALID_RULE_ID`,
  `RULES_NOT_FOUND` (used from spec 21).
- Replace every string-literal code at a raise site under `src/` with the enum member.
  `ApplicationError.code` stays `str` (a StrEnum *is* a str), so assertions like
  `error.code == "INVALID_IPV4"` pass **unchanged**. Changing any test assertion is a G5 failure.

### 5. Value objects — one pattern (ruling 5)

Frozen dataclass; `__post_init__` keeps the invariant (raising — a guard against bugs); a classmethod
**`parse(raw) -> Result[Self, ApplicationError]`** is the expected-failure entry and never raises for
bad input. Each exposes `rule_type: ClassVar[RuleType]` where it is a rule value.

| Type | File | Rule — **ported from Node, not reinvented** |
|---|---|---|
| `IPv4Address` | existing `domain/value_objects/ip_address.py` | rule unchanged; **add** `parse(raw: str)` and `rule_type`; constructor and current callers untouched (spec 21 moves callers to `parse`) |
| `Domain` | new `domain/value_objects/domain.py` | port of `node-service/src/domain/value-objects/Domain.ts`: trim with **JS `trim()`'s whitespace set** (below); reject empty, `://`, `/`, `:`; regex `^(?!-)[a-zA-Z0-9-]{1,63}(?<!-)(\.[a-zA-Z0-9-]{1,63})+$` with `fullmatch` (Python's `$` accepts a trailing `\n`); stored lower-cased |
| `Port` | new `domain/value_objects/port.py` | port of `Port.ts`: `int`, **not `bool`** (`isinstance(True, int)` is True in Python), `1 ≤ p ≤ 65535`; `__str__` is the decimal text stored in `rules.value` |
| `RuleId` | new `domain/value_objects/rule_id.py` | `int`, not `bool`, `1 ≤ id ≤ 2_147_483_647` (ruling 6, Postgres `serial`); code `INVALID_RULE_ID` |

**The trim trap.** Python's `str.strip()` and JS's `trim()` strip different characters (JS strips
U+FEFF, U+2028/2029; Python strips U+001C–U+001F and U+0085, JS does not). Implement a private
`_js_trim` from the ECMAScript WhiteSpace + LineTerminator set (cite the spec section in a comment).

Error messages must not carry unbounded input into logs: name the rule; if the value is included, cap
it (e.g. 64 chars, `repr`-escaped) and say why. Spec 21's handler logs codes only, as P8 does.

### 6. Trusted commands — `domain/commands.py`

Frozen dataclasses, no Pydantic, no I/O:

- `CreateRulesCommand` — `operation_id: UUID`, `user_id: int`, `mode: RuleMode`, values. **A command
  whose rule type disagrees with its values must not type-check** (e.g. `values:
  NonEmptyList[IPv4Address] | NonEmptyList[Domain] | NonEmptyList[Port]` with the type derived from the
  value class, or three variants). A stored `rule_type` next to free-typed values is **not**
  acceptable. Explain the choice in the docstring.
- `DeleteRulesCommand` — `operation_id`, `user_id`, `ids: NonEmptyList[RuleId]`.
- `SetRuleStatusCommand` — `operation_id`, `user_id`, `ids: NonEmptyList[RuleId]`, `active: bool`.
- `RuleCommand` — the union. Each class has `command_type: ClassVar[CommandType]`.
- Duplicate IDs (`[5, 5]`) kept as sent; spec 21 and the migration analysis decide how they count.

### 7. Conversion — `adapters/inbound/rabbitmq/conversion.py`

`to_trusted_command(message: RuleCommandMessage) -> Result[RuleCommand, ApplicationError]`.

- Uses `parse` and `NonEmptyList.from_sequence` only — no raising constructors, **no `try/except`**.
- First invalid value short-circuits to its `Err` (as Node: the first failing value throws). Codes are
  `ErrorCode` members.
- Exhaustive `match` with `assert_never`, so an unhandled fourth message type is a mypy error.
- The `NonEmptyList` Err branch is defensive (spec 19's Pydantic `min_length=1` runs first) — comment it
  and test it directly.
- Pure: no logging, no DB, no aio-pika.
- Extend `tests/unit/test_command_contract.py`: every `rejected_by: "domain"` example now converts to
  `Err` with its `expected_code`; every valid example to `Ok` with the right command class.

## Part B — cross-language equivalence (ruling 10)

- `contracts/value-object-cases.json`: `{"ipv4": [...], "domain": [...], "port": [...]}`, each case
  `{"input": <json>, "valid": bool, "normalized": <value|null>, "note": "..."}`, **≥ 15 per type**,
  including: empty, whitespace-only, leading/trailing space, trailing `\n`, U+FEFF, U+00A0, U+2028,
  U+001C, uppercase domain, `http://a.com`, `a.com/x`, `a.com:80`, `-a.com`, `a-.com`, 63- and 64-char
  labels, `localhost`, unicode digits (`١٢٧.0.0.1`), leading-zero octet, `256.1.1.1`; ports `0`, `1`,
  `65535`, `65536`, `-1`, `8080.5`, `true`, `"80"`.
- `node-service/tests/unit/domain/valueObjectContract.test.ts` asserts Node's `IPv4Address` / `Domain`
  / `Port` (the constructor/`isValid` path the controllers use) match every case.
- `python-rule-service/tests/unit/test_value_object_contract.py` asserts the same for `parse()`.
- Disagreement → the case follows **Node** (the "existing application") and Python is fixed — unless
  Node is clearly wrong: then "Questions", Node's behaviour kept (ruling 10: equal, not "fixed").
- `scripts/test-all.sh` runs both suites green from the repo root.

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 19 Reviewed in `fix_plan.md` (paste the line).
2. ☐ `option==2.1.0` in `requirements.txt`; `pip show option` version; `py.typed` present (paste `ls`);
   `test_option_dependency.py` green; `file:line` for every API name used.
3. ☐ `FIREWALL_RULES.md` amendment line present; `domain/` import grep pasted.
4. ☐ `NonEmptyList`: empty → `Err` with the caller's code; one item; many items; `head` assignment →
   `FrozenInstanceError`; order preserved. **mypy:** using a `from_sequence` result as a
   `NonEmptyList` without unwrapping is an error (scratch file in `tests/typecheck/`, excluded from
   pytest; paste the error; delete the file).
5. ☐ `ErrorCode` lists every grepped code; `grep -rn 'code="' src/` → 0 (paste); no test file changed
   for it.
6. ☐ All four `parse` methods: Ok and Err tested; a test feeds every invalid contract case to `parse`
   and asserts `Err` (never raises).
7. ☐ `bool` rejected by `Port` and `RuleId`.
8. ☐ `_js_trim`: U+FEFF, U+2028, U+2029, U+00A0 stripped; U+001C, U+0085 **not** stripped.
9. ☐ **ReDoS:** domain regex timed on 10 hostile inputs up to 100 000 chars (`"a"*100000`,
   `"a-"*50000`, `"a."*50000 + "-"`, …) — max time pasted, each < 50 ms.
10. ☐ `domain/commands.py` frozen; a mismatched create (port + IPv4 values) fails mypy (scratch file,
    error pasted, file deleted).
11. ☐ `to_trusted_command`: every Ok and Err code tested; `grep -c "except" conversion.py` → 0;
    exhaustiveness — add a dummy fourth message to the union → mypy error at `assert_never`, revert →
    `Success` (paste both).
12. ☐ `test_command_contract.py` now asserts the domain codes; counts per category pasted.
13. ☐ Value-object contract: ≥ 15 cases per type; both suites green; **mutation:** flip one case's
    `valid` → **both** suites red; revert.
14. ☐ **Mutations per guard** (paste red/green, revert, `git diff --stat` clean): remove `bool` check in
    `Port`; widen `RuleId` max by 1; `_js_trim` → `str.strip`; `from_sequence` accepts empty; map
    `INVALID_PORT` to `INVALID_DOMAIN` in conversion.
15. ☐ Handler unchanged in behaviour, **proven by the outcome table**:
    `git diff <start>..HEAD -- python-rule-service/tests/unit/test_handler_outcome_table.py` → empty
    (paste) and the table green. This spec adds **no** file under `contracts/commands/` (its new
    contract is `contracts/value-object-cases.json`, outside that folder); if one turns out to be
    needed, that is a Question — not a new row. Spec 19's interim test
    and all existing tests pass unchanged. `git diff <start>..HEAD -- python-rule-service/src/adapters/inbound/rabbitmq/handler.py`
    → only `ErrorCode` substitutions (paste). (Added 2026-11-22 after the spec 19 review.)
16. ☐ No existing test's assertions changed (`git diff <start>..HEAD -- '*test*'`: new files only,
    plus imports if needed — explain each).
17. ☐ Counts measured before/after with arithmetic; `docs/TESTING.md`, `AGENT.md` updated and grepped;
    README dependencies section names `option` and why (brief requirement, pinned, 🟢 Low maintenance risk).
18. ☐ Full gates G3 green (incl. mypy), no new warnings; `pip-audit` clean with `option`; audits vs
    baseline; G1–G10 in the log.

## Out of scope

Dispatch, use cases, repositories, transactions, handler logging (spec 21); any Node `src/` change —
the only file under `node-service/` this spec adds is the value-object contract **test**; broker
bindings; `CHANGELOG.md`.

## If blocked

Spec 19 not Reviewed; `option` unusable on 3.14 (Blocked) or untyped (Questions, then stop) → stop
without the promise.
