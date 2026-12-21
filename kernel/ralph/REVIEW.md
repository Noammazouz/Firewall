# REVIEW.md — the reviewer's protocol (Stage 1-12 close-out)

For the **reviewer model (Opus)**, run in a **fresh session** after Sonnet's loop marks a spec
"Implemented". Not a Ralph loop — one deliberate pass, in two phases: **static** (you, alone), then
**manual** (the user runs the spec's §6 item in the VM, you direct and judge). Plan rulings 20–21.
Stage 12's protocol is archived at `ralph/archive/stage12-REVIEW.md`.

**Why this shape:** the implementer never compiles or runs anything. Every kernel or library API it
used is unverified until you check it, and every behaviour is unproven until the user runs it. Static
findings are sent back **before** the manual phase so the user's VM time is spent only on code that can
pass.

**A review is valid only if every section below (§0–§8) appears in its log entry.** A section that is
missing, empty, or says "not needed" without evidence makes the review incomplete — redo it.

You **check**; you do not implement. Code problems are sent back to the implementer. You may write the
review entry, edit `ralph/fix_plan.md`, and commit — nothing else (typos in docs excepted).
**Spec 17 exception:** you also paste the user's M17 outputs into `Docs/stage12_verification.md` §10,
complete spec 17's row of the plan's "How the loop went", and commit
`docs: record close-out verification`.

---

## §0. Preflight — read with the tool, not from memory

Read **this session** with the Read tool:

1. `AGENT.md`
2. `ralph/PROMPT.md` and this file
3. `Docs/plans/closeout-ralph-plan.md` (the rulings) and the spec under review
4. `Docs/plans/kernel-repo-todo-stages-1-12.md` — the item (and its "Done when") this spec implements

Open your first reply with a **Preflight** block: each file read plus one concrete rule from it that
applies to this review.

## §1. Orient

1. Find the spec's commits: `git log --oneline <start>..HEAD` (`<start>` is in the spec's header). Read
   the **full** diff (`git diff <start>..HEAD`).
2. Read the implementer's `Docs/AI convertion.txt` entry (or entries) for this spec.
3. If this is a re-review, read the previous review's findings in `ralph/fix_plan.md`.

## §2. Static re-check — re-run, do not re-read

1. Run every acceptance criterion command of the spec yourself, exactly as written, and compare. One
   that does not reproduce is a finding.
2. **API verification (the most important step).** For **every** row of the implementer's G3 table,
   and for every external call in the diff the table forgot (a missing row is itself a finding):
   confirm against real source — Linux `v7.0` on elixir.bootlin.com, the library sources for the
   version Ubuntu 26.04 ships (libnl 3.12.0, cJSON 1.7.19, libcurl 8.18.0, glibc 2.43) — that it
   exists, with that signature, and is legal in that context (atomic vs sleeping, RCU rules, `GFP_*`,
   return convention: `NULL` vs `ERR_PTR` vs `-errno`).
3. **Read the code as a compiler would** and re-do the G9 pass yourself: missing includes, implicit
   declarations, signed/unsigned and width mismatches under `-Wconversion` / `-Wsign-compare`, unused
   variables/parameters/static functions, `const` violations, format-string/argument mismatches, a
   string literal left open. Anything that would fail `-Werror` or `W=1` is a finding now.

## §3. Hunt — what a checklist misses

| Check | How |
|---|---|
| **Weakened tests** | `git diff <start>..HEAD -- '*test*' firewall-agent/probe kernel/firewall_module.c`: removed assertion, loosened check, changed input, deleted test or self-test case. Only the spec's **named** changes are allowed. |
| **Tests that cannot fail** | For the spec's most important behaviour, name the one-line mutation that must turn a test (or the self-test, or a probe case) red. It is run in §6. |
| **Error paths** | Every new failure branch: what is freed, what is left active, is an error returned? Kernel: can a failure leave a half-built ruleset active, leak one of the four arrays, double-free, or sleep under `rcu_read_lock()`? Agent: can any failure path reach a Netlink send? |
| **Concurrency** | RCU: readers only under `rcu_read_lock()`, `rcu_dereference()`, publish with `rcu_replace_pointer()`, free after a grace period, writers serialised. Unload order: **both** hooks → family → RCU → free. |
| **Hostile inputs** | `direction`: missing, each valid value, `0`, `FIREWALL_DIR_MAX + 1`, wrong width, on a port rule; JSON: wrong case, whitespace, `""`, `null`, number, boolean, object, array, **duplicated key**, on a port entry, on an inactive entry. Totals at the cap split across sets. |
| **Ordering** (plan ruling 6) | The kernel accepts before the agent sends; parse before send. A spec that pulls a later spec's change forward is a finding. |
| **Protocol** (ruling 7) | No enumerator renumbered; the header includes only `<linux/types.h>`; version `2` on both sides. |
| **Fail-safe** | A failure never disables filtering: no CLEAR, no empty send on error, no partial set. |
| **Scope creep** | A second Netlink command, a direction on ports, whitelist/domain support, other hooks than `PRE_ROUTING` / `LOCAL_OUT`, the "refuse the API host" hardening (Q3), edits to `../firewall-Noammazouz`. A finding even if it "works". |
| **Spec defects** | Two instructions contradict each other or a ruling → a finding against the **spec**: record it under Questions for the user; never let the implementer resolve it silently. |
| **Requirements in prose** | A requirement in the spec's prose with no numbered criterion that was not done. |
| **False claims** | The log says something was compiled, run or "passes" → finding (ruling 20). |

## §4. Security Audit — its own explicit step (MANDATORY)

**4a.** The implementer's log must contain its own audit section (gate G6) with evidence per row.
Missing or evidence-free → automatically a finding.

**4b.** Reproduce the table yourself, scoped to this spec's diff. "No change in this category" is
acceptable **only with the evidence** (the grep or diff hunk that shows it).

| Category | What to check (minimum) | Finding | Severity |
|---|---|---|---|
| Input validation | every JSON field / Netlink attribute validated (type, range, length) before use; `direction` by policy **and** explicit check | | |
| Bounds & integer overflow | every array index, count × size, length arithmetic; `FIREWALL_MAX_RULES` on the **total** of four sets, both sides; `fw_nl_replace_size()` | | |
| Memory safety | allocation checked, freed exactly once on every path (four arrays), no use-after-free across RCU | | |
| Concurrency | RCU / mutex rules (§3) | | |
| Privilege | `GENL_ADMIN_PERM`; systemd hardening unchanged; agent never needs more than `CAP_NET_ADMIN` | | |
| Fail-safe behaviour | failures keep the last valid ruleset; fail-open header case unchanged and documented; lock-out documented (spec 16) | | |
| Error leakage | errors to user space are `-errno` / extack text, no kernel pointers (`%p`) or internal state | | |
| Log injection & flooding | no raw API strings logged; packet-path logs ratelimited (both hooks) | | |
| Secrets & config | no URL, user id, IP or credential hardcoded in C; config from the environment | | |
| Network exposure | agent talks to the configured URL only; `LOCAL_OUT` consequences documented | | |
| Dependencies | only libcurl, cJSON, libnl, libc; Python standard library for the system test | | |
| Kernel boundary | kernel contains no HTTP/JSON/file/DB code; only the protocol header is shared | | |

Severity: 🔴 Critical / 🟠 High → send back; 🟡 Medium / 🟢 Low → send back or carry forward with a
written reason.

## §5. Rules compliance

Point by point against `AGENT.md` "Code rules" (kernel, agent, both) and "Git": one line each, with
the evidence. Plus: the implementer's G1–G9 table is present with evidence on every line.

## §6. Manual checklist — the checks the loop cannot make (plan ruling 21)

These need the VM, a build, a module load, a reboot, traffic or a human. **The loop never performs
them.** Run a spec's item **only after §2–§5 are clean**; if they produced any 🔴/🟠 finding or anything
that would not compile, skip this phase and send back — say so in the log.

How to run an item:
1. Tell the user what you are about to verify and what a pass looks like.
2. Give **one block of commands at a time** (copy-pasteable, VM repo root `/media/sf_kernel-Noammazouz`
   unless marked Windows), with the expected output. Wait for the pasted output; never continue on an
   assumption. Judge each block ✅ / ❌ (❌ → finding, with the pasted output as evidence).
3. Before any block that loads a module or reboots, remind the user to take a **VM snapshot** (H3).
4. Mutations: `cp <file> /tmp/<name>.bak` first, the exact one-line edit, the command, the expected red
   result, then `cp /tmp/<name>.bak <file>` and the green re-run. The VM has **no `git` and no `curl`**:
   restore from `/tmp`, fetch with `wget`, make app-side writes **from Windows** with `curl.exe` (the
   `$API` / `@H` setup of `Docs/stage12_verification.md` §1). Confirm from Windows with
   `git status --short` that the tree is clean afterwards. The user never commits a mutation.
5. Builds: `make -B` (`make clean` cannot `rmdir` on the shared folder). Manual agent runs use
   `sudo env …`, never `sudo -E`. Probe sets are overwritten by a running agent: stop the service first
   (`sudo systemctl stop firewall-agent`) and restore it at the end with `sudo sh deploy/install.sh`.
6. Record every block's output **verbatim** in the review entry; tick "Manual Mnn observed" in
   `fix_plan.md`. **Do not tick Reviewed while the spec's item is unobserved.**

Warning filter for kernel builds (used below as `KFILTER`):
`2>&1 | grep -E 'warning:|error:|Error' | grep -vE 'Clock skew|in the future|compiler differs'`.

### M11 — spec 11: protocol 2, three sets, `PRE_ROUTING` only

1. `make -C kernel -B W=1 KFILTER` → no output; checkpatch (`perl <fetched v7.0 checkpatch.pl> --no-tree -f
   kernel/firewall_module.c kernel/firewall_protocol.h`) → 0 errors (warnings listed, each accepted or a finding).
2. `cd firewall-agent && make -B && make -B test 2>&1 | tail -5 && make -B probe` → 0 warnings,
   `0 failure(s)`, `test_rule_direction_values` listed.
3. Self-test: `sudo systemctl stop firewall-agent; sudo rmmod firewall_module; make -C kernel -B SELFTEST=1 && sudo insmod kernel/firewall_module.ko && sudo dmesg | grep firewall_module | tail -3`
   → `selftest passed: N cases` (N = the implementer's count); `sudo rmmod firewall_module; make -C kernel -B; sudo insmod kernel/firewall_module.ko`.
4. **An old agent is refused:** the installed `/usr/local/sbin/firewall-agent` is still protocol 1 —
   `sudo env FIREWALL_API_URL=… FIREWALL_USER_ID=1 FIREWALL_LOCK_FILE=/tmp/m11.lock /usr/local/sbin/firewall-agent --once; echo $?`
   → `sync failed: stage=send reason=…` (the agent's label for the Netlink step, `firewall-agent/src/main.c`), exit 1; `sudo dmesg | grep 'replace rejected (version)' | tail -1` → one line.
5. Probe, every case: `for c in valid valid-alt empty max bad-version no-count count-mismatch too-many missing-rules empty-with-rules bad-type ip-and-port port-zero ip-short wrong-entry-type unknown-attr old-version dir-unspec dir-too-big dir-u16 dir-on-port dir-src dir-dst dir-any; do sudo ./firewall-agent/build/fw-probe $c >/dev/null; echo "$c $?"; done`
   → every line ends ` 0`.
6. Pings (hook at `PRE_ROUTING` only): `sudo ./firewall-agent/build/fw-probe dir-src; ping -c3 -W2 1.1.1.1; ping -c3 -W2 8.8.4.4`
   → 100% / 0% loss; `… dir-dst` → `1.1.1.1` **0% loss** (expected before spec 12 — record it, it is why
   spec 12 exists); `… dir-any` → 100%; `sudo dmesg | grep -E 'ruleset installed|ip rule:' | tail -4` →
   `(0 any, 1 src, 0 dst)` / `(ip rule: src)` / `(ip rule: any)` lines.
7. Mutations: **M1** in `firewall_ip_match()` test `daddr` against `ips_src` instead of `saddr` → step 3's
   insmod fails, `selftest failed: …`; **M2** delete the "direction is only valid on ip rules" branch →
   `fw-probe dir-on-port` exits `1`. Restore each, green re-run.
8. Restore: `sudo sh deploy/install.sh` → module reloaded (new srcversion), agent rebuilt as protocol 2,
   `sync ok`; the app's rules enforced as before (`ping 8.8.8.8` per the current app rules).

### M12 — spec 12: `LOCAL_OUT`

**How EPERM is observed (Q8, M12 pass 2026-12-16).** The VM's iputils (`20250605`) does **not** print
`Operation not permitted` and waits out `-W`: a dropped outgoing ping looks like a timeout. The kernel does
return EPERM to the sender, so read it from a UDP send plus the dmesg drop line. Define once per shell (used
by M12, M14, M17):
```bash
udp1() { python3 -c "
import socket,sys
s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
try: s.sendto(b'x',(sys.argv[1],9)); print('sendto ok')
except OSError as e: print('sendto:',e)" "$1"; }
```
`udp1 1.1.1.1` prints `sendto: [Errno 1] Operation not permitted` when the packet is dropped at `LOCAL_OUT`
(EPERM) and `sendto ok` when the send was allowed. "EPERM" below means exactly that. `ping` only separates
reply from loss, and `sudo dmesg | grep dropped | tail` names the packet, the direction and the set.

1. `make -C kernel -B W=1 KFILTER` → no output; checkpatch 0 errors.
2. Agent stopped, module loaded from the build: `sudo ./firewall-agent/build/fw-probe dir-dst; udp1 1.1.1.1; ping -c1 -W2 1.1.1.1`
   → `sendto: [Errno 1] Operation not permitted`, dmesg `dropped <vm-ip> -> 1.1.1.1 (ip rule: dst)`, ping 100% loss; `ping -c3 8.8.4.4` → 0%.
3. `… dir-src; udp1 1.1.1.1; ping -c3 -W2 1.1.1.1` → `sendto ok`, 100% loss, dmesg `dropped 1.1.1.1 -> <vm-ip> (ip rule: src)`; `… dir-any; udp1 1.1.1.1` → EPERM.
4. Ports still work, now also outgoing: `sudo ./firewall-agent/build/fw-probe valid; nc -l 127.0.0.1 5555 & nc -l 127.0.0.1 5556 &`;
   `nc -z -w2 127.0.0.1 5555; echo $?` → non-zero (dmesg `dport 5555 (port rule)`); `nc -z -w2 127.0.0.1 5556; echo $?` → `0`; `udp1 8.8.8.8` → EPERM (`probe valid` puts `8.8.8.8` in `any`).
5. Load/unload under traffic: `sudo ping -f -c 200000 8.8.4.4 >/dev/null & for i in $(seq 20); do sudo rmmod firewall_module; sudo insmod kernel/firewall_module.ko; sudo ./firewall-agent/build/fw-probe dir-any >/dev/null; done; wait`
   → `sudo dmesg | grep -ciE 'BUG|WARNING|Oops|refcount'` → `0` (counted after the first `loaded` line of this block).
6. Mutation **M1**: `ARRAY_SIZE(firewall_hooks)` → `1` in both calls → after `dir-dst`, `udp1 1.1.1.1` prints
   `sendto ok` and dmesg has no `dropped` line (red); restore → EPERM (green).
7. Restore the service (`sudo sh deploy/install.sh`), `sync ok`.

### M13 — spec 13: agent parses `direction`

1. `cd firewall-agent && make -B && make -B test 2>&1 | tail -8` → `0 failure(s)`; the five new tests listed.
2. Real response (H4: firewall spec 32 deployed): `wget -q -O /tmp/rules.json --header "X-User-Id: 1" http://192.168.56.1:3000/api/firewall/rules && grep -o '"direction"' /tmp/rules.json | wc -l`
   → ≥ 1; `FW_REAL_RESPONSE=/tmp/rules.json make -B test 2>&1 | grep 'real response'` → `real response: ok count=…`.
3. Mutation **M1**: make the optional-key lookup treat a duplicate as absent → `test_direction_duplicate_key_rejected` red; restore, green.

### M14 — spec 14: agent sends `direction` (plan item 1 "Done when")

1. `cd firewall-agent && make -B && make -B test 2>&1 | tail -5 && make -B probe` → 0 warnings, 0 failures.
2. Agent stopped: every M11 probe case plus `agent-src agent-dst agent-any` → all ` 0`.
3. `sudo sh deploy/install.sh` → module "up to date" (unchanged since M12), agent restarted; `firewall-agent --version` → `… (protocol 2)`.
4. Windows: `curl.exe -s -X POST "$API/ips" @H -d '{\"values\":[\"1.1.1.1\"],\"mode\":\"blacklist\",\"direction\":\"dst\"}'`;
   VM after one interval: `udp1 1.1.1.1` → EPERM (define `udp1` as in M12); `ping -c3 8.8.4.4` → 0%;
   `sudo dmesg | grep 'ruleset installed' | tail -1` → `… dst` count ≥ 1.
5. Windows: delete it, create again with `"direction":"src"` → VM: `udp1 1.1.1.1` → `sendto ok`, ping 100% loss,
   dmesg `dropped 1.1.1.1 -> <vm-ip> (ip rule: src)`; then without `direction` (`any`) → `udp1` EPERM;
   `8.8.4.4` answers every time. Delete the rule (clean up).
6. Mutation **M1**: `netlink.c` puts `FIREWALL_DIR_ANY` regardless → `make -B test` → `test_direction_encoded` red; restore, green.

### M15 — spec 15: the system test (plan item 2 "Done when")

1. Rate-limit window clear (or backend restarted); `python3 tests/system_test.py; echo "exit $?"` →
   `PASS` P0, P1, P2, P3, P3a, P3b, P3c, P4, P5, `exit 0`.
2. Frozen agent: `sudo systemctl kill --signal=SIGSTOP firewall-agent; python3 tests/system_test.py; echo "exit $?"; sudo systemctl kill --signal=SIGCONT firewall-agent`
   → `FAIL P2 …`, a `cleanup: DELETE ids [...] accepted` line, `exit 1`; afterwards
   `curl.exe -s "$API/rules" @H` (Windows) shows neither `1.1.1.1`, `1.0.0.1` nor `5555`.

### M16 — spec 16: the README's lock-out recovery works as written

On the **VM console** (VirtualBox window, not SSH from the host), snapshot first.
1. Windows: create `192.168.56.1` with `"direction":"dst"`. VM: after one interval
   `journalctl -u firewall-agent -n 5` → a `sync ok`, then `stage=fetch reason=transport` lines.
2. Windows: delete that rule (202). VM: the transport failures continue — the deletion cannot reach the host.
3. VM: run the README's recovery commands **copied from the README**, in its order. →
   `journalctl -u firewall-agent -n 3` → `sync ok`; `sudo dmesg | grep 'ruleset installed' | tail -1` → the
   rule is gone. Any step that had to differ from the README is a finding against spec 16.

### M16a — spec 16a: the initramfs carries the installed module (Q11 (A))

Snapshot first; two reboots (`systemctl reboot -i`). "srcversion matches" below means
`cat /sys/module/firewall_module/srcversion` equals `modinfo -F srcversion kernel/firewall_module.ko`.
1. `sh -n deploy/install.sh && sh -n deploy/uninstall.sh && echo syntax ok` → `syntax ok`.
2. `sudo sh deploy/install.sh 2>&1 | grep -E '^==>|install.sh:'` → steps 1–7 and `==> done`, no `install.sh:` error;
   `(sudo lsinitrd /boot/initrd.img-$(uname -r) 2>/dev/null || sudo lsinitramfs /boot/initrd.img-$(uname -r)) | grep firewall_module.ko`
   → dated now.
3. Reboot → srcversion matches; `sudo nft list hooks ip | grep -E 'hook (prerouting|output)|firewall_hook_func'` →
   the hook under both; `journalctl -u firewall-agent -n 1` → `sync ok`.
4. `sudo sh deploy/uninstall.sh 2>&1 | grep -E '^==>|uninstall.sh:'` → steps 1–6, `==> done`; reboot →
   `lsmod | grep -c '^firewall_module '` → `0` (before 16a this printed `1`: the stale initramfs copy — the
   mutation is the pre-16a script, observed in M15 blocks 3–4).
5. `sudo sh deploy/install.sh` again; reboot → srcversion matches, `sync ok`. Windows `git status --short` clean.

### M17 — spec 17: the re-verification (plan item 4 "Done when")

Run `Docs/stage12_verification.md` §10 block by block (10.0 → 10.12), snapshot before 10.2 and 10.9. Paste
each output into its `Output (<date>):` block **verbatim** (spec 17 exception), fill 10.12's verdict
table, and complete spec 17's row of the plan's "How the loop went". Pass needs: `firewall-agent --version`
→ `protocol 2`; dmesg `ruleset installed` with the three IP counts; after the reboot (10.9) the loaded
srcversion equals the build and the hook is on both points (Q11); every block judged ✅.

## §7. Criteria self-check against the plan of record

A table against the **"Done when"** lines of the item in `Docs/plans/kernel-repo-todo-stages-1-12.md`
this spec implements (not just the spec's own criteria):
`Criteria | Status (✅ Met / ⚠️ Partial / ❌ Missing) | Evidence (command, log entry or §6 block)`. A
"Done when" line that is a manual check is ✅ only once its §6 item is observed; one that belongs to a
later spec is ⚠️ with that spec named.

## §8. Verdict

**Pass** — §2–§5 clean, every §6 block ✅, §7 has no unexplained gap:

1. Append `SESSION - <date> - SPEC NN REVIEW: pass` to `Docs/AI convertion.txt` (above `END OF LOG`)
   containing §0–§7: files read, commands re-run with output, API verification table, mutations, the
   12-row audit table, the compliance table, the §6 outputs, the criteria table.
2. Tick the item's **Manual Mnn observed** and **Reviewed** boxes in `ralph/fix_plan.md`; remove its
   "Awaiting review" line from "Blocked" if present.
3. Commit: `docs(ralph): review spec NN - pass`.

**Send back** — anything else:

1. Under the item in `ralph/fix_plan.md`, add **Review findings**: numbered, severity, evidence
   (command + output, or file:line + the API source that contradicts it) and a checkable "Done when".
2. **Untick** **Implemented**; leave **Reviewed** unticked.
3. Append the review entry (same §0–§7 content, verdict "sent back").
4. Commit: `docs(ralph): review spec NN - sent back (<n> findings)`.

**Then, in the chat, for either verdict:**

- **What / Why / Best practice** for the spec's change — Yes/No/Partial with known gaps.
- The gate table answered: files read · criteria re-run · APIs verified · compiler-eye pass redone ·
  audit as its own step · manual item done (or skipped, why) · log entry written · committed.
- The next command for the user (re-run the same spec's loop, or approve/start the next spec).

Severity is never a reason to skip a section.
