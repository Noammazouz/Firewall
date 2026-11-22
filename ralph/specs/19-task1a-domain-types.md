# Spec 19 — Task 1a: precise domain types in Python (+ the Task 3 migration analysis)

**Completion promise:** emit literally `<promise>DOMAIN-TYPES-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 30

**Depends on:** plan prerequisite H1 done — you are on `feature/complete-commands` (check with
`git branch --show-current`; anything else → **Blocked**, stop). Nothing else in this phase.

## Why this exists

Brief, "Precise Domain Types": *"Raw RabbitMQ input is validated at the adapter boundary and then
converted into trusted domain/application types. … Install the option package and use its Rust-style
Option / Result types … Implement NonEmptyList as a small domain type when needed."* Brief, Task 1:
*"Port values must remain within the supported range. IP and domain values must follow the same
business rules used by the existing application."* Brief, Task 3: *"first ask the LLM to analyze the
existing responsibility split, review the proposed boundary"*.

Python today knows only `IPv4Address`. Spec 20 cannot validate domain/port commands, nor spec 21
delete/status ids, until the types exist. **This spec builds types and the analysis only — no message
model, handler, use case, repository or Node code changes** (those are specs 20–22).

Plan rulings this spec executes: **3, 4, 5, 10, 11** (`docs/plans/project9-ralph-plan.md`).

## Part A — the migration analysis (ruling 11), written BEFORE any code

Create `docs/project9-migration-analysis.md`. For **each** of the five write paths (`POST /ips`,
`POST /domains`, `POST /ports`, `DELETE /rules`, `PATCH /rules/status`) it must contain, quoting real
`file:line` from the code as it is at the start of this spec:

1. **Current responsibility split** — what the controller, Zod schema, use case, value object and
   repository each do today, including every HTTP status the path can return and when.
2. **Proposed boundary** — what stays in Node (auth header, format validation, operation_id, publish,
   202) and what moves to Python (semantic rules, duplicates, ownership, the mutation), per plan
   rulings 2, 6, 7, 9, 12.
3. **Behaviour that changes on purpose** — e.g. 404 `RULES_NOT_FOUND` becomes an async
   `RULES_NOT_FOUND` log (ruling 2); 207 partial becomes a logged partial apply; IDs ≤ 0 become a 400
   (ruling 6). One row each, with the ruling that authorises it.
4. **Equivalence checklist** — a table `input | old HTTP outcome | new HTTP outcome | new Python
   outcome` with at least: valid, empty list, one invalid among valid, in-batch duplicate, already
   stored duplicate, foreign/missing ID (delete & status), mixed owned + missing IDs.

Specs 20–22 implement against this file; the reviewer checks them against it. If writing it reveals
a brief point the plan does not settle, put it under "Questions" in `ralph/fix_plan.md`.

## Part B — what to build

### 1. `option` — install and prove it on Python 3.14 (ruling 3)

- Add `option==2.1.0` to `python-rule-service/requirements.txt` (fully pinned file — keep it so) and
  install it into `venv`.
- **Prove, don't assume.** Its last release is 2022-04-18 and its classifiers stop at 3.10; we run
  3.14.2. Write `tests/unit/test_option_dependency.py` that exercises exactly the API this phase will
  use — `Ok`, `Err`, `Result.is_ok`/`is_err` (or the package's equivalents), `unwrap`/`unwrap_err`,
  `map`, and `Option`/`Some`/`NONE` if you use them. **Read the installed source** under
  `venv/Lib/site-packages/option/` and cite the file:line of each name you rely on in the log. Do not
  use a method you have not found in that source.
- If it fails to install, import, or behave on 3.14 → **Blocked**, stop, explain. **Never swap to
  another library on your own** (ruling 3).
- `pip-audit -r requirements.txt` stays clean.

### 2. `domain/non_empty_list.py` — `NonEmptyList[T]`

- Frozen, generic (`Generic[T]` or PEP 695 syntax), holds `head: T` and `tail: tuple[T, ...]`
  (a tuple, so it is immutable — a `list` inside a frozen dataclass is not).
- `NonEmptyList.from_sequence(items: Sequence[T], empty_error: ApplicationError) ->
  Result[NonEmptyList[T], ApplicationError]` — the **only** way to build one from external data; `Err`
  for an empty input. The caller chooses the error code (`EMPTY_VALUES` vs `EMPTY_IDS`).
- `__iter__`, `__len__`, `to_list() -> list[T]`. No `__getitem__` that could raise on index 0 — the
  point of the type is that `head` always exists.
- Imports: stdlib, `option`, `domain.errors` only.

### 3. `domain/errors.py` — an `ErrorCode` StrEnum (type precision, no hardcoded strings)

- Add `class ErrorCode(StrEnum)` with **every** code the Python service raises today (grep
  `code=` / `code="` under `src/` and paste the list) plus this spec's new ones: `INVALID_DOMAIN`,
  `INVALID_PORT`, `EMPTY_IDS`, `INVALID_RULE_ID`, and `RULES_NOT_FOUND` (used from spec 21).
- Replace every string literal code at a raise site under `src/` with the enum member. `ApplicationError`
  keeps `code: str` (a StrEnum *is* a str), so existing test assertions such as
  `error.code == "INVALID_IPV4"` stay valid **unchanged**. Changing any test assertion is a G5 failure.

### 4. Value objects — one pattern for all three (ruling 5)

Each is a frozen dataclass whose `__post_init__` keeps the invariant (raising `ApplicationError` — a
guard against bugs), plus a classmethod **`parse(raw) -> Result[Self, ApplicationError]`** that is the
expected-failure entry point and never raises for bad input.

| Type | File | Rule — **ported from Node, not reinvented** |
|---|---|---|
| `IPv4Address` | existing `domain/value_objects/ip_address.py` | unchanged rule; **add** `parse(raw: str)`; existing constructor and its callers untouched (spec 20 moves callers to `parse`) |
| `Domain` | new `domain/value_objects/domain.py` | port of `node-service/src/domain/value-objects/Domain.ts`: trim **with JavaScript's `String.prototype.trim` whitespace set** (see below); reject empty, `://`, `/`, `:`; same regex `^(?!-)[a-zA-Z0-9-]{1,63}(?<!-)(\.[a-zA-Z0-9-]{1,63})+$` with `fullmatch` (Python's `$` accepts a trailing `\n`, JS's does not — P7 lesson); stored lower-cased |
| `RuleId` | new `domain/value_objects/rule_id.py` | `int`, **not `bool`**, `1 ≤ id ≤ 2_147_483_647` (ruling 6, Postgres `serial`); code `INVALID_RULE_ID` |
| `Port` | new `domain/value_objects/port.py` | port of `Port.ts`: `int`, **not `bool`** (`isinstance(True, int)` is `True` in Python), `1 ≤ p ≤ 65535`; `__str__` gives the decimal string stored in `rules.value` (text) |

**The trim trap.** Python's `str.strip()` and JS's `trim()` strip different characters (JS strips
U+FEFF and U+2028/2029; Python strips U+001C–U+001F and U+0085, JS does not). Implement a private
`_js_trim` from the ECMAScript WhiteSpace + LineTerminator set (cite the spec section in a comment)
and prove it in Part C.

Error messages must not echo unbounded input into logs. The message may name the rule ("Invalid domain:
must not include protocol, path, or port"); if it includes the value, cap it (e.g. first 64 chars,
`repr`-escaped) and say why in a comment. Spec 20's handler logs the code only, as P8 does.

### 5. `domain/enums.py`

`CommandType` gains `DELETE_RULES = "delete_rules"` and `SET_RULE_STATUS = "set_rule_status"`.
Confirm with `alembic` revision `0002` that `processed_operations.command_type` is `text` (no enum,
no migration needed) — paste the line.

### 6. Rule amendment (ruling 4)

- `ralph/PROMPT.md` import-fence table already allows `option` in `domain/` (written with this spec).
- Add one dated line to `.cursor/rules/FIREWALL_RULES.md` under "Don'ts", directly after the
  SQLAlchemy line: *"Exception (2026-11-22, Project 9 ruling 4): the `option` package (pure
  Option/Result types, no I/O) is the one third-party import allowed in Python `domain/`."*
- Grep `domain/` for every import and paste the result: stdlib, `option`, `domain.*` only.

## Part C — cross-language equivalence (ruling 10)

Behavioural equivalence is a **test that keeps running**, not a one-off claim.

- Create `contracts/value-object-cases.json` at the repo root: `{"ipv4": [...], "domain": [...],
  "port": [...]}`, each case `{"input": <json value>, "valid": bool, "normalized": <value or null>,
  "note": "..."}`. **At least 15 cases per type**, including: empty, whitespace-only, leading/trailing
  space, `\n` at end, U+FEFF, U+00A0, U+2028, U+001C, uppercase domain, `http://a.com`, `a.com/x`,
  `a.com:80`, `-a.com`, `a-.com`, a 63- and a 64-char label, single label `localhost`, unicode digits
  (`١٢٧.0.0.1`), leading-zero octet, `256.1.1.1`; ports `0`, `1`, `65535`, `65536`, `-1`, `8080.5`,
  `true`, `"80"`.
- `node-service/tests/unit/domain/valueObjectContract.test.ts` loads the file and asserts Node's
  `IPv4Address` / `Domain` / `Port` match `valid` and `normalized` for every case (Node's own port
  value is a JS number, so `true`/`"80"` are fed as they are and must be invalid — use the same
  `isValid`/constructor path the controllers use).
- `python-rule-service/tests/unit/test_value_object_contract.py` asserts the same for `parse()`.
- **Both suites pass on the same file = the two implementations agree.** If they disagree on a case,
  the case's expected value follows **Node** (the "existing application" the brief names) and Python is
  fixed — unless Node is clearly wrong, in which case write it under "Questions" and keep Node's
  behaviour for now (ruling 10: equal, not "fixed").
- Confirm `scripts/test-all.sh` still runs both suites green from the repo root (the JSON path must
  resolve from where each test runner starts).

## Acceptance criteria (each needs pasted output in the log)

1. ☐ `git branch --show-current` → `feature/complete-commands`.
2. ☐ `docs/project9-migration-analysis.md` exists with sections 1–4 for all five paths; every
   `file:line` quoted re-checked with `sed -n` (paste two of them).
3. ☐ `option==2.1.0` in `requirements.txt`; `pip show option` version line; `test_option_dependency.py`
   green; the site-packages `file:line` for every API name used.
4. ☐ `NonEmptyList`: unit tests for empty → `Err` with the caller's code, one item, many items,
   immutability (assigning `head` raises `FrozenInstanceError`), iteration order preserved.
5. ☐ `ErrorCode` lists every code from the grep; `grep -rn 'code="' src/` → 0 hits (paste the count);
   no test file changed for this.
6. ☐ `Domain.parse`, `Port.parse`, `RuleId.parse`, `IPv4Address.parse`: `Ok` and `Err` paths unit-tested;
   `parse` never raises on bad input (a test feeds every invalid contract case and asserts `Err`).
7. ☐ `bool` rejected by `Port` and `RuleId` (tests with `True`/`False`).
8. ☐ `_js_trim` test: each of U+FEFF, U+2028, U+2029, U+00A0 stripped; U+001C, U+0085 **not** stripped.
9. ☐ **ReDoS:** the domain regex timed on 10 hostile inputs up to 100 000 chars (e.g. `"a"*100000`,
   `("a-"*50000)`, `"a."*50000 + "-"`) — paste the max time; must be < 50 ms each.
10. ☐ `contracts/value-object-cases.json` ≥ 15 cases per type; both contract tests green; **mutation:**
    flip one case's `valid` → **both** suites go red; revert; `git diff --stat` shows it reverted.
11. ☐ **Mutation for each new guard:** (a) remove the `bool` check in `Port` → a test goes red;
    (b) widen `RuleId` max by 1 → red; (c) replace `_js_trim` with `str.strip` → red; (d) make
    `from_sequence` accept empty → red. Revert each; paste red/green lines.
12. ☐ `CommandType` has the two new members; `0002` shows `command_type` is `text` (paste the line).
13. ☐ `domain/` import grep: stdlib, `option`, `domain.*` only. `FIREWALL_RULES.md` amendment line present.
14. ☐ **Baseline counts measured this pass** (not copied): Node tests before and after (jest summary
    line), Python `pytest --collect-only -q | tail -1` before and after; arithmetic shown.
15. ☐ **Whole-tree + history secret count** (P8 "change next time", moved to the first spec): run the
    same counting commands as the spec 18 final G6 Sensitive-Data row (find them in the AI log), paste
    the commands and the **counts only** — never the matches.
16. ☐ No existing test file's assertions changed (`git diff <start>..HEAD -- '*test*'` shows only new
    files, plus imports if strictly needed — explain each).
17. ☐ Full gates G3 green with **no new warnings**; `npm audit --omit=dev` = 0; `pip-audit` clean;
    full `npm audit` = the **26 moderate dev-only** baseline measured 2026-11-22 (jest/nodemon
    transitive `glob`/`minimatch`), unchanged or lower — any new or higher advisory is a finding.
18. ☐ Docs: AI-log entry with this checklist filled and G1–G10; `docs/TESTING.md` and `AGENT.md`
    updated for the new test files and counts (grep for the old counts and paste it); `README.md`
    dependencies section names `option` and why (brief requirement, pinned, maintenance risk 🟢 Low).

## Out of scope (stop if you find yourself doing it)

Pydantic message models, the dispatcher, routing keys, handler or use-case changes, repositories,
any Node `src/` change (only the new Node **test** file and nothing else under `node-service/`),
`CHANGELOG.md` (spec 25).

## If blocked

`option` unusable on 3.14, wrong branch, database needed but cannot start → write under "Blocked" in
`ralph/fix_plan.md` and stop **without** the promise.
