# fix_plan.md — the work queue (Project 9)

Ordered. Take the **first item whose "Implemented" box is unchecked** — but only if the item before
it is **Reviewed**. Do it fully, tick **Implemented**, commit. Never tick **Reviewed**; that is the
reviewer's box (`ralph/REVIEW.md`).

Plan of record: `docs/plans/project9-ralph-plan.md`. Project 8's queue is archived at
`ralph/archive/project8-fix_plan.md` (its PROMPT and REVIEW beside it).

Order: the brief's task order (plan ruling 21) — Task 0 define the commands, Task 1 trusted types,
Task 2 handlers and transactions, Task 3 Node migration, Task 4 live verification, Task 5 tests,
Task 6 close-out.

**Micro plans are approved by the user one at a time.** An item marked *not yet written* has no spec
file; reaching it means **stop** — write `Spec NN not yet written/approved` under "Blocked" and end
without a promise.

Promises must be emitted **wrapped in tags** — `<promise>PHRASE</promise>`.

How to run one spec (plan ruling 15):

```text
# implement — fresh terminal session (Sonnet)
/ralph-loop:ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "<PHRASE>" --max-iterations <N>

# review — fresh VS Code chat (Opus 5.5)
Review spec NN per ralph/REVIEW.md.
```

---

- **19** — Task 0: define the supported commands (+ Task 3's analysis step, + mypy) → `ralph/specs/19-task0-define-commands.md`
  Promise: `<promise>COMMANDS-DEFINED-COMPLETE</promise>` · max iterations 30
  - [x] Implemented (Sonnet) - re-run for the 7 review findings 2026-11-22 (`8fd9fd3`); re-run 2 for finding 8 2026-11-22
  - [x] Reviewed (Opus) - re-review 2, 2026-11-22: **pass**. Finding 8 closed (M1 red on the 4 domain rows as
    written; reviewer mutations M2 `detail = error.message` → `ip_256` red, M3 values logged on APPLIED → `create_ip`
    red); differential run 60/60 identical to `4945ad8`; all 18 criteria re-run. One 🟢 Low carried (R1: criterion 16 /
    G6 row 7 gave secret counts without commands — reviewer re-ran them, all 0; see Notes).
  - **Re-review (2026-11-22, Opus) — findings 1–7 verified closed; sent back for 1 new finding.** Re-run only
    finding 8; findings 1–7 need no further work but their checks still run as G2.
    8. **🟢 Low — the guard's "fixed text" (no value echoed) is not tested by anything; a mutation survives.**
       Spec 19 §6: the guard raises with *fixed text*. Reviewer mutation M1 on `handler.py:77`,
       `message="Message failed validation at: payload.type."` →
       `message=f"Message failed validation at: payload.type {command.payload.values!r}."`:
       ```
       pytest -q (db up)  -> 293 passed           <- nothing red
       probe: valid/create_domain_ipv4_looking.json -> detail 'Message failed validation at: payload.type ['1.2.3.4'].'
              invalid/domain_trailing_newline.json  -> detail 'Message failed validation at: payload.type ['a.com\n'].'
       ```
       A raw client value (with a newline, the log-injection shape) reaches the log and the suite stays green.
       The implementer's guard mutation (13b a) removed the guard; nobody mutated its text.
       **Done when:** `test_handler_outcome_table.py`'s parametrized test also asserts, for **every** row, that
       no string from the message's `payload.values` appears in `repr(logs)` (one assertion; no count change; it
       outlives the guard — spec 21 changes rows, not this assertion, so no new named replacement is needed);
       M1 above → red on the `create_domain*` / `domain_*` rows (paste), reverted, `git diff --stat` clean,
       outcome-table `EXPECTED` diff empty; the full G1–G10 table, G6 with all 12 rows.
  - **Review findings (2026-11-22, Opus — sent back, 6 findings; #7 added the same day from the user's
    ruling B).** Start of spec = `4945ad8`.
    1. **🟠 High — the running handler now accepts `create_rules` of type `domain` and `port` (plan
       ruling 20, criterion 13).** `handler.parse_command` parses `CreateRulesMessage`, whose payload is
       now the ip|domain|port union, then sends every value through `parse_ip_values`. Reviewer probe
       (fake session + recording use case, HEAD vs `git archive 4945ad8 src`):
       ```
       HEAD     domain ["1.2.3.4"]     -> applied              ack                 use_case_called_with=[['1.2.3.4']]
       HEAD     domain ["example.com"] -> rejected INVALID_IPV4 nack(requeue=False)
       HEAD     port [80]              -> requeued_unexpected  nack(requeue=True)  error_type=TypeError
       4945ad8  all three              -> rejected INVALID_MESSAGE (payload.type) nack(requeue=False)
       ```
       A domain-typed message whose value looks like an IPv4 is **written as an IP rule**; a port message
       is classified as an unexpected bug and requeued. No test caught it: the one that would have
       (`test_rabbitmq_messages.py::test_rejects_an_unknown_payload_type`, input `"domain"`) had its input
       changed to `"icmp"`. The log's "handler behaviour unchanged" claim is false.
       **Done when (spec amended 2026-11-22 — do it as spec 19 §6 and criteria 6 / 13b now say):** the
       interim guard in `parse_command` (non-IP create → `INVALID_MESSAGE`, fixed text
       `payload.type`); `contracts/commands/valid/create_domain_ipv4_looking.json` added;
       `tests/unit/test_handler_outcome_table.py` green with its rows **generated from `4945ad8`**
       (paste that run) — only `create_ip` `APPLIED`, `ip_256` `INVALID_IPV4`, all else
       `REJECTED`/`INVALID_MESSAGE`/`nack(requeue=False)`; mutations 13b (a) and (b) red then reverted;
       the log's G5 lists the `"domain"` → `"icmp"` input change in `test_rabbitmq_messages.py` and why
       it is now legitimate there (the model *does* accept domain; the handler-level claim moved to the
       outcome table). The reviewer re-runs `probe_handler.py` and expects all three rejected.
    2. **🟡 Medium — stale docs the G8 grep missed.** `scripts/test-all.sh:60` and
       `scripts/test-all.ps1:147` still say `Python: 192 tests (173 unit + 19 integration)`;
       `AGENT.md:158` still says "The routing key is derived, `<prefix>.rule.create`" (now three keys).
       **Done when:** `grep -nE "\b(173|192)\b" scripts/test-all.* AGENT.md README.md docs/TESTING.md | grep -v 192\.168`
       → 0 lines, and AGENT.md:158 names the three keys; both pasted (counts re-measured after R1's tests).
    3. **🟡 Medium — migration analysis claims Questions that do not exist, and one behaviour change has
       no ruling.** `docs/project9-migration-analysis.md` "Open points … (also in `ralph/fix_plan.md` →
       Questions)": `grep -c "5, 5\|str.strip\|2147483648" ralph/fix_plan.md` → `0`. Point 1 decides that
       `[5, 5]` (today `207` with empty `notFound`) becomes "set semantics, no error" — a behaviour change
       with no row in §4.3/§5.3 and no ruling (spec 19 Part A.3: "one row each, with the ruling that
       authorises it"). **Done when:** the three open points are under Questions (or the claim is
       removed), and the `[5, 5]` change has a §4.3 and §5.3 row whose authority is **spec 21 §1
       "Duplicate ids in one command"** (de-duplicated before the statement; user-approved 2026-11-22) —
       corrected by the reviewer 2026-11-22: the ruling already exists, the doc just did not cite it.
    4. **🟢 Low — `# type: ignore` without a reason on the line.** `grep -rn "type: ignore" src/` → 5
       hits in `messages.py` (42, 53, 64, 94, 119), each bare `# type: ignore[valid-type]`. PROMPT: "needs a
       reason on the same line"; criterion 3: "with every reason". **Done when:** each line carries its
       reason (e.g. `# conlist() is a runtime type factory mypy cannot read`), grep pasted, mypy `Success`.
    5. **🟢 Low — audit/criterion evidence that does not reproduce or was not pasted.** G6 row 2's
       `git diff HEAD -- '*.py' | grep -c "re\.compile"` is vacuous once committed (0 for any change) —
       must be scoped `git diff 4945ad8..HEAD`. Criterion 3 "paste the Dockerfile lines" and criterion 6
       "paste the hunk" were described, not pasted; criterion 6 omits the `nack(self, multiple: bool = …)`
       Protocol change in `handler.py`. **Done when:** the re-run log pastes the scoped row-2 command and
       count, the Dockerfile lines, and the full `git diff 4945ad8..HEAD -- …/handler.py` with each hunk
       labelled (rename / mypy annotation / R1 guard / union-tag filter).
    6. **🟢 Low — stale `fix_plan.md` entries.** "Blocked → Spec 19, iteration 1 … Docker Desktop is not
       running" is resolved but still listed; the spec-19 Question says the new code is "in the working
       tree **uncommitted** … Docker is still down" — false since `32726d0`. **Done when:** the Blocked
       entry is removed/marked resolved and the Question text matches the committed state.
    7. **Apply the user's ruling B on error locations (2026-11-22).** Remove the `_UNION_TAGS` constant
       and the location filter from `handler.parse_command` (the location join goes back to the
       pre-spec form); change exactly two assertions, `test_rabbitmq_handler.py:145` and `:375`, from
       `"payload.mode"` to `"payload.ip.mode"` — a named, user-ruled change (PROMPT.md permitted list),
       nothing else in those tests. **Done when:** `grep -c "_UNION_TAGS" src/adapters/inbound/rabbitmq/handler.py`
       → 0; the two-line assertion diff pasted; a run shows `detail='Message failed validation at:
       payload.ip.mode.'` for an IP create with `mode: "BLACKLIST"`; the outcome table unchanged.

- **20** — Task 1: strengthen the Python domain and application layer → `ralph/specs/20-task1-domain-application-types.md`
  Promise: `<promise>DOMAIN-TYPES-COMPLETE</promise>` · max iterations 30
  - [x] Implemented (Sonnet) - first pass 2026-11-23 (start `ed9dae0`, commits `ae653b0`, `71f72c0`); re-run for the 3 review findings 2026-11-23 (start `09c68fa`) - unticked by the independent review below; **re-run 2 for the independent review's 3 findings 2026-11-23 (start `da7285f`, tests + contract data only, no `src/` change; run by Opus 5.5 - the user switched `/model` before this loop)**
  - [x] Reviewed (Opus) - re-review of the independent review's findings, 2026-11-23: **pass** (reviewed at `53e5b9b`). Findings 1-3
    closed: R13-R17, R19 (ids/mode), R5, R6, R7, R8, R18 (guards/frozen), R1, R2, R2b (trim set) all red on the full suite (478);
    reviewer mutations N1 (conversion calls `Domain.parse` - ruling A unwired), N2 (Domain constructor drops the normalisation half),
    N3 (`_js_trim` -> `lstrip`), N4 (IPv4 `rule_type` -> DOMAIN), N5 (`parse_trimmed` checks leading only) all red; criterion 14's five
    mutations red; differential `ed9dae0` vs HEAD **50/50 identical** (32 contract files + 18 hostile); 4 reviewer contract cases pass in
    both languages (86/86), U+3000 case flipped -> both red. One docs-only fix by the reviewer: README "Domain layer: 54" -> 136 (the
    subtotals summed to 256 against a 338 total since spec 20 pass 1). The earlier "re-review: pass" (`cc384b2`) stays superseded.
  - **Independent review (2026-11-23, Opus 5.5 — sent back, 3 findings).** Start of spec = `ed9dae0`; reviewed at `cc384b2`. Re-run
    only these three; everything else reproduced and needs no work: all gates (tsc 0; lint 0 errors / 4 warnings; jest 318/318; mypy 0 / 40
    files; pytest 432 unit + 451 full, `-rw` no warnings; pip-audit clean; npm audit 26 moderate dev-only / 0 prod; alembic head;
    `scripts/test-all.sh` exit 0 "All suites passed."), differential pre-spec vs HEAD **56/56 identical** (32 contract files + 24 hostile
    inputs through `handle_message`), 3 extra contract cases pass in both languages (65/65), `_js_trim` == Node `trim()` on **all
    1 112 064 code points** (25 = 25, 0 diff), ReDoS worst 30.4 ms on 100 001 chars, log rendering of `ErrorCode` byte-identical to the
    old `str` in both `ConsoleRenderer` and `JSONRenderer`. Mutation harness: one-line change, `pytest`, raw bytes restored, `git status` clean.
    1. **🟡 Medium — `to_trusted_command` can drop `operation_id` and `user_id` and the whole suite stays green.** These are the
       idempotency key (brief Task 0 "Keep operation_id on every command", Task 2 "duplicate operation_id must remain a no-op") and the
       ownership key (ruling 2 / 9: every rule SQL scoped by `user_id`). Reviewer mutations on `conversion.py`, full suite (db up):
       ```
       R13 DeleteRulesCommand(message.operation_id, message.payload.user_id, ...) -> user_id 1        451 passed  SURVIVED
       R14 SetRuleStatusCommand(..., message.payload.user_id, ...)                -> user_id 1        451 passed  SURVIVED
       R15 CreateRulesCommand(message.operation_id, ...) -> type(message.operation_id)(int=0)        451 passed  SURVIVED
       R16 DeleteRulesCommand(message.operation_id, ...) -> type(message.operation_id)(int=0)        451 passed  SURVIVED
       ```
       `test_conversion.py` asserts `user_id` for create-ip only and `operation_id` nowhere. Not live today (the handler does not call
       the conversion - ruling 20), but spec 21 wires exactly this function, and `tests/integration/conftest.py:11 SEEDED_USER_ID = 1`,
       so a hard-coded `1` would also pass spec 21's integration tests.
       **Done when:** every Ok test in `test_conversion.py` (create ip / domain / port, delete, status) also asserts
       `command.operation_id == UUID(_OP)`, `command.user_id == 4` (a value other than 1) and, for creates, `command.mode` (new
       assertions only - no existing line changed); R13, R14, R15, R16 and the same two mutations on the remaining constructor (status
       `operation_id`, create `user_id`) each → red (paste), reverted, `git diff --stat` clean.
    2. **🟢 Low — three new guards have no test that can fail** (PROMPT "every new guard gets a mutation run"; spec §5 "`__post_init__`
       keeps the invariant", criterion 10 "commands.py frozen"):
       ```
       R5  port.py    __post_init__  `if not _is_valid(self.value):` -> `if False:`   432 passed  SURVIVED
       R6  rule_id.py __post_init__  `if not _is_valid(self.value):` -> `if False:`   432 passed  SURVIVED
       R8  commands.py SetRuleStatusCommand @dataclass(frozen=True) -> @dataclass     432 passed  SURVIVED
       R18 commands.py CreateRulesCommand   @dataclass(frozen=True) -> @dataclass     432 passed  SURVIVED
       ```
       (`Domain`'s constructor guard is tested - R4 red; `test_commands_are_frozen` covers `DeleteRulesCommand` only - R7 red.)
       **Done when:** `Port(0)`, `Port(True)`, `RuleId(0)`, `RuleId(True)` each raise `ApplicationError` with `INVALID_PORT` /
       `INVALID_RULE_ID`; the frozen test covers all three command classes (parametrize; one new assertion per class); R5, R6, R8, R18 → red, reverted.
    3. **🟢 Low — 21 of the 25 characters in `_JS_WHITESPACE` are not pinned by any test.** Removing U+3000, U+1680 or U+2000 from the
       set (R1, R2, R2b) → 451 passed. The set **is** correct today (reviewer: Node v22 `trim()` vs `_js_trim` over every code point
       0..U+10FFFF minus surrogates → 25 = 25, no difference), so this is evidence, not behaviour - but ruling 10 says equivalence is
       *proven, not asserted*, and the contract carries only U+FEFF, U+00A0, U+2028 (+ LF, SP).
       **Done when:** `contracts/value-object-cases.json` gains domain cases that together cover every remaining JS whitespace /
       line-terminator code point (e.g. one case per character, or a few cases each wrapping `example.com` in several of them), valid,
       normalised `example.com`; jest and pytest both green on the new count; R1 → pytest red (paste), reverted.
    **Not findings (recorded):** Question 1 (`Domain.parse_trimmed`) - **ruled A by the user 2026-11-23** (keep it; see Questions);
    the carried 🟢 Low (`IPv4Address.parse` / `Domain.parse` typed `str` but documented "never raises") stays in Notes.
  - **Review findings (2026-11-23, Opus — sent back, 3 findings, all 🟢 Low but each is an unmet criterion or a vacuous
    audit command).** Start of spec = `ed9dae0`. Everything else reproduced: all gates green (tsc 0, lint 0 errors / 4 warnings,
    jest 318/318, mypy 0 errors / 40 files, pytest 424 unit + 443 full, `-rw` no warnings, pip-audit clean, npm audit 26
    moderate / 0 prod, alembic head), differential run pre-spec vs HEAD **47/47 identical** (32 contract files + 15 hostile
    inputs through `handle_message`), outcome-table diff empty, 10 extra reviewer cases (3 per type, +1) pass in **both** languages.
    1. **🟢 Low — `Port.parse` / `RuleId.parse` raise on a very large int; criterion 6 says `parse` "never raises".**
       `bounded_repr` calls `repr(raw)`, and Python refuses to convert an int of more than 4300 digits to text:
       ```
       Port.parse(10**5000)    -> RAISED ValueError  Exceeds the limit (4300 digits) for integer string conversion
       RuleId.parse(10**5000)  -> RAISED ValueError  (same)         RuleId.parse(-10**5000) -> RAISED ValueError
       ```
       Not reachable from the queue today (Pydantic rejects a 5000-digit id/port; a 4300-digit id gives `Err INVALID_RULE_ID`),
       so no live exposure — but the value objects are the thing spec 21 and any other caller will use, and the guarantee is
       documented in their docstrings ("Never raises").
       **Done when:** `Port.parse(10**5000)`, `RuleId.parse(10**5000)` and `RuleId.parse(-10**5000)` return `Err` with
       `INVALID_PORT` / `INVALID_RULE_ID` and a bounded message (e.g. do not `repr` an `int` beyond the cap — format by type/length);
       a test for each (new tests only); mutation: restore the bare `repr(raw)` → those tests red (paste), revert, `git diff --stat` clean.
    2. **🟢 Low — criterion 11 "every Ok and Err code tested" is not met for `EMPTY_IDS` / `EMPTY_VALUES` as wired in
       `to_trusted_command`; a mutation survives.** Reviewer mutation MC, `conversion.py` `_parse_ids`:
       `ErrorCode.EMPTY_IDS` → `ErrorCode.EMPTY_VALUES`:
       ```
       pytest tests/unit -q -x  -> 424 passed        <- nothing red
       ```
       `test_the_empty_branch_of_non_empty_uses_the_callers_code` calls the private helper `_non_empty` and *passes the code in
       itself*, so the three call sites (`_create` → `EMPTY_VALUES`, `_parse_ids` for delete and for status → `EMPTY_IDS`) are
       never exercised. (Reviewer mutations MA from_sequence drops an item, MB `active` flipped, MD no lower-casing, ME constant
       `rule_type`, MF `parse_trimmed` no-op: all red — only MC survived.)
       **Done when:** tests drive `to_trusted_command` itself into the defensive branch for all three messages (Pydantic's
       `min_length=1` is bypassed with `model_construct` or equivalent — comment why) and assert `EMPTY_VALUES` for create and
       `EMPTY_IDS` for delete and for status; MC → red (paste), reverted, `git diff --stat` clean.
    3. **🟢 Low — two G6 audit commands are vacuous as written.** Row 3 `grep -cE '^\+.*(log\.\|logger\.)'` and row 4
       `grep -rnE "subprocess\|os\.system\|eval\(\|exec\(\|open\("`: in an **extended** regex `\|` is a literal `|`, so neither can
       match. Positive control: `grep -rnE "import re\b\|import enum" python-rule-service/src/domain | wc -l` → `0` although
       `domain.py` has `import re`. Reviewer re-ran the working forms (`(log\.|logger\.)`, `subprocess|os\.system|eval\(|exec\(|open\(`)
       → 0 and 0, so the claims were true — the evidence was not. (Same class as spec 19 finding 5 / R1.)
       **Done when:** the re-run's G6 rows 3 and 4 paste working commands with a positive control each (a pattern + file that
       must match), and the full G1–G10 table, G6 with all 12 rows.
    **Not findings (recorded):** Question 1 below is a **spec defect** (spec 19's contract file vs spec 20 Part B), not the
    implementer's fault; `Domain.parse_trimmed` is a reasonable applied default and stays until the user rules.

- **21** — Task 2: dispatch, command handlers and database transactions → `ralph/specs/21-task2-command-handlers-transactions.md`
  Promise: `<promise>HANDLERS-TRANSACTIONS-COMPLETE</promise>` · max iterations 30
  - [x] Implemented (Sonnet) - first pass 2026-12-01 (start `a0e2c78`, commit `9ee981f`) - unticked by the review below; **re-run for the 4 review findings 2026-12-01 (start `265e9c5`)**, log entry "SPEC 21 re-run for the 4 review findings"
  - [x] Reviewed (Opus) - re-review of the 4 findings, 2026-12-01: **pass** (reviewed at `2bfa425`). Findings 1-4 closed: all gates
    reproduced (tsc 0; lint 0 / 4 warnings; jest 338/338; mypy Success / 45; pytest 566 unit + 596 full, `-rw` no warnings; pip-audit
    clean; npm audit 27 = 26 moderate + cross-spawn dev-only, `--omit=dev` 0; alembic head); implementer mutations M1, M2, N2, N4, N8, N9
    red; reviewer mutations R1 (not_found log for delete only), R2 (rejected ids not de-duplicated), R3 (port values unbounded alone),
    R4 (bound 101), R5 (`>`→`>=` truncation) red; differential `265e9c5` vs HEAD on 60 inputs: 44 identical, 16 = exactly the two named
    changes (12 over-100 inputs → `REJECTED INVALID_MESSAGE`, 0 repository calls; 4 `RULES_NOT_FOUND` lines gained `not_found_*`);
    secrets 0 in tree / history / diff / log. The implementer's Question (two edited tests) resolved as A by the reviewer.
  - **Review findings (2026-12-01, Opus 5.5 — sent back, 4 findings).** Start of spec = `a0e2c78`; reviewed at `9ee981f`. Re-run
    only these four; everything else reproduced and needs no work: all gates (tsc 0; lint 0 errors / 4 warnings; jest 338/338; mypy
    Success / 45 files; pytest 533 unit + 562 full, `-rw` no warnings; pip-audit clean; npm audit `--omit=dev` 0, full 27 = 26 moderate +
    1 critical `cross-spawn` dev-only, already a Question; alembic head), new integration file 10/10 twice in a row; differential
    `a0e2c78` vs HEAD through `handle_message` on 63 inputs (32 contract files + 31 hostile): 39 identical, the 24 differences are exactly
    the 13 named outcome-table rows + 11 hostile non-IP inputs that the pre-spec guard rejected; **every IP-create input identical**,
    no client value in any log line. Implementer mutations 12a, 12g re-run → red. Reviewer mutations N1 (Err raised after the `with`
    block), N3 (delete records CREATE_RULES), N5 (cap 51), N6 (`deduplicated` identity), N7 (raw `command_type` logged) → red.
    1. **🟡 Medium — a command too big for one statement is requeued as "temporary" forever (poison message, consumer stalls).**
       Postgres accepts at most 65 535 bind parameters per statement. Reviewer probe against the dev db (each transaction rolled back):
       ```
       delete_owned(10 000 ids)    -> ok, 0.09 s
       delete_owned(65 535 ids)    -> OperationalError  is_temporary_database_error -> True
       save_many(9 000 port rules) -> ok
       save_many(11 000 port rules)-> OperationalError  is_temporary_database_error -> True
       HTTP body for 11 000 ports {"values":[1..11000],"mode":"blacklist"} = 65 927 bytes  (< Express default 100 kb)
       ```
       `OperationalError` → `REQUEUED_TEMPORARY` + pause → `SELECT 1` succeeds → resume → the same message again, without end. Spec 21
       is what makes port/domain creates and delete/status reach this SQL; after spec 22 one ~66 KB `POST /ports` (X-User-Id is
       unauthenticated) stalls the consumer. The spec lists "caps on ids/values length" as **out of scope (carried)**, and REVIEW §3 asks
       "can it loop forever" — a **spec defect**, so the fix needs the user's ruling (see Questions, "Spec 21 review — oversized commands").
       **→ RULED A, bound 100, by the user 2026-12-01** (see Questions).
       **Done when:** `messages.py` bounds `values` (each create payload) and `ids` (delete, status) at **100** items (`max_length=100`, one
       named constant, not three literals), so 101 → `INVALID_MESSAGE` with field paths only, never reaching SQL; the bound is checked on the
       list **as sent** (before de-duplication); three new contract files `contracts/commands/invalid/values_too_many.json`,
       `ids_too_many_delete.json`, `ids_too_many_status.json` (101 items, `rejected_by: contract`, `expected_code: INVALID_MESSAGE`) and a
       valid boundary case of exactly 100 (new unit test, APPLIED); their outcome-table rows added (new rows, no existing row changed);
       mutation `max_length=100` → removed → the three new rows red, reverted; the reviewer's probe re-run through `handle_message` with
       65 535 ids and 11 000 ports → `REJECTED INVALID_MESSAGE`, never `REQUEUED_TEMPORARY`; README "Python service" states the limit.
       Node's matching Zod `.max(100)` (→ 400) is **spec 22's** job — not touched here.
    2. **🟡 Medium — `RULES_NOT_FOUND` logs no ids; README says it does.** Spec §2: *"The `RULES_NOT_FOUND` message is fixed text; the
       ids go in the log line, not the error."* (ruling 2: missing/foreign ids listed as ints). Reviewer probe, delete `[999, 1000]` of
       user 1 through `handle_message` with fakes:
       ```
       {... 'command_type': 'delete_rules', 'outcome': 'rejected', 'code': RULES_NOT_FOUND, 'detail': None, 'event': 'message.rejected'}
       ```
       No `not_found_ids`, no count — the operator cannot tell which ids were missing. `README.md:128` states *"`RULES_NOT_FOUND` (fixed
       text, ids only in the log line, capped at 50)"* — false today. A requirement in prose with no numbered box (REVIEW §3).
       **Done when:** the `message.rejected` line for `RULES_NOT_FOUND` carries `not_found_count` and `not_found_ids` (the requested ids,
       repeats removed, ints, at most 50 + `not_found_truncated`) — for delete and for status; the error text stays fixed; a unit test
       per family asserts the fields (and the 50-cap on that line); mutation dropping the field → red; README:128 true as written.
    3. **🟡 Medium — four behaviours with no test that can fail** (PROMPT: "every new guard gets a mutation run"). Reviewer mutations,
       full suite, db up:
       ```
       N2 postgres_rule_repository.set_status_owned  .values(active=active) -> .values(active=False)          562 passed  SURVIVED
       N4 add_rules_use_case  find_duplicate(rule_type, ...) -> find_duplicate(RuleType.IP, ...)            562 passed  SURVIVED
       N8 handler  values_received = len(command.values) if ... -> values_received = 0                       562 passed  SURVIVED
       N9 apply_set_rule_status  ids = command.ids.deduplicated() -> ids = command.ids                      562 passed  SURVIVED
       ```
       N2: no real-SQL test ever **activates** a rule (integration 3, 6 and the repository test all send `False`) — the "activate" half of
       a brief family is unproven against Postgres. N4: no test that a stored **domain/port** duplicate is skipped by its own type, or that
       an IP rule `1.2.3.4` does not block the domain create `1.2.3.4` (`create_domain_ipv4_looking.json`). N8: `values_received` (spec §4
       log field) is asserted nowhere. N9: the status twin of `test_delete_duplicate_ids_are_deduplicated_before_the_statement` is missing.
       **Done when:** new tests only (no existing line changed), each of N2, N4, N8, N9 → red (paste), reverted, `git diff --stat` clean.
    4. **🟢 Low — stale docs and a silent spec/analysis disagreement.** (a) `docs/TESTING.md:153-154` still say `# all 478` and `# 459`
       (live command comments, not dated history — the log's G8 said only dated lines remain). (b) Criterion 15: migration analysis rows
       touched by this spec marked "implemented in spec 21" — §4.3/§5.3 are, but §2 (domains) and §3 (ports), whose Python side spec 21
       implements, are not. (c) Analysis §4.4:189 and §5.4:228 say `missing_ids` logged; spec and code say `not_found_ids` — align the
       analysis to the spec's name (the spec's own rule: a disagreement is a Question, not a silent pick; trivial, so fix and note it).
       **Done when:** `grep -nE "\b(478|459|816)\b" docs/TESTING.md README.md AGENT.md scripts/test-all.*` → only dated history lines
       (paste); §2 and §3 carry the "implemented in spec 21" note; `grep -c missing_ids docs/project9-migration-analysis.md` → 0.
    **Not findings (recorded):** criterion 2's grep returns 3 hits, all comments (disclosed by the implementer; reviewer: executable
    hits 0); `command_type` in logs is extracted before validation but only as a `CommandType` member value (tested, N7 red); `IN (...)`
    instead of `= ANY(:ids)` (same single bound statement); the `cross-spawn` advisory (🟡 Medium in practice: dev-only via eslint and
    jest→execa, prod 0, Node untouched by this spec) stays the implementer's Question for the user.

- **22** — Task 3: migrate the remaining Node.js write endpoints → `ralph/specs/22-task3-node-write-migration.md`
  Promise: `<promise>NODE-MIGRATION-COMPLETE</promise>` · max iterations 30
  - [x] Implemented (Sonnet) - first pass 2026-12-02 (start `4265573`; run by Opus 5.5, the session's model), log entry "SPEC 22 - Task 3"
    in `docs/AI convestion.txt` - unticked by the review below; **re-run for the 3 review findings 2026-12-02 (start `b673910`)**, log entry "SPEC 22 re-run for the 3 review findings"
  - [x] Reviewed (Opus) - re-review of the 3 findings, 2026-12-02: **pass** (reviewed at `9c8bd15`). Findings 1-3 closed: all gates
    reproduced (tsc 0; lint 0 / 4 warnings; jest 449/449, 22 suites; mypy Success / 45; pytest 574 unit + 604 full, `-rw` no warnings;
    pip-audit clean; npm audit 27 = 26 moderate + 1 critical `cross-spawn` dev-only (Question 2, unchanged), `--omit=dev` 0; alembic head);
    no `src/` / contract / dependency change since `27769ce` (diff 0), so the first review's differential run stands; R1, R2, R6, R8 red
    on the **full** suite (1 failed each); reviewer mutations N1 (`extractUserId` returns 1 → 6 red), N2 (status use case `user_id: 1` → 3
    red), N3 (controller swaps only user 4 for 1 → 1 red); 3 reviewer value-object cases pass in both languages (85/85); every logged G6
    command reproduces as written; secrets 0 in tree / history / diff / AI log / fix_plan (both passwords, positive control 1 each).
    Reviewer docs-only fix: analysis §4.3 trailing "(202, the 400s)" reworded.
  - **Review findings (2026-12-02, Opus 5.5 — sent back, 3 findings).** Start of spec = `4265573`; reviewed at `27769ce`. Re-run only
    these three; everything else reproduced and needs no work: all gates (tsc 0; lint 0 errors / 4 warnings; jest 444/444, 22 suites;
    mypy Success / 45; pytest 574 unit + 604 full, `-rw` no warnings; pip-audit clean; npm audit 27 = 26 moderate + 1 critical
    `cross-spawn` dev-only, `--omit=dev` 0; alembic head); outcome-table diff 0 lines; differential `4265573` vs HEAD through the real
    Express app on 76 `POST /ips` + `GET /rules` inputs: **74 identical, 2 = the named exception** (101 / 5000 values → 400); 68 hostile
    inputs on the four migrated routes: every non-202 published nothing, and **all 27 published commands pass Python's
    `parse_rule_command_message` + `to_trusted_command`**; criterion 10 re-run live (own row id 29367: GET 200, DELETE → 503 and the row
    kept, `ids:[0]` → 400; row deleted); implementer mutations 9a, 9b, 9f-status red; reviewer mutations R3 (brokerStartup resolves
    delete under the status key), R4 (`HTTP_ACCEPTED` 200), R5 (`active: true`), Python `ROUTING_SUFFIXES` delete → `rule.status` red;
    every subtotal re-added (README 444, TESTING 444, Python 574).
    1. **🟡 Medium — on four of the five write routes nothing tests that `X-User-Id` reaches `payload.user_id`; a controller that
       ignores the header survives.** `user_id` is the ownership key (rulings 2 / 9: Python scopes every rule SQL by it), and
       `X-User-Id` is the only identity Node has. Every HTTP test of the migrated routes sends `X-User-Id: 1`, and the contract files
       all carry `user_id: 1`; the use-case tests use `USER_ID = 4` but call the use case directly, so the controller → use case hop is
       unpinned. Reviewer mutations, full jest suite, each `const userId = extractUserId(req);` → `extractUserId(req); const userId = 1;`:
       ```
       R1 RulesController.deleteRules   jest exit 0 -> SURVIVED   (444 passed)
       R6 RulesController.updateStatus  jest exit 0 -> SURVIVED
       R2 DomainController.addDomains   jest exit 0 -> SURVIVED
       R8 PortController.addPorts       jest exit 0 -> SURVIVED
       R7 IpController.addIps           RED 1 failed - "carries the X-User-Id header value into payload.user_id" (ipPublishing, P7)
       ```
       Live effect of R1 if it shipped: user 2's `DELETE /rules` would publish `user_id: 1` and Python would delete user 1's rules.
       **Done when:** per migrated route (`POST /domains`, `POST /ports`, `DELETE /rules`, `PATCH /rules/status`) one new HTTP test
       sends a header other than `1` (e.g. `'4'`) and asserts the published `payload.user_id === 4` (new tests only, no existing line
       changed; count arithmetic reported); R1, R2, R6, R8 each → red (paste), reverted, `git diff --stat` clean.
    2. **🟢 Low — G6 rows without the exact command (REVIEW §4a: automatically a finding), and the secret-count row without its
       commands** (carried R1 note from the spec 19 re-review 2: "Counts alone are a send-back next time"). Input Validation, Error
       Leakage, Injection, Path Traversal, XSS, Rate Limiting, CORS, Authentication and Logging carry prose ("unchanged", "tests read fixed
       paths") instead of a command + count or a diff hunk; Sensitive Data gives "password/secret literal pattern -> 0" with no command
       and no whole-tree / history count. The claims are **true** - the reviewer re-ran working forms (secrets: tree 0 / history 0 /
       diff 0 / AI log 0 for both the Postgres and the broker password; `git diff 4265573..HEAD -- node-service/src/adapters/in/http/server.ts`
       / `errorHandler.ts` / `requestHelpers.ts` → 0 lines each; new src regexes 0 with a positive control; fs/path in the src diff 0) -
       the evidence was not pasted. **Done when:** the re-run's G6 pastes, on all 12 rows, the exact command as run and its count (or a
       diff hunk), each grep with a positive control; row 7 pastes the six secret commands (`git grep -c -F -e "$PG" -- . | wc -l`,
       `git log --all --oneline -S"$PG" | wc -l`, `git diff 4265573..HEAD | grep -c -F -e "$PG"`, the same three for the broker password).
    3. **🟢 Low — the migration analysis (ruling 11, "the reviewer checks the implementation against it") has one wrong row and was
       not updated for the Node half.** (a) §3.4 row `` `true`, `"80"`, `80.0` `` says Old HTTP 400 / New HTTP 400. Measured at HEAD:
       raw body `{"values":[80.0],"mode":"blacklist"}` → **202**, published `[80]`, Python `to_trusted_command` Ok - `80.0` is the JSON
       number 80 after `JSON.parse`, so Zod `.int()` accepts it (as before this spec; spec 20 Question 2 recorded the same fact). The
       behaviour is correct and safe; the row is not. (b) §2, §3, §4, §5 still end "Node half: spec 22" - spec 21 review finding 4(b) set
       the precedent that rows a spec implements are marked. **Done when:** §3.4 splits the row (`true`, `"80"` → 400; `80.0` → 202,
       published as `80`, APPLIED); §2-§5 carry "Node half implemented in spec 22 (2026-12-02)"; `grep -cE "Node half(: | \(202, the 400s\) is )spec 22"
       docs/project9-migration-analysis.md` → 0 (today 4; paste).
    **Not findings (recorded):** the implementer's Question 1 (strengthened publish-options literal) - **accepted (A) by the reviewer**,
    see Questions; Question 2 (`cross-spawn`) stays the user's; criterion 11's "5 pre-existing lint warnings" is a spec typo (baseline 4
    since spec 20); `findById` removed as unused (G9, correct: `grep -rn findById node-service/src` → 0); `X-User-Id` accepting `1.5`,
    `-1`, `2147483648` (→ 202, Python drops) is the carried 🟠 High, now on all five routes, still out of scope by the spec.

- **23** — Task 4 (+ optional Task 7): full-system verification, with the user → `ralph/specs/23-task4-7-live-verification.md`
  Promise: `<promise>LIVE-VERIFICATION-COMPLETE</promise>` · max iterations 25 · **needs H4 + H5 first**
  - [x] Implemented (Sonnet) - Part A 2026-12-03 (start `2a75b65`), L1-L9 + cleanup + G1-G10, log entry "SPEC 23 - Task 4". No code change.
  - [x] Reviewed (Opus) - 2026-12-03: **pass** (reviewed at `8c0e38f`). All gates reproduced (tsc 0; lint 0 / 4 warnings; jest 449/449;
    mypy Success / 45; pytest 574 + 604, `-rw` clean; pip-audit clean; npm audit 19 moderate dev-only, `--omit=dev` 0; alembic head). Implementer's
    run verified from the container log (21 outcome lines, L9 ran before L7 - not vacuous). Reviewer re-ran L1-L9 live with own values, stricter on
    L5 (status replay after re-activation: rule stays active - only the ledger can do that), L8 (all three families → 503), L9 (delete + status).
    **Part B observed by the user:** bindings (4) seen; end-to-end status trace with CloudAMQP Get (Nack requeue) + pgAdmin (docker :5433);
    optional Task 7 done (manual `create_rules` applied, compared field by field). Cleanup back to rules 2 / ledger 24 / queue 0.
    Three 🟢 Low carried with reasons (R1 per-scenario counts in prose, totals reconcile; R2 G6 controls must run the same pattern; R3 spec L5
    create-replay cannot discriminate → spec 24). Log entry "SPEC 23 REVIEW: pass".
  - Notes for the reviewer: (1) the dev consumer image was stale (`ModuleNotFoundError: option`) and was rebuilt with `up -d --build`; (2) 🟢 Low - `RULES_NOT_FOUND`
    is logged at `error` level though it is an expected, acked reject (no code change allowed in this spec); (3) `X-User-Id: 2` has no `users` row and Node does
    not check (carried P8 item).

- **24** — Task 5: tests → `ralph/specs/24-task5-tests.md`
  Promise: `<promise>TASK5-TESTS-COMPLETE</promise>` · max iterations 20
  - [x] Implemented (Sonnet) - first pass 2026-12-03 (start `d90923a`), log entry "SPEC 24 - Task 5"; **re-run for the 4 review findings 2026-12-03** (code commit `64a5dc1`), log entry "SPEC 24 re-run for the 4 review findings". Traceability table in `docs/TESTING.md`; +11 tests (Node 454, Python 575 unit / 610 full); mutations M1-M6 (+M5b) red then reverted. No production code change. Unticked by the review below; re-run added the visible-replay test (Python 611 full, repo 1065).
  - [x] Reviewed (Opus) - re-review of the 4 findings, 2026-12-03: **pass** (reviewed at `0a68b2e`). All gates reproduced (tsc 0; lint 0 / 4
    warnings; jest 454/454, 22 suites; mypy Success / 45; pytest 575 unit + 611 full, `-rw` clean; pip-audit clean; npm audit 19 moderate dev-only,
    `--omit=dev` 0; alembic head). Finding 1: R1 → the new visible-replay test red (full suite 4 failed), reviewer mutation N1 (`record_if_new` always
    True at the Postgres adapter) → 11 red; the test leaves rules 2 / ledger 24. Finding 2: every per-bullet count re-measured (98 / 12 / 43 + 24 / 25 /
    12 / 11; 37 = 5 + 8 + 7 + 9 + 8). Finding 3: README re-adds to 454, stale grep → only dated history. Finding 4: every G5/G6 command reproduces as
    logged; M1-M6 re-run by the reviewer, red then green on the same selection, tree clean. Two 🟢 Low carried (Notes). Log entry "SPEC 24 RE-REVIEW: pass".
  - **Review findings (2026-12-03, Opus 5.5 — sent back, 4 findings, all 🟢 Low).** Start of spec = `d90923a`; reviewed at `eef7f99`. Re-run
    only these four; everything else reproduced and needs no work: all gates (tsc 0; lint 0 errors / 4 warnings; jest 454/454, 22 suites;
    mypy Success / 45; pytest 575 unit + 610 full, `-rw` no warnings; pip-audit clean; npm audit 19 moderate dev-only, `--omit=dev` 0;
    alembic head); `git diff d90923a..HEAD -- '*test*' | grep -c '^-.*\(assert\|expect\)'` → 0 (the 4 removed lines are `scripts/test-all.*`
    count comments); src / contracts / deps diff 0 lines, so no differential run is needed; the new tests pass twice in a row and leave no rows
    (rules 2 / ledger 24, as spec 23 left them); 3 reviewer value-object cases pass in both languages (85/85); reviewer mutations R2 (consumer
    pauses on every non-APPLIED outcome) and R4 (`command_type` dropped from the log binding) turn the new consumer test red, R3 (constant
    `operation_id`) turns the five new Node tests red; secrets 0 in tree / history / diff for both passwords (control 1 each in `.env.dev`).
    1. **🟢 Low — the bullet-5 real-DB test's "the redelivery changed nothing" assertion cannot fail for any of the five families.**
       In each row the state after the first delivery is already what a second application would leave (create → `ON CONFLICT DO NOTHING`,
       delete → row gone, status → already inactive). Only the `DUPLICATE` outcome / ledger count discriminate. Spec 23 review R3 (Notes)
       asked spec 24 for a replay whose second effect would be *visible*; the log says "closed by M5b", but M5b removes the ledger entirely.
       Reviewer mutation R1, `apply_set_rule_status_command_use_case.py`: run `set_status_owned` **before** `record_if_new` (effect first,
       then return duplicate - the handler commits a DUPLICATE):
       ```
       pytest -q tests/integration/test_command_handlers_integration.py -k "same_bytes or redelivered"  -> 7 passed   SURVIVED
       pytest -q (full)  -> 2 failed (unit, fakes only: test_a_duplicate_set_status_operation_is_a_no_op_..., test_set_status_records_the_operation_before_...)
       ```
       Against real Postgres nothing proves a replay is a no-op where re-applying would show.
       **Done when:** one new real-DB test (additions only) replays a status command whose second application would be visible: deactivate
       (op A) → activate under a new id (op B) → redeliver op A's **same bytes** → `DUPLICATE`, acked, the rule stays **active**, ledger has A
       and B once each; R1 above → that test red (paste), reverted, `git diff --stat` clean; the bullet-5 row in `docs/TESTING.md` cites it.
    2. **🟢 Low — the traceability table misses criterion 2 and §1 as written, and two of its claims are wrong.** (a) §1 asks for
       `Bullet | Service | Test | What it would catch | Mutation`; the table has no "What it would catch" column. (b) Criterion 2: "counts per
       bullet" - none given. (c) Bullet 1 says "35 rows"; the `it.each` in `writeRoutes.test.ts:195-297` has **37** (5 + 8 + 7 + 9 + 8; the
       file table above it says 37). (d) "bullet 2 had no test that a request gets a fresh id (a constant would have passed)" is false:
       reviewer mutation R3 (`publishNewCommand` returns a constant v4 UUID) → `7 failed`, two of them pre-existing:
       `ipPublishing.test.ts` "gives each accepted request its own operation_id" and the `Publish…UseCases` "each use case gives every command
       its own operation_id"; the bullet-2 row cites neither. (e) Bullet 5 omits the unit tests that pin ledger-first (the only tests R1 turns red).
       (f) Bullet 3 Node: spec §2 asks for the `contracts/commands/valid/` tests "in both suites"; the Node row cites only routing tests (the
       application tests deep-equal each command to its `valid/` file - cite them).
       **Done when:** the table has the five columns, a per-bullet test count that re-adds, 37, the corrected bullet-2 gap sentence with the
       two pre-existing tests in its row, and the rows for (e) and (f) filled.
    3. **🟢 Low — stale README counts the G8 grep missed (the spec 20 review's carried note: re-add the README "Testing" bullets).**
       `README.md` "Testing" Node bullets: 136 + 43 + **155** + 11 + 39 + 6 + 1 + 41 + 6 + 11 = **449** against the stated total 454 -
       "Integration/E2E API tests: 155" should be 160 (`npx jest tests/integration` → 161 = 160 + the 1 broker-unavailable HTTP test).
       `README.md:307` "(measured when it was 155 tests; it is 449 now)" - present tense, stale (the log called it history).
       **Done when:** the bullets re-add to the total (paste the sum) and line 307 says 454; `grep -nE "\b(449|574|604|1053)\b" README.md AGENT.md
       docs/TESTING.md scripts/test-all.*` → only the dated TESTING.md history lines (paste).
    4. **🟢 Low — G5 / G6 evidence that does not reproduce as written (REVIEW §4a: automatically a finding).** Run exactly as logged:
       ```
       G5 / criterion 5  git diff HEAD -- '*test*' | grep -c ...                       -> 0, vacuous once committed (spec: <start>..HEAD)
       Error Leakage     git diff d90923a -- node-service/src/adapters/in/http/errorHandler.ts | wc -l -> 0, but the file does not exist
                         (it is adapters/in/http/middleware/errorHandler.ts)
       Logging           git diff d90923a -- '*.py' '*.ts' | grep -cE '^\+.*(log\.|logger\.)'  -> 1, log says 0
                         (hit: `from structlog.testing import capture_logs` - benign, but the count is wrong)
       Injection         git diff d90923a | grep -E '^\+' | grep -cE 'subprocess|...|open\('    -> 1 now (unscoped: matches the AI log's own text)
       ```
       The Injection and Logging controls run a **different** pattern from the row (spec 23 review R2, in Notes: "controls must run the same
       pattern"). Criterion 4's green lines are missing for M4 and for M5's unit run; M5's green "16 passed" is a different selection from its
       red "-k" run (7). The claims are true (reviewer: middleware diff 0; no new log call in `src`; no new injection sink) - the evidence is not.
       **Done when:** the re-run's G5 uses `git diff d90923a..HEAD`; G6 pastes all 12 rows with commands scoped to code (`-- '*.py' '*.ts'`),
       existing paths, counts that reproduce, a same-pattern control per grep; and each mutation's red and green line is pasted from the same
       selection.
    **Not findings (recorded):** the bullet-4 consumer test is sound (R2, R4 red; checks no pause / no cancel / not stopping); the five new
    Node tests are the only ones that see a per-route constant id at the HTTP layer; `amqp://u:p@127.0.0.1:1/v` in the new consumer test is
    the same dead-address placeholder six existing tests use, not a secret.

- **25** — Task 6: architecture check and close-out → `ralph/specs/25-task6-closeout.md`
  Promise: `<promise>PROJECT9-COMPLETE</promise>` · max iterations 25
  - [x] Implemented (Sonnet) - **re-run for the 4 review findings 2026-12-03 (start `d9d8fd8`, commit `faa1f6f`), log entry "SPEC 25 RE-RUN for the 4 review findings"**; first pass 2026-12-03 (start `47414a9`, docs commit `412945c`; run by Opus 5.5, the session's model), log entry
    "SPEC 25 - Task 6". `docs/ARCHITECTURE.md` (59/59 quoted lines re-checked), CHANGELOG 5.0.0, version 5.0.0, docs, analysis rows marked,
    plan closing section + post-P9 list, full audit. No src / test / contract / dependency change. First pass withheld the promise for the
    `yarl` Question (ruled A and applied in the re-run). Unticked by the review below; re-run ticked it.
  - [x] Reviewed (Opus) - re-review of the 4 findings, 2026-12-03: **pass** (reviewed at `c2daace`). All gates reproduced (tsc 0; lint 0 / 4
    warnings; jest 454/454, 22 suites; mypy Success / 45; pytest 575 unit (×3 alone; one run concurrent with jest failed the load-sensitive
    timing test at 56.96 ms - carried row 24, 13.37 ms alone) + 611 full, `-rw` clean; pip-audit clean ×2; npm audit 19 moderate dev-only,
    `--omit=dev` 0; alembic head; `pip check` clean, yarl 1.25.1). Findings 1-4 closed: the 10 line pairs re-checked with `sed -n`; a reviewer
    probe through the real Express app confirms Zod → `X-User-Id` on all five routes; reviewer mutation R-M1 (`extractUserId` moved above
    `safeParse` in `IpController`) **survives** the 454 tests - exactly post-P9 row 1a's missing precedence tests - and turns the probe red;
    3 reviewer value-object cases pass in both languages (85/85); secrets 0 in tree / history / diff / AI log / fix_plan. src / test / contract
    diff 0. Two 🟢 Low carried (R1 G6 row 1 lists bare file names with the path in a parenthesis; R2 criterion 5's grep counts the AI log's
    own line at HEAD) - both expand and reproduce, see Notes. Log entry "SPEC 25 RE-REVIEW: pass". **Project 9: specs 19-25 all Reviewed.**
  - **Review findings (2026-12-03, Opus 5.5 — sent back, 3 findings, all 🟢 Low).** Start of spec = `47414a9`; reviewed at `25f6752`. Re-run
    only these three (after the user rules on the two Questions below); everything else reproduced and needs no work: all gates (tsc 0; lint
    0 errors / 4 warnings; jest 454/454, 22 suites; mypy Success / 45; pytest 575 unit + 611 full, `-rw` no warnings; pip-audit clean for
    `requirements.txt` and `requirements-dev.txt`; npm audit 19 moderate dev-only, `--omit=dev` 0; alembic head; `test-all.sh` exit 0 "All
    suites passed."); src / test / contract / dependency diff 0 lines; all 53 distinct `file:line` refs in `ARCHITECTURE.md` read back and
    matching; **the Mermaid block parses** (reviewer: `mermaid@11.4.1` + `jsdom@25.0.1` in the scratchpad, `mermaid.parse` → `flowchart-v2`
    OK; a copy with one broken edge → "Parse error on line 40" - the implementer's "not tool-rendered" note is closed); reviewer mutations
    M-A (publisher ignores `basic.return`, the "202 = routed" claim of §4) → jest 10 failed, and M-B (`not_found_*` dropped from the
    partial `message.persisted` line, §5) → pytest 4 failed, both green after restore; 3 reviewer value-object cases pass in both languages
    (85/85); secrets 0 in tree / history / spec diff / AI log / docs for both passwords (control 1 each); version grep → only dated history.
    1. **🟢 Low — the Task 6 diagram draws the brief's order, not the code's: "auth header → Zod". All five write handlers run Zod first.**
       `IpController.ts:14` `safeParse` → `:24` `extractUserId`; `DomainController.ts:14` → `:24`; `PortController.ts:14` → `:24`;
       `RulesController.ts:20` → `:30` (delete), `:65` → `:75` (status). Reviewer probe through the real Express app (`buildTestApp`, a
       recording publisher), no `X-User-Id` header:
       ```
       POST /ips     {"values":[],...}          -> 400 values must contain at least one IP address
       POST /domains {"values":[],...}          -> 400 values must contain at least one domain
       POST /ports   {"values":[],...}          -> 400 values must contain at least one port
       DELETE /rules {"ids":[]}                 -> 400 ids must contain at least one ID
       PATCH /rules/status {"ids":[],...}       -> 400 ids must contain at least one ID
       POST /ips     {"values":["1.1.1.1"],...} -> 400 User ID is required        published 0
       ```
       No security effect (both are 400 before anything is published), but `ARCHITECTURE.md` §1 (`MW --> Auth --> Zod`), §5 row 1 ("Missing
       X-User-Id → 400" - only once the body is valid) and Part D's Task 3 row in `docs/plans/pdf-compliance-plan.md` ("auth → format →
       `operation_id`" ✅) describe an order the code does not have; README's own flow (Zod first) contradicts `ARCHITECTURE.md`. The brief's
       Task 3 numbers "1. Authenticate/authorize … 2. Validate the complete HTTP request format" - whether that list is an *order* is a brief
       ambiguity the loop drew silently (REVIEW §5 "PDF ambiguity") → **Question for the user below.**
       **→ RULED A by the user 2026-12-03 (see Questions); the reorder is a MUST before production.**
       **Done when:** `ARCHITECTURE.md` §1 diagram and §2 / §5 show the code's order (Zod → `X-User-Id`) with the line pairs above, one
       sentence on the brief's numbering, and a visible note "**Production blocker:** identity must be checked before format on every write
       route - see the After Project 9 list"; Part D row 3 in `docs/plans/pdf-compliance-plan.md` states the same; the post-P9 list in
       `docs/plans/project9-ralph-plan.md` gets its **own row** (Authentication & ownership group) "identity before format on all five
       write routes (`extractUserId` before `safeParse`; new HTTP test per route: no header + bad body → `User ID is required`;
       mutation-proven)" marked **🚫 must be fixed before production**, and the list's intro states which rows block production; `CHANGELOG.md`
       `[5.0.0]` "Known, carried" names it as a production blocker; README's production section (near "Current values … production") says
       production must not be deployed before it; every quoted line re-checked. No code change in spec 25.
    2. **🟢 Low — G6 rows that do not reproduce as written (REVIEW §4a: automatically a finding), and controls not pasted (spec 24
       re-review note: "spec 25 pastes each control command verbatim").** Run exactly as logged:
       ```
       row 2  grep -rnE "new RegExp\|= /\^" node-service/src --include=*.ts | wc -l          -> 0   (log: 2; in -E, \| is a literal |)
       row 4  grep -rnE "text\(f\|execute\(f\|f\"(SELECT\|INSERT\|UPDATE\|DELETE)" ... | wc -l  -> 0, and its control as logged -> 0
              (log: control -> 1) - vacuous: the same \| problem, so the row could never find anything
       row 4b grep -rnIE "child_process\|exec\(\|spawn\(\|subprocess\|os\.system" ...           -> 0, cannot match anything as written
       rows 1, 12: paths abbreviated ".../DomainController.ts", ".../handler.py", ".../errorHandler.ts" (G6: never `...`)
       every row: "(control -> 1)" with no control command written out
       ```
       The claims are **true** - reviewer working forms (`|` unescaped): row 2 → 2; row 4 → 0, control 1; row 4b → 0, control 1; row 5 → 1;
       row 6 → 0, control 1; row 12 → 0, control 1; row 1 counts 1/1/1/2, 5, 5, 2, 2 reproduce. (Same class as spec 20 R3, spec 24 R4.)
       **Done when:** the re-run's G6 pastes all 12 rows with commands that reproduce character for character (if the log uses a table,
       put the commands below it, not inside cells that need `\|`), full paths, and every control command written out with its count.
    3. **🟢 Low — the post-P9 list misses two carried items, and the closing table miscounts spec 20.** (a) Spec: "listing every carried item
       from `ralph/fix_plan.md`". Missing: the load-sensitive `test_the_domain_pattern_is_fast_on_hostile_input` (this spec's own Note:
       "Post-P9: more headroom or a relative bound"; `grep -ciE "fast_on_hostile|load-sensitive|timing" docs/plans/project9-ralph-plan.md` → 0)
       and "`PostgresRuleRepository` reads still have no automated Node test" (spec 22 note; `grep -rn PostgresRuleRepository
       node-service/tests | wc -l` → 0; the plan mentions it only at line 150, outside the list). (b) Closing table, spec 20 "3 + 3": the
       AI log has four spec 20 review entries (lines 15581 sent back, 15770 pass, 15826 independent sent back, 16112 pass) → "3 + 4".
       (c) The spec 25 row still says "(awaiting review)".
       **Done when:** two new rows (severity, source) in the right groups; spec 20 reads "3 + 4"; the spec 25 row records this review's three
       findings and why the loop missed them; `grep -ciE "fast_on_hostile|load-sensitive" docs/plans/project9-ralph-plan.md` ≥ 1 (paste).
    4. **Apply the user's ruling A on `yarl` (2026-12-03).** `consumer.py:14` imports `from yarl import URL`; today it arrives only through
       `aio-pika==10.1.1`. **Done when:** `python-rule-service/requirements.txt` has `yarl==1.25.1` with a same-line or preceding comment
       saying why (imported directly by `adapters/inbound/rabbitmq/consumer.py`; also required by aio-pika); `grep -n "^yarl==" requirements.txt`
       pasted; `venv/Scripts/python -m pip install -r requirements.txt` → no change / no conflict (paste); `pip-audit -r requirements.txt` clean;
       full gates G3 green; the dev image rebuilt (`up -d --build python-rule-service`, AGENT.md) or "not needed - container not used this
       pass" stated; CHANGELOG 5.0.0 "Added" names `yarl` with its reason; post-P9 list row #18 marked done; the Blocked entry removed.
       This is the only dependency change authorised.
    **Not findings (recorded):** the README "Testing" bullets add to 453 + "plus 1 HTTP test" = 454 (checked); migration-analysis rows without
    a spec number are "what it does today" snapshot tables and "unchanged" rows (correct); `docs/plans/project9-ralph-plan.md:44` and
    `pdf-compliance-plan.md:15` keep `4.0.0` as dated history (correct); the implementer withheld the promise for the open `yarl` Question
    exactly as spec 25's header requires.

---

## Human / pre-loop prerequisites

| # | Step | Status |
|---|---|---|
| H1 | Commit or stash the pending edits on `feature/reliable-processing`; cut `feature/complete-commands` from its tip | ✅ done by the user 2026-11-22 (commit `4ad9a78`) |
| H2 | Approve each micro plan as it is written | specs 19, 20 ✅ 2026-11-22 · spec 21 ✅ 2026-11-22 · specs 22–25 written 2026-11-22, user reviewing — may still change · **specs 19–22, 24, 25 amended 2026-11-22 after the spec 19 review, at the user's request** ("Frozen code stays frozen": spec 19 §6 guard + outcome table, 20 c15, 21 c10b, 22 c10b, 24 bullet 3, 25 closing section) — **✅ amendments approved by the user 2026-11-22**, incl. reading ruling 20 as "handler *behaviour* unchanged" (an interim guard is a code change that keeps behaviour) · **spec 22 amended 2026-12-02 with the 100-item bound** (spec 21 review ruling; §5, §7, c5b, c9(f)(g), c10b, Out of scope; `values_too_many_ip/domain.json` added; no `limits.json`, the too_many files are the shared contract) — **✅ approved by the user 2026-12-02** |
| H3 | Docker Desktop running | ⏳ each session |
| H4 | Create bindings `<prefix>.rule.delete` / `.rule.status` (dev + `-prod`) in the CloudAMQP UI — guided walkthrough | **dev ✅ 2026-11-22 14:45** — `noammazouz.rules` bound from `firewall.commands` with `noammazouz.rule.create|delete|status` (seen in the management UI: Bindings (4), queue empty, 0 consumers, `expires` 28 days); **prod: no `noammazouz.rules.prod` queue exists** (Queues list shows only `noammazouz.rules`, 2026-11-22 14:47) — nothing to bind, skipped by the user's decision ✅ |
| H5 | Queue empty, bindings present (28-day idle expiry) | ✅ 2026-12-03 — seen by the user in the UI: Bindings (4), create/delete/status from `firewall.commands`, Ready 0 |
| H6 | End-to-end trace with CloudAMQP + pgAdmin; optional Task 7 | ✅ 2026-12-03 — status trace + optional Task 7 done by the user (spec 23 review) |

Audit baseline measured 2026-11-22 (planning session): `npm audit --omit=dev` **0**; full `npm audit`
**26 moderate**, all dev-only (jest/nodemon transitive `glob` / `minimatch`; the offered fix is a
breaking `--force` downgrade); `pip-audit -r requirements.txt` **clean**.
**Re-measured 2026-12-02** after the user-approved `npm audit fix` (no `--force`; `package-lock.json` only, 18 entries, all dev, 0
production): full `npm audit` **19 moderate**, dev-only (`glob` / `minimatch` via nodemon and test-exclude, fix still a breaking
`--force`); `--omit=dev` **0**; `cross-spawn` 7.0.6 → 7.1.2, the critical is gone. This is the baseline from spec 23 on.

## Blocked

Append here when an item cannot proceed: what you tried, the exact error, and what you believe is
needed. Then stop **without** emitting a completion promise.

(Spec 25, 2026-12-03: the promise was withheld while the `yarl` and Task 3 order Questions waited on the user. Both were ruled A the same day
and applied in the spec 25 re-run (review findings 1 and 4); no Question is open. Entry resolved.)

(Spec 21 re-run, 2026-12-01: blocked on review finding 1's ruling - **resolved the same day**, the user ruled A with a bound of 100; see Questions. The re-run may proceed.)

(Spec 20 reviewed - pass, 2026-11-23. Question 1, `Domain.parse_trimmed`, was ruled A by the user 2026-11-23.)

(Spec 21, iteration 1 2026-12-01: Docker Desktop was down - resolved the same day, the user started it and the loop brought the `db` container up; entry removed.)

(Earlier note: Spec 19 iteration 1's Docker Desktop blockage was resolved 2026-11-22 - the dev db has been up since; entry removed in the re-run for review finding 6.)

## Questions

Append here when a brief is genuinely ambiguous and the reading changes the structure of the work.
Continue with the rest of the spec rather than guessing.

- **Carried from Project 8 — the user's decisions, deferred until after Project 9 (memory, 2026-11-04):**
  (1) Should Node log the error code alone for client-value errors (`INVALID_IPV4`, `INVALID_DOMAIN`,
  `INVALID_TYPE` can forge a log line in the dev format)? (2) A malformed/oversized JSON body returns
  500 and skips the rate limiter (`server.ts` runs `express.json()` first) — 🟡 Medium. **Spec 22
  touches the controllers that raise `INVALID_DOMAIN`/`INVALID_PORT`;** it must not make either worse,
  and must say so in its G6 Logging row.

- **Spec 19, migration analysis - open points (2026-11-22, review finding 3).** (1) `[5, 5]` answers `207` with an
  empty `notFound` today; decided by spec 21 §1 "Duplicate ids in one command" (de-duplicated before the
  statement, user-approved 2026-11-22) - now rows in analysis §4.3 / §5.3 / §4.4 / §5.4. No open question.
  (2) Zod `deleteRulesSchema` / `updateStatusSchema` accept any integer today (`0`, `-1`, `2147483648` reach the
  db as "not found"); ruling 6 makes them `400` - deliberate tightening, listed in §4.3. No open question.
  (3) Python `str.strip()` vs JavaScript `trim()` strip different characters (``-``, ``, U+FEFF) -
  **spec 20 must diff them on hostile input before declaring domain equivalence** (carried to spec 20).

- **Spec 19 (2026-11-22, iteration 3) - the discriminated create payload contradicts "handler diff is
  imports only + existing tests unchanged" (criterion 6).** With `payload` discriminated on `type`, Pydantic
  puts the tag in the error location: `payload.mode` becomes `payload.ip.mode`. Two existing handler tests
  (`test_rabbitmq_handler.py:145` and `:375`) assert `'payload.mode' in message`, so they go red.
  A third, `test_rabbitmq_messages.py::test_rejects_an_unknown_payload_type`, uses `type: "domain"` as its
  *invalid* example, which this spec makes valid. Fixing any of them means either editing `handler.py`
  beyond imports (strip the tag from the loc) or editing test assertions/inputs - both forbidden by the
  spec/PROMPT as written. Options: (A) `parse_command` strips the discriminator tag from the reported
  location (one-line handler change; diagnostics stay `payload.mode`) and the domain test input becomes
  `"icmp"`; (B) tests accept `payload.ip.mode`. Recommend A. **→ RULED B by the user 2026-11-22**
  (reviewer's recommendation after the review: no filter code, no tag list to keep in sync, the path
  names the failing branch; same security either way — paths only, an unknown tag never appears in the
  path). Applied as spec 19 review finding 7. **Applied as B in the re-run (review finding 7): no filter, no tag list; the two assertions changed to `payload.ip.mode`.** The new models, `routing.py`, `routing_key_for` and `publish_raw.py --command-type` are committed (`32726d0`); the dev db is up.

- **Spec 19 review (2026-11-22, Opus) — RESOLVED the same day:** at the user's request ("make sure this
  never happens again") the guard option was written into spec 19 §6 together with the outcome table;
  the alternative below is not taken. The union-tag **location** question above (A/B) was ruled B by the user the same day.
  Original text kept for the record: Review finding 1
  shows the conflict above is bigger than error locations: widening `CreateRulesMessage` makes today's
  handler *accept* domain/port creates (one is written as an IP rule). Spec 19 cannot keep both
  "handler diff is imports only" (criterion 6) and "no behaviour change" (criterion 13, ruling 20).
  Reviewer's recommendation: **ruling 20 wins** — allow a small handler guard (after parsing, a
  `create_rules` whose payload is not `CreateIpRulesPayload` → `ApplicationError("INVALID_MESSAGE",
  "Message failed validation at: payload.type.")`, fixed text), removed by spec 21 when dispatch lands;
  and keep option A for the locations, but derive the tag set from the models/enums instead of the
  hand-written `_UNION_TAGS` literal (a fourth create type would otherwise need an edit in two places).
  Alternative: give the handler its own IP-only Pydantic model until spec 21 (no guard, but a second
  copy of the IP payload shape). **User to choose; the implementer applies it in the re-run.**

- **Spec 19 re-review (2026-11-22, Opus) — `yarl` is imported directly but not declared (🟢 Low, carried, user to
  decide).** The first-pass mypy fix (`7f5acf4`) added `from yarl import URL` to
  `adapters/inbound/rabbitmq/consumer.py:14` and wraps the URL (`RobustConnection(URL(self._url))` — behaviour-neutral:
  aio-pika converts a `str` with `URL()` itself). `yarl` is not in `requirements.txt`; it arrives only as a transitive of
  `aio-pika==10.1.1` (installed 1.25.1, AI log line 7513), so it is audited (`pip-audit -r` resolves transitives) but
  unpinned and undocumented — FIREWALL_RULES "Dependencies": *document why each dependency is needed*. Not a send-back:
  PROMPT.md makes any dependency line a Question. Options: (A) pin `yarl==1.25.1` in `requirements.txt` with a why-comment
  (aio-pika's own `RobustConnection(url: URL)` signature); (B) leave it transitive and record it in the README
  dependency list. **Recommend A** (one line, and the direct import is then explicit). Not blocking spec 19.
  **→ RULED A by the user 2026-12-03** (after the spec 25 review): pin `yarl==1.25.1` in `python-rule-service/requirements.txt` with a
  why-comment. Applied in the spec 25 re-run (review finding 4).

- **Spec 20 (2026-11-23) - Question 1: `a.com\n` is VALID for Node's `Domain` but spec 19's contract file says the
  domain layer rejects it.** `contracts/commands/invalid/domain_trailing_newline.json` is `rejected_by: domain`,
  `INVALID_DOMAIN`; the migration analysis (§ line 100) says Node trims first (`trim()` strips `\n`) so the value is
  valid, and spec 20 Part B says Python's `Domain.parse` must equal Node's. Spec 20 criterion 11/12 (every
  `rejected_by: domain` example converts to `Err`) and Part B (value-object contract case "trailing `\n`" valid) cannot
  both hold with a single rule, and the spec forbids editing `contracts/commands/`. **Applied (no contract file touched):**
  `Domain.parse` = Node's `Domain` (trims; the shared contract proves it); a second entry, `Domain.parse_trimmed`, rejects
  surrounding whitespace, and `to_trusted_command` uses it for queue messages - reasoning: Node's Zod `.trim()` runs before
  publishing, so whitespace on the queue means a non-Node producer, and spec 19's models are strict for the same reason.
  Alternative: change the contract example to a valid one (then `parse_trimmed` and its tests go, one file moves, the
  spec 19 outcome-table row for that file keeps `INVALID_MESSAGE` because of the interim guard). **User to choose; spec 21
  inherits whichever is ruled.** Not blocking.
  **Reviewer note (2026-11-23, Opus):** confirmed a **spec defect** — spec 19's `domain_trailing_newline.json` ("a.com\n" rejected by
  the domain layer) contradicts spec 20 Part B ("trailing `\n`" valid, Python == Node) and migration analysis §2.4. Two facts for the
  ruling: (a) Node's Zod `.trim()` runs before the use case, so a conforming producer never sends surrounding whitespace — either
  option is safe against Node; (b) with `parse_trimmed`, production code calls only `parse_trimmed`; `Domain.parse` (the one the
  cross-language contract proves equal to Node) is reached only by tests and through `parse_trimmed`'s delegation, so the equivalence
  proof still covers the format rule. **Recommendation: keep option A (`parse_trimmed`, as applied)** — strict at the queue, as
  spec 19's models are; if chosen, amend analysis §2.4 to say "Node trims; a queue message with surrounding whitespace is `INVALID_DOMAIN`".
  Spec 21 must not start before the user rules.
  **→ RULED A by the user 2026-11-23** (after a web + repo check: OWASP "all validation failures should result in input
  rejection"; RFC 9413 §2.1 "ignoring faulty or ambiguous input is almost always the incorrect solution" and §5 "early
  implementations … closely follow specifications"; repo precedent `CHANGELOG.md:123-126`, Python's lenient `$` accepting
  `"9.9.9.9\n"`). Keep `Domain.parse_trimmed` for queue messages and `Domain.parse` == Node's `Domain`;
  `contracts/commands/invalid/domain_trailing_newline.json` stays as it is (no spec amendment needed). Migration analysis §2.2 / §2.4
  amended the same day. **Spec 21 must call `to_trusted_command` (→ `parse_trimmed`), never `Domain.parse`, on queue values;
  spec 22 must publish domains normalized (its criterion 6) - otherwise a request Node trims and accepts would 202 and then be
  rejected by Python.** Accepted nuance: the queue rule is strict on whitespace only; upper case is still lower-cased (identical in
  JS and Python for ASCII, the only characters the regex admits).
- **Spec 20 (2026-11-23) - Question 2 (🟢 Low): JSON number spelling.** `80.0` is `80` to Node (`JSON.parse`), a `float` to
  Python (`json.loads`) - rejected by `Port.parse` and by spec 19's strict model. The shared contract file avoids such
  cases (`8080.5` only). Nothing publishes `80.0` (Node serialises `80`). Recorded, no action unless the user wants it
  pinned in the contract.

- **Spec 21 (2026-12-01) - NEW npm advisory, 🟠 High as a rule, dev-only (user to decide).** `npm audit` -> 27 vulnerabilities
  (26 moderate, **1 critical**); baseline was 26 moderate. The new one: `cross-spawn` 7.0.0-7.0.6 "Command injection on Windows when
  spawning batch files" (GHSA-ghv9-86vm-4v8m), a **transitive dev dependency**; `npm audit --omit=dev` is still **0**, and no src code spawns
  anything. `npm audit` says "fix available via `npm audit fix`" (lockfile only, not `--force`). Not applied: Node dependencies are
  outside spec 21 and a lockfile change is a dependency change (PROMPT: any other new dependency is a Question). Options: (A) run
  `npm audit fix` in a small chore commit before spec 22 (recommended - non-breaking, and spec 22 changes Node tests anyway);
  (B) leave until Project 9 closes. Spec 22's G6 must report the count either way.
  **→ RESOLVED 2026-12-02: the user chose A** (after spec 22's review) - see Question 2 under spec 22.

- **Spec 21 review (2026-12-01, Opus) — oversized commands loop forever (spec defect; user to rule before the spec 21 re-run).**
  A statement with more than 65 535 bind parameters fails with `OperationalError`, which the P8 table classifies as temporary →
  requeue + pause → redelivered → the same failure, forever (review finding 1; probe: delete of 65 535 ids, create of 11 000 ports;
  11 000 ports is a 66 KB HTTP body, under Express's 100 KB default, so reachable from `POST /ports` once spec 22 lands). Spec 21 keeps
  "caps on ids/values length" out of scope as a carried P8 item (user decision 2026-11-04: fixed after P9). Options:
  (A) **bound the arrays at the contract** — `max_length` on `values` / `ids` in Python's `messages.py` (→ `INVALID_MESSAGE`, never
  reaches SQL) and the same bound in Node's Zod in spec 22 (→ 400), e.g. 1 000; one contract example per family. Pulls the carried
  item forward only for these paths.
  (B) **classify the parameter-limit error as permanent** in `outcomes.py` — matches driver message text (fragile across psycopg
  versions) and changes the P8 classification table.
  (C) **chunk the statements** in the repository — keeps one transaction, no limit, but unbounded work per message stays carried.
  **Reviewer's recommendation: A** (validation at the boundary is FIREWALL_RULES' own rule; a fixed limit is also the cheapest
  rate-of-work control; both services reject the same input). The bound value is the user's choice.
  **→ RULED A, bound 100 items per request, by the user 2026-12-01** (after discussing the cost with the reviewer). Reasons: a create
  does one `find_duplicate` round trip per value - measured 0.16 s for 100 / 0.92 s for 1 000 on local Docker; published round trips
  are 0.5-2 ms local, 5-20 ms across a network, so 1 000 could take 5-20 s remotely while 100 stays around 1 s; 100 is ~100x under the
  65 535-parameter ceiling for create (6 params per row). It is a **per-request** bound, not a per-customer quota: totals stay unlimited;
  with Node's limiter (100 requests / 15 min / client IP, `env.ts:536-537`) one client can add up to 10 000 values per 15 minutes.
  Applies to `values` (all three create types) and `ids` (delete, status), counted as sent. **Spec 22 must add the same bound to Node's
  Zod schemas (`.max(100)` → 400)** so Node never 202s a command Python rejects (same principle as ruling 6) - spec 22 needs this
  amendment, approved by the user, before it starts. Carried for after Project 9: one-query duplicate check
  (`WHERE value = ANY(...)` instead of one SELECT per value) - would allow a larger bound if bulk imports are ever needed.

- **Spec 21 re-run (2026-12-01) - two existing tests contradicted the user's bound and were edited in place (🟢 Low, reviewer to confirm).**
  `test_rabbitmq_handler.py::test_not_found_ids_are_capped_at_fifty_in_the_log_but_counted_in_full` sent 120 missing ids (now a contract rejection at 101+):
  changed to 99 missing + 1 owned (`not_found_count` 120 -> 99); the 120-id cap is pinned on the shared log helper in
  `test_command_bounds_and_log_pins.py`. `test_rule_command_messages.py::test_a_large_ids_list_parses_without_a_cap` (a measurement of the carried
  "unbounded sizes" note) became `test_a_huge_ids_list_is_rejected_by_the_cap_without_a_slowdown`: same 100 000-id body and time guard, the assertion
  is now `pytest.raises(ValidationError)`. PROMPT.md names no replacement for either; neither was avoidable once finding 1's bound landed. Options if the reviewer
  disagrees: (A) keep as done; (B) delete both and rely on the new file (needs a PROMPT.md permitted-replacement line).
  **→ Reviewer (2026-12-01, Opus): A, accepted.** Both old inputs run at HEAD give exactly the outcome the user ruled (121 ids / 100 000 ids →
  `INVALID_MESSAGE`); each test keeps its claim; the 120-id cap moved to the shared helper and is mutation-proven (R5). Review finding 1's
  "Done when" said "no existing row changed" and did not foresee these two tests - a reviewer omission, not weakening. The user may overrule.

- **Spec 22 (2026-12-02) - Question 1 (🟢 Low, reviewer to confirm): one existing publisher assertion was strengthened, not on the
  named-replacement list.** `RabbitMqCommandPublisher.test.ts` "publishes persistent, JSON-typed messages and awaits confirmation"
  pinned the publish options exactly (`toHaveBeenCalledWith(..., { persistent: true, contentType: 'application/json' })`). Spec 22 §3
  requires `mandatory: true` + `messageId`, so the exact-match literal now also lists those two fields; the original two are asserted
  unchanged. Strictly stronger, no input changed - but PROMPT's spec-22 list names only the four routes' HTTP tests, the four use
  cases and the repository writes. Alternative was `objectContaining` (weaker). The user may overrule.
  **→ Reviewer (2026-12-02, Opus): A, accepted.** The two original fields are still asserted with the same values, the input is
  unchanged, and the literal only gains the two fields spec 22 §3 requires; reviewer mutation 9a (`mandatory` removed) turns exactly this
  test red, so it now guards the new requirement too. Not weakening. The user may overrule.
- **Spec 22 (2026-12-02) - Question 2 (🟠 by npm's rating "critical", dev-only in practice): cross-spawn advisory escalated.**
  `npm audit` -> "27 vulnerabilities (26 moderate, 1 critical)"; the critical is cross-spawn 7.0.6 ("Command injection on Windows
  when spawning batch files") via eslint and jest -> execa - the same package spec 21's Question rated High. `--omit=dev` 0;
  `fixAvailable: true`. A lockfile bump is a dependency change outside the loop's authorization - user to decide (e.g.
  `npm audit fix` without `--force`, then the full gates).
  **→ RESOLVED 2026-12-02 by the user: `npm audit fix` (no `--force`) applied.** `package-lock.json` only (`package.json` unchanged),
  18 entries changed, all `dev`, 0 production: `cross-spawn` 7.0.6 → 7.1.2, `eslint` 10.14.0 → 10.16.0, `@typescript-eslint/*`
  8.72.1 → 8.74.0, `@eslint/config-array` 0.23.5 → 0.23.7, `glob` 13.0.6 → 13.0.7, three nested `minimatch@11.0.10` and
  `@isaacs/nonrecursive-glob-match@1.1.0` added. `npm audit` 27 → **19 moderate**, 0 critical; `--omit=dev` 0. Full gates green
  (tsc 0; lint 0 errors / the same 4 warnings; jest 449/449; mypy Success / 45; pytest 574 + 604; pip-audit clean; alembic head).

- **Spec 25 review (2026-12-03, Opus) — is the brief's Task 3 list an order? (🟢 Low, user to decide before the spec 25 re-run).**
  The brief's Task 3 says "For each write request: 1. Authenticate/authorize according to the existing API rules. 2. Validate the complete
  HTTP request format. 3. Create operation_id …". All five write handlers check the format first and read `X-User-Id` second (review
  finding 1; the order since P7 for `POST /ips`, copied to the four routes in spec 22). Effect today: with a bad body **and** no header,
  the client gets the format message instead of "User ID is required" - both are 400 before publishing, so nothing is lost or written.
  Options: (A) **document the code's order** in `ARCHITECTURE.md` / Part D, read the brief's list as the steps every request passes (not
  a sequence), and put "identity before format" into the post-P9 auth rewrite (#1), where it starts to matter (an unauthenticated caller
  should get 401, not schema feedback); (B) **reorder now** - `extractUserId(req)` before `safeParse` in the five handlers, new HTTP tests
  pinning precedence per route, a spec 25 amendment for a code change in the close-out. **Reviewer's recommendation: A** - the header is not
  authentication yet ("existing API rules"), the observable difference is one error message, and the real fix belongs with the auth design.
  **→ RULED A by the user 2026-12-03, with a condition: the reorder (identity before format on every write route) is a MUST before
  production** - a release blocker, not an optional post-P9 improvement. Applied in the spec 25 re-run (review finding 1, A branch).

## Notes for the next iteration

### From the spec 25 re-review (2026-12-03, pass)

- **R1 (🟢 Low, carried): G6 row 1** writes `grep -c "safeParse" node-service/src/adapters/in/http/controllers/IpController.ts DomainController.ts
  PortController.ts RulesController.ts` with "(each with the path …)" - as typed, three "No such file or directory". Full paths → 1, 1, 1, 2 as logged.
- **R2 (🟢 Low, carried): a grep over `docs/` matches the AI log's own text** once the entry is committed (criterion 5: 0 at `faa1f6f`, 1 at HEAD).
  Exclude `docs/AI convestion.txt` from such greps, or paste the commit the count was taken at.
- **Post-P9 list:** row 1a has no FIREWALL_RULES severity (only 🚫; the re-run log calls it "🟠 High as a rule", the first review rated the order
  🟢 Low); row 1 (unauthenticated `X-User-Id`) was marked a production blocker by the implementer under "High: fix before release" - the user
  ruled only on 1a, confirm 1; rows 24 and 25 sit between 18 and 19.
- **The load-sensitive timing test reproduced in this review** (56.96 ms while jest ran in parallel; 13.37 ms alone) - post-P9 row 24 is real;
  until it is fixed, run the Python and Node suites one after the other, not concurrently.
- **Row 1a's tests are confirmed missing by mutation:** moving `extractUserId` above `safeParse` in `IpController` leaves all 454 Node tests green.

### From the spec 25 re-run (2026-12-03)

- **`ralph/PROMPT.md:68` still draws "Node: auth header → Zod format check → operation_id"** (the brief's picture). The code runs Zod first
  (user ruling A, 2026-12-03). Not edited - the driver prompt is the user's file; reconcile it when the identity-before-format reorder lands.
- **G6 in a plain-text log:** commands outside tables, each grep with a same-pattern control on a planted `printf` sample - this made every
  zero-count row non-vacuous and is cheap. The `\|` escape belongs only inside a Markdown table cell, never in a command.
- **Mermaid check recipe needs `pathToFileURL`** on Windows: `import(pathToFileURL(require.resolve('mermaid')).href)`.
- **Dev image** was rebuilt with `docker compose ... build python-rule-service` (build only, not started) so the consumer is not run against the live queue.

### From the spec 25 review (2026-12-03, sent back)

- **Mermaid can be checked without installing anything in the repo:** `npm install --ignore-scripts mermaid@11.4.1 jsdom@25.0.1` in a
  scratchpad folder, a script in a *different* folder resolving both with `createRequire` (ESM ignores `NODE_PATH`), `mermaid.parse(text)`
  under a jsdom `window` → `{"diagramType":"flowchart-v2"}`; run a broken copy as the control.
- **G6 in a plain-text log: write commands outside table cells.** Escaping `|` as `\|` inside a cell turns every `grep -E` alternation
  into a literal pipe - three rows of this spec's audit could not match anything as written.

### From spec 25 (2026-12-03)

- **`test_value_objects.py::test_the_domain_pattern_is_fast_on_hostile_input` is load-sensitive** (🟢 Low): one `test-all.sh` run failed it at
  71.7 ms (bound 50 ms) while the machine was loaded (Python half 31.7 s vs ~13 s); alone it measures 25-35 ms (5 runs), and the next two
  `test-all.sh` runs passed. This is most likely spec 22's unexplained "1 failed, 601 passed". Not changed (no named replacement). Post-P9:
  more headroom or a relative bound.
- **Mermaid in `docs/ARCHITECTURE.md` not tool-rendered** (no `mmdc`; installing it would be a new dependency) - reviewer: confirm in a preview.
- **New 🟢 Low from the audit:** CORS `allowedHeaders` omits `X-User-Id` (`server.ts:30`) - post-P9 list #4.

### From the spec 24 re-review (2026-12-03, pass)

- **G6 controls must be written out in full (🟢 Low, carried).** Spec 24's re-run abbreviated the control column (`<same pattern>`, `<same file>`,
  `...`); PROMPT G6 forbids `...`. Every one expanded and reproduced, so not a send-back - spec 25 pastes each control command verbatim.
- **`docs/TESTING.md` Task 5 bullet-5 row** says "Python (real DB)" but also cites 4 unit tests with fakes - spec 25: "Python (real DB + unit)".
- **Mutation harness trap (Node):** `if (false && !parsed.success)` breaks Zod's type narrowing and gives a compile error ("0 total"), not a red.
  Use a runtime-false guard that keeps narrowing, e.g. `if (!parsed.success && Date.now() < 0)`.

### From the spec 23 review (2026-12-03, pass)

- **Spec 24 (idempotency test):** replay a command whose second effect would be *visible* (e.g. deactivate → re-activate with a new id →
  replay the deactivate; or replay a delete). A create replay proves nothing by row counts - `ON CONFLICT DO NOTHING` gives the same counts
  with no ledger (review R3).
- **G6 positive controls must run the same pattern as the row's grep** (review R2) - a control with a different pattern only proves the path.
- **Spec 25 docs:** AGENT.md "src/ is bind-mounted ... without a rebuild" holds for `src/` only; a `requirements.txt` change needs
  `up -d --build` (spec 23's stale image crash-looped on `ModuleNotFoundError: option`). README pgAdmin note: connect to `localhost:5433`
  (the user's machine also runs a native Postgres 18 on 5432 with an old drizzle-built `firewall_dev` lacking `processed_operations`).
- **`RULES_NOT_FOUND` logs at `error`** although it is an expected, acked reject (implementer F2) - spec 24/25 or post-P9.
- **Windows:** stopping a backgrounded `npx ts-node` shell leaves the node child listening - kill by port (`netstat -ano`, `taskkill /T /F`).

### From spec 22 (2026-12-02)

- **Spec 23 needs the dev bindings for all three keys** (H4 dev ✅). A missing binding is now a 503 by design (ruling 8) - if a live
  write answers 503 "Command could not be routed to the message queue", check the binding before anything else.
- **`errorHandler.ts` keeps `NotFoundError` / `ConflictError` branches nothing raises any more** (repository writes gone). Harmless;
  spec 25's architecture check may delete them (and the two error classes if unused).
- **`PostgresRuleRepository` reads still have no automated Node test** - spec 22 proved `GET /rules` live on the real db (log).
  Spec 24 (Task 5) could add one behind the db-up integration split, if wanted.
- **One baseline Python run at `4265573` showed "1 failed, 601 passed"** and did not reproduce in the next two runs (602 passed);
  the failing test was not captured. Likely the ReDoS timing test (it printed 52-57 ms). Watch for it.
- **`docker-compose.dev.yml` python-test mounts only `./python-rule-service`** (carried from the amendment notes): the new
  `test_routing_key_contract.py` resolves `contracts/` via `parents[3]` like `test_command_contract.py`, so in that container it
  likely cannot find the file either. Host runs are green.
- **Stale `.git/worktrees/base`** (empty metadata from a scratch worktree; prune hits "Permission denied", OneDrive lock). Safe to delete.

### From the spec 21 re-review (2026-12-01, pass)

- **Spec 22 is not yet amended for the bound.** `grep -nE "max\(100\)|\b100\b|too_many" ralph/specs/22-task3-node-write-migration.md` → 0
  lines. Before spec 22 runs, the spec writer adds: Zod `.max(100)` on `values` (ip / domain / port) and `ids` (delete / status) → 400, counted
  before de-duplication; the three `contracts/commands/invalid/*_too_many*.json` in Node's contract run; a mutation removing `.max(100)` → red;
  the user approves the amendment (H2).
- **Interim gap until spec 22 (🟢 Low, branch-only):** `POST /ips` with 101+ values → Node 202, then Python `REJECTED INVALID_MESSAGE` - a command
  lost after a 202. Nothing is deployed; spec 22's `.max(100)` closes it. Spec 23 must not run before spec 22.
- **The brief PDF could not be read in the review session** (Read needs `pdftoppm`; not installed). Spec 21's verbatim quotes were used. If later
  reviews need the PDF, the user can install poppler or paste the task text.

### From the spec 21 re-run (2026-12-01)

- **Spec 22 must add `.max(100)` to Node's Zod schemas** (`values` for ip / domain / port, `ids` for delete and status) and the three new
  `contracts/commands/invalid/*_too_many*.json` files belong in Node's contract run too (→ 400). Constant on the Python side: `MAX_ITEMS_PER_COMMAND` in `messages.py`.
- **The bound applies to the list as sent**, so `[1, 2] * 50 + [1]` (101 entries, 2 distinct) is rejected - Node must count before de-duplicating too.
- **`message.rejected` for `RULES_NOT_FOUND`** now carries `not_found_count` / `not_found_ids` (all requested ids, repeats removed, none matched) / `not_found_truncated`.
  `handle_message` binds `command = None` before the `try` so that branch can read the ids.
- **Test files still outside the mypy gate** (`mypy tests/unit/test_command_bounds_and_log_pins.py` -> 10 errors, same class as the carried note); unchanged policy.

### From spec 21 (2026-12-01)

- **Handler error locations gained a prefix:** the handler parses the whole `RuleCommandMessage` union, so a create's bad mode is reported at
  `create_rules.payload.ip.mode` (was `payload.ip.mode`); an unknown/missing `command_type` is reported at the union's own location.
  Paths only, no value; the two tests that assert it use `in`. Docs that quote the old path: none found by grep.
- **`user_id: 2147483648` is closed:** probed on the real db, create / delete / status -> `REJECTED`, `nack(requeue=False)`, `error_type=DataError`
  (int4 overflow is a permanent DataError). Test-pinned? No dedicated test (the probe is in the log); spec 24 may add one.
- **`main.boundary.parse_ip_values` is no longer used by the handler;** it stays for `scripts/verify_task4.py` (spec 21 §4).
- **`ErrorCode.RULES_NOT_FOUND` is now raised** (delete / status); `EMPTY_VALUES` / `EMPTY_IDS` are still defensive-only.
- **`routing.command_type_of` is now exhaustive** (`match` + `assert_never`) - the carried note from specs 19/20 is closed.
- **`IPv4Address.parse` / `Domain.parse` typed `str` but documented "never raises"** (carried 🟢 Low from spec 20) - still open; the handler
  reaches them only through strict Pydantic strings.
- **The delete / status statements use `id IN (...)`** (SQLAlchemy `in_`), not `= ANY(:ids)` as the spec text sketches - one statement, bound
  parameters, no string SQL; no behaviour difference. Unbounded `ids` lists are still carried (not measured against a very long `IN` list this pass).
- **Spec 22 needs:** Node must publish domains normalised (spec 20 ruling A) and must use routing keys equal to `settings.routing_key_for`.

### From the spec 20 re-review (2026-11-23, pass)

- **G8 must re-add the README "Testing" bullet subtotals, not only grep old totals (🟢 Low, fixed by the reviewer).** Spec 20 pass 1
  changed the README total (256 -> 318) but left "Domain layer: 54"; three passes and two reviews missed it because every stale grep
  looked for *old totals*. Now 136 + 59 + 58 + 11 + 27 + 5 + 1 + 41 = 338. Spec 22 changes Node counts heavily: re-add this list.
- **`user_id: 2147483648` is still APPLIED by today's handler** (differential probe, fake repository - identical before/after spec 20).
  Spec 21 reaches real SQL with it: classify the `int4` overflow as permanent (`REJECTED`), as noted under the spec 19 review.
- **Model split (informational):** spec 20 re-run 2 (`53e5b9b`) was implemented by Opus 5.5 at the user's choice; this review ran in a
  separate fresh session.

- **Test files are not type-checked (🟢 Low, found 2026-11-23, spec 20 re-run 2):** `mypy` on `tests/unit/test_conversion.py` reports `Need type annotation for "result"` at the `_non_empty([], ...)` line (pre-existing: line 131 at `da7285f`). The G3 gate is `mypy src`, so nothing is red; if tests ever join the gate, annotate it (`result: Result[NonEmptyList[int], ApplicationError]`).

### From spec 20 (2026-11-23)

- **Review re-pass (🟢 Low, carried):** `IPv4Address.parse` / `Domain.parse` are typed `raw: str` yet documented "Never raises"; `Domain.parse(10**5000)` raises `AttributeError`, `IPv4Address.parse(None)` raises `TypeError`. Unreachable through strict Pydantic. Spec 21: take `object` like `Port`/`RuleId`, or reword the docstring.

- **`option` 2.1.0 typing quirks (for spec 21):** `Result.map` is annotated `Union[Result[U, E], Result[T, E]]`
  (`result.py:162`), which makes chained `.map` awkward under mypy strict; the conversion uses `is_err` / `unwrap` /
  `unwrap_err` instead. `Result.unwrap()` on an `Err` raises `ValueError(<the error>)` (`result.py:230`), not the
  `ApplicationError` - never `unwrap()` without checking `is_ok`.
- **`routing.command_type_of` still falls through to `SET_RULE_STATUS`** (carried from spec 19): `to_trusted_command` is
  exhaustive (`assert_never`; proven red with a dummy fourth message), `command_type_of` is not. Spec 21: `match` +
  `assert_never` there too.
- **`ErrorCode.RULES_NOT_FOUND` is defined but not raised yet** (spec 21); `EMPTY_VALUES`/`EMPTY_IDS` are only reachable
  through the defensive `NonEmptyList` branch (Pydantic's `min_length=1` fires first).
- **ReDoS timing test:** one run measured 655 ms on a 38 ms input (a scheduler/GC spike) - the test now takes the best of
  5 runs per input. Worst case measured 20-30 ms (valid 100 000-char domains; linear work). The domain pattern is Node's with
  its repeated group made non-capturing (same matches, faster).
- **Working-tree line endings:** this Windows tree is CRLF (`core.autocrlf=true`; `.gitattributes` stores LF). A script that
  rewrites a file in text mode changes endings - the mutation harness now restores raw bytes.
- **Frozen importers of changed types** (listed per PROMPT "Frozen code stays frozen"): `IPv4Address` (added `rule_type`,
  `parse`; constructor and its message unchanged) is imported by `handler.py`, `main/boundary.py`,
  `add_ip_rules_use_case.py`, `apply_create_rules_command_use_case.py` - frozen, shown unchanged by the outcome table
  (33 passed, diff empty) and the full suite. `domain.errors` gained `ErrorCode` (`ApplicationError` untouched); every raise
  site under `src/` switched to the enum - the handler diff is only those substitutions.

### From the spec 19 re-review 2 (2026-11-22, pass)

- **R1 (🟢 Low, carried): paste every secret-counting command, every pass.** Spec 19 re-run 2's criterion 16 / G6 row 7
  gave `POSTGRES_PASSWORD tree 0, history 0 …` with no command. Spec 20 onward: G6 row 7 pastes each command as run, e.g.
  `git grep -c -F -e "$PG" -- . | wc -l -> 0`, `git log --all --oneline -S"$PG" | wc -l -> 0`, the same for the broker
  password, and `git diff <start>..HEAD | grep -c -F -e "$PG"`. Counts alone are a send-back next time.
- **Limits of the outcome table's no-value-in-logs assertion** (`test_handler_outcome_table.py:134`): ints are not
  checked (they cannot carry text); a value with an *interior* control character is escaped by `repr()` and not matched
  (only the edge-stripped form is added); a very short value (e.g. `"ip"`) could match unrelated log text — that fails
  red, never green. Spec 21 adds rows: if one goes red spuriously, change the contract value, never loosen the assertion.
- **Model split:** implementer commit `5966d21` carries a `Co-Authored-By: Claude Opus 5.5` trailer; `32726d0` and
  `8fd9fd3` carry Sonnet 5.5 (ruling 15: Sonnet implements). Informational, for the user.

### From the spec 19 re-review (2026-11-22)

- **Log `detail` paths changed for 39 of 60 differential cases, outcomes did not** (reviewer probe: every
  `contracts/commands` file + 28 hostile inputs through `handle_message`, `4945ad8` vs HEAD — outcome, code, ack/nack and
  stored type identical in 60/60). The text change is ruling B's consequence (Pydantic's discriminated path, e.g.
  `payload.ip.mode`). One loss of precision to keep in mind for spec 21: an **unknown or missing** create `type` (or a
  wrong-shape `payload`) is now logged at `payload.` instead of `payload.type.` — Pydantic puts `union_tag_invalid` /
  `union_tag_not_found` at the union's own location. Still no value echoed.
- **Duplicate JSON keys pick the last value — including the discriminator:** `{"type":"domain","type":"ip",…}` is applied
  as an IP rule, before and after spec 19 (Node's `JSON.parse` agrees, and Node never emits duplicates). No action.

### From the spec 19 review (2026-11-22)

- **`user_id` has no upper bound in the contract:** `user_id: 2147483648` parses. In spec 21 it reaches
  SQL against an `int4` column — check how the resulting `DataError` is classified (must be permanent,
  `REJECTED`, not requeued). `ids` are covered by `RuleId` (spec 20); `user_id` is not.
- **`operation_id` accepts non-canonical UUID forms** (`{…}`, `urn:uuid:…`, no hyphens, uppercase) —
  Pydantic and `extract_operation_id` both canonicalise via `UUID`, so the ledger stays consistent; Node
  only sends canonical. No action, recorded.
- **`ids: [-0]` parses as `0`** → `RuleId` must reject it (spec 20's `ids_zero` covers the value).
- **`routing.command_type_of` falls through to `SET_RULE_STATUS`** for anything not create/delete — a
  fourth message class would be silently mis-typed and mypy cannot see it. Spec 21: `match` +
  `assert_never`.
- **Size:** 1 000 000 `ids` parse in 61 ms, 100 000 in 5.7 ms (unbounded sizes, carried).

### Carried in from Project 8 (2026-11-04) — still true

- **`X-User-Id` is a trusted, unauthenticated header (🟠 High, carried).** Its shape is also loose
  (`requestHelpers.ts` accepts 1.5, -1, Infinity, ' 7 ') while Python rejects non-positive ints — a
  202 for a command Python drops. Fixed after Project 9, together.
- **Unbounded sizes:** no cap on `values` / `ids` length or body size beyond Express's default. Carried. **Partly closed 2026-12-01
  (user ruling, spec 21):** Python bounds `values` / `ids` at 100 per command; Node's matching `.max(100)` is spec 22. Body size and
  Express's 500 on oversized/malformed JSON stay carried.
- **`waitForConfirms()` waits for every outstanding confirm on the shared channel** — one nack can turn
  an unrelated concurrent publish into a 503. Fails safe. Relevant to ruling 8's `basic.return`
  handling in spec 22: correlate by a per-message property.
- **The Node log carries no `operation_id`** before the 202 body. Still open.
- **`consumer.pause_crashed` branch untested** (non-connection exception from `consume()`), 🟢 Low.
- **The outage engine in `test_reliability.py` copies `build_engine`'s options by hand**, 🟢 Low.
- **Python `re`: `$` matches before a trailing newline** — `fullmatch` for every validator.
- **`aio_pika.connect_robust()` is not cancellation-safe** — `consumer.py` builds `RobustConnection`
  directly. Do not "simplify" back.
- **Running the Python container consumes REAL messages** from the CloudAMQP queue.
- **Integration tests refuse to run against a pre-existing row** (assert absence first) so cleanup can
  never delete data they did not create. Keep that pattern.
- **Never call `Base.metadata.create_all()`** — `models.py`'s `users` is one column on purpose.
- Known-good mutation set from P8 (all red): temporary branch `nack(requeue=False)`, rejected branch
  `nack(requeue=True)`, duplicate not acked, `session.begin()` dropped, `errorHandler` 503 → 500.
