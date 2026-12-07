# Spec 08 — Tasks 8 + 9: end-to-end verification, architecture, close-out

Promise: `<promise>SPEC08-CLOSEOUT-COMPLETE</promise>` · max iterations 12
Rulings: all; 11 (docs), 13 (version 1.0.0).
Start of spec (`<start>`): `git log -1 --format=%h --grep="review spec 07 - pass"`.

## Brief

> **Task 8** — Verify the integration as one end-to-end behavior: 1. Create or activate a supported
> blacklist rule through the existing application flow and verify that it is present in PostgreSQL.
> 2. Start the kernel module and firewall agent. Confirm that the agent fetches the Node.js endpoint and
> that the kernel receives the ruleset. 3. Generate matching traffic and confirm that Netfilter drops
> it; generate non-matching traffic and confirm that it still passes. 4. Change or deactivate the rule
> through the application. Wait for at most one polling interval and verify that filtering changes
> without rebuilding/reloading the module. 5. Stop Node.js. Confirm that the agent reports
> synchronization failures but the last valid kernel rules remain active. 6. Start Node.js again.
> Confirm that the agent recovers automatically and synchronizes the latest rules. 7. Reboot the VM.
> Verify that the module is loaded automatically, the agent service starts automatically, and the
> current rules are restored without manual intervention. 8. Return a valid empty active ruleset and
> confirm that the kernel rules are intentionally cleared.
>
> **Task 9** — Add one system test that changes a rule through the application and observes the
> corresponding packet-filtering behavior after synchronization. Be able to explain why PostgreSQL is
> the authoritative state, why the agent talks to Node.js rather than directly to the database, and
> why Generic Netlink is only the user-space-to-kernel boundary.

## Goal

One automated system test drives the real chain (Node → RabbitMQ → Python → PostgreSQL → Node read →
agent → Netlink → hook) and observes packets; the brief's eight Task 8 steps are run once, in order,
and recorded; the README explains the system and its decisions; version `1.0.0`.

## In scope

### 1. `tests/system_test.py` (repo root `tests/`) — Python 3 standard library only

The VM has `python3` but no `curl`/`git` (spec 01 review). No pip packages. Runs **in the VM** against
the installed service (spec 07). `#!/usr/bin/env python3`, type hints, `argparse`.

Configuration (env, with these defaults): `SYSTEM_TEST_API_BASE=http://192.168.56.1:3000/api/firewall`,
`SYSTEM_TEST_USER_ID=1`, `SYSTEM_TEST_WAIT_S=20` (≥ poll interval + Python's apply time).

Values (reserved for this test; asserted **absent** first, abort if present — never touch a rule the
test did not create): IP `1.1.1.1` (blocked) vs control `8.8.4.4`; port `5555` vs control `5556`
(loopback, a Python listening socket per port in a thread — no `nc`).

Steps, each printing `PASS <step>` / `FAIL <step>: <reason>`:

| # | Step | Observation |
|---|---|---|
| P0 | preflight | `/sys/module/firewall_module` exists; `systemctl is-active firewall-agent` == active; `GET /rules` 200; test values absent; `1.1.1.1`, `8.8.4.4` reachable (`ping -c1 -W2`); `5555`, `5556` connect OK |
| P1 | `POST /ips {"values":["1.1.1.1"],"mode":"blacklist"}` → 202 | poll `GET /rules` (≤ `WAIT_S`) until the rule is present & active; record its `id` |
| P2 | wait for enforcement | poll ping `1.1.1.1` every 1 s until it fails (≤ `WAIT_S`); then `ping -c3 1.1.1.1` 100% loss **and** `ping -c3 8.8.4.4` 0% |
| P3 | `POST /ports {"values":[5555],"mode":"blacklist"}` → 202, id recorded | connect `127.0.0.1:5555` times out (2 s), `5556` connects |
| P4 | `PATCH /rules/status {"ids":[ip_id],"active":false}` → 202 | within `WAIT_S`, `1.1.1.1` reachable again; port `5555` still blocked (only the changed rule changed) |
| P5 | cleanup: `DELETE /rules {"ids":[ip_id, port_id]}` → 202 | within `WAIT_S`, both rules absent from `GET`; `5555` connects |
| — | `finally:` | cleanup runs even after a failure (only ids this run created); listeners closed |

Exit `0` iff every step passed. HTTP via `urllib.request` with a 5 s timeout, `X-User-Id` and JSON
headers; responses parsed with `json`; no shell=True; `subprocess.run([...], timeout=…)` for `ping`
and `systemctl`. Never prints a response body on success; on failure prints status + the first
200 bytes, `repr()`-escaped.

### 2. `Docs/stage12_verification.md` — the record skeleton

Same style as `Docs/task9_verification.md`. One section per brief Task 8 step (1–8) plus the system
test, each with: what it proves, the exact commands (VM or Windows, labelled), the expected result,
and an empty fenced block headed `Output (captured at review):`. The reviewer fills the outputs in
during the VM phase (REVIEW.md §6, spec 08 exception). Include a "Control" paragraph like stage 11's
(why `8.8.4.4` and `5556` exist).

### 3. `README.md` — rewritten for stage 12

Keep the existing tone and the VM safety warning. Sections:
1. What it is (two paragraphs) and the **architecture diagram** (Mermaid `flowchart`, same boxes as
   the brief: PostgreSQL → Node.js API → firewall-agent → `firewall_module.ko` → Netfilter verdict;
   Python as the single writer into PostgreSQL).
2. **Responsibility table** — component | owns | never does (the brief's split, verbatim meaning).
3. **Why** — three short answers, each citing file:line in this repo:
   - why PostgreSQL is the authoritative state (one durable source; the kernel copy is a cache that a
     reboot erases and the agent rebuilds — `deploy/firewall-agent.service`, `firewall_module.c` init);
   - why the agent talks to Node.js and not the database (Node owns the read contract and auth
     boundary; no DB credentials on the firewall host; Python stays the single writer and Node the
     single reader API — `firewall-agent/src/http.c`);
   - why Generic Netlink is only the user↔kernel boundary (the kernel cannot do HTTP/TLS/JSON or block
     in the packet path; Netlink carries typed, bounded, validated attributes; privileged by
     `GENL_ADMIN_PERM` — `kernel/firewall_protocol.h`, the policy table in `firewall_module.c`).
4. Layout (updated tree), requirements (apt line), build, install (`deploy/install.sh`), configuration
   (`/etc/firewall-agent.conf`: the three variables `FIREWALL_API_URL`, `FIREWALL_USER_ID`,
   `POLL_INTERVAL_SECONDS`; `FIREWALL_LOCK_FILE` is the fourth agent variable but the unit sets it to
   `/run/firewall-agent/agent.lock` — say so, do not tell the operator to put it in the file), run/observe (`journalctl`, `dmesg`), tests
   (`make test`, `tests/system_test.py`), uninstall.
5. **Rule semantics** (ruling 4) and what is skipped (domain, whitelist, inactive) — and that an empty
   valid response clears the kernel on purpose while a failed request never does.
6. **Known limitations** — fail-open on an unreadable IP header; fail-open at boot until the first
   successful poll (spec 07); inbound/`PRE_ROUTING` only; `expiresAt` ignored; domain/whitelist
   unsupported; `X-User-Id` is unauthenticated (inherited from the app); plain HTTP on the host-only
   network; one user's rules per firewall host (`FIREWALL_USER_ID`).

### 4. Versions and changelog

`MODULE_VERSION("1.0.0")`; `FIREWALL_AGENT_VERSION "1.0.0"`; `FIREWALL_GENL_VERSION` stays `1`.
New `CHANGELOG.md` (Keep a Changelog format): `1.0.0 — 2026-…` Added / Changed / Removed / Security,
and a one-line `0.3` entry for stage 11.

### 5. Plan closing section

Append (do not edit rulings) `## How the loop went` to `Docs/plans/stage12-ralph-plan.md`: one row per
spec — passes needed, findings by kind, what the next stage should do differently. Counts measured
from `ralph/fix_plan.md` and `git log`, not remembered.

## Out of scope (a finding if done)

Any code change in `kernel/*.c|h` or `firewall-agent/src` other than the two version strings; new
features; pip dependencies; editing `../firewall-Noammazouz`.

## Static acceptance criteria (Git Bash, repo root)

1. `ls tests/system_test.py Docs/stage12_verification.md CHANGELOG.md` → present.
2. Stdlib only: `grep -nE '^(import|from) ' tests/system_test.py` → only standard-library modules (paste; reviewer checks each).
3. No shell injection / no secrets: `grep -nE 'shell=True|os\.system|password|token' tests/system_test.py` → no output.
4. Absence-first and cleanup: `grep -nE 'finally:|absent|already present' tests/system_test.py` → the preflight check and the `finally` cleanup.
5. Only own ids deleted: paste the cleanup — the ids come from this run's P1/P3 only.
6. `python -c "import ast,sys; ast.parse(open('tests/system_test.py',encoding='utf-8').read())"; echo $?` → `0` (syntax only — not run).
7. README: `grep -nE 'flowchart|Why PostgreSQL|Node\.js rather|Generic Netlink is only|Known limitations|fail-open' README.md` → each section present; every file:line cited in "Why" resolves (paste `sed -n '<line>p' <file>` for each).
8. Versions: `grep -rn '1\.0\.0' kernel/firewall_module.c firewall-agent/src/agent_version.h CHANGELOG.md` → three files; `grep -rn '"0\.[345]"' kernel/ firewall-agent/src` → no output.
9. Stale-doc grep: `grep -rnE 'hardcoded|8\.8\.8\.8|192\.168\.56\.101|blocked_source|blocked_dest|0\.3' README.md AGENT.md` → only historical mentions (paste and classify each).
10. Verification skeleton: `grep -c 'Output (captured at review):' Docs/stage12_verification.md` → ≥ 9.
11. Code frozen: `git diff <start>..HEAD -- kernel/*.c kernel/*.h firewall-agent/src | grep -E '^[-+][^-+]'` → only the two version lines.
12. Scope: `git diff --stat <start>..HEAD` → the files of §1–§5, `ralph/fix_plan.md`, `Docs/AI convertion.txt`.
13. Gates G1–G8; G6 is the **full** security audit of the whole stage (all 12 REVIEW.md §4 rows over
    `git diff <stage-start>..HEAD` where `<stage-start>` = `2741825`), each with evidence.

## VM verification (reviewer walks the user through this; outputs go into `Docs/stage12_verification.md`)

Snapshot first. Service installed and active (spec 07). H4. Run in this order — it is the brief's order:

VM command conventions (spec 05/07 reviews): Ubuntu 26.04's `sudo` ignores `-E` and may refuse
`sudo VAR=value cmd`, so any manual agent run that needs config passes it with `sudo env`, e.g.
`sudo env FIREWALL_API_URL=… FIREWALL_USER_ID=… FIREWALL_LOCK_FILE=/tmp/fw-manual.lock /usr/local/sbin/firewall-agent --once`
(never `sudo -E`, never `sudo VAR=…`). `sudo reboot` is refused while a desktop (GNOME) session is
logged in ("Operation inhibited … user session inhibited"); reboot with `sudo systemctl reboot -i`.
The same commands go into `Docs/stage12_verification.md` (§2).

- **V1 — builds and unit tests** at the release versions: kernel `make W=1` + `checkpatch` on both
  files, agent `make && make test`; reinstall with `deploy/install.sh`; `modinfo firewall_module | grep version` → `1.0.0`; `firewall-agent --version` → `1.0.0 (protocol 1)`.
- **V2 — Task 8 step 1.** From Windows, create `8.8.8.8` blacklist (or activate it); show the row in
  PostgreSQL (reviewer gives the `docker compose exec … psql -c "select id,type,mode,value,active from rules where value='8.8.8.8'"` line).
- **V3 — steps 2–3.** `journalctl -u firewall-agent -n 5` → `sync ok` with the count; `dmesg | grep 'ruleset installed' | tail -1`;
  `ping -c3 8.8.8.8` → 100%; `ping -c3 8.8.4.4` → 0%.
- **V4 — step 4.** Deactivate from Windows; time until `ping 8.8.8.8` passes ≤ one interval (+ apply);
  `dmesg` → same module instance, higher generation.
- **V5 — steps 5–6.** Re-activate; stop the Node container → journal shows failures, `8.8.8.8` still
  dropped; start it → `recovered`, a rule change applies.
- **V6 — step 7.** Reboot with `sudo systemctl reboot -i` (spec 07 V8 again, at 1.0.0). After login,
  first `uptime -s` (proves a new boot — spec 07's first attempt was silently inhibited), then module,
  service, rules back unattended; time to first `sync ok` from `journalctl -b -o short-monotonic`.
- **V7 — step 8.** Deactivate every ip/port blacklist rule of the user → `sent=0`, `dmesg` `0 ip, 0 port`, `8.8.8.8` passes.
- **V8 — Task 9 system test.** `python3 tests/system_test.py; echo $?` → all `PASS`, `0`; afterwards
  `GET /rules` has no `1.1.1.1`/`5555` rule (cleanup worked).
- **V9 — system test can fail.** `sudo systemctl stop firewall-agent`; `python3 tests/system_test.py; echo $?`
  → `FAIL` at P2 (rule never enforced), cleanup still runs, exit `1`; `sudo systemctl start firewall-agent`.
- The reviewer writes every output into `Docs/stage12_verification.md`, commits it with the review
  (`docs: record stage 12 verification`), and walks the user through the "Why" answers once more —
  the brief's "be able to explain".
