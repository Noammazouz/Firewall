# Spec 16a — `install.sh` / `uninstall.sh` refresh the initramfs (Q11 (A))

Promise: `<promise>SPEC16A-INITRAMFS-COMPLETE</promise>` · max iterations 6
**Depends on spec 16, Reviewed.** Uses the user's answer to Q11 ((A), 2026-12-20, `ralph/fix_plan.md`).
Rulings: 16, 20, 21 (`Docs/plans/closeout-ralph-plan.md`). Not in the plan's spec table: added by the user's
Q11 ruling after the spec 15 review; spec 17 now depends on this spec.
Start of spec (`<start>`): `git log -1 --format=%h --grep="docs(ralph): review spec 16 - pass"`.

## Why

M15 (spec 15 review, 2026-12-20) found the VM booting a **stale module**: loaded srcversion `8F7F…` (spec 11's
build, `PRE_ROUTING` only) while `/lib/modules/$(uname -r)/extra/firewall_module.ko` and the build were `F49A…`.
Ubuntu 26.04 builds its initramfs with dracut, which copies every module named in `/etc/modules-load.d/` **and
the module file itself** into `/boot/initrd.img-$(uname -r)` (observed: `lsinitrd` listed
`etc/modules-load.d/firewall.conf` and `usr/lib/modules/…/extra/firewall_module.ko`, dated the last initramfs
build). At boot that copy is loaded before the root file system's. `deploy/install.sh` installs the module and
the `modules-load.d` file but never regenerates the initramfs, so after the first reboot every install is
silently undone; `deploy/uninstall.sh` has the mirror bug (the initramfs keeps loading a removed module). Spec
17's re-verification reboots on purpose (Task 8) and would record the old module.

## What to do

### A. `deploy/install.sh`

A new **last** step, after step 6 (the agent is already running, so a failure here never leaves the host with
the agent down — the script's own rule, its comments at `:56-58`):

```sh
step "7. initramfs: update-initramfs -u -k $(uname -r) (the boot-time copy of the module)"
```
- If `command -v update-initramfs` finds nothing: print one line to stderr saying the boot-time copy could not
  be refreshed and which command to run, and `exit 1` (installed and running, but the next boot is not
  guaranteed — the user must know).
- Else run `update-initramfs -u -k "$(uname -r)"`; on failure print one line to stderr
  (`install.sh: update-initramfs failed; the next boot may load an older firewall_module`) and `exit 1`.
- A short comment above the step: **why** (dracut copies `modules-load.d` modules into the initramfs; without
  this the next boot loads the copy from the last initramfs build — M15, 2026-12-20).
- `step "done"` stays the last line. Nothing else in the file changes (step 1–6 bodies, numbering, messages).

### B. `deploy/uninstall.sh`

A new step after step 5 (`make -C kernel uninstall`), before the "kept $CONF" line:

```sh
step "6. initramfs: update-initramfs -u -k $(uname -r) (drop the boot-time copy)"
```
Same guard and failure handling as A (messages say `uninstall.sh:` and "the next boot may still load
firewall_module"), same one-line why-comment. Nothing else changes.

### C. `README.md`

- **Install** section (`:116-132` at spec 16's HEAD): one sentence — `install.sh` finally regenerates the
  initramfs for the running kernel, because Ubuntu's dracut copies the module named in `modules-load.d` into
  it; after installing a module by hand (`make -C kernel install`) run `sudo update-initramfs -u -k $(uname -r)`
  yourself, or the next boot loads the older copy. One way to check after a reboot:
  `cat /sys/module/firewall_module/srcversion` equals `modinfo -F srcversion kernel/firewall_module.ko`.
- **Uninstall** section (`:210-218`): one sentence — `uninstall.sh` also regenerates the initramfs so the next
  boot no longer loads the module.

### D. `CHANGELOG.md`

Under `## [2.0.0]` (spec 16), **Fixed**: one bullet — install/uninstall regenerate the initramfs; before, a
reboot loaded the module copied into the initramfs at its last build (found by the system test's `dst` step).

### E. Not changed

Any C file, `kernel/Makefile`, `deploy/firewall-agent.service`, `deploy/modules-load.d/`, `tests/`,
`firewall-agent/`, `Docs/stage12_verification.md`, `AGENT.md`.

## Acceptance criteria (Git Bash, repo root — paste each command and its output in the log)

1. `grep -A7 '^- \*\*16\*\*' ralph/fix_plan.md | grep -c '\[x\] Reviewed'` → `1`;
   `grep -n 'Answer (user, 2026-12-20): (A)' ralph/fix_plan.md` → the Q11 answer line.
2. `grep -n 'update-initramfs -u -k "$(uname -r)"' deploy/install.sh deploy/uninstall.sh` → one line in each.
3. Order: `grep -nE 'systemctl enable --now|update-initramfs -u -k|step "done"' deploy/install.sh` → line numbers
   increase in that order; `grep -nE 'make -C kernel uninstall|update-initramfs -u -k|kept \$CONF' deploy/uninstall.sh`
   → increase in that order.
4. Guard: `grep -n 'command -v update-initramfs' deploy/install.sh deploy/uninstall.sh` → one line in each;
   `grep -nE 'exit 1' deploy/install.sh deploy/uninstall.sh` → paste; the new ones are inside the new step.
5. Only additions in the scripts: `git diff <start>..HEAD -- deploy/install.sh deploy/uninstall.sh | grep -E '^-[^-]'`
   → no output.
6. README: `grep -n 'initramfs' README.md` → lines inside `## Install` and `## Uninstall` (paste the section
   line ranges); `grep -n 'update-initramfs -u -k' README.md` → ≥ 1.
7. CHANGELOG: `grep -n 'initramfs' CHANGELOG.md` → 1 line, below `## [2.0.0]` and above `## [1.0.1]`.
8. Frozen: `git diff --stat <start>..HEAD -- kernel firewall-agent tests deploy/firewall-agent.service deploy/modules-load.d AGENT.md Docs/stage12_verification.md`
   → empty.
9. Scope: `git diff --stat <start>..HEAD` → only `deploy/install.sh`, `deploy/uninstall.sh`, `README.md`,
   `CHANGELOG.md`, `ralph/fix_plan.md`, `Docs/AI convertion.txt`.
10. Gates G1–G8. G3: one row for `update-initramfs -u -k <version>` (manual page `update-initramfs(8)` for
    Ubuntu 26.04 — cite the URL; state that `-u` updates the existing image and `-k` names the kernel). G9 is
    for C — instead give a **shell-eye pass**: every new variable/command substitution quoted; behaviour under
    `set -eu` of each new command (which failure exits where, and why the agent is not left down); POSIX `sh`
    only (no bash-isms: no `[[`, no `$'…'`, no arrays). Running `sh -n` is the reviewer's (ruling 20).

**Manual — not a loop criterion (REVIEW §6 M16a):** `sh -n` both scripts; install → `==> 7.` runs, `==> done`;
reboot → the loaded srcversion equals the build and `firewall_hook_func` is on both hooks; uninstall → reboot →
the module is **not** loaded; install again → reboot → srcversion equals the build; `sync ok`.

## Out of scope (a finding if done)

Rebuilding the initramfs anywhere else (Makefile, unit, agent); changing how or when the module is loaded
(e.g. dropping `modules-load.d`); dracut configuration files; refusing to install on a system without
`update-initramfs` before steps 1–6 have run; any behaviour change of steps 1–6 / 1–5; `../firewall-Noammazouz`.

## If blocked

Spec 16 not Reviewed → "Blocked" once, no promise. If the README's Install / Uninstall sections are not where
C says (spec 16 moved them) → use the sections with those headings and say so in the log.
