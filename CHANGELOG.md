# Changelog

All notable changes to this project are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions
follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). The Generic Netlink protocol
has its own version, `FIREWALL_GENL_VERSION` (currently `2`).

## [2.0.0] — 2026-12-21

Stage 1-12 close-out. Module `2.0.0`, agent `2.0.0`, Generic Netlink protocol `2`.

### Added

- `direction` on IP rules (`src` / `dst` / `any`; no direction means `any`): `FIREWALL_RULE_ATTR_DIRECTION`
  and `enum firewall_rule_direction` in the protocol header, parsed and validated by the agent, enforced
  by the module. Port rules keep matching the destination port only and take no direction.
- A second Netfilter hook at `LOCAL_OUT`, so a `dst` rule also stops the host's own outgoing packets
  (the sender gets `EPERM`); the hook at `PRE_ROUTING` stays.
- The system test's direction steps (`dst`, then `src`, with `1.0.0.1`) and probe cases for a valid,
  an out-of-range and a misplaced direction.
- README: the kernel requirement (Ubuntu 26.04 / Linux 7.0 or newer, because of `cmp_int()`), the
  lock-out warning with its recovery command, and the direction rows of the rule table.

### Changed

- Generic Netlink protocol `2`: an agent and a module of different protocol versions refuse each
  other, so install both together (run `deploy/uninstall.sh` first, the module changed).
- The module keeps three sorted IP sets (`any`, `src`, `dst`) instead of one; `FIREWALL_MAX_RULES`
  caps their total.
- Log lines: `ruleset installed: generation G, I ip (A any, S src, D dst), P port` and
  `dropped A -> B (ip rule: src|dst|any)`.

### Fixed

- `make -C kernel` from the repo root now builds the module: `kernel/Makefile` passed the caller's
  `PWD` to kbuild as `M=` (the repo root) instead of make's own directory (`CURDIR`), and now calls
  the sub-make as `$(MAKE)`.
- `deploy/install.sh` and `deploy/uninstall.sh` regenerate the initramfs; before, a reboot loaded the
  module copied into the initramfs at its last build (found by the system test's `dst` step).

### Security

- The lock-out warning: an IP rule for the host or the API host, or a port rule for the API port,
  cuts the agent off from its own rules (recovery in the README).
- Stricter `direction` validation: an unknown value, a duplicated `direction` key, or a direction on
  a port rule rejects the whole poll; the kernel also range-checks the attribute.

## [1.0.1] — 2026-12-08

Stage 12 cleanup: the low-severity items carried by the stage 12 reviews. Agent `1.0.1`; the
kernel module (`1.0.0`) and the Generic Netlink protocol (`1`) are unchanged.

### Fixed

- Agent stop latency: `SIGTERM`/`SIGINT` are blocked and waited for with `sigtimedwait()` against a
  monotonic deadline, so a stop takes at most the one poll in flight instead of up to one poll
  interval. The stop line names the signal (`stopping (SIGTERM)` / `stopping (SIGINT)`).
- A JSON body containing a NUL byte, raw or as the escape `\u0000`, is rejected as `invalid-json`
  (cJSON would otherwise truncate the string at the NUL).
- `deploy/install.sh` reloads the module when the installed `.ko`'s `srcversion` differs from the
  loaded one (stopping and restarting the agent around it); an identical module is left loaded.
- `deploy/install.sh` installs the README at `/usr/local/share/doc/firewall-agent/README.md`, the
  path the unit's `Documentation=` names; `deploy/uninstall.sh` removes it.

### Security

- The lock file is opened with `O_NOFOLLOW`: a symlink at `FIREWALL_LOCK_FILE` fails with `ELOOP`.
- Embedded NUL rejection (above) closes a parsing gap between cJSON and the C string checks.
- libcurl ignores proxy environment variables (`CURLOPT_NOPROXY` `"*"`).
- `firewall-agent.service`: `SystemCallFilter=~@privileged @resources`, `ProtectProc=invisible`,
  `ProcSubset=pid`.

### Changed

- An allocation failure while parsing is logged with its own reason, `out-of-memory`
  (`FW_PARSE_ERR_NOMEM`), instead of `invalid-json`.
- README and `firewall-agent.conf.example`: the shared API rate limit is explained with its numbers
  (the agent uses 90 of 100 requests / 15 min at 10 s) and advice for shared addresses.

## [1.0.0] — 2026-12-07

Stage 12 — Netfilter Integration. Module `1.0.0`, agent `1.0.0`, protocol `1`.

### Added

- `kernel/firewall_protocol.h`: the Generic Netlink contract shared by the module and the agent —
  family `FIREWALL`, version `1`, one command `REPLACE_RULES` (rule count + nested rule entries:
  id, type, IPv4, port), `FIREWALL_MAX_RULES` 1024.
- Module: a runtime ruleset (sorted IPv4 and port arrays) published under RCU; build-then-swap
  replacement with full attribute validation; destination-port matching for TCP and UDP;
  one log line per accepted replace with a generation number.
- `firewall-agent` (C11, libcurl + cJSON + libnl-genl): configuration from the environment, fetch
  of `GET /api/firewall/rules` with `X-User-Id`, pure parse/validate/convert of the grouped
  response, `REPLACE_RULES` with ACK, `--once`, polling daemon with a lock file and clean `SIGTERM`
  stop, `--version`.
- Unit tests (`make test`, ASan/UBSan), the `fw-probe` Netlink probe, and `tests/system_test.py`
  (application rule change → packet-filtering behaviour).
- Startup: `make install` for the module (`/lib/modules/$(uname -r)/extra`, `depmod`),
  `modules-load.d` entry, hardened `firewall-agent.service`, `deploy/install.sh` /
  `deploy/uninstall.sh`.
- `Docs/stage12_verification.md` (brief Task 8 record), README architecture, responsibilities and
  "why" sections.

### Changed

- IP rules match **source or destination** from one list (stage 11 had separate source and
  destination lists).
- The module loads with an empty ruleset (accept all) until the agent's first successful sync.
- `MODULE_DESCRIPTION` updated; module version `0.3` → `1.0.0` (development builds were `0.4`, `0.5`).

### Removed

- The hardcoded stage 11 blocklists (`blocked_source_strs`, `blocked_dest_strs`) and their
  load-time parsing.

### Security

- `REPLACE_RULES` requires `CAP_NET_ADMIN` (`GENL_ADMIN_PERM`); strict attribute policy, entry
  type and count checked by hand, size bounded by `FIREWALL_MAX_RULES`.
- A failed poll (transport, status, JSON, invalid rule, too many rules, Netlink error) never clears
  or replaces the kernel rules; there is no clear command. A valid empty response clears them on
  purpose.
- The agent runs as a systemd `DynamicUser` with only `CAP_NET_ADMIN`, `NoNewPrivileges`,
  `ProtectSystem=strict`, a syscall filter and restricted address families.
- The agent logs rule ids, counts and reason codes only — never a string from the API; kernel
  packet-path logs are ratelimited.
- Known, documented: fail-open at boot until the first sync; fail-open on an unreadable IP header;
  `X-User-Id` is unauthenticated (inherited from the application); plain HTTP on the host-only
  network.

## [0.3] — stage 11

- Netfilter `PRE_ROUTING` hook dropping two compile-time IPv4 blocklists (source, destination).
