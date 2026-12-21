# kernel-Noammazouz: what is left for stages 1-12

Reviewed branch: `feature/NetFilter` (8 Dec 2026). Companion file: `firewall-repo-todo-stages-1-12.md`.

Decisions this list follows: IP rules get a `direction` (`src` / `dst` / `any`, default `any`); port rules keep matching the destination port only; whitelist mode is a later stretch goal that needs connection tracking first; the target kernel is 7.0 (Ubuntu 26.04).

**Start after** item 6 of the firewall file is done, so `GET /api/firewall/rules` already returns `direction`. Until then the agent simply ignores that key, so nothing breaks in between.

---

## 1. Add `direction` to IP rules (kernel + agent side)

**Why:** Stage 11 Task 9 asks for separate source and destination lists. Today `struct firewall_ruleset` has one `ips[]` array, and the hook drops a packet when **either** its source or its destination is in it. That behaviour becomes `any`, and two new kinds are added:
- `src`: drop when the packet's **source** is the address.
- `dst`: drop when the packet's **destination** is the address.

### 1a. Protocol: `kernel/firewall_protocol.h`

- [ ] Add `enum firewall_rule_direction { FIREWALL_DIR_UNSPEC, FIREWALL_DIR_ANY, FIREWALL_DIR_SRC, FIREWALL_DIR_DST, __FIREWALL_DIR_MAX }`.
- [ ] Add a new `FIREWALL_RULE_ATTR_DIRECTION` at the **end** of `enum firewall_rule_attr` (never renumber the existing attributes).
- [ ] Bump `FIREWALL_GENL_VERSION` to `2`. The module already rejects any other version, so an old agent cannot send v1 messages to a new module by mistake. Install both together (item 4).

### 1b. Module: `kernel/firewall_module.c`

- [ ] **Policy:** `[FIREWALL_RULE_ATTR_DIRECTION] = NLA_POLICY_RANGE(NLA_U8, FIREWALL_DIR_ANY, FIREWALL_DIR_DST)`.
- [ ] **Parsing, in `firewall_parse_rule`:** a missing direction means `ANY`. A direction on a PORT rule is rejected (ports stay destination-only).
- [ ] **Data structure, in `struct firewall_ruleset`:** replace `ips` / `n_ips` with three sorted arrays: `ips_any`, `ips_src`, `ips_dst`.
  - Update `firewall_ruleset_alloc`, `_free` and `_finalize`.
  - Update the two counting passes in `firewall_genl_replace_rules`.
  - Update the "ruleset installed" log line to print the three counts.
  - Keep the `FIREWALL_MAX_RULES` cap on the **total**.
- [ ] **Matching, in `firewall_hook_func`:** drop when `saddr ∈ src ∪ any` **or** `daddr ∈ dst ∪ any`. Keep the same safe parsing, rate-limited logging and default `NF_ACCEPT`. Say in the log line which set matched.
- [ ] **A second hook for outgoing traffic:** register the same function at `NF_INET_LOCAL_OUT` as well as `NF_INET_PRE_ROUTING`. Use an array of two `nf_hook_ops` with `nf_register_net_hooks(&init_net, ops, 2)`, and unregister both on exit and on the init error path.
  - **Why:** `PRE_ROUTING` only sees packets arriving at the VM. A `dst 1.1.1.1` rule should also stop the VM's own packets *to* 1.1.1.1, and those only pass `LOCAL_OUT`.
  - **Side effect:** `any` rules then also block outgoing packets immediately, instead of only dropping the replies.
- [ ] **Selftest, under `#ifdef FIREWALL_SELFTEST`:** add cases where a `src` rule matches only `saddr`, a `dst` rule matches only `daddr`, `any` matches both, and the same IP sits in two sets.

### 1c. Agent: `firewall-agent/src/`

- [ ] `rules.h`: add `uint8_t direction` to `struct fw_rule`.
- [ ] `rules.c`, in `parse_entry`, for IP rules:
  - a missing `"direction"` key -> `ANY` (works with an older API);
  - `"src"` / `"dst"` / `"any"` -> the matching value;
  - anything else -> reject the **whole** poll, like every other invalid field today.
  - Port rules: accept a missing key or `"any"`; reject anything else.
- [ ] `netlink.c`: `nla_put_u8(msg, FIREWALL_RULE_ATTR_DIRECTION, r->direction)` for IP rules. Send version 2.
- [ ] `agent_version.h`: `--version` now prints `protocol 2`.
- [ ] `probe/fw_probe.c`: add Netlink cases for a valid direction, an out-of-range direction, and a direction on a port rule.
- [ ] Tests:
  - `tests/test_rules.c`: parse `src` / `dst` / `any` / missing / invalid.
  - `tests/test_netlink.c` and `tests/test_protocol.c`: the attribute is emitted, and version 2 is sent.
  - `tests/fixtures/api_rules_grouped.json`: add `direction` to its IP rules.

**Done when:**
- [ ] `make -C kernel` (and `make -C kernel SELFTEST=1`, then load it and check `selftest passed` in dmesg) and `make -C firewall-agent test` are clean.
- [ ] `sudo ./firewall-agent/build/fw-probe` passes against the loaded module.
- [ ] In the VM, with the agent running:
  - `dst 1.1.1.1`: `ping -c1 1.1.1.1` fails at once with "Operation not permitted" (dropped at `LOCAL_OUT`).
  - `src 1.1.1.1`: the ping is sent but times out (the reply is dropped at `PRE_ROUTING`).
  - `any`: both of the above happen.
  - In all three cases, `ping 8.8.4.4` still works.

**Lock-out warning, put it in the README:** never create a `src` rule for the VM's own IP, or a `dst` / `any` rule for the API host (`192.168.56.1`). Either one cuts the agent off from the API. The agent then keeps enforcing its last rules, so you cannot undo the rule from the web app. To recover: `sudo systemctl stop firewall-agent && sudo rmmod firewall_module`. Optional hardening: have the agent refuse to send a rule that matches its own API host.

## 2. Tests: extend `tests/system_test.py`

- [ ] Add steps after P3:
  - P3a: create `dst 1.1.1.1`, expect the immediate EPERM.
  - P3b: switch it to `src`, which with the current API means delete it and create it again; expect a timeout.
  - P3c: clean up.
- [ ] Keep the rule that the test refuses to run if its reserved values already exist.

**Done when:**
- [ ] `python3 tests/system_test.py` prints PASS for every step, and still fails visibly when the agent is frozen (your existing SIGSTOP check).

## 3. State the kernel requirement in the README

**Why:** the module uses `cmp_int()`, which is not in older kernels. A test build against Ubuntu 24.04's 6.8 headers fails with `implicit declaration of function 'cmp_int'`. Your target is 7.0, where it builds, so this is documentation only.

**Change:** in "Requirements", replace "tested on" with an explicit requirement: Ubuntu 26.04 / kernel 7.0 or newer, because of `cmp_int`.

**Done when:**
- [ ] The README states the kernel requirement and why.

## 4. Reinstall and re-run the Stage 12 verification

**Why:** both binaries change protocol version together, and the hook layout changes. The verification log should describe what is actually installed.

**Steps:**
- [ ] `sudo sh deploy/uninstall.sh` (the module changed, so a plain reinstall would not reload it).
- [ ] `make -C kernel && make -C firewall-agent`, then `sudo sh deploy/install.sh`.
- [ ] Re-run the 8 steps of Stage 12 Task 8 (including the reboot) plus the new direction checks from item 1.
- [ ] Update `Docs/stage12_verification.md`.
- [ ] Update the "Rule semantics" table in `README.md`: `ip` + `src` / `dst` / `any`; ports destination only; whitelist skipped (stretch goal).

**Done when:**
- [ ] `firewall-agent --version` prints `protocol 2`.
- [ ] dmesg shows `ruleset installed` with the three IP counts.
- [ ] Every step in the updated log is judged pass.

## 5. AI chat records (only if you keep this rule)

Undecided. If kept: one exported chat per stage under `Docs/ai/`, replacing the compiled `Docs/AI convertion.txt`.

---

### Checklist

- [ ] 1a. Protocol v2 with a direction attribute
- [ ] 1b. Module: three IP sets, `LOCAL_OUT` hook, selftest cases
- [ ] 1c. Agent: parse and send direction, probe, unit tests
- [ ] 2. `system_test.py` direction steps
- [ ] 3. README: kernel 7.0+ requirement and lock-out warning
- [ ] 4. Reinstall, re-run the 8-step verification, update docs
- [ ] 5. AI records (if kept)

### Not in this list (later)

- **Merging this repo into the firewall repo:** after stages 1-12 are finished, before Stage 13.
- **Connection tracking and whitelist mode:** stretch goal.
