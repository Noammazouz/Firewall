# Spec 17 — Re-verification record: Stage 12 Task 8 again, plus direction, on what is installed

Promise: `<promise>SPEC17-REVERIFY-COMPLETE</promise>` · max iterations 8
**Depends on spec 16a, Reviewed** (Q11 (A), 2026-12-20: 16a was inserted between 16 and 17).
Rulings: 9, 16, 20, 21 (`Docs/plans/closeout-ralph-plan.md`).
Start of spec (`<start>`): `git log -1 --format=%h --grep="docs(ralph): review spec 16a - pass"`.

## Why

Plan item 4: both binaries changed protocol version together and the hook layout changed, so the
verification log must describe what is actually installed. The re-run itself (uninstall, build,
install, the 8 steps of Stage 12 Task 8 including the reboot, the direction checks) needs the VM, a
reboot and a human — it is **manual M17**, never a loop criterion (ruling 21). The loop's part is the
document those runs are recorded in, written in advance with exact commands and expected results, as
spec 08 did for Stage 12, and the phase's closing section of the plan.

## What to do

### A. `Docs/stage12_verification.md` — a new section `## 10. Close-out re-verification (protocol 2, direction)`

Appended after §9; §0–§9 are history and stay byte for byte. The section has these blocks, each with a
`bash` command block (VM, repo root, `sudo env …` never `sudo -E`, `wget` not `curl`, app writes from
Windows with `curl.exe` as in §1), an **Expected:** line, and an empty `text` block headed
`Output (<date>):` that the reviewer fills from M17:

| Block | Commands | Expected |
|---|---|---|
| 10.0 Uninstall | `sudo sh deploy/uninstall.sh` | service gone, module unloaded, conf kept |
| 10.1 Build | `make -C kernel -B W=1` (warning filter of §0), `make -C firewall-agent -B && make -C firewall-agent -B test` | 0 warnings from our files; `0 failure(s)` |
| 10.2 Install + versions | `sudo sh deploy/install.sh`; `firewall-agent --version`; `modinfo -F version /lib/modules/$(uname -r)/extra/firewall_module.ko`; `sudo dmesg \| grep 'ruleset installed' \| tail -1` | `firewall-agent 2.0.0 (protocol 2)`; module `2.0.0`; `… N ip (A any, S src, D dst), P port`; install's `==> 7.` (initramfs) ran; `cat /sys/module/firewall_module/srcversion` = `modinfo -F srcversion kernel/firewall_module.ko` |
| 10.3–10.8 Task 8 steps 1–8 | the commands of §1–§6, each **referenced** by section number and repeated where a value changed (log format, versions) | as in §1–§6, with the new log line format |
| 10.9 Reboot | `systemctl reboot -i`; after login: `uptime -s`, the §5 checks, `cat /sys/module/firewall_module/srcversion`, `modinfo -F srcversion kernel/firewall_module.ko`, `sudo nft list hooks ip \| grep -E 'hook (prerouting\|output)\|firewall_hook_func'` | module and service back unattended; the loaded srcversion **equals** the build (not a stale initramfs copy, Q11); `firewall_hook_func` under both `prerouting` and `output`; first sync; rules enforced |
| 10.10 Direction | from Windows: create `1.1.1.1` `dst` → VM `udp1 1.1.1.1` (REVIEW M12 helper; the VM's ping prints no EPERM text) → `sendto: [Errno 1] Operation not permitted` + dmesg `dropped … -> 1.1.1.1 (ip rule: dst)`; delete + create `src` → `sendto ok`, ping 100% loss, dmesg `dropped 1.1.1.1 -> … (ip rule: src)`; delete + create without `direction` (stored `any`) → `udp1` EPERM (dropped at `LOCAL_OUT`, so no reply can be observed); `8.8.4.4` answers in all three; clean up | plan item 1 "Done when" |
| 10.11 System test | `python3 tests/system_test.py; echo "exit $?"` | `PASS` P0…P5 including P3a–P3c, exit `0` |
| 10.12 Verdict | — | a table: block · pass / fail · note, filled by the reviewer |

Write in the block's intro which reserved addresses it uses, and the VM snapshot reminder before 10.2
and 10.9.

### B. `Docs/stage12_verification.md` header

One line under the title: "§10 re-runs Tasks 8–9 after the Stage 1-12 close-out (protocol 2)". The
title itself stays.

### C. `Docs/plans/closeout-ralph-plan.md` — closing section `## How the loop went`

Appended, like Stage 12's: one row per spec 11–17 (passes, findings that sent it back with their kind,
carried Lows, what the next stage should do differently), counted from `ralph/fix_plan.md` and
`git log --format=%s --grep="review spec NN"` — never from memory; then a short totals paragraph. Spec
17's own row says "pending M17" — the reviewer completes it.

## Acceptance criteria (Git Bash, repo root — paste each command and its output in the log)

1. `grep -A7 '^- \*\*16a\*\*' ralph/fix_plan.md | grep -c '\[x\] Reviewed'` → `1`.
2. `grep -n '^## 10\. Close-out re-verification' Docs/stage12_verification.md` → 1 line, after `^## 9\.`.
3. `grep -cE '^### 10\.([0-9]|1[0-2]) ' Docs/stage12_verification.md` → `13` (10.0–10.12; if 10.3–10.8 are
   one block per Task 8 step, say how they map).
4. `grep -c '^\*\*Expected:\*\*' Docs/stage12_verification.md` → previous count + ≥ 12 (paste both counts).
5. `grep -c 'Output (<date>):' Docs/stage12_verification.md` → ≥ 12 (empty output blocks for the reviewer).
6. `grep -nE 'protocol 2|\(A any, S src, D dst\)|Operation not permitted' Docs/stage12_verification.md` → in §10
   (`Operation not permitted` is Python's `sendto` message from `udp1`, not ping's; §10.10 shows the `udp1` definition).
7. History untouched: `git diff <start>..HEAD -- Docs/stage12_verification.md | grep -E '^-[^-]'` → no output.
8. `grep -n '^## How the loop went' Docs/plans/closeout-ralph-plan.md` → 1 line; its table has a row per
   spec 11–17.
9. Scope: `git diff --stat <start>..HEAD` → only `Docs/stage12_verification.md`,
   `Docs/plans/closeout-ralph-plan.md`, `ralph/fix_plan.md`, `Docs/AI convertion.txt`.
10. Gates G1–G8 (G9 n/a: no C). Every command in §10 is checked against the repo (paths, script names,
    unit name, log formats at HEAD) — paste a table `command · exists/format verified by`.

**Manual — not a loop criterion (REVIEW §6 M17):** the whole §10, run by the user with the reviewer,
block by block; the reviewer pastes each output into §10 verbatim (REVIEW exception) and commits
`docs: record close-out verification`.

## Out of scope (a finding if done)

Any code, script, unit or README change; rewriting §0–§9; claiming any output (ruling 20 — the output
blocks stay empty for the reviewer); item 5 (AI records, Q1).

## If blocked

Spec 16 not Reviewed → "Blocked" once, no promise.
