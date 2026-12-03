# Spec 03 — Task 3 (part 1): kernel ruleset, RCU, IP and port matching

Promise: `<promise>SPEC03-RULESET-COMPLETE</promise>` · max iterations 12
Rulings: 2, 4 (matching semantics), 8 (build-then-swap under RCU), 11, 12.
Start of spec (`<start>`): `git log -1 --format=%h --grep="review spec 02 - pass"`.

## Brief

> **Task 3** — Remove the hardcoded IP and port arrays from the filtering path. […] Construct the
> replacement ruleset first; only after it is valid should it become the active ruleset. […] The
> Netfilter hook must read only the currently active in-kernel rules and must not perform HTTP, JSON,
> file, or database operations. Use appropriate kernel synchronization so rule replacement cannot race
> unsafely with packet inspection.

## Goal

The module enforces whatever **active ruleset** is installed, read under RCU, and starts with an
**empty** one (accept all). The install path (build → swap → wait → free) exists and is exercised by
an in-kernel self-test; spec 04 only adds the Netlink front door to it. No Netlink in this spec.

## In scope — `kernel/firewall_module.c` (rewrite) and `kernel/Makefile`

### 1. Kernel coding style

Convert the whole file to kernel style (tabs, `/* */` comments, line length per `checkpatch.pl`).
This spec is where `firewall_module.c` starts being checked by `checkpatch` (spec 01 V7 skipped it).

### 2. Removed

`MAX_BLOCKED_IPS`, `blocked_source_strs`, `blocked_sources`, `num_blocked_sources`,
`blocked_dest_strs`, `blocked_destinations`, `num_blocked_destinations`, `ip_in_list`, the `in_aton`
parsing loop, `#include <linux/inet.h>` (if nothing else needs it), the two list `BUILD_BUG_ON`s, the
per-packet *accept* log line (`src=… dst=…`, it floods `dmesg` and stage 11 needed it only for its own
verification). Keep spec 01's `BUILD_BUG_ON(sizeof(FIREWALL_GENL_FAMILY_NAME) > GENL_NAMSIZ)`.

### 3. The ruleset

```c
struct firewall_ruleset {
	u32 generation;     /* 0 = the empty set installed at load */
	u32 n_ips;
	u32 n_ports;
	__be32 *ips;        /* sorted (raw u32 compare), NULL when n_ips == 0 */
	u16 *ports;         /* sorted, host order, NULL when n_ports == 0 */
};

static struct firewall_ruleset __rcu *active_ruleset;
static DEFINE_MUTEX(ruleset_lock);   /* serialises writers; readers never take it */
static u32 ruleset_generation;       /* protected by ruleset_lock */
```

Functions (all `static`; spec 04 calls them):

| Function | Context | Contract |
|---|---|---|
| `firewall_ruleset_alloc(u32 n_ips, u32 n_ports)` | process, may sleep | `kzalloc` the struct, `kvmalloc_array` each non-empty array (`GFP_KERNEL`); rejects `n_ips + n_ports > FIREWALL_MAX_RULES` (returns `NULL`); on any failure frees what it allocated and returns `NULL` |
| `firewall_ruleset_free(struct firewall_ruleset *rs)` | process | `NULL`-safe; `kvfree` both arrays, `kfree` the struct |
| `firewall_ruleset_finalize(struct firewall_ruleset *rs)` | process | `sort()` both arrays (`<linux/sort.h>`) with the same comparators the lookups use |
| `firewall_ruleset_install(struct firewall_ruleset *new_rs)` | process, may sleep | under `ruleset_lock`: `new_rs->generation = ++ruleset_generation` (the empty set installed at init keeps 0), swap with `rcu_replace_pointer(active_ruleset, new_rs, lockdep_is_held(&ruleset_lock))`; unlock; `synchronize_rcu()`; free the old one; one `pr_info` line: `ruleset installed: generation %u, %u ip, %u port`. Cannot fail. |
| `firewall_match_ip(const struct firewall_ruleset *rs, __be32 addr)` | atomic (RCU read side) | `bsearch()` (`<linux/bsearch.h>`); `false` when `n_ips == 0` |
| `firewall_match_port(const struct firewall_ruleset *rs, u16 port)` | atomic | same for ports |

**Why `synchronize_rcu()` and not `call_rcu`/`kfree_rcu`:** the ruleset is three allocations, the
writer runs in process context and replaces are rare (one per poll), so waiting in the writer is the
simplest correct choice. Put that reasoning in a comment.

### 4. The hook (`firewall_hook_func`)

In order:
1. `pskb_may_pull(skb, sizeof(struct iphdr))` fails → `NF_ACCEPT` (fail-open, unchanged from stage
   11, documented).
2. `iph = ip_hdr(skb)`; if `iph->ihl < 5` → `NF_ACCEPT` (malformed; the IP stack drops it later).
3. `rcu_read_lock()`; `rs = rcu_dereference(active_ruleset)`; a `NULL` `rs` is treated as empty.
4. IP rule (ruling 4): `firewall_match_ip(rs, iph->saddr) || firewall_match_ip(rs, iph->daddr)` →
   verdict `NF_DROP`, log `pr_info_ratelimited("dropped %pI4 -> %pI4 (ip rule)\n", …)`.
5. Port rule: only if `iph->protocol` is `IPPROTO_TCP` or `IPPROTO_UDP`, **and** the packet is not a
   non-first fragment (`iph->frag_off & htons(IP_OFFSET)` is 0). Read the 4-byte source/destination
   port pair with `skb_header_pointer(skb, skb_network_offset(skb) + iph->ihl * 4, sizeof(_ports),
   &_ports)` (both TCP and UDP start with `__be16 source, dest`); `NULL` → no port match (accept).
   `firewall_match_port(rs, ntohs(dest))` → `NF_DROP`, log ratelimited `"dropped %pI4 -> %pI4 dport
   %u (port rule)\n"`.
6. `rcu_read_unlock()` on **every** path before returning the verdict. No allocation, no sleeping,
   no mutex, no I/O between lock and unlock.

### 5. Init / exit

- **Init:** allocate the empty ruleset (`firewall_ruleset_alloc(0, 0)`) → `-ENOMEM` on failure;
  `rcu_assign_pointer(active_ruleset, empty)`; register the hook (on failure free the empty set,
  return the error); `pr_info("loaded\n")`. Drop the stage-11 `"hello world"` line.
- **Exit:** unregister the hook; `rs = rcu_replace_pointer(active_ruleset, NULL, true)` (or
  `rcu_dereference_protected(…, 1)` + `RCU_INIT_POINTER`); `synchronize_rcu()`; free; `pr_info("unloaded\n")`.
- Spec 04 will insert the Generic Netlink family between these steps; leave the order easy to extend.

### 6. In-kernel self-test (build-time option, not in the production module)

Under `#ifdef FIREWALL_SELFTEST`, a `static int __init firewall_selftest(void)` called first in init:
builds rulesets with `firewall_ruleset_alloc` + `finalize` (no install) and checks, with
`pr_err("selftest failed: <case>\n")` + return `-EINVAL` on the first failure, and
`pr_info("selftest passed: %d cases\n", n)` at the end:

- empty set matches nothing (`0.0.0.0`, `255.255.255.255`, port 1, 65535);
- IPs given **unsorted** (`8.8.8.8`, `1.1.1.1`, `255.255.255.255`, `0.0.0.0`, `192.168.56.1`) all
  match after finalize; `8.8.4.4`, `1.1.1.2` do not;
- duplicates (`8.8.8.8` twice) still match, and a neighbour does not;
- ports unsorted (`65535`, `1`, `5555`, `22`) all match; `5556`, `2` do not;
- 1024 IPs (`10.0.x.y`) → first, last and a middle one match, one past the end does not;
- `firewall_ruleset_alloc(1024, 1)` returns `NULL` (over the cap); `(0, 0)` does not.

`kernel/Makefile`: `make SELFTEST=1` adds `ccflags-y += -DFIREWALL_SELFTEST`; plain `make` does not.
Keep `all` / `clean` and `.PHONY`.

### 7. Version

`MODULE_VERSION("0.4")`; `MODULE_DESCRIPTION` updated to describe the runtime ruleset.

## Out of scope (a finding if done)

Generic Netlink (family, ops, policies — spec 04); any module parameter; any `/proc` or sysfs file;
a whitelist / default-deny path; a `LOCAL_OUT` hook; touching `firewall-agent/`.

## Static acceptance criteria (Git Bash, repo root)

1. Hardcoded rules gone: `grep -nE 'blocked_|MAX_BLOCKED_IPS|in_aton|ip_in_list|hello world|8\.8\.8\.8|192\.168\.' kernel/firewall_module.c`
   → matches only inside `#ifdef FIREWALL_SELFTEST` (paste them with line numbers and the `#ifdef`/`#endif` lines bracketing them).
2. RCU discipline:
   `grep -nE 'rcu_read_lock|rcu_read_unlock|rcu_dereference\(|rcu_replace_pointer|rcu_assign_pointer|synchronize_rcu|__rcu' kernel/firewall_module.c`
   → `__rcu` on `active_ruleset`; exactly one `rcu_read_lock` and every return path of the hook after
   it preceded by an unlock (paste the hook and annotate each return).
3. No sleeping in the hook: the hook body contains none of
   `grep -nE 'GFP_KERNEL|mutex_|synchronize_rcu|kvmalloc|kzalloc|msleep'` (paste the hook's line range and the grep on that range).
4. No user-space or I/O code in the kernel: `grep -rnE 'curl|cJSON|filp_open|kernel_read|sock_create' kernel/` → no output.
5. Self-test gated: `grep -n 'FIREWALL_SELFTEST' kernel/firewall_module.c kernel/Makefile` → the
   `#ifdef`, its `#endif`, the init call site (also inside `#ifdef`) and the Makefile `ccflags-y` line.
6. Functions from §3 all exist and are `static`:
   `grep -nE '^static .*firewall_(ruleset_alloc|ruleset_free|ruleset_finalize|ruleset_install|match_ip|match_port)\(' kernel/firewall_module.c` → 6 lines.
7. Port read is bounds-safe: `grep -n 'skb_header_pointer\|IP_OFFSET\|ihl' kernel/firewall_module.c` → the read, the fragment check and the `ihl < 5` guard.
8. Tabs: `grep -cP '^ {4}' kernel/firewall_module.c` → `0`.
9. Scope: `git diff --stat <start>..HEAD` → `kernel/firewall_module.c`, `kernel/Makefile`, `ralph/fix_plan.md`, `Docs/AI convertion.txt` only.
10. Gates G1–G8. G3 has a row for every kernel symbol used for the first time: at least
    `rcu_replace_pointer`, `rcu_dereference`, `rcu_assign_pointer`, `synchronize_rcu`,
    `lockdep_is_held`, `DEFINE_MUTEX`, `kvmalloc_array`, `kvfree`, `kzalloc`, `sort`, `bsearch`,
    `skb_header_pointer`, `skb_network_offset`, `IP_OFFSET`, `pr_info_ratelimited` — each with its
    v7.0 path:line and why it is legal in the context you call it.

## VM verification (reviewer walks the user through this)

VM repo path `/media/sf_kernel-Noammazouz`; no `git`/`curl` in the VM. **Snapshot first (H3).**

- **V1 — clean build + style.** `cd kernel && make clean && make W=1 2>&1 | tee /tmp/k.log; grep -cE 'firewall_(module|protocol)\.[ch].*warning' /tmp/k.log` → `0`.
  `perl /tmp/checkpatch/checkpatch.pl --no-tree -f firewall_module.c` → `0 errors` (warnings listed, judged).
- **V2 — self-test.** `make clean && make SELFTEST=1 && sudo insmod firewall_module.ko && sudo dmesg | grep firewall_module | tail -3`
  → `selftest passed: N cases`, `ruleset installed`/`loaded`; `sudo rmmod firewall_module`.
- **V3 — production build accepts everything** (no rules can be installed yet). `make clean && make && sudo insmod firewall_module.ko`;
  `ping -c3 8.8.8.8` → 0% loss (stage 11 dropped it — the hardcoded list is gone); `ping -c3 8.8.4.4` → 0% loss;
  from Windows `ping 192.168.56.101` → replies; `nc -l 127.0.0.1 5555 & sleep 1; nc -z -w2 127.0.0.1 5555; echo $?` → `0`.
- **V4 — load/unload stress.** `for i in $(seq 20); do sudo rmmod firewall_module && sudo insmod firewall_module.ko || break; done; echo $i`
  → `20`; `sudo dmesg | grep -ciE 'BUG|WARNING|Oops|RCU stall'` → `0`.
- **V5 — mutation.** `cp firewall_module.c /tmp/fm.c.bak`; comment out the `sort()` of the IP array
  in `firewall_ruleset_finalize` (one line; reviewer names it — not the comparator's sign, which sort
  and bsearch share, so inverting it would still pass); `make clean && make SELFTEST=1 && sudo insmod firewall_module.ko; echo $?`
  → load **fails**, `dmesg` shows `selftest failed: …`; `cp /tmp/fm.c.bak firewall_module.c`; rebuild with `SELFTEST=1` → loads, passed; `rmmod`.
