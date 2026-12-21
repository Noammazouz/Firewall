# Spec 07 — Task 7: load the module and the agent at startup

Promise: `<promise>SPEC07-STARTUP-COMPLETE</promise>` · max iterations 10
Rulings: 2, 10 (install layout + systemd hardening), 11.
Start of spec (`<start>`): `git log -1 --format=%h --grep="review spec 06 - pass"`.

## Brief

> **Task 7** — The firewall must recover after a VM reboot without a developer manually running insmod.
> Install the built module under the running kernel module tree, refresh module dependencies, and
> verify that it can be loaded with modprobe. […] Configure automatic module loading by creating
> `/etc/modules-load.d/firewall.conf` containing `firewall_module`. Install the compiled firewall
> agent as a long-running systemd service. The service should start after the network is online,
> restart after unexpected failure, and begin by performing an immediate synchronization. The service
> must not start a second copy of the agent while one is already running.

## Goal

One idempotent `sudo deploy/install.sh` puts the module, the boot-time load, the agent binary, its
config and its hardened systemd unit in place and starts it; `deploy/uninstall.sh` reverses it. After
a reboot the module is loaded, the agent runs as an unprivileged dynamic user holding only
`CAP_NET_ADMIN`, and the rules come back on its first poll.

## In scope

### 1. `kernel/Makefile`

Add `install` and `uninstall` (`.PHONY`), using **exactly** the brief's mechanism, with `KVER ?=
$(shell uname -r)` and `MODDIR := /lib/modules/$(KVER)/extra`:
- `install`: `mkdir -p $(MODDIR)`, `install -m 0644 firewall_module.ko $(MODDIR)/`, `depmod -a $(KVER)`.
- `uninstall`: `rm -f $(MODDIR)/firewall_module.ko`, `depmod -a $(KVER)`.
Both depend on nothing that rebuilds as root (`install` fails with a clear message if the `.ko` is
missing rather than building it under `sudo`).

### 2. `firewall-agent/Makefile`

`install` → `install -D -m 0755 build/firewall-agent $(DESTDIR)/usr/local/sbin/firewall-agent`;
`uninstall` → remove it. Same "fails if not built" rule.

### 3. `deploy/` (new directory, repo root)

- `deploy/modules-load.d/firewall.conf` — one line `firewall_module` (plus a `#` comment line).
- `deploy/firewall-agent.conf.example` — the `EnvironmentFile` template: the four variables of spec
  05 with comments; `FIREWALL_API_URL=http://192.168.56.1:3000/api/firewall/rules` is the documented
  example for this VM layout (config is the right place for a deployment address — not the C source);
  `FIREWALL_USER_ID=1`; `POLL_INTERVAL_SECONDS=10`; **no** `FIREWALL_LOCK_FILE` (the unit sets it).
- `deploy/firewall-agent.service`:
  ```ini
  [Unit]
  Description=Firewall agent - syncs the Node.js rules API into firewall_module
  Documentation=file:///usr/local/share/doc/firewall-agent/README.md
  Wants=network-online.target
  After=network-online.target systemd-modules-load.service

  [Service]
  Type=simple
  EnvironmentFile=/etc/firewall-agent.conf
  Environment=FIREWALL_LOCK_FILE=%t/firewall-agent/agent.lock
  ExecStart=/usr/local/sbin/firewall-agent
  Restart=on-failure
  RestartSec=5
  RuntimeDirectory=firewall-agent
  DynamicUser=yes
  AmbientCapabilities=CAP_NET_ADMIN
  CapabilityBoundingSet=CAP_NET_ADMIN
  NoNewPrivileges=yes
  ProtectSystem=strict
  ProtectHome=yes
  PrivateTmp=yes
  PrivateDevices=yes
  ProtectKernelTunables=yes
  ProtectKernelModules=yes
  ProtectKernelLogs=yes
  ProtectControlGroups=yes
  ProtectClock=yes
  ProtectHostname=yes
  RestrictAddressFamilies=AF_NETLINK AF_INET AF_INET6 AF_UNIX
  RestrictNamespaces=yes
  RestrictRealtime=yes
  RestrictSUIDSGID=yes
  LockPersonality=yes
  MemoryDenyWriteExecute=yes
  SystemCallArchitectures=native
  SystemCallFilter=@system-service
  UMask=0077

  [Install]
  WantedBy=multi-user.target
  ```
  Every directive is a G3 row (systemd **as shipped in Ubuntu 26.04** — look the version up and cite
  `systemd.exec(5)` / `systemd.service(5)` / `systemd.unit(5)` for it). If any directive would block
  something the agent needs (e.g. `SystemCallFilter` vs. Netlink sockets, `RestrictAddressFamilies`
  vs. DNS), say so with the source; do not silently drop it — a Question if unsure.
  Why `Restart=on-failure` and not `always`: exit `2` (bad config) and `3` (already running) should
  **not** loop — add `RestartPreventExitStatus=2 3` and explain it in a comment in the unit.
  Single instance: one unit = one main process, plus the agent's `flock` (spec 06) for a manual copy.
- `deploy/install.sh` (`#!/bin/sh`, `set -eu`, must run as root — checks `id -u`): from the repo
  root, idempotent, prints each step:
  1. refuse if `kernel/firewall_module.ko` or `firewall-agent/build/firewall-agent` is missing
     ("build first as your user: …");
  2. `make -C kernel install`; `modprobe firewall_module`; `lsmod | grep -q firewall_module`;
  3. `install -m 0644 deploy/modules-load.d/firewall.conf /etc/modules-load.d/firewall.conf`;
  4. `make -C firewall-agent install`;
  5. `/etc/firewall-agent.conf`: copy the example **only if absent** (mode `0640`, `root:root`), and
     print "edit /etc/firewall-agent.conf" when it was created;
  6. `install -m 0644 deploy/firewall-agent.service /etc/systemd/system/`; `systemctl daemon-reload`;
     `systemctl enable --now firewall-agent.service`; `systemctl --no-pager status firewall-agent.service`.
- `deploy/uninstall.sh` — reverse order: `disable --now`, remove unit, `daemon-reload`, `make -C
  firewall-agent uninstall`, remove `modules-load.d` file, `modprobe -r firewall_module` (tolerate not
  loaded), `make -C kernel uninstall`. Leaves `/etc/firewall-agent.conf` (user data) and says so.
- `.gitattributes` already forces LF for `*.sh`, `*.service`, `*.conf` (spec 02); the `.example` and
  `modules-load.d` files need a rule too — add `*.example text eol=lf` and `deploy/** text eol=lf`.

### 4. Known limitation recorded (README is spec 08 — here only a comment in the unit)

Between boot and the first successful poll the module enforces an **empty** ruleset (fail-open at
boot). If the API is unreachable at boot, filtering starts only when it becomes reachable. Write it as
a comment at the top of `firewall-agent.service`; spec 08 carries it into the README.

## Out of scope (a finding if done)

Persisting the last ruleset to disk; loading rules from a file at boot; DKMS; module signing; a
`.deb`; running the agent as root; editing any agent C code (spec 06 is frozen — if the unit needs a
code change, it is a Question).

## Static acceptance criteria (Git Bash, repo root)

1. Files: `ls deploy/install.sh deploy/uninstall.sh deploy/firewall-agent.service deploy/firewall-agent.conf.example deploy/modules-load.d/firewall.conf` → all.
2. Unit directives: `for d in Wants=network-online.target After=network-online.target Restart=on-failure RestartPreventExitStatus DynamicUser=yes AmbientCapabilities=CAP_NET_ADMIN CapabilityBoundingSet=CAP_NET_ADMIN NoNewPrivileges=yes ProtectSystem=strict RuntimeDirectory=firewall-agent EnvironmentFile=/etc/firewall-agent.conf RestrictAddressFamilies; do printf '%s %s\n' "$d" "$(grep -c "^$d" deploy/firewall-agent.service)"; done` → all ≥ 1.
3. No root in the unit: `grep -nE '^User=root|^Group=root|CAP_SYS_ADMIN|CAP_SYS_MODULE' deploy/firewall-agent.service` → no output.
4. Brief's module path: `grep -nE 'extra|depmod' kernel/Makefile` → install and uninstall lines; `cat deploy/modules-load.d/firewall.conf | grep -v '^#'` → `firewall_module`.
5. Scripts: `head -2 deploy/install.sh deploy/uninstall.sh` → `#!/bin/sh` + `set -eu`; `grep -n 'id -u' deploy/*.sh` → both; `grep -n 'cp .*firewall-agent.conf\|install .*firewall-agent.conf' deploy/install.sh` → guarded by an existence test (paste the lines).
6. No secrets or user-specific paths: `grep -rnE 'password|token|/home/|/media/' deploy/` → no output.
7. LF: `git ls-files --eol deploy/ kernel/Makefile firewall-agent/Makefile` → every line `i/lf w/lf`.
8. Agent C frozen: `git diff --stat <start>..HEAD -- firewall-agent/src firewall-agent/tests kernel/*.c kernel/*.h` → empty.
9. Scope: `git diff --stat <start>..HEAD` → `kernel/Makefile`, `firewall-agent/Makefile`, `deploy/**`, `.gitattributes`, `ralph/fix_plan.md`, `Docs/AI convertion.txt`.
10. Gates G1–G8; G3 lists every unit directive with its man-page section and the systemd version.

## VM verification (reviewer walks the user through this)

Snapshot first (this installs into `/lib/modules`, `/etc`, `/usr/local`). Build as the normal user,
install as root. H4 for the sync checks.

- **V1 — build, then install.** `make -C kernel clean all && make -C firewall-agent clean all`;
  `sudo sh deploy/install.sh` → every step printed; on first run, edit `/etc/firewall-agent.conf` if
  needed and `sudo systemctl restart firewall-agent`.
- **V2 — modprobe path (brief).** `modinfo firewall_module | head -3` → `filename: /lib/modules/…/extra/firewall_module.ko`;
  `sudo modprobe -r firewall_module && sudo modprobe firewall_module && lsmod | grep firewall_module`.
  (Note: removing the module while the agent runs → the agent logs `module not loaded` and recovers
  next poll — spec 06 V6.)
- **V3 — service healthy.** `systemctl is-active firewall-agent` → `active`;
  `journalctl -u firewall-agent -b --no-pager | tail -5` → `sync ok` immediately after start, then every interval;
  `ps -o user,pid,cmd -C firewall-agent` → a dynamic user, **not** root;
  `grep Cap /proc/$(pidof firewall-agent)/status` → reviewer decodes `CapEff`/`CapAmb` with `capsh --decode` → `cap_net_admin` only.
- **V4 — restart after unexpected failure.** `sudo kill -9 $(pidof firewall-agent)`; after ~6 s
  `systemctl show -p NRestarts firewall-agent` → incremented, `is-active` → `active`, new `sync ok`.
- **V5 — no restart loop on bad config.** Set `FIREWALL_USER_ID=abc` in the conf, restart →
  `failed`, `NRestarts` not climbing, journal names the variable; restore the conf, restart → active.
- **V6 — single instance.** While the service runs: `sudo FIREWALL_LOCK_FILE=/run/firewall-agent/agent.lock FIREWALL_API_URL=http://127.0.0.1/x FIREWALL_USER_ID=1 /usr/local/sbin/firewall-agent; echo $?`
  (a *valid* config is required — config is checked before the lock, so a bad one would exit `2` and prove nothing)
  → `already running`, `3`. `systemctl start firewall-agent` again → still one PID.
- **V7 — hardening score.** `systemd-analyze security firewall-agent.service --no-pager | tail -1` →
  record the exposure value; the reviewer judges any `✗` it lists against the unit.
- **V8 — reboot (Task 8 step 7, human).** With the `8.8.8.8` rule active: `sudo reboot`. After login,
  without running anything else: `lsmod | grep firewall_module`; `systemctl is-active firewall-agent`;
  `journalctl -u firewall-agent -b | head -5` (first `sync ok` and how many seconds after boot);
  `dmesg | grep firewall_module`; `ping -c3 8.8.8.8` → 100% loss; `ping -c3 8.8.4.4` → 0%.
- **V9 — uninstall/reinstall round trip.** `sudo sh deploy/uninstall.sh` → service gone, module
  unloaded, `ls /lib/modules/$(uname -r)/extra/firewall_module.ko` → no such file, conf kept;
  `sudo sh deploy/install.sh` → back to V3's state.
