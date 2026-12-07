# Changelog

All notable changes to this project are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions
follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). The Generic Netlink protocol
has its own version, `FIREWALL_GENL_VERSION` (currently `1`).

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
