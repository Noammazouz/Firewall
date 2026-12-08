# Spec 10 — Kernel Makefile: build from any directory (`M=$(CURDIR)`)

Promise: `<promise>SPEC10-MAKEFILE-COMPLETE</promise>` · max iterations 5
Rulings: 2 (write, never run), 10 (startup, `make install`), 11 (gates), 13 (layout).
Start of spec (`<start>`): `git log -1 --format=%h --grep="docs(ralph): add spec 10"`.

## Why this spec exists

Spec 09's review (VM V8, 2026-12-08) found a pre-existing build defect, carried as 🟡 because spec 09
did not allow changes under `kernel/`.

`kernel/Makefile:18` and `:21` call kbuild with `M=$(PWD)`. `$(PWD)` is the **environment** variable
of the shell that started make; `make -C kernel` changes make's directory but does not update `PWD`.
Run from the repo root, the call becomes `make -C /lib/modules/…/build M=/media/sf_kernel-Noammazouz
modules` (the repo root, which has no kbuild file), and the build stops with `Error 2`. Recorded:

```text
make: Entering directory '/media/sf_kernel-Noammazouz/kernel'
make -C /lib/modules/7.0.0-30-generic/build M=/media/sf_kernel-Noammazouz modules
...
make: *** [Makefile:18: all] Error 2
```

Yet three places tell the user to build exactly that way: `deploy/install.sh:7` (header comment),
`deploy/install.sh:36` (the error hint when `kernel/firewall_module.ko` is missing) and
`kernel/Makefile:24` (the `install` target's hint). `cd kernel && make`, which `README.md:112` and
`AGENT.md:40` use, works only because the shell's `PWD` is then `kernel/`.

`$(CURDIR)` is set by GNU make to the absolute working directory **after** every `-C` is processed,
so it is right in both cases. The fix makes the documented commands true; the hints do not change.

Nothing that is compiled changes: the module's sources, its `srcversion`, the agent and the protocol
stay as they are. No version string changes.

## In scope

### A. `kernel/Makefile`

**A1.** In the `all` and `clean` recipes, replace `M=$(PWD)` with `M=$(CURDIR)`.

**A2.** In the same two recipes, call the sub-make as `$(MAKE)` instead of the literal `make`, so
make's flags (`-B`, `-j`, `-n`, `-s`) and the jobserver reach kbuild (GNU make manual, "How the MAKE
Variable Works"). Command-line variables (`W=1`, `SELFTEST=1`) already reach it through
`MAKEFLAGS`; that must stay so.

**A3.** One short comment above `all:` saying why: `CURDIR` is the directory make is working in after
`-C`, so `make -C kernel` from the repo root and `make` inside `kernel/` both build here; the
shell's `PWD` would be the caller's directory.

Nothing else in the file changes: `obj-m`, the `SELFTEST` block, `KVER`, `MODDIR`, `.PHONY`, the
`install` / `uninstall` recipes (they never call kbuild) and the hint text at `:24` stay byte for byte.
`$(shell uname -r)` in the two recipes also stays (using `$(KVER)` there would be a behaviour
change for `make KVER=…`, not asked for).

### B. Documentation

**B1. `CHANGELOG.md`** — a `## [Unreleased]` section above `## [1.0.1]`, heading **Fixed**: one item
saying `make -C kernel` from the repo root now builds the module (the Makefile used the caller's
`PWD`), and that the module, agent and protocol are unchanged (`1.0.0` / `1.0.1` / `1`).

**B2.** No README or AGENT.md change: their `cd kernel && make …` commands stay correct.

## Tests (written, not run — ruling 2)

No unit test: the Makefile has no harness. The VM steps below cover it, with a mutation.

## Out of scope (a finding if done)

`kernel/firewall_module.c`, `kernel/firewall_protocol.h`, anything under `firewall-agent/` or
`deploy/`, `README.md`, `AGENT.md`, any version string, the `install`/`uninstall` targets, the
`firewall-agent/Makefile`, `../firewall-Noammazouz` (ruling 3).

## Static acceptance criteria (Git Bash, repo root)

1. `grep -n 'PWD' kernel/Makefile` → no output.
2. `grep -nE '^\s+\$\(MAKE\) -C /lib/modules/\$\(shell uname -r\)/build M=\$\(CURDIR\) (modules|clean)$' kernel/Makefile` → exactly 2 lines (`all`, `clean`).
3. `grep -nE '^\s+make ' kernel/Makefile` → no output (no literal `make` recipe left).
4. `git diff <start>..HEAD -- kernel/Makefile` → only the two recipe lines changed and the A3 comment
   added; paste the diff.
5. `grep -n 'make -C kernel' deploy/install.sh kernel/Makefile` → `install.sh:7`, `:36`, `:41`,
   `Makefile:24`, all unchanged (`git diff <start>..HEAD -- deploy/` → empty).
6. Tabs: `grep -nP '^ +\S' kernel/Makefile` → no output (recipes still start with a tab;
   run with `LC_ALL=C.UTF-8` in Git Bash).
7. `grep -n '^## \[Unreleased\]' CHANGELOG.md` → one line, above `## [1.0.1]`.
8. Frozen: `git diff --stat <start>..HEAD -- kernel/firewall_module.c kernel/firewall_protocol.h firewall-agent/ deploy/ README.md AGENT.md` → empty.
9. Scope: `git diff --stat <start>..HEAD` → only `kernel/Makefile`, `CHANGELOG.md`, `ralph/fix_plan.md`,
   `Docs/AI convertion.txt`.
10. Gates G1–G8. G3 cites, from the GNU make manual for the version Ubuntu 26.04 ships (look it up on
    packages.ubuntu.com): `CURDIR` ("after all `-C` options are processed"), `$(MAKE)` in recursive
    recipes, and `MAKEFLAGS` passing command-line variable definitions to sub-makes; and Linux v7.0
    `Documentation/kbuild/modules.rst` for the `make -C <kernel build dir> M=<module dir>` form.

## VM verification (reviewer walks the user through this)

Snapshot first (V3 should reload nothing, but `install.sh` runs as root). Build as the user; `make -B`
(`make clean` cannot `rmdir` on the shared folder).

- **V1 — the call is right, from both places (dry run).**
  `cd /media/sf_kernel-Noammazouz && make -n -C kernel all clean | grep 'M='` and
  `(cd kernel && make -n all clean | grep 'M=')` → each prints two lines ending
  `M=/media/sf_kernel-Noammazouz/kernel modules` / `… clean`.
- **V2 — builds from the repo root.** `make -C kernel -B W=1 2>&1 | grep -E 'warning:|error:|Error' | grep -vE 'Clock skew|in the future|compiler differs'`
  → no output; `ls -l kernel/firewall_module.ko` fresh; `modinfo -F version kernel/firewall_module.ko` → `1.0.0`.
  Control: `cd kernel && make -B W=1 …` (same filter) → no output.
  Variables still reach kbuild: `make -C kernel -B SELFTEST=1 V=1 2>&1 | grep -c 'DFIREWALL_SELFTEST'` → ≥ 1;
  then rebuild without it, `make -C kernel -B` (V3 must install the plain module).
- **V3 — same module, nothing reloaded.** `modinfo -F srcversion kernel/firewall_module.ko` =
  `cat /sys/module/firewall_module/srcversion`; `sudo sh deploy/install.sh` → `module up to date …, not reloaded`,
  agent `active`, `sync ok` within one interval; `ping -c3 8.8.8.8` / `8.8.4.4` match the app rules.
- **V4 — mutation M1 (the fix is what makes V2 pass).** `cp kernel/Makefile /tmp/Makefile.bak`;
  `sed -i 's/M=\$(CURDIR) modules/M=$(PWD) modules/' kernel/Makefile`; from the repo root
  `make -C kernel -B` → `M=/media/sf_kernel-Noammazouz modules … Error 2` (red); from `kernel/`,
  `make -B` → builds (shows why the bug hid). Restore: `cp /tmp/Makefile.bak kernel/Makefile`;
  `make -C kernel -B` → builds (green). `git status --short` from Windows → clean.
