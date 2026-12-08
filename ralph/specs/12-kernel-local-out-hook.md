# Spec 12 — A second Netfilter hook at `LOCAL_OUT`

Promise: `<promise>SPEC12-LOCAL-OUT-COMPLETE</promise>` · max iterations 8
**Depends on spec 11, Reviewed.**
Rulings: 8, 12, 20, 22 (`Docs/plans/closeout-ralph-plan.md`); Stage 12 ruling 8 (unload order).
Start of spec (`<start>`): `git log -1 --format=%h --grep="docs(ralph): review spec 11 - pass"`.

## Why

`NF_INET_PRE_ROUTING` only sees packets **arriving** at the VM. A `dst 1.1.1.1` rule must also stop the
VM's own packets *to* 1.1.1.1, and those only pass `NF_INET_LOCAL_OUT`. Spec 11's manual M11 records
the gap: with `dst 1.1.1.1` installed, `ping 1.1.1.1` still gets replies. This spec registers the same
hook function at both points.

Side effects the plan accepts (ruling 8), to state in the code comment:
- `any` rules now block outgoing packets at once (the sender gets `EPERM`), not only the replies.
- **Port rules also apply to the VM's own outgoing packets** to that destination port, since the same
  function runs at `LOCAL_OUT`. A port rule on the API's port (`3000`) therefore cuts the agent off
  from the API (spec 16's lock-out warning lists it).
- Loopback traffic now passes the function twice (`LOCAL_OUT`, then `PRE_ROUTING` on `lo`); the
  verdict is the same both times.

## What to do (`kernel/firewall_module.c` only)

**A1.** Replace `static struct nf_hook_ops firewall_hook` with an array:
```c
static struct nf_hook_ops firewall_hooks[] = {
	{
		.hook     = firewall_hook_func,
		.pf       = NFPROTO_IPV4,
		.hooknum  = NF_INET_PRE_ROUTING,
		.priority = NF_IP_PRI_FIRST,
	},
	{
		.hook     = firewall_hook_func,
		.pf       = NFPROTO_IPV4,
		.hooknum  = NF_INET_LOCAL_OUT,
		.priority = NF_IP_PRI_FIRST,
	},
};
```
Rewrite the comment above it: why `PRE_ROUTING` (existing text), why `LOCAL_OUT` (the VM's own packets;
a `dst` rule), and the three side effects above.

**A2.** Init: `nf_register_net_hooks(&init_net, firewall_hooks, ARRAY_SIZE(firewall_hooks))` in place
of `nf_register_net_hook()`. Registration stays the **last** step of init, so its own failure needs no
hook cleanup: in v7.0 `nf_register_net_hooks()` unregisters the hooks it already registered before it
returns an error (cite `net/netfilter/core.c`, G3). The existing `err_family` / `err_free` path is
unchanged; a comment says why no `nf_unregister_net_hooks()` appears on it. (This is how the plan's
"unregister both … on the init error path" holds: nothing after the registration can fail.)

**A3.** Exit: `nf_unregister_net_hooks(&init_net, firewall_hooks, ARRAY_SIZE(firewall_hooks))` in place
of `nf_unregister_net_hook()`, still **first** — hooks, then the family, then `synchronize_rcu()`, then
free (Stage 12 ruling 8).

**A4.** `firewall_hook_func()` itself does not change: at `LOCAL_OUT` the IPv4 header is at
`skb->data` and `pskb_may_pull()` / `ip_hdr()` behave as at `PRE_ROUTING` (cite where `ip_local_out`
runs the hook in v7.0, G3). If the static reading finds a reason it does not hold, that is a Question,
not a silent change.

## Acceptance criteria (Git Bash, repo root — paste each command and its output in the log)

1. `grep -A7 '^- \*\*11\*\*' ralph/fix_plan.md | grep -c '\[x\] Reviewed'` → `1`.
2. `grep -nE 'NF_INET_[A-Z_]+' kernel/firewall_module.c` → exactly two lines, `NF_INET_PRE_ROUTING` and
   `NF_INET_LOCAL_OUT`, both inside `firewall_hooks[]`.
3. `grep -nE 'nf_(un)?register_net_hooks?\(' kernel/firewall_module.c` → exactly two lines:
   `nf_register_net_hooks(&init_net, firewall_hooks, ARRAY_SIZE(firewall_hooks))` in init and
   `nf_unregister_net_hooks(&init_net, firewall_hooks, ARRAY_SIZE(firewall_hooks))` in exit.
4. `grep -nw 'firewall_hook' kernel/firewall_module.c` → no output (the singular is gone).
5. Exit order: `grep -nE 'nf_unregister_net_hooks|genl_unregister_family|synchronize_rcu|firewall_ruleset_free\(rs\)' kernel/firewall_module.c`
   → inside `firewall_module_exit()` the line numbers increase in that order (paste the function).
6. `grep -c 'NF_IP_PRI_FIRST' kernel/firewall_module.c` → `2`.
7. Frozen hook body: `git diff <start>..HEAD -- kernel/firewall_module.c` → no `-`/`+` line between
   `static unsigned int firewall_hook_func(` and its closing brace (paste the diff).
8. Frozen elsewhere: `git diff --stat <start>..HEAD -- kernel/firewall_protocol.h firewall-agent deploy tests README.md` → empty.
9. Scope: `git diff --stat <start>..HEAD` → only `kernel/firewall_module.c`, `ralph/fix_plan.md`,
   `Docs/AI convertion.txt`.
10. Gates G1–G9. G3 rows (Linux v7.0): `nf_register_net_hooks` / `nf_unregister_net_hooks` (signature,
    and the partial-failure cleanup in `net/netfilter/core.c`), `NF_INET_LOCAL_OUT`, and where
    `__ip_local_out()` calls `nf_hook()` with the header at `skb->data`. G4 lists init's error paths
    with the new call. G9: open-literal scan; no new arithmetic (state it).

**Manual — not a loop criterion (REVIEW §6 M12):** build `W=1`, checkpatch; with the agent stopped,
probe `dir-dst` → `ping 1.1.1.1` fails at once with `Operation not permitted`; `dir-src` → times out;
`dir-any` → `EPERM`; `8.8.4.4` answers throughout; the loopback port rule still blocks; 20 load/unload
cycles under `ping -f`; mutation: register one hook only → `dir-dst` ping answers again (red).

## Out of scope (a finding if done)

Any change to the hook function, the match logic, the drop log line (spec 11), the protocol header,
the agent, `deploy/`, the README (spec 16); a hook at `FORWARD` / `LOCAL_IN` / `POST_ROUTING`; IPv6.

## If blocked

Spec 11 not Reviewed → "Blocked" once, no promise. `nf_register_net_hooks()` in v7.0 does **not**
clean up a partial registration → "Blocked" with the source lines: the init error path then needs a
design decision, not a guess.
