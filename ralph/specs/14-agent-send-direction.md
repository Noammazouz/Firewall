# Spec 14 — Agent: send `direction` to the kernel

Promise: `<promise>SPEC14-AGENT-SEND-COMPLETE</promise>` · max iterations 12
**Depends on spec 13, Reviewed.**
Rulings: 1, 2, 6, 7, 13, 20, 22 (`Docs/plans/closeout-ralph-plan.md`); Stage 12 rulings 5, 7, 9.
Start of spec (`<start>`): `git log -1 --format=%h --grep="docs(ralph): review spec 13 - pass"`.

## Why

The kernel accepts and enforces a direction since spec 11 (and at `LOCAL_OUT` since 12); the agent
parses it since spec 13. This spec closes the chain: `netlink.c` puts
`FIREWALL_RULE_ATTR_DIRECTION` in every IP rule entry, so a `src` / `dst` rule created in the app
changes which packets the VM drops. `--version` already prints `protocol 2` (`main.c:473-474` prints
`FIREWALL_GENL_VERSION`, bumped in spec 11); no version string changes here (spec 16).

The worst-case message grows: an IP entry is now a nest of four attributes (ID `u32`, TYPE `u8`, IPV4
`u32`, DIRECTION `u8`), 4 + 4 × 8 = **36** bytes, against 28 before. `fw_nl_replace_size()` and the
socket buffers derived from it must follow, or a full 1024-rule set no longer fits the message the
builder allocates.

## What to do

### A. `firewall-agent/src/netlink.c`

**A1 — `fw_nl_put_rule()`.** For `FIREWALL_RULE_TYPE_IP`: if `r->direction` is not one of
`FIREWALL_DIR_ANY`, `FIREWALL_DIR_SRC`, `FIREWALL_DIR_DST` → return `-NLE_INVAL` before writing
anything for the rule (the builder's `fail:` path frees the message — no partial message is sent,
Stage 12 ruling 5); otherwise, after the IPV4 attribute,
`nla_put_u8(msg, FIREWALL_RULE_ATTR_DIRECTION, r->direction)`. Port rules never carry the attribute
(ruling 2). Comment: why the builder checks (a zeroed `fw_rule` from a caller that forgot the field
must not silently become a kernel `-EINVAL` or, worse, `any`).

**A2 — `fw_nl_replace_size()`.** The per-rule worst case becomes the IP entry with four attributes;
rewrite the comment (IP: ID + TYPE + IPV4 + DIRECTION; PORT: ID + TYPE + PORT, smaller). State in the
log, computed by hand: `fw_nl_replace_size(1024)` = 16 + 4 + 8 + (4 + 1024 × 36) = **36,896** bytes
(was 28,704). `fw_nl_sockbuf_size()` follows automatically; say so.

**A3.** Nothing else in `netlink.c` / `netlink.h` changes (version, family, ACK handling).

### B. Tests — `firewall-agent/tests/test_netlink.c`

**B1 — Named changes** (additions only; no existing line removed):
- `set_ip_rule()` gains one line, `r->direction = FIREWALL_DIR_ANY;` — every existing IP rule in N3/N4
  keeps today's meaning and passes the A1 check.
- `test_ip_and_port_entries` (N3): for the IP entry,
  `ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_DIRECTION] != NULL)`, its `nla_len` is `1` and its value
  `FIREWALL_DIR_ANY`; for the port entry, `ASSERT_TRUE(rt[FIREWALL_RULE_ATTR_DIRECTION] == NULL)`.

**B2 — New tests**, registered with `RUN_TEST`:
- `test_direction_encoded` (N7) — three IP rules with SRC, DST, ANY → each entry's DIRECTION is a
  1-byte attribute with that value, in order.
- `test_ip_without_valid_direction_rejected` (N8) — one IP rule with `direction` `0`, then one with
  `FIREWALL_DIR_MAX + 1` → `-NLE_INVAL`, `*out` untouched (the sentinel pattern of N5).
- `test_replace_size_worst_case` (N9) — `fw_nl_replace_size(FIREWALL_MAX_RULES) == 36896`; 1024 IP
  rules, all `FIREWALL_DIR_DST`, build with `0` and `nlmsg_len <= fw_nl_replace_size(FIREWALL_MAX_RULES)`.

### C. Probe — `firewall-agent/probe/fw_probe.c`

**C1 — Named change:** `add_ip()` gains `r->direction = FIREWALL_DIR_ANY;` (one added line), so
`valid`, `valid-alt` and `max` keep working through the builder.

**C2 — New builder cases** (through `send_ruleset()`, i.e. `src/netlink.c`, exactly as the agent sends),
appended to `cases[]`:

| Case | Set | Expect |
|---|---|---|
| `agent-src` | IP `1.1.1.1`, `FIREWALL_DIR_SRC` | ACCEPT |
| `agent-dst` | IP `1.1.1.1`, `FIREWALL_DIR_DST` | ACCEPT |
| `agent-any` | IP `1.1.1.1`, `FIREWALL_DIR_ANY` | ACCEPT |

Spec 11's raw `dir-*` cases stay as they are (they test the kernel; these test the agent's encoding).

### D. Nothing else

`rules.c`, `sync.c`, `main.c`, `agent_version.h`: unchanged. The parsed `direction` (spec 13) already
reaches `fw_nl_replace()` inside `struct fw_ruleset`.

## Acceptance criteria (Git Bash, repo root — paste each command and its output in the log)

1. `grep -A7 '^- \*\*13\*\*' ralph/fix_plan.md | grep -c '\[x\] Reviewed'` → `1`.
2. `grep -n 'FIREWALL_RULE_ATTR_DIRECTION' firewall-agent/src/netlink.c` → exactly one `nla_put_u8` line.
3. `grep -nE 'FIREWALL_DIR_(ANY|SRC|DST)' firewall-agent/src/netlink.c` → the A1 check (all three named).
4. `grep -nE 'nla_put_u8\(msg, FIREWALL_RULE_ATTR_DIRECTION' firewall-agent/src/netlink.c` sits inside the
   `FIREWALL_RULE_TYPE_IP` branch of `fw_nl_put_rule()` (paste the function).
5. Size: paste `fw_nl_replace_size()`; the log shows the 36,896 hand computation.
6. `grep -cE 'RUN_TEST\(test_(direction_encoded|ip_without_valid_direction_rejected|replace_size_worst_case)\)' firewall-agent/tests/test_netlink.c` → `3`;
   `grep -n '36896' firewall-agent/tests/test_netlink.c` → 1 line.
7. Tests only grow: `git diff <start>..HEAD -- firewall-agent/tests/ | grep -E '^-[^-]'` → no output.
8. Probe: `grep -nE '"agent-(src|dst|any)"' firewall-agent/probe/fw_probe.c` → 3 lines;
   `git diff <start>..HEAD -- firewall-agent/probe/fw_probe.c | grep -E '^-[^-]'` → no output.
9. Version print untouched: `grep -n 'protocol %d' firewall-agent/src/main.c` → the existing line;
   `git diff --stat <start>..HEAD -- firewall-agent/src/main.c firewall-agent/src/agent_version.h` → empty.
10. Frozen: `git diff --stat <start>..HEAD -- kernel firewall-agent/src/rules.c firewall-agent/src/rules.h firewall-agent/src/sync.c firewall-agent/src/agent.c firewall-agent/src/http.c firewall-agent/src/config.c firewall-agent/tests/fixtures firewall-agent/tests/test_rules.c deploy tests README.md`
    → empty.
11. Scope: `git diff --stat <start>..HEAD` → only `firewall-agent/src/netlink.c`,
    `firewall-agent/tests/test_netlink.c`, `firewall-agent/probe/fw_probe.c`, `ralph/fix_plan.md`,
    `Docs/AI convertion.txt`.
12. Gates G1–G9. G3: `nla_put_u8` (libnl 3.12.0 `lib/attr.c`, already used for TYPE — cite once). G4:
    the new `-NLE_INVAL` path frees the message (trace it to `fail:`). G9: open-literal scan; the size
    arithmetic in `size_t` (`1024u * 36u` — no signed operand), the `36896` literal compared with a
    `size_t` (`-Wsign-compare`).

**Manual — not a loop criterion (REVIEW §6 M14):** `make -B && make -B test && make -B probe`; every
probe case (spec 11's and these three); with the agent running against the app (firewall spec 32
deployed): `dst 1.1.1.1` → the send gets EPERM (`udp1`, REVIEW M12; not ping's text), `src` → send ok + timeout, `any` → EPERM, `8.8.4.4` always answers
(plan item 1 "Done when"); dmesg `ruleset installed … (… any, … src, … dst)`; mutation: always send
`FIREWALL_DIR_ANY` → `test_direction_encoded` red.

## Out of scope (a finding if done)

Parsing (spec 13); any kernel file; a direction attribute on port rules; logging directions in
`sync.c` / `main.c`; version strings, README, CHANGELOG (spec 16); the "refuse the API host" hardening
(plan ruling 18); `tests/system_test.py` (spec 15).

## If blocked

Spec 13 not Reviewed → "Blocked" once, no promise. A libnl call the spec needs is not in 3.12.0 →
"Blocked" with the source link.
