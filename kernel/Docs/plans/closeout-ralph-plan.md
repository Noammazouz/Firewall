# Stage 1-12 close-out — father plan, executed as a Ralph loop

**Close the remaining Stage 1-12 gaps in `kernel-Noammazouz`.** IP rules get a `direction`
(`src` / `dst` / `any`) end to end: protocol v2, three IP sets in the module, a second Netfilter hook
at `LOCAL_OUT`, an agent that parses and sends the field, a system test that proves it with traffic,
a README that states the kernel requirement and the lock-out risk, and a re-run of the Stage 12
verification against what is actually installed.

Source of record: [`kernel-repo-todo-stages-1-12.md`](./kernel-repo-todo-stages-1-12.md) (reviewed
branch `feature/NetFilter`, 8 Dec 2026). Its "Decisions" line and its ordering notes are **final
rulings**; this file numbers them and adds the loop's process rulings. Companion phase in the app
repo: `../firewall-Noammazouz/docs/plans/closeout-ralph-plan.md` (specs 26–37). Successor to
[`stage12-ralph-plan.md`](./stage12-ralph-plan.md) (Stage 12 closed with spec 10, reviewed 2026-12-08).

**Written 2026-12-08.** The micro plans (specs 11–17) are all written in this session and are
**approved by the user one at a time** (H2), as in Stage 12.

---

## How the loop runs (unchanged from Stage 12)

The `ralph-loop` plugin feeds the same prompt back on every iteration through a Stop hook; state lives
in files and git; the loop ends on `<promise>PHRASE</promise>` or at `--max-iterations`.

```text
# 1. implement — fresh terminal, Sonnet: writes the code, runs nothing in the VM
claude --model sonnet
/ralph-loop:ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "<PHRASE>" --max-iterations <N>

# 2. review — fresh session / VS Code chat, Opus: static review, then the manual (VM) checklist with you
Review spec NN per ralph/REVIEW.md.
```

`fix_plan.md` keeps the **Approved / Implemented / Reviewed** boxes (plus "Manual Mnn observed"):
Sonnet ticks Implemented and never Reviewed; a spec cannot start until it is Approved and the previous
one is Reviewed.

---

## Context — where the code stands (verified 2026-12-08, HEAD `369f480`)

| Fact | Where |
|---|---|
| Protocol `FIREWALL_GENL_VERSION 1`; rule attributes `ID, TYPE, IPV4, PORT` (`FIREWALL_RULE_ATTR_MAX = PORT`); no direction | `kernel/firewall_protocol.h:26`, `:57-69` |
| One `ips[]` / `n_ips` array; the hook drops when `saddr` **or** `daddr` is in it | `kernel/firewall_module.c:51-57`, `:233-240` |
| One hook, `NF_INET_PRE_ROUTING`, registered with `nf_register_net_hook` (singular) | `firewall_module.c:270-275`, `:640`, `:668` |
| Log line `ruleset installed: generation %u, %u ip, %u port`; drop line `(ip rule)` | `firewall_module.c:182`, `:236`; grepped in `Docs/stage12_verification.md` and `README.md:183` |
| `cmp_int()` used by both comparators — not in older kernels (6.8 headers fail) | `firewall_module.c:75`, `:83` |
| Self-test: 23 `ST_CHECK` cases, `selftest passed: N cases` | `firewall_module.c:492-610` |
| `struct fw_rule` has no direction; `parse_entry` reads `id,type,mode,active,value` with `get_unique()`, which returns NULL for **both** a missing and a duplicated key | `firewall-agent/src/rules.h:16-21`, `rules.c:39-52`, `:140-189` |
| The agent ignores unknown JSON keys today, so a `direction` from Node breaks nothing | `rules.c` (no key whitelist) |
| `fw_nl_replace_size()` assumes 28 bytes per rule entry (worst case 1024 rules = 28,704 bytes) | `firewall-agent/src/netlink.c:58-72` |
| `test_protocol.c` pins version `1` and `RULE_ATTR_MAX == PORT`; `test_netlink.c` `set_ip_rule()` and the probe's `add_ip()` `memset` the rule (direction would be 0) | `tests/test_protocol.c:18`, `:43`; `tests/test_netlink.c:37-43`; `probe/fw_probe.c:76-84` |
| Probe `PROBE_BAD_VERSION 2u` is a literal — it becomes the **valid** version once v2 lands | `probe/fw_probe.c:45` |
| Fixture `api_rules_grouped.json` has no `direction` | `firewall-agent/tests/fixtures/` |
| `tests/system_test.py` P1 creates `1.1.1.1` (no direction → `any`) and keeps it until P5; the app's unique key is `(user_id, type, value)` | `tests/system_test.py:43`, `:304-311`; firewall plan ruling 6 |
| README says "tested on 26.04"; rule table says "source **or** destination" | `README.md:98`, `:224` |
| Versions: agent `1.0.1`, module `1.0.0`, protocol `1`; CHANGELOG has an `[Unreleased]` entry (spec 10) | `agent_version.h`, `firewall_module.c:686`, `CHANGELOG.md` |
| Firewall repo: spec 32 (direction in Node + `GET /rules`) **Approved, not yet Implemented/Reviewed** | `../firewall-Noammazouz/ralph/fix_plan.md:65-70` |
| Unit tests: 55 `RUN_TEST` lines across `firewall-agent/tests/*.c` | `grep -c` |

---

## Rulings (the loop executes these, it does not revisit them)

### From the plan of record's "Decisions" line (final)

1. **IP rules get a `direction`: `src` | `dst` | `any`, default `any`.** `src` drops when the packet's
   **source** is the address; `dst` when its **destination** is; `any` keeps today's behaviour (either).
   A rule with no direction — from an older API, or an older message — means `any`.
2. **Port rules keep matching the destination port only.** A direction on a port rule is rejected by
   the kernel; the agent accepts a missing key or `"any"` on a port rule and rejects anything else.
3. **Whitelist mode stays unsupported.** It is a later stretch goal that needs connection tracking
   first. Domain rules also stay unsupported (Stage 12 ruling 4, unchanged).
4. **The target kernel is 7.0 (Ubuntu 26.04).** The README states it as a requirement, with the reason
   (`cmp_int`).

### From the plan's ordering notes (final)

5. **Start after the firewall repo's item 6 is done** — its spec 32 (`direction` in Node and
   `GET /api/firewall/rules`) is **Reviewed** before spec 11 starts. Until then the agent ignores the key,
   so nothing breaks in between. Spec 11's first criterion checks the firewall `fix_plan.md`.
6. **The receiver accepts `direction` before the sender sends it** (the same rule as the firewall
   repo's "Python before Node"): the kernel (spec 11) accepts and enforces the attribute, and treats a
   missing one as `any`, **before** the agent (spec 14) sends it. Within the agent, parsing (spec 13)
   comes before sending (spec 14). Between specs 11 and 14 the agent sends protocol-2 messages with no
   direction, which the module reads as `any` — today's behaviour.
7. **Protocol v2 is one breaking change, installed together.** `FIREWALL_GENL_VERSION` goes to `2`; the
   module already rejects any other version, so an old agent cannot talk to a new module by mistake.
   `FIREWALL_RULE_ATTR_DIRECTION` is added **at the end** of `enum firewall_rule_attr`; no existing
   attribute is renumbered. Both binaries are reinstalled together (spec 17).
8. **The `LOCAL_OUT` hook is its own spec (12), after the three sets (11).** `PRE_ROUTING` only sees
   packets arriving at the VM; a `dst` rule must also stop the VM's own packets, which only pass
   `LOCAL_OUT`. Side effect, accepted by the plan: `any` rules then also block outgoing packets at once.
9. **The system test (15) comes after the agent sends direction (14); the README (16) after the
   behaviour exists; the re-verification (17) last**, because it records what is actually installed.

### From the plan's item bodies (final — each is the plan's own text)

10. **Protocol (item 1a):** `enum firewall_rule_direction { FIREWALL_DIR_UNSPEC, FIREWALL_DIR_ANY,
    FIREWALL_DIR_SRC, FIREWALL_DIR_DST, __FIREWALL_DIR_MAX }`; the attribute is a `__u8`.
11. **Module (item 1b):** policy `NLA_POLICY_RANGE(NLA_U8, FIREWALL_DIR_ANY, FIREWALL_DIR_DST)`;
    missing → `ANY`; direction on a PORT rule → rejected; `struct firewall_ruleset` gets three sorted
    arrays `ips_any`, `ips_src`, `ips_dst` (alloc / free / finalize, both counting passes and the
    "ruleset installed" log line updated; `FIREWALL_MAX_RULES` caps the **total**); the hook drops when
    `saddr ∈ src ∪ any` **or** `daddr ∈ dst ∪ any`, keeps the safe parsing, ratelimited logging and
    default `NF_ACCEPT`, and says in the log line which set matched; self-test cases for `src` only,
    `dst` only, `any` both ways, and the same IP in two sets.
12. **Second hook (item 1b):** the same function at `NF_INET_LOCAL_OUT` and `NF_INET_PRE_ROUTING`, an
    array of two `nf_hook_ops` with `nf_register_net_hooks(&init_net, ops, 2)`, both unregistered on exit
    and on the init error path.
13. **Agent (item 1c):** `uint8_t direction` in `struct fw_rule`; `parse_entry` maps missing → `ANY`,
    `"src"` / `"dst"` / `"any"` → the value, anything else → the **whole poll** rejected (Stage 12 ruling
    5); `netlink.c` puts the attribute for IP rules and sends version 2; `--version` prints `protocol 2`;
    probe cases for a valid direction, an out-of-range one and one on a port rule; unit tests in
    `test_rules.c`, `test_netlink.c`, `test_protocol.c`; the fixture's IP rules carry `direction`.
14. **System test (item 2):** steps after P3 — P3a `dst` → immediate EPERM, P3b switch to `src` (delete
    and create again) → timeout, P3c clean up; the test still refuses to run if its reserved values
    already exist, and still fails visibly when the agent is frozen.
15. **README (items 1 and 3):** "Requirements" states Ubuntu 26.04 / kernel 7.0 or newer **because of
    `cmp_int`**; a **lock-out warning** with the recovery command
    `sudo systemctl stop firewall-agent && sudo rmmod firewall_module`; the "Rule semantics" table:
    `ip` + `src` / `dst` / `any`, ports destination only, whitelist skipped (stretch goal).
16. **Re-verification (item 4):** `sudo sh deploy/uninstall.sh` first (the module changed), build both,
    install, re-run the 8 steps of Stage 12 Task 8 **including the reboot** plus the direction checks,
    and update `Docs/stage12_verification.md`. Done when `--version` prints `protocol 2`, dmesg shows the
    three IP counts, and every step is judged pass.

### Undecided in the plan — not a spec

17. **Item 5 (AI chat records under `Docs/ai/`) is "Undecided".** No spec; a Question in `fix_plan.md`.
    Until the user rules, every pass appends to `Docs/AI convertion.txt` as today.
18. **The "optional hardening" (the agent refuses to send a rule matching its own API host) is not
    specced.** The plan calls it optional; it is a Question, not silent scope.

### Process rulings (carried from Stage 12 — confirm at H2)

19. **Tutor mode stays off for this loop** (Stage 12 ruling 1): Sonnet writes code, Opus reviews.
20. **The loop only writes code; the user runs everything in the VM** (Stage 12 ruling 2, unchanged).
    The implementer never builds, runs tests, loads a module or touches the VM. Static tooling only:
    `git`, `grep`, reading files, fetching docs, and the syntax checks PROMPT.md names
    (`python -m json.tool`, `python -m py_compile`).
21. **Anything that needs the VM, a build, a module load, a reboot, traffic or a human is not a loop
    acceptance criterion.** It is a numbered manual item (M11–M17) in `ralph/REVIEW.md` §6, run by the
    user with the reviewer **after** the static review is clean, and the reviewer does not tick
    Reviewed until it is observed.
22. **A static "compiler-eye" pass is a gate (G9) for every spec that touches C** — the lesson of
    Stage 12 ("How the loop went": the cheapest improvement): an open-string-literal scan of every
    changed `.c`/`.h`, and a signedness/width table for every macro, constant and expression a spec
    uses for the first time (`-Wconversion`, `W=1`).
23. **Branch `feature/closeout-stages-1-12`**, cut by the user (H1) from the tip of `feature/NetFilter`
    (Stage 12 is not on `main`). Never commit to `main`, never push from the loop.
24. **Numbering continues at 11.** Stage 12's `PROMPT.md`, `fix_plan.md` and `REVIEW.md` are archived to
    `ralph/archive/stage12-*.md`; all three are rewritten for this phase.
25. **The app repo is read, never edited** (Stage 12 ruling 3, unchanged). Its side of `direction` is
    its own loop (firewall specs 31–32).
26. **Security Audit and Stage 12 rulings 11–13** (gates, VM test discipline, layout) apply unchanged.

---

## Scope fence for this phase

**In scope that Stage 12 fenced off** (these limits are lifted):
- the `direction` field — a new Netlink attribute, a protocol bump to `2`, and a new JSON key the agent
  validates (Stage 12 rulings 4 and 7 are superseded by rulings 1, 7, 10–13 here);
- three IP sets instead of one (Stage 12 ruling 8's data layout);
- a **second Netfilter hook** at `LOCAL_OUT` (Stage 12 had `PRE_ROUTING` only);
- rewriting README sections outside a close-out spec (`AGENT.md` "README is rewritten in spec 08 only"
  — spec 16 says otherwise).

**Still out of scope:**
- whitelist mode, connection tracking, domain rules (ruling 3);
- a direction on port rules (ruling 2); a "change direction" command — a change is delete + create;
- any Netlink command other than `REPLACE_RULES` (no ADD / DELETE / CLEAR, Stage 12 ruling 7);
- the optional "refuse a rule matching the API host" hardening (ruling 18);
- merging this repo into the firewall repo (after stages 1-12, before Stage 13 — plan "later");
- any edit in `../firewall-Noammazouz` (ruling 25).

---

## The specs (micro plans — each approved separately)

| # | Spec | Plan item | Depends on (Reviewed) | Manual (REVIEW §6) | Max iter |
|---|---|---|---|---|---|
| 11 | `11-protocol-v2-kernel-direction.md` | 1a + 1b (sets, parse, match, self-test) | 10; firewall 32 | M11 build, self-test, probe, PRE_ROUTING pings | 15 |
| 12 | `12-kernel-local-out-hook.md` | 1b (second hook) | 11 | M12 EPERM vs timeout pings, load/unload | 8 |
| 13 | `13-agent-parse-direction.md` | 1c (parse, fixture, `test_rules.c`) | 12 | M13 `make test`, real response | 12 |
| 14 | `14-agent-send-direction.md` | 1c (Netlink, probe, `test_netlink.c`) + item 1 "Done when" | 13 | M14 probe, agent + app + pings | 12 |
| 15 | `15-system-test-direction.md` | 2 | 14 | M15 system test pass + frozen-agent fail | 10 |
| 16 | `16-readme-versions-changelog.md` | 3 + item 1 lock-out warning + item 4 rule table | 15 | M16 lock-out recovery drill | 8 |
| 17 | `17-reverification-record.md` | 4 | 16 | M17 uninstall, install, Task 8 steps 1–8 + reboot + direction | 8 |

Item 5 has no spec (ruling 17).

**11 — Protocol v2 and the module's three sets.** Header: version 2, `FIREWALL_RULE_ATTR_DIRECTION`,
the direction enum. Module: policy, parsing (missing → any, on a port → rejected), three sorted arrays
with the total cap, a pure match function the hook and the self-test share, the log lines. Kernel-side
tests: self-test cases and raw probe cases (the agent does not send the attribute yet). Agent-side only
what the bump forces: `test_protocol.c` pins and the probe's version constant.

**12 — `LOCAL_OUT`.** Two `nf_hook_ops`, `nf_register_net_hooks` / `nf_unregister_net_hooks`.

**13 — Agent parse.** `struct fw_rule.direction`, a key lookup that tells a missing key from a duplicated
one, validation for IP and port rules, fixture, tests. Nothing sent yet.

**14 — Agent send.** `netlink.c` puts the attribute for IP rules (and rejects an IP rule without a valid
direction), the size calculation grows to 36 bytes per rule, `test_netlink.c`, probe cases through the
builder.

**15 — System test.** P3a / P3b / P3c with a second reserved address and an EPERM / timeout / reply
classifier.

**16 — README, versions, CHANGELOG.** Requirement, lock-out warning, rule table, log-line examples,
version strings (Q2), CHANGELOG.

**17 — Re-verification record.** The new section of `Docs/stage12_verification.md` with commands and
expected results, filled by the reviewer from M17; the closing "How the loop went" section of this file.

---

## Human prerequisites

| # | Step | When |
|---|---|---|
| H1 | Commit this session's files; cut `feature/closeout-stages-1-12` from the tip of `feature/NetFilter` | before spec 11 |
| H2 | Approve each micro plan (tick its "Approved" line) — and confirm rulings 19 and 23 | before each spec |
| H3 | VM snapshot before each manual item that loads a module or reboots | M11–M17 |
| H4 | App stack up with firewall spec 32 deployed (`GET /rules` returns `direction`); Windows Firewall allows the VM → `192.168.56.1:3000` | M13–M15, M17 |
| H5 | The manual items in `ralph/REVIEW.md` §6, each observed before its spec is ticked Reviewed | every review |
| H6 | Rule on the Questions in `fix_plan.md` (item 5, versions, optional hardening, spec 15/16 choices) | before specs 15, 16 |

---

## Security surface this phase opens

| Risk | Control |
|---|---|
| A malformed or out-of-range direction reaches the ruleset | kernel policy range **and** an explicit switch with a reject default (AGENT.md: policy and explicit check); probe cases 0, 4, wrong width, on a port rule |
| An old agent (v1) or a new agent against an old module | version check on both sides already exists; the bump makes the mismatch a clean `-EINVAL` (M11 observes it) |
| A duplicated `"direction"` key silently read as "missing" → `any` | spec 13's lookup tells missing from duplicated; duplicated → whole poll rejected; unit-tested |
| Total over `FIREWALL_MAX_RULES` split across three sets | each count checked, then the sum (no u32 wrap); self-test at the cap |
| Lock-out: a rule that cuts the agent off from the API, so it keeps enforcing it | README warning + recovery command (spec 16); M16 drill; the hardening is a Question (ruling 18) |
| `LOCAL_OUT` drops the VM's own packets — including port rules on outgoing traffic | documented in spec 12 and the README; port rule on the API port listed in the lock-out warning |
| Unload with two hooks registered | unregister both before the family and the RCU free (Stage 12 order kept); M12 load/unload cycles under traffic |

---

## After approval — next steps

1. You: H1 (commit, branch), confirm rulings 19 and 23, approve spec 11 (H2).
2. Wait for firewall spec 32 to be Reviewed (ruling 5); spec 11 blocks itself until then.
3. Run spec 11: `/ralph-loop:ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "SPEC11-KERNEL-DIRECTION-COMPLETE" --max-iterations 15`.
4. Review it in a fresh chat: `Review spec 11 per ralph/REVIEW.md.` Then 12, 13, … one at a time.

---

## How the loop went

Appended at spec 17's implementation (2026-12-21). Counts come from `ralph/fix_plan.md` and
`git log --format=%s --grep="review spec NN"`, not from memory. A "pass" is one implementer run that ended
in a review; "findings" are the numbered review findings that sent a pass back; "carried" are the 🟢 Low
items a passing review recorded for later; "Q" are questions raised in `fix_plan.md`.

| Spec | Passes | Findings that sent it back (kind) | Carried Lows | What the next stage should do differently |
|---|---|---|---|---|
| 11 protocol v2 + three sets | 1 | 0 | 3 (log documentation) | Test the spec's own criteria against the file they read: Q6 — criterion 1's `grep -A5` stopped before the `Reviewed` line it counted |
| 12 `LOCAL_OUT` hook | 1 | 0 | 1 (log) | Check what the VM's tools print before a spec depends on it: Q8 — `ping` shows no `Operation not permitted` (iputils 20250605), found at M12 and fixed in spec 15's wording before it ran |
| 13 agent parse | 1 | 0 | 2 (log) | Pin `<start>` after the last docs commit that touches the spec's neighbours: Q9 — the `--stat` scope check listed files from later docs commits |
| 14 agent send | 1 | 0 | 2 (G6 Bounds row, G3 not fetched) | Give G3 rows a fetched-source line each; "not fetched" recurs in 14, 16a |
| 15 system test | 1 | 0 | 2 (log) | Run boot-path checks in the review, not only live ones: Q11 — M15 found the stale initramfs (the boot loaded an older module); Q10 a small, accepted ordering choice |
| 16 README, versions, CHANGELOG | 1 | 0 | 4 (one open: `deploy/firewall-agent.conf.example` still says 100 requests, L4) | Make spec greps match the markup they search: Q12 — bold broke criterion 4, an IP `1.0.0.1` matched the version grep |
| 16a initramfs refresh (inserted by Q11) | 1 | 0 | 3 (criterion 7 wording, outputs paraphrased, G3 not fetched) | An inserted spec needs the dependent specs' headers aligned at once (done for 17 the same day) |
| 17 re-verification record | 1 | 0 (M17 2026-12-21: every block 10.0–10.11 pass) | 6 (L1 `conf.example` edited outside scope — user-directed, Q13; L2 G6/G8 evidence; L3 snapshot reminder in 10.0, not 10.2; L4 10.10 (d) had no VM command; L5 `journalctl` without `sudo` prints nothing; L6 the "Run order" note is unneeded) | Dry-read every recorded command as the VM's own user before writing it down: L4 and L5 only showed when the commands were run |

**Totals for specs 11–16a:** 7 implementer passes for 7 specs; **0** findings sent a pass back; 17 🟢 Low
notes carried (3 + 1 + 2 + 2 + 2 + 4 + 3), none above Low. Every spec's static review passed on the first
implementation, and every manual block (M11–M16a) was observed. The defects that cost real time were not in
the code the loop wrote: two were facts about the VM that only a run could show (Q8 `ping`'s silence, Q11
the initramfs), and three were spec wording that read differently from the files it grepped (Q6, Q9, Q12).
**With spec 17 (completed by the reviewer after M17, 2026-12-21):** 8 passes for 8 specs, 0 sent back, 23 Lows
carried; the close-out re-verification (`Docs/stage12_verification.md` §10) passed every block, including the
reboot with the loaded module equal to the build (Q11 closed in practice).

**What worked:** rulings fixed before any code (the receiver before the sender: kernel 11–12, agent 13–14);
the compiler-eye gate G9, which Stage 12 asked for — no spec went back for a compile error this phase; one
spec per manual block, so a VM surprise (Q8, Q11) stopped at the spec that met it. **What to change:** write
each spec's grep criteria against a pasted run of the grep, not the plan's prose; ask the VM what a tool
prints before a spec relies on its text; and give the review a reboot step whenever the code installs a
boot-time artefact.
