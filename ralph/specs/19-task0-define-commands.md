# Spec 19 — Task 0: define the supported commands

**Completion promise:** emit literally `<promise>COMMANDS-DEFINED-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 30

**Depends on:** plan prerequisite H1 — you are on `feature/complete-commands` (check with
`git branch --show-current`; anything else → **Blocked**, stop). Nothing else in this phase.

## Why this exists

Brief, Task 0: *"Extend the existing message pattern to cover the write operations already exposed by
the Node.js API: create_rules … delete_rules … set_rule_status. Use student-scoped routing keys such as
`<student_id>.rule.create`, `<student_id>.rule.delete` and `<student_id>.rule.status`. Keep
operation_id on every command."*

Brief, Task 3, on the workflow for every write path: *"first ask the LLM to analyze the existing
responsibility split, review the proposed boundary, then use it heavily to translate/adapt the
business behavior into the Python application and domain layers."* Tasks 1 and 2 are that translation,
so the analysis has to exist before them — and describing "the write operations already exposed by the
Node.js API" is exactly what Task 0 asks for. It is Part A here.

This spec **defines** the commands — the analysis, the message models, the routing keys, the shared
examples — and sets up `mypy` (plan ruling 19), the type gate every later spec runs. **The handler,
consumer, use cases, repositories and all Node `src/` stay behaviourally unchanged** (plan ruling 20):
nothing on the branch may accept a `delete_rules` message before Task 2 can apply it.

Plan rulings this spec executes: **6, 7, 11, 19, 20**.

## Part A — the migration analysis (ruling 11), written BEFORE any code

Create `docs/project9-migration-analysis.md`. For **each** of the five write paths (`POST /ips`,
`POST /domains`, `POST /ports`, `DELETE /rules`, `PATCH /rules/status`), quoting real `file:line` from
the code as it is at the start of this spec:

1. **Current responsibility split** — what the controller, Zod schema, use case, value object and
   repository each do today, including every HTTP status the path can return and when.
2. **Proposed boundary** — what stays in Node (auth header, format validation, operation_id, publish,
   202) and what moves to Python (semantic rules, duplicates, ownership, the mutation), per plan
   rulings 2, 6, 7, 9, 12, 18.
3. **Behaviour that changes on purpose** — e.g. 404 `RULES_NOT_FOUND` becomes an async
   `RULES_NOT_FOUND` log (ruling 2); 207 partial becomes a logged partial apply; IDs ≤ 0 become a 400
   (ruling 6). One row each, with the ruling that authorises it.
4. **Equivalence checklist** — a table `input | old HTTP outcome | new HTTP outcome | new Python
   outcome` with at least: valid, empty list, one invalid among valid, in-batch duplicate, already
   stored duplicate, foreign/missing ID (delete & status), mixed owned + missing IDs, duplicate IDs in
   one request (`[5, 5]`).
5. **The command each path produces** — the exact JSON (as in Part B) and its routing key.

Specs 20–22 implement against this file; the reviewer checks them against it. If writing it reveals a
brief point the plan does not settle, put it under "Questions" in `ralph/fix_plan.md`.

## Part B — what to build

### 1. `mypy`, dev-only, strict (plan ruling 19) — first, so everything after is checked

- Pin the current `mypy` release in `python-rule-service/requirements-dev.txt` with a comment saying
  why, in the file's existing style — **never** `requirements.txt`. Paste the Dockerfile lines proving
  only the `development` stage installs it.
- `pyproject.toml`: `[tool.mypy]` with `strict = true`, `mypy_path = "src"`, `plugins =
  ["pydantic.mypy"]`, `python_version` the newest mypy accepts for 3.14 (say which).
  **`ignore_missing_imports` is forbidden.** Third-party packages without type information are listed
  in the log; if one needs stubs, that is a Question, not a silenced import.
- Run `python -m mypy src` **before any other code change** and paste the error count — the baseline.
  Fix existing errors with **annotations only, no behaviour change** (each fix visible in the diff; one
  that would need a behaviour change gets `# type: ignore[<code>]  # <reason>` and a line under
  "Questions"). End state: `Success: no issues found`.
- Add `python -m mypy src` to `scripts/test-all.sh`, `scripts/test-all.ps1` and `AGENT.md`. From this
  spec on it is part of gate G3.

### 2. `CommandType` — `domain/enums.py`

Add `DELETE_RULES = "delete_rules"` and `SET_RULE_STATUS = "set_rule_status"`. Confirm from alembic
revision `0002` that `processed_operations.command_type` is `text` (no DB enum, no migration needed) —
paste the line.

### 3. Pydantic message models — `adapters/inbound/rabbitmq/messages.py` (ruling 6)

Rename to make room for Task 1's trusted types: Pydantic classes are `…Message`, trusted domain
classes (spec 20) are `…Command`. `CreateRulesCommand` (Pydantic) → `CreateRulesMessage`,
`IpRulePayload` → `CreateIpRulesPayload`. Update the imports in `handler.py` and any test that imports
them. The handler's only other change is the interim guard in §6 — paste the hunk, labelled.

> **Amended 2026-11-22 after the spec 19 review (finding 1).** The original text said "import-only",
> which contradicts ruling 20: `CreateRulesMessage` is what the running handler parses, so widening its
> payload to ip|domain|port widened what the running service **accepts** — a domain-typed `"1.2.3.4"`
> was applied as an IP rule, a port create was requeued as an unexpected bug. Lesson, now a rule in
> `PROMPT.md` ("Frozen code stays frozen"): **a type the running code consumes is part of that code.**

Keep `_STRICT_CONTRACT` (`extra="forbid"`, `strict=True`, `frozen=True`) on **every** model.

| Model | Fields |
|---|---|
| `CreateIpRulesPayload` | `type: Literal["ip"]`, `mode: RuleMode`, `values: conlist(str, min_length=1)`, `user_id: int = Field(gt=0)` (unchanged) |
| `CreateDomainRulesPayload` | `type: Literal["domain"]`, same `mode` / `values: conlist(str, min_length=1)` / `user_id` |
| `CreatePortRulesPayload` | `type: Literal["port"]`, `mode`, `values: conlist(int, min_length=1)`, `user_id` |
| `CreateRulesMessage` | `operation_id: UUID`, `command_type: Literal["create_rules"]`, `payload`: the three payloads, **discriminated on `type`** |
| `DeleteRulesPayload` | `ids: conlist(int, min_length=1)`, `user_id` |
| `DeleteRulesMessage` | `operation_id`, `command_type: Literal["delete_rules"]`, `payload: DeleteRulesPayload` |
| `SetRuleStatusPayload` | `ids: conlist(int, min_length=1)`, `active: bool`, `user_id` |
| `SetRuleStatusMessage` | `operation_id`, `command_type: Literal["set_rule_status"]`, `payload: SetRuleStatusPayload` |
| `RuleCommandMessage` | `Annotated[CreateRulesMessage \| DeleteRulesMessage \| SetRuleStatusMessage, Field(discriminator="command_type")]`, parsed through one module-level `TypeAdapter` exposed as `parse_rule_command_message(body: bytes) -> RuleCommandMessage` (raises Pydantic's `ValidationError`; spec 21's handler maps it) |

**Shape here, rules in the domain.** These models check JSON types and non-emptiness only. Port
range, ID range, IPv4 and domain syntax belong to Task 1's value objects (spec 20) — so each rule has
exactly one home and nothing is validated twice. `min_length=1` stays here because P8 tests pin "empty
`values` → `INVALID_MESSAGE`".

Strict mode rejects `true` for an `int`, `1` for a `bool`, `80.0` and `"80"` for an `int` — prove each.

Each `…Message` docstring names its mirror in `node-service/src/application/ports/out/
CommandPublisherPort.ts` (spec 22 changes Node) — "change one and the other must change with it".

### 4. Routing keys — three keys, one source (ruling 7)

- `main/settings.py`: replace the `RABBITMQ_ROUTING_KEY` property with
  `routing_key_for(command_type: CommandType) -> str` → `f"{prefix}.rule.create|delete|status"`, from
  **one** mapping constant `{CommandType.CREATE_RULES: "rule.create", …}`. Every `CommandType` member
  must have an entry — a unit test iterates the enum.
- Update every caller: `scripts/publish_raw.py` gains a `--command-type` option defaulting to
  `create_rules`, its default behaviour byte-for-byte unchanged. Grep and paste that no
  `RABBITMQ_ROUTING_KEY` remains in Python.
- `adapters/inbound/rabbitmq/routing.py`: `check_routing_key(message: RuleCommandMessage,
  routing_key: str, expected: Callable[[CommandType], str]) -> bool` — pure; spec 21 turns a `False`
  into `INVALID_MESSAGE` with **fixed text** (the received key is broker-controlled and never echoed).
- Node's `env.ts` is **not** touched (spec 22). Note in the log that until spec 22 the two services
  derive keys in two places, and spec 22 must reuse the same three suffixes.

### 5. Shared contract examples — `contracts/commands/`

Whole-message examples both services will test against (Python now; Node in spec 22):

- `contracts/commands/valid/*.json` — at least one message per family and per create type (ip,
  domain, port), each exactly as Node will publish it.
- `contracts/commands/invalid/*.json` — each file `{"message": {...}, "rejected_by":
  "contract" | "domain", "expected_code": "..."}`:
  - `rejected_by: "contract"` (this spec, `expected_code: "INVALID_MESSAGE"`), at least: missing
    `operation_id`, non-UUID `operation_id`, unknown `command_type`, `create_rules` with a
    `delete_rules` payload, extra top-level field, extra payload field, empty `values`, empty `ids`,
    `ids: [true]`, `ids: ["5"]`, `ids: [5.0]`, port `true`, port `"80"`, `active: 1`,
    `active: "true"`, `user_id: 0`, a 5000-level nested JSON value.
  - `rejected_by: "domain"` (enforced by spec 20 — here they must **pass** the contract), at least:
    `ids: [0]`, `ids: [-1]`, `ids: [2147483648]`, port `0`, port `65536`, IP `"256.1.1.1"`, domain
    `"http://a.com"`, domain with a trailing `\n`, with `expected_code` `INVALID_RULE_ID` /
    `INVALID_PORT` / `INVALID_IPV4` / `INVALID_DOMAIN`.
- `tests/unit/test_command_contract.py` runs every file: valid → parses to the right `…Message` class;
  `contract` → `ValidationError`; `domain` → parses (a comment says spec 20 tightens this).
- Also add `valid/create_domain_ipv4_looking.json` — a `domain` create whose value is `"1.2.3.4"`
  (valid under Node's `Domain` regex). It is the input that exposed finding 1, and from spec 21 on it
  must be stored as type **domain**, never ip.

### 6. The running handler stays frozen — interim guard + outcome table (added 2026-11-22, review finding 1)

**Interim guard.** In `handler.parse_command`, after parsing: a `create_rules` whose payload is not
`CreateIpRulesPayload` → `ApplicationError(code="INVALID_MESSAGE", message="Message failed validation at:
payload.type.")` — fixed text, the same location the pre-spec handler reported. A comment says spec 21
removes it when dispatch lands. Nothing else in the handler changes — in particular **no** filter on
error locations (user ruling B, 2026-11-22: Pydantic's `payload.ip.mode` is logged as is).

**Outcome table — `tests/unit/test_handler_outcome_table.py`.** The machine check that the running
service's behaviour did not change:

- `EXPECTED: dict[str, tuple[MessageOutcome, str | None]]` keyed by every file under
  `contracts/commands/` (`"valid/create_ip.json"`, `"invalid/ids_zero.json"`, …) → the outcome and log
  `code` of `handle_message` (fakes, as the existing handler tests). An `invalid/` file feeds its
  `message` field.
- Test 1 — **completeness:** `set(EXPECTED) == set(all contract files)`. A new example with no row
  fails, so every new input forces an explicit decision about what the running service does with it.
- Test 2 — parametrized over the files: outcome, `code`, and the ack/nack call (`requeue` flag) match
  the row; for `APPLIED`, the rule type the fake repository received equals the payload `type`.
- **The table is generated from the pre-spec code, not written by hand:** run the same cases against
  `git archive 4945ad8 src` (the handler before spec 19) and paste that run; the table must equal it.
  Expected today: only `valid/create_ip.json` → `APPLIED`; `invalid/ip_256.json` → `REJECTED`
  `INVALID_IPV4`; every other file → `REJECTED` `INVALID_MESSAGE`, `nack(requeue=False)`.
- Docstring: "Spec 20 must not change this file. Spec 21 changes rows as a named replacement, each row
  listed before/after."

## Acceptance criteria (each needs pasted output in the log)

1. ☐ `git branch --show-current` → `feature/complete-commands`.
2. ☐ `docs/project9-migration-analysis.md` has sections 1–5 for all five paths; two quoted `file:line`
   re-checked with `sed -n` (paste them).
3. ☐ mypy: pinned in `requirements-dev.txt` only; config pasted; baseline error count pasted; final
   `python -m mypy src` → `Success`; `grep -rn "type: ignore" src/` with every reason; `test-all.sh`
   runs it; **mutation:** change one return annotation to a wrong type → mypy error (paste), revert.
4. ☐ `CommandType` has three members; `0002` line showing `command_type text` pasted.
5. ☐ All nine models exist with `_STRICT_CONTRACT`; discrimination on `command_type` and on create
   `type` tested per branch.
6. ☐ Rename done; `handler.py` diff = imports + the §6 guard (+ any mypy annotation from B.1), the
   full `git diff 4945ad8..HEAD -- …/handler.py` pasted with each hunk labelled; existing handler tests
   pass with **no input or assertion changed** — a test whose input had to change is a Question, never
   an edit. One exception, ruled by the user 2026-11-22 (error locations, option B): the two assertions
   at `test_rabbitmq_handler.py:145` and `:375` change `"payload.mode"` → `"payload.ip.mode"`, and the
   handler gets **no** location filter.
7. ☐ Strict-mode rejections proven: `true`→int, `1`→bool, `80.0`→int, `"80"`→int, extra field,
   missing field — each a test.
8. ☐ `routing_key_for` covers every `CommandType` (enum-iterating test); `RABBITMQ_ROUTING_KEY` grep
   count in Python = 0; `publish_raw.py --help` and the computed key per type (the prefix is not a
   secret).
9. ☐ `check_routing_key`: match → True, mismatch → False, for every pair (3×3 table test).
10. ☐ `contracts/commands/`: counts of valid / invalid-contract / invalid-domain files pasted;
    `test_command_contract.py` green.
11. ☐ **Hostile inputs**: 5000-deep nesting → `ValidationError`, no `RecursionError` escaping;
    100 000-element `ids` parse time measured (paste ms — for the carried "unbounded sizes" note, not a
    cap); duplicate JSON keys (`{"active": true, "active": false}`) — record which value wins and
    whether Node's `JSON.parse` agrees (last wins); a Question if they differ.
12. ☐ **Mutations** (paste red/green, revert, `git diff --stat` clean): (a) drop `strict=True` → red;
    (b) drop the create-payload `discriminator` → record honestly whether anything goes red; if
    nothing does, add a test that does; (c) `check_routing_key` always True → red; (d) remove one
    routing-suffix entry → red.
13. ☐ **No behaviour change in the running service:** existing handler, consumer and integration
    tests pass unchanged, **and** one new test shows a valid `delete_rules` body through today's
    `handle_message` is still `REJECTED / INVALID_MESSAGE` (documents the interim; spec 21 replaces
    its expectation — say so in the test's docstring).
13b. ☐ **Outcome table (§6):** green; the pre-spec run (`4945ad8`) pasted and equal to `EXPECTED`;
    **mutations:** (a) remove the interim guard → `create_domain*.json` / `create_port.json` rows red;
    (b) add a contract file with no row → completeness test red; revert both, `git diff --stat` clean.
14. ☐ Import fences: `routing.py` and `messages.py` import no `sqlalchemy`, no `aio_pika` (greps pasted).
15. ☐ **Baseline counts measured this pass**: Node jest summary, Python
    `pytest --collect-only -q | tail -1` before and after; arithmetic shown.
16. ☐ **Whole-tree + history secret count** (P8 "change next time": first spec, not last): run the
    counting commands from the spec 18 final G6 Sensitive-Data row (in the AI log); paste commands
    and **counts only**.
17. ☐ Docs: `docs/TESTING.md`, `AGENT.md` updated for new test files, counts and the mypy step
    (grep for the old counts, paste); README "message contract" section describes three commands and
    three keys (grep `rule.create` across docs, paste); README dev-dependencies names `mypy` and why.
18. ☐ Full gates G3 green (incl. mypy), no new warnings; audits vs the 2026-11-22 baseline; G1–G10 in
    the log.

## Out of scope (stop if you find yourself doing it)

`option`, `NonEmptyList`, value objects, trusted commands, conversion (spec 20 — Task 1); dispatch,
use cases, transactions, logging of semantic failures (spec 21 — Task 2); any Node `src/` change
(spec 22); broker bindings (user, H4); `CHANGELOG.md` (spec 25).

## If blocked

Wrong branch, a Pydantic feature missing in the pinned 2.13.4 (cite the docs), mypy unable to run on
3.14 → "Blocked", stop without the promise. Type-stub needs → "Questions", continue.
