# kernel-Noammazouz

A stateless IPv4 packet-filtering firewall: an out-of-tree Linux kernel module that enforces a
ruleset, and a small user-space agent that keeps that ruleset in step with the firewall
application. Built across stages 10–12 of the Cyber Security project; this is stage 12,
**Netfilter Integration**: agent version `1.0.1`, kernel module `1.0.0`, protocol `1`.

The rules live in the firewall application (`../firewall-Noammazouz`): users create, activate and
delete them through its Node.js API, a Python service is the single writer into PostgreSQL, and
Node.js serves them back on `GET /api/firewall/rules`. On the firewall host, `firewall-agent`
polls that endpoint, validates and converts the active rules, and pushes the **complete** ruleset
into `firewall_module.ko` with one Generic Netlink command, `REPLACE_RULES`. The module only stores
that snapshot and applies it in a Netfilter hook on `PRE_ROUTING`; it never sees HTTP, JSON, a file
or a database. A failure anywhere on the way keeps the last ruleset the kernel accepted.

```mermaid
flowchart LR
    user([user / client]) -->|POST, PATCH, DELETE| node
    node -->|command| mq[[RabbitMQ]]
    mq --> py[Python rule service<br/>single writer]
    py -->|INSERT / UPDATE / DELETE| pg[(PostgreSQL<br/>authoritative state)]
    pg -->|SELECT| node[Node.js API<br/>GET /api/firewall/rules]
    node -->|HTTP JSON, X-User-Id<br/>every POLL_INTERVAL_SECONDS| agent[firewall-agent<br/>user space, systemd]
    agent -->|Generic Netlink<br/>REPLACE_RULES, CAP_NET_ADMIN| mod[firewall_module.ko<br/>RCU ruleset]
    mod -->|hook on PRE_ROUTING| nf{Netfilter verdict<br/>NF_DROP / NF_ACCEPT}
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
every load with an empty ruleset (`kernel/firewall_module.c:629-632`) and a reboot erases it; the
service brings it back by re-reading the API at boot, not from any local file
(`deploy/firewall-agent.service:3-7`, `ExecStart` at `:26`). If the two ever disagree, the next
poll makes the kernel match the database, never the other way round.

**Why the agent talks to Node.js rather than directly to the database.** Node.js owns the read
contract (the grouped `ips/domains/ports × blacklist/whitelist` shape) and the per-user boundary
(`X-User-Id`). Going through it keeps database credentials off the firewall host, keeps Python as
the single writer and Node.js as the single reader API, and means a schema change in PostgreSQL
does not break the kernel side. The agent therefore only knows a URL and a user id: it builds one
GET with that header (`firewall-agent/src/http.c:18`, `:162`) and nothing else.

**Why Generic Netlink is only the user-space-to-kernel boundary.** The kernel cannot do
HTTP/TLS/JSON, and the packet path cannot block on a network call. So everything that talks to the
outside world stays in user space, and the only thing that crosses into the kernel is a small,
typed message: a rule count and a nested list of `{id, type, IPv4 | port}` entries defined in one
shared header (`kernel/firewall_protocol.h:39-69`). The kernel checks it against a strict
attribute policy (`kernel/firewall_module.c:286-297`), cross-checks the count, and only a
`CAP_NET_ADMIN` process may send it (`GENL_ADMIN_PERM`, `kernel/firewall_module.c:470`).

## Layout

```
kernel/
├── firewall_module.c      module: ruleset, RCU swap, Generic Netlink family, Netfilter hook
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
├── task9_verification.md          stage 11: filtering evidence
└── task1_*                        stage 10: strace trace and write-up
CHANGELOG.md
```

Build artifacts (`*.ko`, `*.o`, `build/`, …) are excluded via `.gitignore`.

## Requirements

Ubuntu (tested on 26.04 LTS, kernel `7.0.0-30-generic`) with headers for the running kernel and the
agent's libraries:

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

**The API rate limit is shared.** The application's limiter allows 100 requests per 15 minutes
**per client address**. At the default 10 s the agent alone makes 90 of them, so anything else
from the same address — the system test, a manual `wget` from the VM — can push the agent's polls
to `429`. The kernel keeps its rules, but changes stall until the window passes. Use `30` s or
more when other clients share the address; before running the system test, wait out the window or
restart the backend (as in `Docs/stage12_verification.md` §7).

## Run and observe

```bash
systemctl status firewall-agent
journalctl -u firewall-agent -f        # "sync ok: sent=N skipped_inactive=…", "sync failed: stage=… reason=…",
                                       # "sync recovered after N failed poll(s)"
sudo dmesg | grep firewall_module      # "loaded", "ruleset installed: generation G, I ip, P port",
                                       # ratelimited "dropped A -> B (ip rule)" / "… dport N (port rule)"
firewall-agent --version               # firewall-agent 1.0.1 (protocol 1)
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
(`5555`) through the API, observes both enforced against controls (`8.8.4.4`, port `5556`),
deactivates the ip rule and observes only it lifted, then deletes both. It refuses to run if those
values already exist and deletes only the ids it created, even after a failure. Configure it with
`SYSTEM_TEST_API_BASE`, `SYSTEM_TEST_USER_ID` and `SYSTEM_TEST_WAIT_S`. The full end-to-end record
is `Docs/stage12_verification.md`.

## Uninstall

```bash
sudo sh deploy/uninstall.sh
```

Stops and disables the service, unloads the module, removes the installed files (the README
under `/usr/local/share/doc/firewall-agent` included) and the `modules-load.d` entry.
`/etc/firewall-agent.conf` is kept.

## Rule semantics

| Rule in the API | Enforced as |
|---|---|
| `ip` + `blacklist`, active | drop IPv4 packets whose **source or destination** is that address |
| `port` + `blacklist`, active | drop TCP and UDP packets whose **destination port** is that port (`1–65535`); non-first fragments are not port-matched |
| `domain` (any mode) | skipped and counted — not supported |
| `whitelist` (any type) | skipped and counted — not supported |
| inactive (`active: false`) | skipped and counted |

A poll is all or nothing. A supported rule with invalid data, malformed JSON, a non-2xx status, a
missing group, a transport error, or more than 1024 supported rules rejects the **whole** poll:
nothing is sent, the kernel keeps its last ruleset, and the agent retries at the next interval.
There is no "clear" command.

A **valid empty** response — no active supported rules — is a real state: it is sent as an empty
ruleset and clears the kernel rules on purpose. A failed request never does.

## Known limitations

These are properties of the design, recorded rather than hidden:

- **Fail-open on an unreadable IP header.** A packet whose IPv4 header cannot be read safely is
  accepted: fail-open, unchanged from stage 11 (`kernel/firewall_module.c:213-220`).
- **Fail-open at boot.** The module loads with an empty ruleset (accept all, fail-open); filtering starts at
  the agent's first successful poll, normally seconds after the network is up. If the API is
  unreachable at boot, nothing is filtered until it is. The last ruleset is not persisted to disk.
- **Inbound only.** The hook is on `PRE_ROUTING`: it sees packets arriving on an interface
  (including loopback). Traffic the host originates leaves through `OUTPUT`/`POST_ROUTING`; it is
  only affected when the reply comes back. Source matching is advisory — a source can be spoofed.
- **`expiresAt` is ignored.** The application always writes `NULL` and enforces nothing.
- **Domain and whitelist rules are not supported** (skipped and counted, never reinterpreted).
- **`X-User-Id` is unauthenticated** — inherited from the application: whoever can reach the API
  can read any user's rules by id.
- **Plain HTTP** on the host-only network in this deployment; `https` URLs are accepted and
  verified by libcurl. Proxy variables (`http_proxy`, `ALL_PROXY`, …) are ignored
  (`CURLOPT_NOPROXY` `"*"`): the agent always connects to `FIREWALL_API_URL` directly.
- **One user's rules per firewall host** (`FIREWALL_USER_ID`). An unknown user id returns a valid
  empty ruleset, which clears the kernel rules.
- **The API rate limit is shared** (100 requests / 15 min per client address; the agent uses 90 at
  10 s), so other clients on the same address can make polls fail with `status=429`; the kernel keeps its rules.
- **Stop latency.** A stop waits for the one poll in flight at most (HTTP timeout 10 s plus the
  Netlink ACK), whatever the interval; the kernel keeps its ruleset.

## History

- Stage 10 — the module skeleton and an `strace` study (`Docs/task1_*`).
- Stage 11 (`0.3`) — two compile-time blocklists in the module (`Docs/task9_verification.md`).
- Stage 12 (`1.0.0`) — runtime rules from the application through `firewall-agent` and Generic
  Netlink (`Docs/stage12_verification.md`, `CHANGELOG.md`).
- Stage 12 cleanup (agent `1.0.1`, module `1.0.0`) — the carried low-severity items (`CHANGELOG.md`).
