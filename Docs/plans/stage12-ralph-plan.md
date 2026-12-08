# Stage 12 — father plan, executed as a Ralph loop

**Netfilter Integration.** A long-running user-space `firewall-agent` (in the VM) polls the Node.js
read API, validates and converts the active rules, and pushes the **complete ruleset** into
`firewall_module.ko` with one Generic Netlink command, `REPLACE_RULES`. The kernel only stores the
snapshot and enforces it in the Netfilter hook; it never touches HTTP, JSON, files or PostgreSQL.

Brief: `Instraction/Firewall task 12 - NetFilter Integration.pdf` (Tasks 0–9).
Predecessor: stage 11 (`Docs/task9_verification.md`, module `0.3`, hardcoded blocklists).
App side: `../firewall-Noammazouz` (Node read API, Python single writer, PostgreSQL), closed at Project 9.

**Created 2026-12-03. Rulings 1–4 decided by the user 2026-12-03.** The micro plans (specs 01–08)
are written **one at a time, each approved by the user before the next is written**.

---

## How the loop runs (verified, not guessed)

Source: the installed `ralph-loop` plugin's own help (`/ralph-loop:help`), Geoffrey Huntley's
technique (https://ghuntley.com/ralph/). The same prompt is fed back on every iteration by a **Stop
hook**; state lives in files and git, not in the conversation; the loop ends when the model outputs
`<promise>PHRASE</promise>` matching `--completion-promise`, or at `--max-iterations`.
State file: `.claude/.ralph-loop.local.md`; `/ralph-loop:cancel-ralph` stops it.

The plugin runs inside the **current session**, so the model is whatever that session runs. Per spec:

```text
# 1. implement — fresh terminal, Sonnet: writes the code, runs nothing in the VM
claude --model sonnet
/ralph-loop:ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "<PHRASE>" --max-iterations <N>

# 2. review — fresh session / VS Code chat, Opus: static review, then walks YOU through the VM tests
Review spec NN per ralph/REVIEW.md.
```

`fix_plan.md` keeps the **Implemented / Reviewed** box pair: Sonnet ticks Implemented and may never
tick Reviewed; a spec cannot start until the previous one is Reviewed; Opus either passes (ticks
Reviewed) or sends back numbered findings (unticks Implemented) and the same spec re-runs.

---

## Context — where the code stands (verified 2026-12-03)

| Area | Today | Gap vs brief |
|---|---|---|
| Kernel module | `kernel/firewall_module.c` v0.3: `PRE_ROUTING` hook, `NF_IP_PRI_FIRST`, two hardcoded IP lists (src `8.8.8.8`, dst `192.168.56.101`) parsed at init, `pskb_may_pull`, ratelimited logs | No Netlink, no ports, no runtime updates, no RCU |
| "Previous stage" user-space loader | **Does not exist** — the brief assumes stage 11 already received rules from user space; this repo's stage 11 is hardcoded | Built from scratch here (Tasks 2–4) |
| Agent | none | Tasks 0, 4–7 |
| Node read API | `GET /api/firewall/rules` on host port **3000** (bound 0.0.0.0), requires `X-User-Id`, returns **grouped** `{ips:{blacklist[],whitelist[]}, domains:{…}, ports:{…}}`; each rule has `id,userId,type,mode,value,active,expiresAt`; port values are numbers | Shape differs from the brief's *example* — ruling 3 |
| `expires_at` | column exists; every create path writes `NULL`; nothing enforces it | ruling 6 |
| Environment | Ubuntu VM in VirtualBox, kernel `7.0.0-30-generic`, source on a VirtualBox shared folder (edits on Windows are seen in the VM); host-only net `192.168.56.0/24` (VM `.101`, host `.1`). Windows has no `make`/Linux headers. | ruling 2 |
| Rules/gates | This repo had no `AGENT.md` / Ralph layout | ruling 11 |
| Branch | `feature/Netfilter` | — |

---

## Rulings (the loop executes these, it does not revisit them)

1. **Tutor mode is off for this stage** (user, 2026-12-03). Sonnet writes the code directly; Opus
   reviews.

2. **The loop only writes code; every build, load and test is done by hand by the user, directed by
   the reviewer** (user, 2026-12-03). Consequences:
   - The implementer never builds, never runs tests, never touches the VM. It may run `git`, read
     files, `grep`, and fetch documentation. Its verification is **static**: grep-checkable criteria,
     an API-citation table (every kernel/libnl/libcurl/cJSON call checked against real source for
     the VM's kernel `v7.0` / the library headers — never from memory), and a self-review of every
     error path.
   - The implementer still **writes the tests** (unit tests, probe programs, shell scripts) that the
     spec names — it just does not run them.
   - The reviewer (Opus) does a **static review first**; static findings are sent back *before* you
     spend time in the VM. When static review is clean, the reviewer gives you the spec's VM checklist
     **one block of commands at a time**, you run it and paste the output, the reviewer judges it and
     records it verbatim. A compile error, warning, failed test or wrong behaviour is a finding →
     sent back.
   - Mutation checks (break a guard → test goes red → revert) are done by you on the reviewer's
     instructions, at least one per spec that adds a guard.

3. **Reuse the existing Node endpoint unchanged** (user, 2026-12-03). The agent calls
   `GET /api/firewall/rules` with `X-User-Id` from its config and flattens the grouped response
   itself. **No changes to `firewall-Noammazouz`** — the loop reads it, never edits it.

4. **Domain and whitelist rules are skipped for now** (user, 2026-12-03).
   - `ip` + `blacklist` → drop if **source or destination** address matches (replaces stage 11's two
     lists; the DB has no direction column).
   - `port` + `blacklist` → drop **TCP and UDP** packets whose **destination port** matches (ports
     `1–65535`; transport header read with `skb_header_pointer`, respecting `ihl`; non-first fragments
     are not port-matched).
   - `domain` (any mode) and `whitelist` (any type) → **unsupported**: the agent skips them, logs a
     count, never sends them to the kernel, never reinterprets them.

5. **Invalid vs unsupported.** An *unsupported* rule (ruling 4) or an *inactive* rule is skipped and
   counted. A *supported* rule with *invalid* data (bad IPv4, port 0/65536/`true`/string, missing
   field, wrong type, `active` not boolean), malformed JSON, a non-2xx status, a missing group, or
   more than `FIREWALL_MAX_RULES` supported rules → the **whole poll is rejected** and the last kernel
   snapshot stays (brief Task 6). Never a partial ruleset.

6. **`expiresAt` is ignored** (always `NULL` today; nothing in the app enforces it). Recorded in the
   README as a limitation, not interpreted by the agent.

7. **Generic Netlink contract (`kernel/firewall_protocol.h`, shared by both sides):** family
   `"FIREWALL"`, `FIREWALL_GENL_VERSION 1`; commands `FIREWALL_CMD_UNSPEC`,
   `FIREWALL_CMD_REPLACE_RULES` only (no CLEAR, no ADD/DELETE). Top-level attributes:
   `FIREWALL_ATTR_RULE_COUNT` (u32, mandatory — an empty ruleset is explicit, not a missing attribute)
   and `FIREWALL_ATTR_RULES` (nested list of `FIREWALL_RULES_ATTR_RULE` entries). Each rule entry
   (nested): `FIREWALL_RULE_ATTR_ID` (u32, logging only), `_TYPE` (u8: ip / port), `_IPV4` (be32,
   network order), `_PORT` (u16, host order, `1–65535`). `FIREWALL_MAX_RULES 1024`. The kernel
   rejects a mismatched `genlhdr->version` and an entry count ≠ `RULE_COUNT`. The header includes only
   `<linux/types.h>` so it compiles unchanged in kernel and user space. `GENL_ADMIN_PERM` on the op
   (needs `CAP_NET_ADMIN`).

8. **Kernel replacement is build-then-swap under RCU.** The handler validates every attribute, builds
   a new `struct firewall_ruleset` (`kvzalloc`, sorted arrays for IPs and ports), and only then
   swaps the RCU pointer under a mutex, then frees the old one after a grace period. Any failure →
   `-EINVAL`/`-ENOMEM`/`-E2BIG` to user space, old snapshot untouched. The hook reads under
   `rcu_read_lock()` only — no allocation, no sleeping locks, no I/O. The module loads with an **empty**
   ruleset (accept all) until the first sync; unload unregisters the hook, then the family, then waits
   for RCU and frees. Each accepted replace logs one line: rule count + generation number.

9. **Agent shape** (`firewall-agent/`, C11, libcurl + cJSON + libnl-3/libnl-genl-3 from apt — no
   hand-written HTTP/JSON/Netlink protocol code):
   `config.c` (env: `FIREWALL_API_URL`, `FIREWALL_USER_ID`, `POLL_INTERVAL_SECONDS` default 10 —
   nothing deployment-specific hardcoded), `http.c` (fetch, status check, timeouts, response size
   cap), `rules.c` (**pure** parse/validate/convert — the unit-tested core), `netlink.c` (resolve
   family, send `REPLACE_RULES`, wait for ACK/error), `sync.c` (one sync, fetch/send injectable for
   tests), `main.c` (immediate sync → sleep → repeat; `SIGTERM` clean exit; `flock` on a lock file so a
   second copy refuses to start). Every failure logged with a reason code; **no CLEAR fallback, ever**.
   The optional "skip if unchanged hash" optimisation is **not done** (it would hide a module reload
   from the agent).

10. **Startup (Task 7):** `make install` in `kernel/` copies to `/lib/modules/$(uname -r)/extra`,
    `depmod -a`; `/etc/modules-load.d/firewall.conf`; `firewall-agent.service` with
    `After=network-online.target systemd-modules-load.service`, `Wants=network-online.target`,
    `Restart=on-failure`, `EnvironmentFile=/etc/firewall-agent.conf`, hardening
    (`DynamicUser`, `AmbientCapabilities=CAP_NET_ADMIN`, `NoNewPrivileges`, `ProtectSystem=strict`, …).

11. **Rules and gates for this repo** live in `AGENT.md` and `ralph/PROMPT.md`. Code standards the
    reviewer checks by hand in the VM: kernel `make W=1` → 0 warnings in our files; `checkpatch.pl
    --no-tree -f` → 0 errors; agent `-std=c11 -Wall -Wextra -Werror -Wformat=2 -Wconversion`;
    `make test` under `-fsanitize=address,undefined` → green. Security Audit is its own section in both
    the implementer's and the reviewer's log entries, every pass. AI log entry in
    `Docs/AI convertion.txt`; ambiguity → "Questions"; Conventional Commits on `feature/Netfilter`;
    never push, never commit on `main`.

12. **VM test discipline (for the reviewer's checklists).** VM snapshot before each spec that loads
    a module. Tests use `8.8.8.8` (blocked) vs `8.8.4.4` (control), as in stage 11, and a loopback TCP
    port (`nc`) for port rules — loopback traffic re-enters through `PRE_ROUTING`, so port rules are
    testable inside the VM. Never block `22` or the host-only addresses in a test.

13. **Repo layout.** `firewall-agent/` sits next to `kernel/` at the repo root (the brief's `firewall/`
    parent folder is the repo itself). `ralph/` (PROMPT, REVIEW, fix_plan, specs/) and `Docs/plans/`
    as in the firewall repo. Version `0.3` → `1.0.0` at the close-out.

---

## The specs (micro plans — each written and approved separately)

| # | Spec | Brief task | Your VM work at review | Max iter |
|---|---|---|---|---|
| 01 | `01-task0-2-scaffold-protocol.md` | Task 0 + Task 2 | install libs, build both, unchanged stage-11 behaviour | 10 |
| 02 | `02-task1-9-parse-convert.md` | Task 1 + Task 9 (unit) | `make test`; one real `curl` of the API | 12 |
| 03 | `03-task3-kernel-ruleset-rcu.md` | Task 3 (data + hook) | build, load (accepts all), clean unload | 12 |
| 04 | `04-task3-genl-replace.md` | Task 3 (Netlink) | probe: valid / empty / malformed sets vs traffic | 15 |
| 05 | `05-task4-one-shot-sync.md` | Task 4 | `--once` against the app, change a rule, rerun | 12 |
| 06 | `06-task5-6-polling-failures.md` | Tasks 5 + 6 + Task 9 (failure tests) | `make test`; stop/start Node while polling | 15 |
| 07 | `07-task7-startup.md` | Task 7 | install, systemd, kill -9, reboot | 10 |
| 08 | `08-task8-9-e2e-closeout.md` | Task 8 + Task 9 (system test, architecture) | brief Task 8 steps 1–8 | 12 |

**01 — Scaffold + protocol.** `firewall-agent/` tree and Makefile (deps via `pkg-config`), `make test`
with a tiny assert harness, `kernel/firewall_protocol.h` (ruling 7) included from both sides; module
behaviour unchanged.

**02 — Parse and convert (pure).** A fixture built from the Node source's exact response shape;
`rules.c` flattens the grouped shape, applies rulings 4–6, produces `struct fw_rule[]`. Unit tests:
valid, empty (= valid, zero rules), unsupported skipped and counted, each invalid shape rejected,
hostile inputs (huge, nested, unicode digits, `true` as a port, duplicate keys, > max rules).

**03 — Kernel ruleset + RCU.** Hardcoded arrays removed; `struct firewall_ruleset`; IP (src or dst)
and TCP/UDP dst-port matching with safe header access; empty at load; clean unload.

**04 — Generic Netlink `REPLACE_RULES`.** Family register/unregister order; policy + full validation;
build-then-swap; errors to user space; `netlink.c` in the agent plus a probe program that sends a
valid set, an empty set, and malformed sets (wrong version, bad type, too many, count mismatch,
unprivileged sender) — at review, **each failure must leave the previous rules enforced**, proven by
traffic.

**05 — One-shot sync.** `http.c` + `sync.c` + `firewall-agent --once`: fetch → status → parse →
convert → send → wait ACK. The brief's gate: change a rule through the app, rerun `--once`, filtering
changes with no rebuild or reload.

**06 — Polling + failure handling.** Config from env, immediate sync then every interval, lock file,
`SIGTERM`. Fake-driven unit tests: HTTP down / 500 / malformed JSON / invalid rule / Netlink error →
no replacement + retry next poll; valid empty → sent as empty.

**07 — Startup.** `make install`, `modprobe`, `modules-load.d`, systemd unit (ruling 10).

**08 — E2E + close-out.** `tests/system_test.sh` + brief Task 8 steps 1–8 run by you with the
reviewer; `Docs/stage12_verification.md`; README rewritten (architecture diagram, responsibility
table, *why PostgreSQL is authoritative, why the agent talks to Node not the DB, why Generic Netlink
is only the user↔kernel boundary*); full security audit; version `1.0.0`; closing section of this plan.

---

## Human prerequisites

| # | Step | When |
|---|---|---|
| H1 | Approve each spec as it is written | before each spec |
| H2 | VM: `sudo apt install build-essential linux-headers-$(uname -r) pkg-config libcurl4-openssl-dev libcjson-dev libnl-3-dev libnl-genl-3-dev netcat-openbsd` | review of spec 01 |
| H3 | VM snapshot before each spec review that loads the module | reviews 03–08 |
| H4 | Firewall app stack up; Windows Firewall allows the VM → `192.168.56.1:3000` | reviews 02, 05–08 |
| H5 | All VM checklists, the reboot test and the end-to-end trace | every review |

---

## Security surface this stage opens

| Risk | Control |
|---|---|
| Unprivileged process rewriting firewall rules | `GENL_ADMIN_PERM`; tested as unprivileged in 04 |
| Malformed/oversized Netlink message → kernel memory corruption | strict `nla_policy`, explicit bounds, count cross-check, `FIREWALL_MAX_RULES`; hostile messages in 04 |
| Race between replace and packet path | RCU (ruling 8), reviewed line by line |
| API outage or bad data disabling the firewall | ruling 5 + no CLEAR fallback; tested in 06 and live |
| Partial ruleset applied | whole-snapshot only; kernel validates everything before swap |
| Log flooding / log injection from API strings | ratelimited kernel logs; agent logs ids/codes/counts only |
| Unauthenticated `X-User-Id` (carried High from the app) | unchanged; agent only reads; noted |
| Agent running as root | `DynamicUser` + `CAP_NET_ADMIN` only |
| Fail-open on unreadable header (carried from stage 11) | unchanged, documented |
| Fail-open at boot until the first successful poll | documented (spec 07 unit comment, spec 08 README); persisting the last ruleset is out of scope |
| Wrong `FIREWALL_USER_ID` returns a valid empty ruleset and clears the kernel | by design (brief: empty is real); the user id is validated in config but cannot be checked against the app — spec 05 V6(c) records the behaviour |
| Code never compiled by its author (ruling 2) | API-citation table per spec; static review before any VM time |

---

## After approval — next steps

1. ✅ Rulings 1–4 recorded (2026-12-03).
2. ✅ `AGENT.md`, `ralph/PROMPT.md`, `ralph/REVIEW.md`, `ralph/fix_plan.md`, spec 01 written and
   approved; spec 01 implemented and **reviewed: pass** (2026-12-03).
3. ✅ Specs 02–08 written together at the user's request (2026-12-03) instead of one at a time. The
   approval gate moves: the user approves the whole set now, and any spec may still be amended
   before its loop starts (a spec defect found in review goes under Questions, REVIEW.md §3).

---

## Follow-up: spec 09 cleanup (added 2026-12-08)

The 🟢 Lows that spec 08 could only record (its scope allowed version strings alone) are fixed in
`ralph/specs/09-stage12-cleanup.md`, run with the same loop and review. Agent `1.0.0` → `1.0.1`;
module `1.0.0` and protocol `1` unchanged. Rulings 1–13 apply unchanged.

## Follow-up: spec 10 kernel Makefile (added 2026-12-08)

Spec 09's review found `kernel/Makefile` passing `M=$(PWD)` to kbuild, so `make -C kernel` from the
repo root (the command `deploy/install.sh` and the Makefile's own hint give) builds the wrong
directory. `ralph/specs/10-kernel-makefile-curdir.md` switches to `M=$(CURDIR)` and `$(MAKE)`.
No compiled code changes; no version changes. Rulings 1–13 apply unchanged.

---

## How the loop went

Appended at spec 08's implementation (2026-12-07). Counts come from `ralph/fix_plan.md` and
`git log --format=%s --grep="review spec NN"`, not from memory. A "pass" is one implementer run
that ended in a review; "findings" are the numbered review findings that sent a pass back;
"carried" are the 🟢 Low items a passing review recorded for later.

| Spec | Passes | Findings that sent it back (kind) | Carried Lows | What the next stage should do differently |
|---|---|---|---|---|
| 01 scaffold + protocol | 2 | 2: 🟠 build (Makefile prerequisites missed the protocol header, so a header mutation could never go red); 🟢 process (G6 rows without evidence) | 2 | State Makefile prerequisites in the spec's criteria; give the G6 table its rows up front |
| 02 parse + convert | 1 | 0 | 4 | — (fixture built from the real Node source paid off) |
| 03 kernel ruleset + RCU | 1 | 0 | 4 | Grep criteria should be limited to sources (`--include='*.[ch]'`) |
| 04 Generic Netlink REPLACE_RULES | 3 | 2: 🟠 compile (an unterminated string literal); 🟠 compile (`-Wsign-conversion` from the signed uapi `NLA_HDRLEN`) | 1 | Both were compile errors the implementer could not see (ruling 2). Add a static "compiler-eye" pass to the implementer's gates: an odd-quote scan and a signedness table for every uapi macro used |
| 05 one-shot sync | 1 | 0 | 3 | Spec signatures must carry every output the spec's own log lines need (the 4th `fw_http_get` parameter) |
| 06 polling + failures | 1 | 0 | 3 | Decide signal-wait semantics in the spec (`ppoll`/`sigtimedwait`) rather than leave a stop-latency Low |
| 07 startup | 1 | 0 | 4 | VM steps must match the VM (`sudo env`, `systemctl reboot -i`); verify the reboot actually happened (`uptime -s`) |
| 08 e2e + close-out | 1 | 0 | 2 | Cross-check a spec's VM steps against its own preconditions (V9 stopped the agent while P0 required it active — resolved with SIGSTOP/SIGCONT); budget the app's rate limit (agent + system test share 100 req / 15 min) in the VM steps |

Totals for specs 01–07: 10 implementer passes for 7 specs; 4 findings sent a pass back (3 🟠, 1
🟢), all fixed in the next pass; 3 of the 4 were found statically before any VM time (spec 04's
second finding stopped the VM phase at V1). Every other issue was a 🟢 Low carried forward with a
written reason, and the stage-wide ones are closed in spec 08's audit and README.

What worked: rulings fixed before any code; the static-first review kept the user's VM time for
code that could pass; mutations per spec proved the tests could fail. What to change: the
implementer cannot compile, so the cost of a compile error is a whole review round trip — the
cheapest improvement is a stricter static compile checklist in `ralph/PROMPT.md` for the next stage.
