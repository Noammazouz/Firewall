# Spec 04 — Task 3 (part 2): Generic Netlink `REPLACE_RULES`, agent Netlink client, probe

Promise: `<promise>SPEC04-GENL-COMPLETE</promise>` · max iterations 15
Rulings: 2, 5, 7 (contract), 8 (build-then-swap), 9 (`netlink.c`), 11, 12.
Start of spec (`<start>`): `git log -1 --format=%h --grep="review spec 03 - pass"`.

## Brief

> **Task 3** — Register the Generic Netlink family when the module loads and unregister it before the
> module unloads. Implement a handler for REPLACE_RULES. Validate the complete message before
> modifying the active rules. Construct the replacement ruleset first; only after it is valid should
> it become the active ruleset. If validation or allocation fails, return an error to user space and
> preserve the previous active rules.
>
> **Task 2** — […] Use bounded integer/string sizes and validate every attribute before storing it in
> kernel memory.

## Goal

User space can replace the kernel's ruleset with one privileged message, and **every** malformed,
oversized or unprivileged message is rejected with an error while the previous ruleset keeps being
enforced. The agent gets the Netlink client it will use in spec 05, and a probe program that lets the
reviewer prove all of this with real traffic.

## In scope

### 1. Kernel — `kernel/firewall_module.c`

**Policies** (`static const struct nla_policy`, `<net/genetlink.h>` / `<net/netlink.h>`):

| Attribute | Policy |
|---|---|
| `FIREWALL_ATTR_RULE_COUNT` | `NLA_POLICY_MAX(NLA_U32, FIREWALL_MAX_RULES)` |
| `FIREWALL_ATTR_RULES` | `NLA_POLICY_NESTED_ARRAY(firewall_rule_policy)` |
| `FIREWALL_RULE_ATTR_ID` | `NLA_U32` |
| `FIREWALL_RULE_ATTR_TYPE` | `NLA_POLICY_RANGE(NLA_U8, FIREWALL_RULE_TYPE_IP, FIREWALL_RULE_TYPE_MAX)` |
| `FIREWALL_RULE_ATTR_IPV4` | `NLA_BE32` |
| `FIREWALL_RULE_ATTR_PORT` | `NLA_POLICY_MIN(NLA_U16, FIREWALL_PORT_MIN)` |

`NLA_POLICY_NESTED_ARRAY` (spec 01 review note): it validates each entry's **payload** against
`firewall_rule_policy`, but does **not** check the entry's own attribute type, and it does not count.
The handler therefore checks `nla_type(entry) == FIREWALL_RULES_ATTR_RULE` and counts entries itself.
Confirm the exact v7.0 semantics in `lib/nlattr.c` (`nla_validate_array`) and cite them in G3.

**Family:**

```c
static const struct genl_small_ops firewall_genl_ops[] = {
	{
		.cmd   = FIREWALL_CMD_REPLACE_RULES,
		.doit  = firewall_genl_replace_rules,
		.flags = GENL_ADMIN_PERM,          /* CAP_NET_ADMIN */
	},
};

static struct genl_family firewall_genl_family __ro_after_init = {
	.name        = FIREWALL_GENL_FAMILY_NAME,
	.version     = FIREWALL_GENL_VERSION,
	.maxattr     = FIREWALL_ATTR_MAX,
	.policy      = firewall_attr_policy,
	.module      = THIS_MODULE,
	.small_ops   = firewall_genl_ops,
	.n_small_ops = ARRAY_SIZE(firewall_genl_ops),
	.netnsok     = false,                  /* init_net only, like the hook */
	/* .resv_start_op: verify in v7.0 include/net/genetlink.h which value gives STRICT
	 * validation for FIREWALL_CMD_REPLACE_RULES, and set it accordingly with a comment. */
};
```

`.resv_start_op` must be set so that `FIREWALL_CMD_REPLACE_RULES` gets **strict** validation (unknown
attributes and trailing data rejected). This is a G3 row with the v7.0 source quoted — do not guess.

**Handler** `firewall_genl_replace_rules(struct sk_buff *skb, struct genl_info *info)` — validate
everything **before** allocating, then build, then install:

1. `info->genlhdr->version != FIREWALL_GENL_VERSION` → `NL_SET_ERR_MSG(info->extack, …)`, `-EINVAL`.
2. `RULE_COUNT` missing → `GENL_REQ_ATTR_CHECK` (or equivalent) → `-EINVAL`. Read `count`.
3. `count == 0`: `RULES` must be absent **or** contain zero entries; otherwise `-EINVAL`.
   `count > 0`: `RULES` must be present; otherwise `-EINVAL`.
4. **Pass 1 (validate + count, no allocation):** `nla_for_each_nested(entry, info->attrs[FIREWALL_ATTR_RULES], rem)`:
   - `nla_type(entry) != FIREWALL_RULES_ATTR_RULE` → `-EINVAL`;
   - more entries than `count` → `-EINVAL` (stop early; no unbounded loop);
   - `nla_parse_nested(tb, FIREWALL_RULE_ATTR_MAX, entry, firewall_rule_policy, info->extack)` (the
     strict variant) — error → return it;
   - `ID` and `TYPE` mandatory; `TYPE == IP` ⇒ `IPV4` present **and** `PORT` absent; `TYPE == PORT` ⇒
     `PORT` present **and** `IPV4` absent; else `-EINVAL`;
   - count `n_ips` / `n_ports`.
   After the loop: `rem != 0` (trailing garbage) → `-EINVAL`; `n_ips + n_ports != count` → `-EINVAL`.
5. `firewall_ruleset_alloc(n_ips, n_ports)` → `NULL` ⇒ `-ENOMEM`.
6. **Pass 2 (fill):** walk again, copy `nla_get_be32` / `nla_get_u16` into the arrays. Pass 1
   guarantees the shape, but keep index bounds checks (`i < n_ips`) — defence in depth, `WARN_ON_ONCE`
   + free + `-EINVAL` if ever violated.
7. `firewall_ruleset_finalize(rs)`; `firewall_ruleset_install(rs)`; return `0` (genetlink sends the
   ACK when user space set `NLM_F_ACK`).
8. Every error path before step 7 frees what it allocated and leaves `active_ruleset` untouched.
   Error logs are `pr_warn_ratelimited` with the errno and the stage name only — no attribute values.
   `extack` messages are fixed strings.

**Init / exit order:**
- init: (self-test) → empty ruleset → `genl_register_family` → `nf_register_net_hook`; unwind in
  reverse on failure.
- exit: `nf_unregister_net_hook` → `genl_unregister_family` → swap to `NULL`, `synchronize_rcu`, free.
  (After `genl_unregister_family` returns no handler can be running — cite why in a comment.)

`MODULE_VERSION("0.5")`.

### 2. Agent — `firewall-agent/src/netlink.h` + `src/netlink.c`

```c
struct fw_nl;                                    /* opaque: nl_sock + resolved family id */

int  fw_nl_open(struct fw_nl **out);             /* alloc socket, genl_connect, resolve family */
int  fw_nl_replace(struct fw_nl *nl, const struct fw_ruleset *rs); /* send + wait for ACK/error */
void fw_nl_close(struct fw_nl *nl);              /* NULL-safe */
const char *fw_nl_strerror(int err);

/* Pure message builder (no socket) — unit-tested. */
int fw_nl_build_replace(const struct fw_ruleset *rs, int family_id, struct nl_msg **out);
```

- Return `0` on success, a **negative libnl error code** (`-NLE_*`) otherwise; `fw_nl_strerror`
  wraps `nl_geterror`. A kernel `-EPERM`/`-EINVAL`/`-ERANGE`/`-ENOMEM` arrives as the matching `NLE_*`
  through the ACK — document the mapping you rely on (G3, libnl 3.12 source).
- `fw_nl_build_replace`: `genlmsg_put(msg, NL_AUTO_PORT, NL_AUTO_SEQ, family_id, 0, 0,
  FIREWALL_CMD_REPLACE_RULES, FIREWALL_GENL_VERSION)`; `RULE_COUNT = rs->count`; `RULES` nest only
  when `count > 0`, one `FIREWALL_RULES_ATTR_RULE` nest per rule with `ID`, `TYPE`, and `IPV4`
  (`nla_put_u32` of the already-network-order value — say why that preserves the bytes) **or**
  `PORT`. Size the message for the worst case (`FIREWALL_MAX_RULES` rules) with
  `nlmsg_alloc_size()` computed from `nla_total_size`-style arithmetic, not a magic number. Every
  `nla_put*`/`nla_nest_start` return value checked; on failure free the message, return the error.
  `rs->count > FIREWALL_MAX_RULES` → `-NLE_RANGE` without building.
- `fw_nl_replace`: build, then `nl_send_sync()` (sends with ACK request and waits; frees the msg).
  Socket buffer large enough for the worst-case message (`nl_socket_set_buffer_size`) — justify the
  number from the size calculation.
- `fw_nl_open`: family not found (module not loaded) → a distinct error the caller can log as
  "module not loaded" (`-NLE_OBJ_NOTFOUND`).
- No `printf`/logging inside `netlink.c` — errors are returned.
- `Makefile`: add `src/netlink.c` to `LIB_SRCS`.

### 3. Unit tests — `firewall-agent/tests/test_netlink.c` (`run_netlink_tests`)

No kernel, no socket: build the message with `fw_nl_build_replace(rs, 42, &msg)` and parse it back
with libnl (`genlmsg_parse` / `nla_parse_nested`), asserting:

| # | Test |
|---|---|
| N1 | genl header: `cmd == FIREWALL_CMD_REPLACE_RULES`, `version == FIREWALL_GENL_VERSION`, `nlmsg_type == 42` |
| N2 | empty ruleset → `RULE_COUNT == 0`, **no** `RULES` attribute |
| N3 | 1 IP + 1 port → count 2; entries of type `FIREWALL_RULES_ATTR_RULE`; IP entry has `ID`, `TYPE=IP`, `IPV4` with the same 4 bytes, **no** `PORT`; port entry the mirror |
| N4 | `FIREWALL_MAX_RULES` rules → builds; count and the number of entries both 1024; last entry intact |
| N5 | `count = FIREWALL_MAX_RULES + 1` → `-NLE_RANGE`, `*out` untouched |
| N6 | `fw_nl_strerror` non-NULL for `0` and a few `-NLE_*` |

### 4. Probe — `firewall-agent/probe/fw_probe.c` → `build/fw-probe` (`make probe`)

A VM test tool, **not** installed, **not** part of the agent binary. Uses `netlink.c` for valid sets
and raw libnl for malformed ones. One subcommand per case; prints `ACCEPTED` or
`REJECTED <libnl error text> (<code>)`; exit `0` if the outcome matches the case's **expected**
outcome, `1` otherwise — so the reviewer's checklist is just exit codes.

| Subcommand | Sends | Expected |
|---|---|---|
| `valid` | IP `8.8.8.8` + port `5555` | ACCEPTED |
| `valid-alt` | IP `1.1.1.1` only | ACCEPTED |
| `empty` | count 0, no `RULES` | ACCEPTED |
| `max` | 1024 rules: `8.8.8.8` + 1023 IPs in `198.18.0.0/15` | ACCEPTED |
| `bad-version` | `valid` with version 2 | REJECTED |
| `no-count` | `valid` without `RULE_COUNT` | REJECTED |
| `count-mismatch` | count 3, two entries | REJECTED |
| `too-many` | count 1025 with 1025 entries | REJECTED |
| `missing-rules` | count 2, no `RULES` | REJECTED |
| `empty-with-rules` | count 0 with one entry | REJECTED |
| `bad-type` | entry `TYPE = 3` | REJECTED |
| `ip-and-port` | IP entry that also carries `PORT` | REJECTED |
| `port-zero` | port entry `PORT = 0` | REJECTED |
| `ip-short` | `IPV4` attribute with 2 bytes payload | REJECTED |
| `wrong-entry-type` | entry nested as attribute type 2 | REJECTED |
| `unknown-attr` | `valid` + top-level attribute type 9 | REJECTED |

Malformed cases are built by hand with raw libnl calls so they bypass `fw_nl_build_replace`'s
checks. `Makefile`: `probe` target (same `CFLAGS`, no sanitizers), `.PHONY`.

## Out of scope (a finding if done)

A second command (CLEAR/GET/dump), multicast groups, HTTP/JSON/config/`main.c` changes, installing
the probe, netns support.

## Static acceptance criteria (Git Bash, repo root)

1. One op, privileged: `grep -nE '\.cmd|\.doit|\.dumpit|GENL_ADMIN_PERM|GENL_UNS_ADMIN_PERM' kernel/firewall_module.c` → one `.cmd`, one `.doit`, no `.dumpit`, `GENL_ADMIN_PERM`.
2. Policies: `grep -nE 'NLA_POLICY_(MAX|RANGE|MIN|NESTED_ARRAY)|NLA_BE32|NLA_U32' kernel/firewall_module.c` → the six rows of §1.
3. Validate-before-allocate: paste the handler with each `return` annotated `[pass 1]`, `[alloc]`,
   `[pass 2]`, `[install]`; no `firewall_ruleset_alloc` call precedes the end of pass 1.
4. Entry type and count are checked by hand: `grep -n 'nla_type\|FIREWALL_RULES_ATTR_RULE\|rem' kernel/firewall_module.c` → the type check, the over-count stop and the `rem` check.
5. Strict parsing: `grep -n 'nla_parse_nested\|_deprecated\|resv_start_op' kernel/firewall_module.c` → `nla_parse_nested` (no `_deprecated`), and `resv_start_op` with its comment.
6. No attribute values in kernel logs: `grep -nE 'pr_(warn|err|info).*%' kernel/firewall_module.c` → only `%d`/`%u`/`%pI4` in the hook's drop lines and counts/errnos elsewhere (paste and classify each).
7. Unload order: paste `firewall_module_exit` — hook, family, RCU, free.
8. Agent: `grep -n 'printf\|fprintf\|exit(' firewall-agent/src/netlink.c` → no output; `grep -n '^LIB_SRCS' firewall-agent/Makefile` → `src/rules.c src/netlink.c`.
9. Probe table complete: `grep -oE '"(valid|valid-alt|empty|max|bad-version|no-count|count-mismatch|too-many|missing-rules|empty-with-rules|bad-type|ip-and-port|port-zero|ip-short|wrong-entry-type|unknown-attr)"' firewall-agent/probe/fw_probe.c | sort -u | wc -l` → `16`.
10. Tests: ≥ 6 `static void test_` in `test_netlink.c`, `RUN_TEST` set-equality as before, `run_netlink_tests` wired.
11. Scope: `git diff --stat <start>..HEAD` → `kernel/firewall_module.c`, `firewall-agent/{Makefile,src/netlink.[ch],tests/test_netlink.c,tests/test_main.c,tests/test_harness.h,probe/fw_probe.c}`, `ralph/fix_plan.md`, `Docs/AI convertion.txt`.
12. Gates G1–G8. G3 rows at least: `genl_register_family`, `genl_unregister_family`, `struct genl_small_ops`,
    `struct genl_family` fields used incl. `resv_start_op` (quote the v7.0 comment), `GENL_ADMIN_PERM`
    (who checks it and against which user namespace), `NLA_POLICY_NESTED_ARRAY` + `nla_validate_array`,
    `nla_for_each_nested`, `nla_parse_nested`, `nla_type`, `nla_get_be32`, `nla_get_u16`,
    `NL_SET_ERR_MSG`, `GENL_REQ_ATTR_CHECK`; libnl 3.12: `nl_socket_alloc`, `genl_connect`,
    `genl_ctrl_resolve`, `genlmsg_put`, `nla_nest_start`/`nla_nest_end`, `nla_put_u32/u16/u8`,
    `nlmsg_alloc_size`, `nl_send_sync`, `nl_socket_set_buffer_size`, `genlmsg_parse`, `nl_geterror`.

## VM verification (reviewer walks the user through this)

VM repo path `/media/sf_kernel-Noammazouz`; no `git`/`curl`. **Snapshot first (H3).**
`P=/media/sf_kernel-Noammazouz/firewall-agent/build/fw-probe`. Port check helper (reviewer gives it as
one line): `nc -l 127.0.0.1 5555 & L=$!; sleep 1; nc -z -w2 127.0.0.1 5555; echo "5555 -> $?"; kill $L 2>/dev/null`
(and the same for `5556` as control).

- **V1 — builds.** Kernel `make clean && make W=1` → 0 warnings in our files; `checkpatch` → 0 errors.
  Agent `make clean && make && make test && make probe` → green, no warning, no sanitizer report.
- **V2 — family registered.** `sudo insmod kernel/firewall_module.ko`; `genl-ctrl-list 2>/dev/null | grep FIREWALL`
  (package `libnl-utils`; reviewer gives the install line) → listed, version 1.
- **V3 — valid set enforced.** `sudo $P valid; echo $?` → `ACCEPTED`, `0`; `ping -c3 8.8.8.8` → 100% loss;
  `ping -c3 8.8.4.4` → 0%; port check → `5555 -> 1`, `5556 -> 0`; `dmesg` → `generation 1, 1 ip, 1 port`.
- **V4 — every malformed case is rejected and changes nothing.** One loop over the 12 `REJECTED`
  subcommands, each `sudo $P <case>; echo "<case> $?"` → all `0`; then `ping -c3 8.8.8.8` → still 100%
  loss, port `5555 -> 1`; `dmesg` → no new `ruleset installed` line.
- **V5 — unprivileged.** `$P valid-alt; echo $?` (no sudo) → `REJECTED` with a permission error (exit
  `1` — the probe expects ACCEPTED for `valid-alt`, so the reviewer reads the error text: must be
  `EPERM`/"Operation not permitted"); `ping 8.8.8.8` still dropped, `ping 1.1.1.1` still passes.
- **V6 — replace and clear.** `sudo $P valid-alt` → `1.1.1.1` dropped, `8.8.8.8` passes again;
  `sudo $P empty` → both pass, `5555 -> 0`; `sudo $P max` → `8.8.8.8` dropped, `dmesg` `1024 ip`.
- **V7 — race stress.** `ping -f -c 20000 -q 8.8.4.4 &` (sudo for `-f`) while
  `for i in $(seq 300); do sudo $P valid >/dev/null; sudo $P empty >/dev/null; done`; then
  `dmesg | grep -ciE 'BUG|WARNING|Oops|RCU stall|use-after-free'` → `0`.
- **V8 — unload with rules installed.** `sudo $P valid && sudo rmmod firewall_module` → `unloaded`;
  `ping 8.8.8.8` passes; `genl-ctrl-list | grep -c FIREWALL` → `0`; re-insmod → empty set, `8.8.8.8` passes.
- **V9 — mutation.** `cp kernel/firewall_module.c /tmp/fm.c.bak`; delete the
  `n_ips + n_ports != count` check; rebuild, reload; `sudo $P count-mismatch; echo $?` → `1`
  (now ACCEPTED); restore from `/tmp`, rebuild, reload → `0`.
