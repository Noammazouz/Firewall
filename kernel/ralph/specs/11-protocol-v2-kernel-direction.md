# Spec 11 — Protocol v2: `direction` in the contract and the module's three IP sets

Promise: `<promise>SPEC11-KERNEL-DIRECTION-COMPLETE</promise>` · max iterations 15
**Depends on spec 10, Reviewed** (Stage 12, `ralph/archive/stage12-fix_plan.md`) **and on firewall spec 32,
Reviewed** (`../firewall-Noammazouz/ralph/fix_plan.md`; plan ruling 5).
Rulings: 1, 2, 5, 6, 7, 10, 11, 20, 22 (`Docs/plans/closeout-ralph-plan.md`); Stage 12 rulings 5, 7, 8.
Start of spec (`<start>`): `git log -1 --format=%h --grep="docs(ralph): stage 1-12 close-out plan"`.

## Why

Stage 11 Task 9 asks for separate source and destination lists. Today `struct firewall_ruleset` has
one `ips[]` array and the hook drops a packet when **either** address is in it
(`kernel/firewall_module.c:233-240`). That behaviour becomes `any`, and two kinds are added: `src`
(drop when the **source** is the address) and `dst` (drop when the **destination** is). The kernel is
the receiver, so it learns the field first (ruling 6): after this spec the module accepts and enforces
a direction, and reads a missing one as `any`, while the agent still sends none.

The bump to protocol 2 forces two small agent-side edits that belong here, because without them the
agent's own tests and the probe would be wrong the moment the header changes: `test_protocol.c` pins
the version and the attribute numbers, and the probe's `PROBE_BAD_VERSION 2u` becomes the valid
version.

## What to do

### A. `kernel/firewall_protocol.h` (ruling 10)

**A1.** `#define FIREWALL_GENL_VERSION 2`.

**A2.** Append to `enum firewall_rule_attr`, **after** `FIREWALL_RULE_ATTR_PORT` and before
`__FIREWALL_RULE_ATTR_MAX`, with a comment in the existing style:
```c
	/* __u8, enum firewall_rule_direction; IP rules only; absent = ANY */
	FIREWALL_RULE_ATTR_DIRECTION,
```
No existing enumerator moves (ruling 7).

**A3.** A new enum after `enum firewall_rule_type`, each value commented:
```c
enum firewall_rule_direction {
	FIREWALL_DIR_UNSPEC,	/* never valid on the wire */
	FIREWALL_DIR_ANY,	/* drop if source OR destination matches */
	FIREWALL_DIR_SRC,	/* drop if the source matches */
	FIREWALL_DIR_DST,	/* drop if the destination matches */
	__FIREWALL_DIR_MAX,
};
#define FIREWALL_DIR_MAX (__FIREWALL_DIR_MAX - 1)
```

**A4.** Comments: the byte-order block gains `FIREWALL_RULE_ATTR_DIRECTION __u8 enum
firewall_rule_direction`; the `FIREWALL_RULE_TYPE_IP` comment becomes
`/* blacklist: drop by direction (enum firewall_rule_direction) */`. Still only `<linux/types.h>`.

### B. `kernel/firewall_module.c` (ruling 11)

**B1 — Data.** `struct firewall_ruleset` becomes:
```c
	u32 generation;
	u32 n_ips_any, n_ips_src, n_ips_dst, n_ports;
	__be32 *ips_any;	/* sorted, NULL if n_ips_any == 0 */
	__be32 *ips_src;	/* sorted, NULL if n_ips_src == 0 */
	__be32 *ips_dst;	/* sorted, NULL if n_ips_dst == 0 */
	u16 *ports;
```
The names `ips` and `n_ips` disappear from the file.

**B2 — Alloc / free / finalize.** `firewall_ruleset_alloc(u32 n_any, u32 n_src, u32 n_dst,
u32 n_ports)`: each count is first checked `<= FIREWALL_MAX_RULES`, then the **sum** (four terms of at
most 1024 cannot wrap a `u32` once each is checked; say so in the comment). Each non-zero array is
`kvmalloc_array`'d; one `fail:` label frees everything through `firewall_ruleset_free()`, which
`kvfree`s all four arrays. `firewall_ruleset_finalize()` sorts all four with the existing comparators.

**B3 — Install log.** `firewall_ruleset_install()` copies the four counts before the unlock (as today)
and logs exactly:
```c
pr_info("ruleset installed: generation %u, %u ip (%u any, %u src, %u dst), %u port\n",
	generation, n_any + n_src + n_dst, n_any, n_src, n_dst, n_ports);
```
The `%u ip` total stays, so the Stage 12 greps in `Docs/stage12_verification.md` still match.

**B4 — Policy.**
`[FIREWALL_RULE_ATTR_DIRECTION] = NLA_POLICY_RANGE(NLA_U8, FIREWALL_DIR_ANY, FIREWALL_DIR_DST),`
in `firewall_rule_policy`. `FIREWALL_RULE_ATTR_MAX` grows with the enum, so the `tb[]` arrays follow.

**B5 — Parsing.** A kernel-internal enum (in the `.c`, **not** in the shared header):
```c
enum firewall_set {
	FIREWALL_SET_IP_ANY,
	FIREWALL_SET_IP_SRC,
	FIREWALL_SET_IP_DST,
	FIREWALL_SET_PORT,
};
```
`firewall_parse_rule()` returns one of these (≥ 0) or a negative errno, instead of the rule type:
- IP rule (fields as today): no `DIRECTION` attribute → `FIREWALL_SET_IP_ANY`; otherwise
  `nla_get_u8()` and an explicit `switch` — `ANY` / `SRC` / `DST` → the matching set; `default` →
  `NL_SET_ERR_MSG(extack, "rule direction out of range")`, `-EINVAL`. The policy already rejects 0 and
  values above `DST`; the switch is the explicit check AGENT.md requires ("validated by policy **and**
  by explicit range checks"), never reached in practice.
- PORT rule with a `DIRECTION` attribute → `NL_SET_ERR_MSG(extack, "direction is only valid on ip
  rules")`, `-EINVAL` (ruling 2). Without one → `FIREWALL_SET_PORT`.
- Everything else as today (wrong entry type, missing id/type, fields not matching the type).

**B6 — Replace handler.** Pass 1 counts `n_any`, `n_src`, `n_dst`, `n_ports` from the returned set;
the count cross-check compares their sum with `RULE_COUNT`. Pass 2 fills four arrays with four indices,
each guarded by its own `WARN_ON_ONCE(idx >= n)`; the final check compares all four. Error labels,
messages and return codes are unchanged.

**B7 — Matching.** Replace `firewall_match_ip()` with two functions, both atomic-context safe (no
allocation, no sleeping), commented as such:
```c
/* bsearch one sorted address set. */
static bool firewall_match_addr(const __be32 *set, u32 n, __be32 addr);

enum firewall_ip_hit { FIREWALL_IP_HIT_NONE, FIREWALL_IP_HIT_SRC,
		       FIREWALL_IP_HIT_DST, FIREWALL_IP_HIT_ANY };

/* The IP verdict for one packet, shared by the hook and the self-test. */
static enum firewall_ip_hit firewall_ip_match(const struct firewall_ruleset *rs,
					      __be32 saddr, __be32 daddr);
```
`firewall_ip_match()` checks, in this order, and returns the first hit: `saddr ∈ ips_src` → `SRC`;
`daddr ∈ ips_dst` → `DST`; `saddr ∈ ips_any` or `daddr ∈ ips_any` → `ANY`; else `NONE`. (The order only
decides which set the log names; any hit drops.) A `static const char *firewall_ip_hit_name()` maps the
hit to `"src"` / `"dst"` / `"any"`. The `firewall_ip_hit` enum stays in the `.c` file.

**B8 — Hook.** The IP block of `firewall_hook_func()` becomes:
```c
	hit = firewall_ip_match(rs, iph->saddr, iph->daddr);
	if (hit != FIREWALL_IP_HIT_NONE) {
		pr_info_ratelimited("dropped %pI4 -> %pI4 (ip rule: %s)\n",
				    &iph->saddr, &iph->daddr,
				    firewall_ip_hit_name(hit));
		verdict = NF_DROP;
		goto out;
	}
```
Everything else in the hook is frozen: `pskb_may_pull`, the `ihl` check, the RCU section, the port block,
`NF_ACCEPT` default. **The hook stays at `NF_INET_PRE_ROUTING` only** — `LOCAL_OUT` is spec 12.

**B9 — Comments.** The file header ("a sorted list of blocked IPv4 addresses") and `MODULE_DESCRIPTION`
describe three IP sets by direction. `MODULE_VERSION` does **not** change (spec 16).

### C. Self-test (`#ifdef FIREWALL_SELFTEST`, ruling 11)

**C1 — Named replacement** (PROMPT.md "never weaken a test"): `selftest_build()` gains the three IP
sets: `selftest_build(const __be32 *any, u32 n_any, const __be32 *src, u32 n_src, const __be32 *dst,
u32 n_dst, const u16 *ports, u32 n_ports)`. Every existing IP case passes its addresses as `any`, and
every existing `firewall_match_ip(rs, X)` assertion becomes `firewall_match_addr(rs->ips_any,
rs->n_ips_any, X)` with the **same X and the same expected result**. The cap cases become
`firewall_ruleset_alloc(FIREWALL_MAX_RULES, 0, 0, 1)` → NULL and `firewall_ruleset_alloc(0, 0, 0, 0)` →
non-NULL. Nothing else in an existing case changes.

**C2 — New cases** (A = `1.1.1.1`, B = `8.8.4.4`, C = `9.9.9.9`), each through `firewall_ip_match()`:
1. `src = {A}`: `(A → B)` → `SRC`; `(B → A)` → `NONE`.
2. `dst = {A}`: `(B → A)` → `DST`; `(A → B)` → `NONE`.
3. `any = {A}`: `(A → B)` → `ANY`; `(B → A)` → `ANY`; `(B → C)` → `NONE`.
4. Same IP in two sets, `src = {A}`, `dst = {A}`: `(A → B)` → `SRC`; `(B → A)` → `DST`.
5. Same IP in `src` and `any`: `(A → B)` → `SRC` (order); `(B → A)` → `ANY`.
6. Empty ruleset: `(A → B)` → `NONE`.
7. Cap split across sets: `firewall_ruleset_alloc(342, 341, 341, 0)` → non-NULL (sum 1024);
   `firewall_ruleset_alloc(512, 512, 0, 1)` → NULL (sum 1025); `firewall_ruleset_alloc(0, 0, 1025, 0)` → NULL.

`selftest passed: N cases` reports the new total; the log states N.

### D. Agent side forced by the bump (named changes only)

**D1 — `firewall-agent/tests/test_protocol.c`.** `test_genl_version`: `1` → `2`.
`test_rule_attr_values`: add `ASSERT_EQ_INT(FIREWALL_RULE_ATTR_DIRECTION, 5);` and change the MAX line
to `ASSERT_EQ_INT(FIREWALL_RULE_ATTR_MAX, FIREWALL_RULE_ATTR_DIRECTION);`. New
`test_rule_direction_values` pins `UNSPEC 0, ANY 1, SRC 2, DST 3`, `FIREWALL_DIR_MAX == FIREWALL_DIR_DST`,
registered with `RUN_TEST`. Those two changed lines are the only removed lines.

**D2 — `firewall-agent/probe/fw_probe.c`.** `PROBE_BAD_VERSION` becomes
`(FIREWALL_GENL_VERSION + 1u)`, commented "one past the current version". New **raw** cases (the agent's
builder does not send a direction until spec 14), through one new helper
`raw_put_ip_dir(msg, id, addr_be, dir_len, dir_value)` that writes an IP entry plus a `DIRECTION`
attribute of `dir_len` bytes (1 = `u8`, 2 = `u16`). `raw_put_entry()` and the other existing helpers
are **not** changed:

| Case | Message | Expect |
|---|---|---|
| `old-version` | the `valid` pair, genl version `1` | REJECT |
| `dir-src` | count 1: IP `1.1.1.1`, direction `SRC` | ACCEPT |
| `dir-dst` | count 1: IP `1.1.1.1`, direction `DST` | ACCEPT |
| `dir-any` | count 1: IP `1.1.1.1`, direction `ANY` | ACCEPT |
| `dir-unspec` | count 1: IP `1.1.1.1`, direction `0` | REJECT |
| `dir-too-big` | count 1: IP `1.1.1.1`, direction `FIREWALL_DIR_MAX + 1` | REJECT |
| `dir-u16` | count 1: IP `1.1.1.1`, a 2-byte `DIRECTION` | REJECT |
| `dir-on-port` | count 1: PORT `5555` with direction `ANY` | REJECT |

The three accepted cases leave their one-rule set installed — the manual pings in M11 rely on that.
Existing cases, their order and their names are unchanged; new rows go at the end of `cases[]`.

## Acceptance criteria (Git Bash, repo root — paste each command and its output in the log)

1. Dependencies:
   `grep -A5 '^- \*\*10\*\*' ralph/archive/stage12-fix_plan.md | grep -c '\[x\] Reviewed'` → `1`;
   `grep -A5 '^- \*\*32\*\*' ../firewall-Noammazouz/ralph/fix_plan.md | grep -c '\[x\] Reviewed'` → `1`.
   (`0` → stop: "If blocked".)
2. `grep -nE 'define FIREWALL_GENL_VERSION|FIREWALL_RULE_ATTR_(PORT|DIRECTION),|FIREWALL_DIR_(UNSPEC|ANY|SRC|DST),|define FIREWALL_DIR_MAX' kernel/firewall_protocol.h`
   → version `2`; `FIREWALL_RULE_ATTR_PORT,` on a lower line number than `FIREWALL_RULE_ATTR_DIRECTION,`;
   the four direction values in the order UNSPEC, ANY, SRC, DST; `FIREWALL_DIR_MAX`.
3. Nothing renumbered: `git diff <start>..HEAD -- kernel/firewall_protocol.h | grep -E '^-[^-]'` →
   exactly two lines: `#define FIREWALL_GENL_VERSION		1` and the old `FIREWALL_RULE_TYPE_IP` comment.
4. `grep -n '#include' kernel/firewall_protocol.h` → exactly `#include <linux/types.h>`.
5. `grep -nwE 'ips|n_ips|firewall_match_ip' kernel/firewall_module.c` → no output.
6. `grep -cE 'kvfree\(rs->(ips_any|ips_src|ips_dst|ports)\)' kernel/firewall_module.c` → `4`;
   `grep -cE 'sort\(rs->(ips_any|ips_src|ips_dst|ports),' kernel/firewall_module.c` → `4`.
7. `grep -n 'FIREWALL_RULE_ATTR_DIRECTION\]' kernel/firewall_module.c` → one policy line containing
   `NLA_POLICY_RANGE(NLA_U8, FIREWALL_DIR_ANY,` (the macro may wrap to the next line: paste both).
8. `grep -nE '"(rule direction out of range|direction is only valid on ip rules)"' kernel/firewall_module.c` → 2 lines.
9. `grep -n 'ruleset installed' kernel/firewall_module.c` → the B3 format string exactly;
   `grep -n 'ip rule' kernel/firewall_module.c` → the B8 format string `(ip rule: %s)`.
10. `grep -nE 'NF_INET_[A-Z_]+' kernel/firewall_module.c` → only `NF_INET_PRE_ROUTING` (spec 12 adds `LOCAL_OUT`).
11. Cap: paste `firewall_ruleset_alloc()` in full; it checks each of the four counts against the cap
    before it adds them.
12. Self-test: `grep -c 'firewall_ip_match(' kernel/firewall_module.c` → ≥ `14` (the definition, the hook,
    and the 12 checks of C2 cases 1–6 — list them with line numbers);
    `grep -nE 'firewall_ruleset_alloc\((342|512|0, 0, 1025)' kernel/firewall_module.c` → 3 lines.
    Named replacement: `git diff <start>..HEAD -- kernel/firewall_module.c | grep -E '^-\s+ST_CHECK'` →
    paste every removed line next to its added replacement in a table; same input, same expected result.
13. `grep -nE 'FIREWALL_GENL_VERSION, 2|FIREWALL_RULE_ATTR_DIRECTION, 5|FIREWALL_DIR_(UNSPEC|ANY|SRC|DST), [0-3]' firewall-agent/tests/test_protocol.c`
    → 6 lines; `grep -c 'RUN_TEST(test_rule_direction_values)' firewall-agent/tests/test_protocol.c` → `1`;
    `git diff <start>..HEAD -- firewall-agent/tests/test_protocol.c | grep -E '^-[^-]'` → exactly the two D1 lines.
14. `grep -nE '"(old-version|dir-src|dir-dst|dir-any|dir-unspec|dir-too-big|dir-u16|dir-on-port)"' firewall-agent/probe/fw_probe.c`
    → 8 lines; `grep -n 'define PROBE_BAD_VERSION' firewall-agent/probe/fw_probe.c` → `(FIREWALL_GENL_VERSION + 1u)`;
    `git diff <start>..HEAD -- firewall-agent/probe/fw_probe.c | grep -E '^-[^-]'` → only the old
    `PROBE_BAD_VERSION` line (and, if the `cases[]` closing line moved, nothing else — paste).
15. Frozen: `git diff --stat <start>..HEAD -- firewall-agent/src kernel/Makefile deploy tests README.md AGENT.md CHANGELOG.md` → empty;
    `grep -n 'MODULE_VERSION' kernel/firewall_module.c` → `"1.0.0"`.
16. Scope: `git diff --stat <start>..HEAD` → only `kernel/firewall_protocol.h`, `kernel/firewall_module.c`,
    `firewall-agent/tests/test_protocol.c`, `firewall-agent/probe/fw_probe.c`, `ralph/fix_plan.md`,
    `Docs/AI convertion.txt`.
17. Gates G1–G9. G3 rows (Linux v7.0, elixir.bootlin.com): `NLA_POLICY_RANGE` with `NLA_U8`, how
    `NL_VALIDATE_STRICT` treats a `u8` attribute with a 2-byte payload (`lib/nlattr.c`, for `dir-u16`),
    `nla_get_u8`, and any other first use. G9: open-literal scan of the four changed C files; a
    signedness/width table for `FIREWALL_DIR_*` used as `u8`, the `n_any + n_src + n_dst` sums, and the
    `PROBE_BAD_VERSION` expression cast to `uint8_t`.

**Manual — not a loop criterion (REVIEW §6 M11):** kernel `W=1` and checkpatch, `SELFTEST=1` load
(`selftest passed`), agent `make test` and `make probe`, every probe case's exit code, an old protocol-1
agent rejected, and the `PRE_ROUTING`-only pings (`src` → timeout, `dst` → still answers, `any` →
timeout), with two mutations.

## Out of scope (a finding if done)

`NF_INET_LOCAL_OUT` or any hook change (spec 12); `firewall-agent/src/**` — the agent still sends no
direction (specs 13–14); `test_netlink.c`, `test_rules.c`, fixtures (13–14); a direction on port rules
(ruling 2); any Netlink command but `REPLACE_RULES`; version strings, README, CHANGELOG (spec 16);
`../firewall-Noammazouz` (ruling 25).

## If blocked

Criterion 1 prints `0` for either repo → write `Spec 11 blocked: firewall spec 32 not Reviewed` (or
`spec 10`) under "Blocked" once and stop **without** the promise. A v7.0 API the spec names does not
exist or has another signature → "Blocked" with the elixir link; never guess a replacement.
