# kernel-Noammazouz

A stateless IPv4 packet-filtering firewall: an out-of-tree Linux kernel module that enforces a
ruleset, and a small user-space agent that keeps that ruleset in step with the firewall
application. Built across stages 10–12 of the Cyber Security project; this is stage 12,
**Netfilter Integration**, after its close-out (rule `direction`): agent version `2.0.0`, kernel
module `2.0.0`, protocol `2`.

The rules live in the firewall application (`../firewall-Noammazouz`): users create, activate and
delete them through its Node.js API, a Python service is the single writer into PostgreSQL, and
Node.js serves them back on `GET /api/firewall/rules`. On the firewall host, `firewall-agent`
polls that endpoint, validates and converts the active rules, and pushes the **complete** ruleset
into `firewall_module.ko` with one Generic Netlink command, `REPLACE_RULES`. The module only stores
that snapshot and applies it in Netfilter hooks on `PRE_ROUTING` and `LOCAL_OUT`; it never sees
HTTP, JSON, a file or a database. A failure anywhere on the way keeps the last ruleset the kernel accepted.

```mermaid
flowchart LR
    user([user / client]) -->|POST, PATCH, DELETE| node
    node -->|command| mq[[RabbitMQ]]
    mq --> py[Python rule service<br/>single writer]
    py -->|INSERT / UPDATE / DELETE| pg[(PostgreSQL<br/>authoritative state)]
    pg -->|SELECT| node[Node.js API<br/>GET /api/firewall/rules]
    node -->|HTTP JSON, X-User-Id<br/>every POLL_INTERVAL_SECONDS| agent[firewall-agent<br/>user space, systemd]
    agent -->|Generic Netlink<br/>REPLACE_RULES, CAP_NET_ADMIN| mod[firewall_module.ko<br/>RCU ruleset]
    mod -->|hooks on PRE_ROUTING and LOCAL_OUT| nf{Netfilter verdict<br/>NF_DROP / NF_ACCEPT}
```

**Work inside a disposable VM.** A kernel module runs with full kernel privileges, so a bug here
can hang or panic the whole machine rather than crashing a single process. Take a VM snapshot
before the first `insmod` or `install.sh`, and commit before each test.

## Who does what

| Component | Owns | Never does |
|---|---|---|
| PostgreSQL | the authoritative, durable rules (per user, type, mode, value, active) | — |
| Python rule service | every write into PostgreSQL (the single writer) | serve reads to the firewall |
| Node.js API | the read contract `GET /api/firewall/rules` and the `X-User-Id` boundary | write rules directly (writes become commands) |
| `firewall-agent` | fetching, validating, converting and sending the complete active ruleset; retrying on failure | talk to PostgreSQL; send a partial or empty-on-error set; enforce packets |
| Generic Netlink family `FIREWALL` | carrying typed, bounded attributes from the agent to the kernel | carry strings from the API |
| `firewall_module.ko` | validating the snapshot, swapping it in under RCU, the per-packet verdict | HTTP, JSON, files, databases; allocate or sleep in the packet path |

## Why

**Why PostgreSQL is the authoritative state.** It is the only copy that is durable and shared:
the application writes there and nowhere else. The kernel's copy is a cache — the module starts
every load with an empty ruleset (`kernel/firewall_module.c:883-887`) and a reboot erases it; the
service brings it back by re-reading the API at boot, not from any local file
(`deploy/firewall-agent.service:3-7`, `ExecStart` at `:27`). If the two ever disagree, the next
poll makes the kernel match the database, never the other way round.

**Why the agent talks to Node.js rather than directly to the database.** Node.js owns the read
contract (the grouped `ips/domains/ports × blacklist/whitelist` shape) and the per-user boundary
(`X-User-Id`). Going through it keeps database credentials off the firewall host, keeps Python as
the single writer and Node.js as the single reader API, and means a schema change in PostgreSQL
does not break the kernel side. The agent therefore only knows a URL and a user id: it builds one
GET with that header (`firewall-agent/src/http.c:18`, `:167`) and nothing else.

**Why Generic Netlink is only the user-space-to-kernel boundary.** The kernel cannot do
HTTP/TLS/JSON, and the packet path cannot block on a network call. So everything that talks to the
outside world stays in user space, and the only thing that crosses into the kernel is a small,
typed message: a rule count and a nested list of `{id, type, IPv4 + direction | port}` entries
defined in one shared header (`kernel/firewall_protocol.h:40-91`). The kernel checks it against a
strict attribute policy (`kernel/firewall_module.c:397-410`), cross-checks the count, and only a
`CAP_NET_ADMIN` process may send it (`GENL_ADMIN_PERM`, `kernel/firewall_module.c:629`).

## Layout

```
kernel/
├── firewall_module.c      module: ruleset, RCU swap, Generic Netlink family, Netfilter hooks
├── firewall_protocol.h    the Generic Netlink contract (the only file shared with the agent)
└── Makefile               Kbuild wrapper; `install` / `uninstall` (/lib/modules/$(uname -r)/extra)
firewall-agent/
├── src/                   config, http (libcurl), rules (pure parse/validate/convert, cJSON),
│                          netlink (libnl-genl), sync, agent (poll state), log, main
├── tests/                 unit tests (`make test`) with fixtures from the Node.js response shape
├── probe/fw_probe.c       Netlink probe: valid / empty / malformed sets against the module
└── Makefile               build, test, probe, install
deploy/
├── firewall-agent.service        hardened systemd unit
├── firewall-agent.conf.example   /etc/firewall-agent.conf template
├── modules-load.d/firewall.conf  loads firewall_module at boot
├── install.sh / uninstall.sh
tests/system_test.py       Task 9 system test (Python 3 standard library, runs in the VM)
Docs/
├── stage12_verification.md        stage 12: end-to-end evidence (brief Task 8)
├── plans/stage12-ralph-plan.md    stage 12 plan and rulings
├── plans/closeout-ralph-plan.md   stage 1-12 close-out plan and rulings (direction, LOCAL_OUT)
├── task9_verification.md          stage 11: filtering evidence
└── task1_*                        stage 10: strace trace and write-up
CHANGELOG.md
```

Build artifacts (`*.ko`, `*.o`, `build/`, …) are excluded via `.gitignore`.

## Requirements

**Ubuntu 26.04 LTS / Linux 7.0 or newer**, with headers for the running kernel and the agent's
libraries. The module's sort comparators use `cmp_int()`, which older kernels do not have: a build
against 6.8 headers (Ubuntu 24.04) stops with `implicit declaration of function 'cmp_int'`. It was
built and run on `7.0.0-30-generic`.

```bash
sudo apt install build-essential linux-headers-$(uname -r) pkg-config \
  libcurl4-openssl-dev libcjson-dev libnl-3-dev libnl-genl-3-dev
```

The firewall application must be reachable from the firewall host (here: Node.js on the Windows
host, `192.168.56.1:3000`, over the VirtualBox host-only network).

## Build

```bash
cd kernel && make W=1 && cd ..                 # firewall_module.ko
cd firewall-agent && make && cd ..             # build/firewall-agent (-Wall -Wextra -Werror -Wconversion)
```

## Install

```bash
sudo sh deploy/install.sh
```

It installs the module into `/lib/modules/$(uname -r)/extra` (`depmod`, `modprobe`), adds
`/etc/modules-load.d/firewall.conf` so the module loads at every boot, installs the agent as
`/usr/local/sbin/firewall-agent` and this README as
`/usr/local/share/doc/firewall-agent/README.md` (the unit's `Documentation=`), creates
`/etc/firewall-agent.conf` from the example **only if it does not exist** (mode `0640`, root), and
enables and starts `firewall-agent.service`. A re-run restarts the agent so a new binary takes
effect. If the module is already loaded, the script compares its `srcversion` (sysfs) with the
built `.ko`'s (`modinfo`): equal → `module up to date …, not reloaded`; different → the agent is
stopped, the module is reloaded (nothing is filtered until the agent's next sync, seconds later)
and the agent is started again.

`install.sh` finally regenerates the initramfs for the running kernel
(`update-initramfs -u -k $(uname -r)`), because Ubuntu's dracut copies the module named in
`modules-load.d` into it. If you install a module by hand (`make -C kernel install`), run
`sudo update-initramfs -u -k $(uname -r)` yourself, or the next boot loads the older copy. To check
after a reboot, `cat /sys/module/firewall_module/srcversion` must equal
`modinfo -F srcversion kernel/firewall_module.ko`.

### Service hardening

`firewall-agent.service` runs the agent as a `DynamicUser` with only `CAP_NET_ADMIN`
(`AmbientCapabilities=` / `CapabilityBoundingSet=`), `NoNewPrivileges=`, a read-only system
(`ProtectSystem=strict`, `ProtectHome=`, `PrivateTmp=`, `PrivateDevices=`, the `ProtectKernel*=`
set), `RestrictAddressFamilies=AF_NETLINK AF_INET AF_INET6 AF_UNIX`, and a system call allow-list,
`SystemCallFilter=@system-service`, narrowed by `SystemCallFilter=~@privileged @resources`.
`ProtectProc=invisible` and `ProcSubset=pid` hide other processes and the non-process parts of
`/proc`. `PrivateUsers=` is deliberately not set: it would drop `CAP_NET_ADMIN` in the initial
user namespace and `REPLACE_RULES` would fail.

Optional, **not tested in this stage**: restrict the agent's IP traffic to the API with a drop-in
(the address is deployment data, so it is not in the shipped unit):

```bash
sudo systemctl edit firewall-agent
# [Service]
# IPAddressDeny=any
# IPAddressAllow=192.168.56.1        # the API's address
sudo systemctl restart firewall-agent
```

## Configuration

`/etc/firewall-agent.conf` (read by systemd, `EnvironmentFile=`), one `NAME=value` per line:

| Variable | Required | Meaning |
|---|---|---|
| `FIREWALL_API_URL` | yes | the Node.js read endpoint, e.g. `http://192.168.56.1:3000/api/firewall/rules` (`http`/`https` only, no redirects) |
| `FIREWALL_USER_ID` | yes | the application user whose rules this host enforces (`1..2147483647`), sent as `X-User-Id` |
| `POLL_INTERVAL_SECONDS` | no | seconds between polls, `1..3600`, default `10` |

The agent reads a fourth variable, `FIREWALL_LOCK_FILE`; the unit already sets it to
`/run/firewall-agent/agent.lock` (its `RuntimeDirectory=`), so do **not** put it in the file.
After editing: `sudo systemctl restart firewall-agent`. An invalid configuration makes the agent
exit `2`, which systemd does not restart (fix the file, then restart).

**The API rate limit is shared.** The application keeps two limiters, each per client address: reads
(`GET` / `HEAD`, which is all the agent sends) allow 1000 requests per 15 minutes, writes allow 100
(`CONSTANTS.RATE_LIMIT` in the app's `env.ts`). At the default 10 s the agent makes 90 reads per
window, so other readers on the same address — a manual `wget` from the VM, a short poll interval —
share the 1000. Over the limit the polls get `429`: the kernel keeps its rules, but changes stall
until the window passes. The system test's rule writes count against the separate write limit.
(`Docs/stage12_verification.md` §7 describes the older single limit of 100.)

## Run and observe

```bash
systemctl status firewall-agent
journalctl -u firewall-agent -f        # "sync ok: sent=N skipped_inactive=…", "sync failed: stage=… reason=…",
                                       # "sync recovered after N failed poll(s)"
sudo dmesg | grep firewall_module      # "loaded", "ruleset installed: generation G, I ip (A any, S src, D dst), P port",
                                       # ratelimited "dropped A -> B (ip rule: src|dst|any)" / "… dport N (port rule)"
firewall-agent --version               # firewall-agent 2.0.0 (protocol 2)
```

One sync by hand (another copy may not run while the service holds the lock, so give it its own):

```bash
sudo env FIREWALL_API_URL=http://192.168.56.1:3000/api/firewall/rules FIREWALL_USER_ID=1 \
  FIREWALL_LOCK_FILE=/tmp/fw-manual.lock /usr/local/sbin/firewall-agent --once
```

## Tests

```bash
cd firewall-agent && make test         # unit tests, built with -fsanitize=address,undefined
make probe                             # build/fw-probe: Netlink cases against the loaded module (root)
python3 tests/system_test.py           # from the repo root, in the VM, with the service installed
```

`tests/system_test.py` drives the real chain: it creates an ip rule (`1.1.1.1`) and a port rule
(`5555`) through the API, observes both enforced against controls (`8.8.4.4`, port `5556`), then
proves direction with a second address (`1.0.0.1`): a `dst` rule makes the host's own send fail
at once with `EPERM`, replaced by a `src` rule the send goes out but no reply comes back (timeout),
and after cleanup the replies return. It deactivates the first ip rule and observes only it lifted,
then deletes everything. It refuses to run if those values already exist and deletes only the ids
it created, even after a failure. Configure it with
`SYSTEM_TEST_API_BASE`, `SYSTEM_TEST_USER_ID` and `SYSTEM_TEST_WAIT_S`. The full end-to-end record
is `Docs/stage12_verification.md`.

## Uninstall

```bash
sudo sh deploy/uninstall.sh
```

Stops and disables the service, unloads the module, removes the installed files (the README
under `/usr/local/share/doc/firewall-agent` included) and the `modules-load.d` entry.
`/etc/firewall-agent.conf` is kept. `uninstall.sh` also regenerates the initramfs so the next boot no
longer loads the module.

## Rule semantics

| Rule in the API | Enforced as |
|---|---|
| `ip` + `blacklist` + `direction: src`, active | drop IPv4 packets whose **source** is that address |
| `ip` + `blacklist` + `direction: dst`, active | drop IPv4 packets whose **destination** is that address — including the host's own outgoing packets (the sender gets `EPERM`) |
| `ip` + `blacklist` + `direction: any` (or no `direction`), active | drop packets whose source or destination is that address |
| `port` + `blacklist`, active | drop TCP and UDP packets whose **destination port** is that port, incoming or outgoing (`1–65535`); non-first fragments are not port-matched; ports have no direction |
| `domain` (any mode) | skipped and counted — not supported |
| `whitelist` (any type) | skipped and counted — not supported (a later stretch goal; needs connection tracking) |
| inactive (`active: false`) | skipped and counted |

A `direction` other than `src` / `dst` / `any`, or a direction on a port rule other than `any`,
rejects the whole poll like any invalid field.

A poll is all or nothing. A supported rule with invalid data, malformed JSON, a non-2xx status, a
missing group, a transport error, or more than 1024 supported rules rejects the **whole** poll:
nothing is sent, the kernel keeps its last ruleset, and the agent retries at the next interval.
There is no "clear" command.

A **valid empty** response — no active supported rules — is a real state: it is sent as an empty
ruleset and clears the kernel rules on purpose. A failed request never does.

## Lock-out warning

**Never create an IP rule, in any direction, for the firewall host's own address (`192.168.56.101`
here) or for the API host (`192.168.56.1`), and never a port rule for the API's port (`3000`).**
With hooks at `PRE_ROUTING` and `LOCAL_OUT`, each of these drops either the agent's request or the
API's reply.

The agent then can no longer fetch, so it keeps enforcing its last ruleset — including the bad
rule — and deleting the rule in the web app changes nothing on the host.

Recovery, on the firewall host's console (not over the network):

```bash
sudo systemctl stop firewall-agent && sudo rmmod firewall_module
# delete the rule in the application, then:
sudo modprobe firewall_module && sudo systemctl start firewall-agent
```

The agent does not refuse such a rule in this version (an optional hardening, not done).

## Known limitations

These are properties of the design, recorded rather than hidden:

- **Fail-open on an unreadable IP header.** A packet whose IPv4 header cannot be read safely is
  accepted: fail-open, unchanged from stage 11 (`kernel/firewall_module.c:305-312`).
- **Fail-open at boot.** The module loads with an empty ruleset (accept all, fail-open); filtering starts at
  the agent's first successful poll, normally seconds after the network is up. If the API is
  unreachable at boot, nothing is filtered until it is. The last ruleset is not persisted to disk.
- **Hook coverage.** Incoming packets are filtered at `PRE_ROUTING` and the host's own outgoing
  packets at `LOCAL_OUT` (loopback traffic passes both). Forwarded traffic is only seen at
  `PRE_ROUTING`. Source matching is advisory — a source can be spoofed.
- **`expiresAt` is ignored.** The application always writes `NULL` and enforces nothing.
- **Domain and whitelist rules are not supported** (skipped and counted, never reinterpreted).
- **`X-User-Id` is unauthenticated** — inherited from the application: whoever can reach the API
  can read any user's rules by id.
- **Plain HTTP** on the host-only network in this deployment; `https` URLs are accepted and
  verified by libcurl. Proxy variables (`http_proxy`, `ALL_PROXY`, …) are ignored
  (`CURLOPT_NOPROXY` `"*"`): the agent always connects to `FIREWALL_API_URL` directly.
- **One user's rules per firewall host** (`FIREWALL_USER_ID`). An unknown user id returns a valid
  empty ruleset, which clears the kernel rules.
- **The API rate limit is shared** (reads: 1000 requests / 15 min per client address, the agent uses
  90 at 10 s), so other readers on the same address can make polls fail with `status=429`; the kernel keeps its rules.
- **Stop latency.** A stop waits for the one poll in flight at most (HTTP timeout 10 s plus the
  Netlink ACK), whatever the interval; the kernel keeps its ruleset.

## History

- Stage 10 — the module skeleton and an `strace` study (`Docs/task1_*`).
- Stage 11 (`0.3`) — two compile-time blocklists in the module (`Docs/task9_verification.md`).
- Stage 12 (`1.0.0`) — runtime rules from the application through `firewall-agent` and Generic
  Netlink (`Docs/stage12_verification.md`, `CHANGELOG.md`).
- Stage 12 cleanup (agent `1.0.1`, module `1.0.0`) — the carried low-severity items (`CHANGELOG.md`).
- Stage 1-12 close-out (agent and module `2.0.0`, protocol `2`) — rule `direction`, the `LOCAL_OUT`
  hook, the kernel requirement and the lock-out warning (`Docs/plans/closeout-ralph-plan.md`).
