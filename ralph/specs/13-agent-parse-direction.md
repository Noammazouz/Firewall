# Spec 13 — Agent: parse and validate `direction`

Promise: `<promise>SPEC13-AGENT-PARSE-COMPLETE</promise>` · max iterations 12
**Depends on spec 12, Reviewed.**
Rulings: 1, 2, 6, 13, 20, 22 (`Docs/plans/closeout-ralph-plan.md`); Stage 12 rulings 4, 5 (whole poll
rejected), 9 (`rules.c` is pure).
Start of spec (`<start>`): `git log -1 --format=%h --grep="docs(ralph): review spec 12 - pass"`.

## Why

After firewall spec 32, `GET /api/firewall/rules` returns `"direction"` on every rule (`"src"`, `"dst"`
or `"any"`; domain and port rules always `"any"`). The agent ignores it today. This spec makes the
parser read and validate it into `struct fw_rule`; **nothing is sent yet** (spec 14), so the kernel
keeps receiving no direction and reading `any` (ruling 6: parse before send).

A trap the spec closes: `get_unique()` (`rules.c:39-52`) returns NULL for a **missing** key and for a
**duplicated** one alike. For the required keys that is fine (both are invalid). For `direction`,
"missing" means `any`, so reusing `get_unique()` would read `{"direction":"src","direction":"dst"}`
as `any` — a silent reinterpretation of ambiguous input. The lookup must tell the two apart.

## What to do

### A. `firewall-agent/src/rules.h`

Add to `struct fw_rule`, after `port`:
```c
	uint8_t  direction;   /* FIREWALL_DIR_ANY/SRC/DST if type IP; 0 (UNSPEC) if type PORT */
```
Update the header comment if it describes the fields. Nothing else in the header changes.

### B. `firewall-agent/src/rules.c`

**B1 — Lookup.** A new `static` helper that returns one of three outcomes for an optional key:
absent, exactly one (the member), or duplicated. Suggested shape:
`static bool get_optional_unique(const cJSON *obj, const char *key, const cJSON **out)` — returns
`false` on a duplicate; on `true`, `*out` is the member or NULL when absent. Comment why
`get_unique()` cannot be used here.

**B2 — Names.** One `static const` table maps the three wire strings to the protocol values
(`"any"` → `FIREWALL_DIR_ANY`, `"src"` → `FIREWALL_DIR_SRC`, `"dst"` → `FIREWALL_DIR_DST`). These three
literals appear **once** in the file. Comparison is exact and case-sensitive (`strcmp`), as for
`type` and `mode`.

**B3 — `parse_entry()`.** After the existing checks (unchanged), for every entry it parses — active or
not (Stage 12 ruling 5: inactive entries are validated like active ones):
- duplicated `direction` key → invalid;
- **IP entry:** absent → `FIREWALL_DIR_ANY`; a JSON string equal to one of the three names → its
  value; anything else (other or differently-cased string, `""`, `null`, number, boolean, object,
  array) → invalid;
- **port entry:** absent or exactly `"any"` → valid, `direction` stays `0`; anything else → invalid
  (ruling 2).

"Invalid" means `parse_entry()` returns `false`, so the whole poll is rejected with
`FW_PARSE_ERR_RULE` and `bad_index` set, exactly as every other invalid field (Stage 12 ruling 5).
Whitelist and domain entries are still only counted, never parsed (unchanged).

**B4.** No other function changes. `rules.c` stays pure (no I/O, no logging).

### C. Fixture — `firewall-agent/tests/fixtures/api_rules_grouped.json`

Add `"direction"` to its IP rules (plan item 1c): id 10 `"src"`, id 11 `"dst"`, id 12 (inactive)
`"any"`, whitelist id 13 `"any"`. Port and domain entries are left **without** the key on purpose: they
keep covering "an older API" for ports. Key order inside each object as Node emits it is not
significant; put `direction` after `active`.

### D. Tests — `firewall-agent/tests/test_rules.c`

**D1 — Named change to `test_grouped_fixture`** (additions only): after the existing `check_ip()` calls,
`ASSERT_EQ_INT(out.rules[0].direction, FIREWALL_DIR_SRC);`,
`ASSERT_EQ_INT(out.rules[1].direction, FIREWALL_DIR_DST);`,
`ASSERT_EQ_INT(out.rules[2].direction, 0);`. No existing line changes.

**D2 — New tests**, registered with `RUN_TEST` in `run_rules_tests()` (new helpers may build entries
with a `direction` member; existing helpers are not changed):
- `test_direction_values` — one IP entry each with `"src"`, `"dst"`, `"any"`, and without the key →
  `FW_PARSE_OK`, `direction` = SRC / DST / ANY / ANY; a port entry without the key and with `"any"` →
  `FW_PARSE_OK`, `direction` 0.
- `test_direction_invalid_rejects_poll` — an IP entry with each of `"up"`, `"SRC"`, `"Src"`, `" src"`,
  `"src "`, `""`, `null`, `1`, `true`, `{}`, `[]` → `FW_PARSE_ERR_RULE`; outputs untouched (poison
  check as in `test_outputs_untouched_on_error`); one case placed second in the list asserts
  `bad_index == 1`.
- `test_direction_duplicate_key_rejected` — `"direction":"src","direction":"src"` and
  `"direction":"src","direction":"dst"` → `FW_PARSE_ERR_RULE` (the trap in "Why").
- `test_port_direction_rejected` — a port entry with `"src"`, `"dst"`, `""`, `null` → `FW_PARSE_ERR_RULE`.
- `test_inactive_direction_still_validated` — an inactive IP entry with `"up"` → `FW_PARSE_ERR_RULE`.

`test_real_response` is unchanged; at review it is run against a fresh response that carries
`direction` (M13).

## Acceptance criteria (Git Bash, repo root — paste each command and its output in the log)

1. `grep -A7 '^- \*\*12\*\*' ralph/fix_plan.md | grep -c '\[x\] Reviewed'` → `1`.
2. `grep -n 'direction' firewall-agent/src/rules.h` → the A field line (and its comment, if separate).
3. `grep -nE '"(src|dst|any)"' firewall-agent/src/rules.c` → exactly 3 lines, all in the B2 table.
4. `grep -n 'get_optional_unique' firewall-agent/src/rules.c` → the definition and exactly one call
   (inside `parse_entry`); `grep -n 'get_unique(el, "direction")' firewall-agent/src/rules.c` → no output.
5. `grep -c '"direction"' firewall-agent/tests/fixtures/api_rules_grouped.json` → `4`;
   `python -m json.tool firewall-agent/tests/fixtures/api_rules_grouped.json > /dev/null; echo $?` → `0`
   (a syntax check, not a test run — PROMPT.md).
6. `grep -cE 'RUN_TEST\(test_(direction_values|direction_invalid_rejects_poll|direction_duplicate_key_rejected|port_direction_rejected|inactive_direction_still_validated)\)' firewall-agent/tests/test_rules.c` → `5`.
7. Tests only grow: `git diff <start>..HEAD -- firewall-agent/tests/ | grep -E '^-[^-]'` → no output.
8. Frozen: `git diff --stat <start>..HEAD -- firewall-agent/src/netlink.c firewall-agent/src/netlink.h firewall-agent/src/sync.c firewall-agent/src/agent.c firewall-agent/src/main.c firewall-agent/src/http.c firewall-agent/src/config.c firewall-agent/probe kernel deploy tests/system_test.py README.md`
   → empty.
9. Scope: `git diff --stat <start>..HEAD` → only `firewall-agent/src/rules.{c,h}`,
   `firewall-agent/tests/test_rules.c`, `firewall-agent/tests/fixtures/api_rules_grouped.json`,
   `ralph/fix_plan.md`, `Docs/AI convertion.txt`.
10. Gates G1–G9. G3 rows: any cJSON call used for the first time in `rules.c` (cJSON 1.7.19 header —
    e.g. `cJSON_IsNull` if used); none for libc beyond what `rules.c` already uses (state it). G6: Input
    validation row — every value the new field can take, and where each is rejected. G9: open-literal
    scan; `uint8_t` assignment from the protocol enum (no `-Wconversion` warning: show the type of each side).

**Manual — not a loop criterion (REVIEW §6 M13):** `make -B test` (0 failures under ASan/UBSan,
the five new tests listed); `test_real_response` against a response fetched with `wget` from the app
with firewall spec 32 deployed; mutation: treat a duplicate as absent → `test_direction_duplicate_key_rejected` red.

## Out of scope (a finding if done)

Sending the attribute (`netlink.c`, spec 14); `fw_nl_replace_size`; the probe; logging of directions
(sync/main log lines stay as they are); any kernel file; a direction on domain or whitelist entries
(only counted); `test_netlink.c`; `../firewall-Noammazouz`.

## If blocked

Spec 12 not Reviewed → "Blocked" once, no promise. If the app's real `GET` shape (read
`../firewall-Noammazouz/node-service/src/`, firewall spec 32's files) differs from "Why" (e.g. the key is
named differently or absent on ports) → write it under Questions and stop **without** the promise:
the spec text would be wrong.
