# Spec 02 — Task 1 + Task 9 (unit): parse, validate and convert the API response

Promise: `<promise>SPEC02-PARSE-COMPLETE</promise>` · max iterations 12
Rulings: 2 (write only), 3 (existing endpoint, unchanged), 4 (ip/port blacklist only), 5 (invalid vs
unsupported), 6 (`expiresAt` ignored), 9 (`rules.c` is pure), 11.
Start of spec (`<start>`): `git log -1 --format=%h -- ralph/specs/02-task1-9-parse-convert.md`.

## Brief

> **Task 1** — Reuse the existing GET /api/firewall/rules endpoint as the source of rules for the
> firewall agent. […] Return the rule ID, rule type, mode, value, active state […]. Only rules that
> the current Netfilter implementation understands should be sent to the kernel. Unsupported rule
> types must not be silently reinterpreted. A valid response containing zero active rules is a real
> ruleset and should be allowed to clear the kernel rules. A failed HTTP request is not an empty
> ruleset.
>
> **Task 9** — Unit-test API-response parsing and conversion independently from a live kernel module.

## Goal

A **pure** function turns the exact bytes of the Node response into the compact ruleset the kernel
will receive — or rejects the whole response. No I/O, no logging, no globals: it is tested entirely
by `make test`.

## The contract you are parsing (read it in the Node source, do not guess)

`../firewall-Noammazouz/node-service/src/` — `application/use-cases/GetRulesUseCase.ts`
(`formatAllRules`), `adapters/out/persistence/PostgresRuleRepository.ts` (`toDomain`),
`domain/entities/FirewallRule.ts`. Without `?type=`, the body is:

```json
{
  "ips":     { "blacklist": [ <rule>… ], "whitelist": [ <rule>… ] },
  "domains": { "blacklist": [ <rule>… ], "whitelist": [ <rule>… ] },
  "ports":   { "blacklist": [ <rule>… ], "whitelist": [ <rule>… ] }
}
<rule> = { "id": 10, "userId": 1, "type": "ip", "mode": "blacklist",
           "value": "192.168.1.20", "active": true, "expiresAt": null }
```

Port rules carry `"value"` as a JSON **number** (`Number(dbRow.value)`); IP rules as a string.
`expiresAt` is `null` or an ISO date string.

## In scope

### 1. `firewall-agent/src/rules.h` + `src/rules.c`

```c
struct fw_rule {
	uint32_t id;          /* database id, logging only */
	uint8_t  type;        /* FIREWALL_RULE_TYPE_IP or FIREWALL_RULE_TYPE_PORT */
	uint32_t ipv4_be;     /* network byte order; 0 unless type IP */
	uint16_t port;        /* host byte order; 0 unless type PORT */
};

struct fw_ruleset {
	size_t count;
	struct fw_rule rules[FIREWALL_MAX_RULES];
};

struct fw_parse_stats {
	size_t skipped_inactive;    /* supported type+mode, active == false */
	size_t skipped_domain;      /* every entry of domains.blacklist + domains.whitelist */
	size_t skipped_whitelist;   /* every entry of ips.whitelist + ports.whitelist */
};

enum fw_parse_result {
	FW_PARSE_OK = 0,
	FW_PARSE_ERR_JSON,      /* not JSON, truncated, trailing bytes, too deep, empty */
	FW_PARSE_ERR_SHAPE,     /* top level / group / list missing, duplicated or wrong type */
	FW_PARSE_ERR_RULE,      /* a supported-group entry is invalid */
	FW_PARSE_ERR_TOO_MANY,  /* more than FIREWALL_MAX_RULES active supported rules */
};

enum fw_parse_result fw_parse_rules(const char *json, size_t len,
				    struct fw_ruleset *out,
				    struct fw_parse_stats *stats,
				    size_t *bad_index);
const char *fw_parse_result_str(enum fw_parse_result result);
```

Rules (each one is a numbered test in §3):

1. `json` is **not** NUL-terminated — honour `len`. `len == 0` → `ERR_JSON`. Parse with cJSON's
   length-bounded API; any non-whitespace after the JSON value → `ERR_JSON`. cJSON's nesting limit
   handles deep nesting — it must come back as `ERR_JSON`, not a crash.
2. Top level must be an object containing `ips`, `domains`, `ports`, **each exactly once**; each must
   be an object containing `blacklist` and `whitelist` **exactly once**, each an array. Anything else
   → `ERR_SHAPE`. Unknown extra keys anywhere (top level, group, rule) are **ignored** (forward
   compatibility — `userId`, `expiresAt` are examples).
3. Every key the parser reads is looked up with a helper that fails if the key is present **zero or
   more than one** times (case-sensitive). A duplicated key is ambiguous input → `ERR_SHAPE` at group
   level, `ERR_RULE` inside a rule.
4. **Unsupported, counted, never inspected beyond "is an array":** every element of
   `domains.blacklist`, `domains.whitelist`, `ips.whitelist`, `ports.whitelist` (ruling 4).
5. **Supported:** each element of `ips.blacklist` and `ports.blacklist` must be an object with:
   - `id`: JSON number, integral, `1 … 2147483647` (`INT32_MAX` — the DB column is `serial`);
   - `type`: string, exactly `"ip"` in `ips`, exactly `"port"` in `ports` (a mismatch is invalid, not
     re-filed — "not silently reinterpreted");
   - `mode`: string, exactly `"blacklist"`;
   - `active`: JSON `true`/`false` only (`1`, `"true"`, `null` → invalid);
   - `value`, IP: a string that matches the writer's rule exactly — four decimal octets `0–255`, no
     leading zeros (`0` alone is fine), no whitespace, no sign, ASCII digits only, length ≤ 15. This is
     the same rule as Python's `IPv4Address` (`python-rule-service/src/domain/value_objects/ip_address.py`)
     — the agent must never be **stricter** than the writer (one stored value it rejects would block
     every future sync), nor looser. Write the check by hand (do not rely on `inet_pton`'s locale-free
     but platform-specific behaviour), then convert to network order.
   - `value`, port: a JSON number (not a string, not a bool), integral, `FIREWALL_PORT_MIN …
     FIREWALL_PORT_MAX`. Same rule as Python's `Port`.
   Any failure → `ERR_RULE`, `*bad_index` = the element's 0-based position within its list (when
   `bad_index` is not `NULL`). **Inactive rules are validated too** — invalid data is invalid whether
   or not the rule is active (ruling 5).
6. `active == false` → skipped, `skipped_inactive++`. `expiresAt` is ignored (ruling 6).
7. Output order: `ips.blacklist` active rules in response order, then `ports.blacklist`. No
   deduplication (the DB's unique index already prevents duplicates per user; the kernel tolerates
   them — spec 04).
8. More than `FIREWALL_MAX_RULES` **active supported** rules → `ERR_TOO_MANY`. Exactly
   `FIREWALL_MAX_RULES` → OK.
9. **`*out` and `*stats` are written only on `FW_PARSE_OK`.** On any error both are left byte-for-byte
   unchanged (build into a heap scratch ruleset, copy on success, free on every path). This is what
   makes "keep the last valid state" structural rather than a caller convention.
10. Zero supported active rules (every list empty, or everything skipped) → `FW_PARSE_OK` with
    `out->count == 0`. An empty ruleset is a real ruleset (brief Task 1).
11. Pure: no `printf`, no file or network I/O, no `getenv`, no globals, no `exit`. Every cJSON tree is
    deleted on every path.

### 2. Makefile

`LIB_SRCS := src/rules.c`. Nothing else in the build changes.

### 3. Tests — `firewall-agent/tests/test_rules.c` (`run_rules_tests`, wired into `test_main.c`)

Fixtures in `firewall-agent/tests/fixtures/`, loaded by a small test-only helper
(`tests/fixture.c`/`.h`: reads `tests/fixtures/<name>` into a heap buffer **without** a trailing NUL
being relied on; `make test` runs from `firewall-agent/`):

- `api_rules_grouped.json` — a realistic body in exactly the Node shape above: 2 active IP blacklist,
  1 inactive IP blacklist, 1 IP whitelist, 2 domain rules (one per mode), 1 active port blacklist,
  1 port whitelist, every rule with `userId` and `expiresAt` (one non-null ISO string).
- `value-object-cases.json` — a **verbatim copy** of the `"ipv4"` and `"port"` arrays (and the
  `_comment`) from `../firewall-Noammazouz/contracts/value-object-cases.json` at commit `910ea32`;
  add a top-level `"_source"` string naming the file and commit. Do not edit the cases.

Required tests (each `static void test_…`, each through `RUN_TEST`):

| # | Test | Pins |
|---|---|---|
| T1 | grouped fixture → OK, `count == 3`, rules in order with the exact ids, `ipv4_be` bytes and port; stats `inactive 1, domain 2, whitelist 2` | rules 4–7 |
| T2 | all six lists empty → OK, `count == 0`, stats all 0 | rule 10 |
| T3 | only unsupported/inactive rules → OK, `count == 0`, stats counted | rules 4, 6, 10 |
| T4 | **every** `ipv4` case of `value-object-cases.json` placed as the `value` of an active IP blacklist rule → `valid:true` ⇒ OK with the right `ipv4_be`; `valid:false` ⇒ `ERR_RULE` | rule 5, writer parity |
| T5 | **every** `port` case likewise (the case's JSON `input` inserted as-is, so strings/bools/floats stay their JSON type) | rule 5, writer parity |
| T6 | `id` invalid: `0`, `-1`, `2147483648`, `1.5`, `"10"`, `true`, missing | rule 5 |
| T7 | `active` invalid: `1`, `"true"`, `null`, missing | rule 5 |
| T8 | `type` mismatch (`"port"` inside `ips`, `"ip"` inside `ports`), `mode` `"whitelist"` inside a blacklist list | rule 5 |
| T9 | inactive rule with an invalid value → `ERR_RULE` | rules 5, 6 |
| T10 | shape: missing `ports`; `ips` is an array; `blacklist` is an object; a rule is a string; top level is an array; duplicate `ips` key; duplicate `active` key inside a rule (→ `ERR_RULE`) | rules 2, 3 |
| T11 | JSON: `len 0`; `"{"`; trailing garbage `{…}x`; 2000 nested `[`; the fixture truncated at half its length | rule 1 |
| T12 | `len` respected: a valid body followed by extra bytes that are **not** included in `len` → OK | rule 1 |
| T13 | 1024 active IP rules → OK `count 1024`; 1025 → `ERR_TOO_MANY`; 1025 where one is inactive → OK `count 1024` | rule 8 |
| T14 | a 100 000-character IP string → `ERR_RULE`, no crash | rule 5 |
| T15 | on **each** error kind, `out` and `stats` pre-filled with `0xA5` are byte-identical afterwards (`memcmp`) | rule 9 |
| T16 | `bad_index` reports the failing position; `NULL` `bad_index` is accepted | rule 5 |
| T17 | `fw_parse_result_str` returns a distinct non-NULL string for every enum value | API |
| T18 | **opt-in real response:** if `FW_REAL_RESPONSE` is set, read that file and assert `FW_PARSE_OK`, printing `count` and the three stats; if unset print `SKIP (FW_REAL_RESPONSE not set)` — it is not counted as a failure | contract vs reality (VM step) |

Big inputs (T13, T14, T11 nesting) are generated in the test with `snprintf` into heap buffers, not
checked into fixtures.

### 4. Line endings — `.gitattributes` (from spec 01's review)

Add `.gitattributes` at the repo root:

```
*.c    text eol=lf
*.h    text eol=lf
*.json text eol=lf
*.sh   text eol=lf
*.py   text eol=lf
Makefile text eol=lf
*.service text eol=lf
*.conf text eol=lf
```

Then make every tracked file that matches it LF in the working tree (`git add --renormalize .` and
strip `\r` from any working copy still CRLF), so `git ls-files --eol` shows `i/lf w/lf` for each.

## Out of scope (a finding if done)

HTTP, Netlink, config, logging, `main.c` changes; any edit to `../firewall-Noammazouz`; any change to
`kernel/` except line endings.

## Static acceptance criteria (Git Bash, repo root)

1. `ls firewall-agent/src/rules.h firewall-agent/src/rules.c firewall-agent/tests/test_rules.c firewall-agent/tests/fixture.c firewall-agent/tests/fixture.h firewall-agent/tests/fixtures/api_rules_grouped.json firewall-agent/tests/fixtures/value-object-cases.json .gitattributes` → all present.
2. Pure: `grep -nE 'printf|fopen|getenv|curl|nl_|exit\(|static [a-z_ ]+ [a-z_]+ *(=|;)' firewall-agent/src/rules.c`
   → no output (no I/O, no file-scope mutable state). `static const` tables are allowed — if the
   pattern matches one, paste it and explain.
3. Signature exactly as §1: `grep -n 'fw_parse_rules\|fw_parse_result_str' firewall-agent/src/rules.h` → both prototypes.
4. Every cJSON parse is length-bounded: `grep -n 'cJSON_Parse' firewall-agent/src/rules.c` → only the
   `…WithLength…` variant(s).
5. Fixture is a verbatim copy:
   `python -c "import json,sys; a=json.load(open('../firewall-Noammazouz/contracts/value-object-cases.json',encoding='utf-8')); b=json.load(open('firewall-agent/tests/fixtures/value-object-cases.json',encoding='utf-8')); sys.exit(0 if a['ipv4']==b['ipv4'] and a['port']==b['port'] else 1)"; echo $?`
   → `0`.
6. Tests: `grep -c '^static void test_' firewall-agent/tests/test_rules.c` → ≥ 18, and the same
   `RUN_TEST` set-equality check as spec 01 criterion 13 on `test_rules.c` → no output;
   `grep -n 'run_rules_tests' firewall-agent/tests/test_main.c firewall-agent/tests/test_harness.h` → declared and called.
7. Makefile: `grep -n '^LIB_SRCS' firewall-agent/Makefile` → `LIB_SRCS := src/rules.c`.
8. Line endings: `git ls-files --eol | grep -vE 'i/lf +w/lf|i/-text|\.pdf|\.txt' ` → no `.c .h .json .sh Makefile` line.
9. No edits outside scope: `git diff --stat <start>..HEAD` → only the files above, `firewall-agent/Makefile`,
   `firewall-agent/tests/test_main.c`, `test_harness.h`, line-ending-only renormalisations,
   `ralph/fix_plan.md`, `Docs/AI convertion.txt`; and `git -C ../firewall-Noammazouz status --short` → empty.
10. Gates G1–G8 in the log. G3 covers every cJSON function used (cJSON **1.7.19** — Ubuntu 26.04's
    `libcjson-dev`, recorded at spec 01's review — cite `cJSON.h` at tag `v1.7.19` on GitHub), and the
    libc functions beyond C11 if any.

## VM verification (reviewer walks the user through this)

VM repo path: `/media/sf_kernel-Noammazouz`. The VM has no `git` and no `curl` CLI — use `wget`, and
restore mutations from a `/tmp` copy.

- **V1 — build and tests.** `cd firewall-agent && make clean && make && make test` → no warning,
  every test `RUN`, T18 prints `SKIP`, `0 failure(s)`, no ASan/UBSan report.
- **V2 — the real response parses** (plan H4: app stack up on Windows, Windows Firewall allows
  `192.168.56.1:3000` from the VM).
  `wget -qO /tmp/real.json --header='X-User-Id: 1' http://192.168.56.1:3000/api/firewall/rules; echo $?`
  → `0`; `FW_REAL_RESPONSE=/tmp/real.json ./build/test_runner | grep -A2 test_real` → OK with counts
  that match what the user sees in pgAdmin for user 1 (reviewer asks for the numbers).
- **V3 — mutation (writer parity).** `cp src/rules.c /tmp/rules.c.bak`; change the octet upper bound
  `255` → `256` in the IP check; `make test` → T4 red (`256` cases); `cp /tmp/rules.c.bak src/rules.c`;
  `make test` → green.
- **V4 — mutation (structural keep-last-valid).** Reviewer names the one line that copies into `*out`
  and moves it before the error check (or equivalent); T15 must go red; restore; green.
