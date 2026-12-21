# Spec 16 — README (kernel requirement, lock-out warning, rule semantics), versions, CHANGELOG

Promise: `<promise>SPEC16-README-COMPLETE</promise>` · max iterations 8
**Depends on spec 15, Reviewed.** Uses the user's answers to Q2 (versions: `2.0.0` / `2.0.0`) and Q5
(lock-out wording: the broad one), both given 2026-12-08 in `ralph/fix_plan.md`.
Rulings: 2, 3, 4, 7, 15, 20 (`Docs/plans/closeout-ralph-plan.md`).
Start of spec (`<start>`): `git log -1 --format=%h --grep="docs(ralph): review spec 15 - pass"`.

## Why

Plan item 3: the module uses `cmp_int()` (`kernel/firewall_module.c` comparators), which older kernels
do not have — a build against Ubuntu 24.04's 6.8 headers fails with
`implicit declaration of function 'cmp_int'`. The target is 7.0, where it builds, so this is
documentation: "tested on" becomes a requirement with its reason. Plan item 1 asks for a lock-out
warning in the README; plan item 4 asks for the "Rule semantics" table to describe directions.
Specs 11–14 also made parts of the README false (the hook is no longer `PRE_ROUTING` only; the log
lines and the protocol changed; cited line numbers moved). Both binaries change their wire protocol,
so both version strings change here, once, before spec 17 installs them.

## What to do

### A. `README.md`

**A1 — Requirements** (`:96-99`): replace "Ubuntu (tested on 26.04 LTS, kernel `7.0.0-30-generic`)"
with a requirement: **Ubuntu 26.04 LTS / Linux 7.0 or newer**, because the module uses `cmp_int()`,
which older kernels lack (a build against 6.8 headers stops with `implicit declaration of function
'cmp_int'`); tested on `7.0.0-30-generic`.

**A2 — Lock-out warning**, a new `## Lock-out warning` section right after "Rule semantics" (Q5 (A) —
broader than the plan's literal sentence, because every case below cuts the agent off):
- **Never create an IP rule, in any direction, for the firewall host's own address (`192.168.56.101`
  here) or for the API host (`192.168.56.1`), and never a port rule for the API's port (`3000`).** With
  hooks at `PRE_ROUTING` and `LOCAL_OUT`, each one drops either the agent's request or the API's reply.
- What happens: the agent can no longer fetch, so it keeps enforcing its last ruleset — including the
  bad rule — and deleting the rule in the web app changes nothing on the host.
- Recovery, on the firewall host's console:
  `sudo systemctl stop firewall-agent && sudo rmmod firewall_module`; delete the rule in the app; then
  `sudo modprobe firewall_module && sudo systemctl start firewall-agent`.
- Not done in this stage: the agent does not refuse such a rule (plan: optional hardening, Q3 (A)).

**A3 — Rule semantics table** (`:220-228`):

| Rule in the API | Enforced as |
|---|---|
| `ip` + `blacklist` + `direction: src`, active | drop IPv4 packets whose **source** is that address |
| `ip` + `blacklist` + `direction: dst`, active | drop IPv4 packets whose **destination** is that address — including the host's own outgoing packets (the sender gets `EPERM`) |
| `ip` + `blacklist` + `direction: any` (or no `direction`), active | drop packets whose source **or** destination is that address |
| `port` + `blacklist`, active | drop TCP and UDP packets whose **destination port** is that port, incoming or outgoing (`1–65535`); non-first fragments are not port-matched; ports have no direction |
| `domain` (any mode) | skipped and counted — not supported |
| `whitelist` (any type) | skipped and counted — not supported (a later stretch goal; needs connection tracking) |
| inactive (`active: false`) | skipped and counted |

Plus one sentence after the table: a `direction` other than `src` / `dst` / `any`, or a direction on a
port rule other than `any`, rejects the whole poll like any invalid field.

**A4 — Stale text** (each changed to the truth after specs 11–15; paste before/after):
- `:13` and the mermaid edge `:25` — the hook is on `PRE_ROUTING` **and** `LOCAL_OUT`;
- `:62` — the message carries `{id, type, IPv4 + direction | port}`;
- "Known limitations" **Inbound only** (`:247-249`) — replaced: both incoming (`PRE_ROUTING`) and
  locally generated (`LOCAL_OUT`) traffic is filtered; forwarded traffic only at `PRE_ROUTING`; source
  matching is still advisory (spoofable);
- "Run and observe" `:183-185` — the new log lines (`ruleset installed: generation G, I ip (A any, S src,
  D dst), P port`, `dropped A -> B (ip rule: src|dst|any)`) and the new `--version` output;
- "Tests" `:203-207` — the system test also proves `dst` / `src` with `1.0.0.1` (EPERM vs timeout);
- the version line `:6`, the Layout's `Docs/plans/` entry (add `closeout-ralph-plan.md`), "History"
  (one line for this phase);
- **every `file:line` citation** in the README to `kernel/` or `firewall-agent/` re-checked against
  HEAD and corrected — paste a table `citation · old · new · what is there`.
- The rate-limit limitation (`:259-260`): only if firewall spec 30 is Reviewed, restate it with the
  numbers from `../firewall-Noammazouz/node-service/src/main/env.ts` at its HEAD (paste the lines);
  otherwise leave it and say so in the log.

### B. Versions (Q2 (A): both `2.0.0`, because the wire contract broke)

- `kernel/firewall_module.c`: `MODULE_VERSION("2.0.0")` — the only line of the file that changes.
- `firewall-agent/src/agent_version.h`: `FIREWALL_AGENT_VERSION "2.0.0"`.

### C. `CHANGELOG.md`

- The `## [Unreleased]` heading becomes `## [2.0.0] — <date>`. Its existing **Fixed** item (spec 10's
  `make -C kernel`) stays, minus its last sentence (the "unchanged" versions are no longer true).
- Add, Keep a Changelog headings: **Added** — `direction` on IP rules (`src` / `dst` / `any`), the
  `LOCAL_OUT` hook, the system test's direction steps, probe cases; **Changed** — Generic Netlink
  protocol `2` (an agent and a module of different protocol versions refuse each other: install both
  together, uninstall first), three IP sets, the two log lines; **Security** — the lock-out warning; the
  stricter `direction` validation (duplicate keys rejected).
- The intro line "(currently `1`)" → `2`.

### D. Not changed

`AGENT.md`, `deploy/**`, any C file except the one `MODULE_VERSION` line, `Docs/stage12_verification.md`
(spec 17).

## Acceptance criteria (Git Bash, repo root — paste each command and its output in the log)

1. `grep -A7 '^- \*\*15\*\*' ralph/fix_plan.md | grep -c '\[x\] Reviewed'` → `1`;
   `grep -nE 'Answer \(user.*(2\.0\.0|broad wording)' ralph/fix_plan.md` → the Q2 and Q5 answer lines.
2. `grep -n 'tested on' README.md` → no output; `grep -nE 'cmp_int|7\.0 or newer' README.md` → the
   Requirements lines.
3. `grep -n '^## Lock-out warning' README.md` → 1 line, after `^## Rule semantics`;
   `grep -n 'sudo systemctl stop firewall-agent && sudo rmmod firewall_module' README.md` → 1 line;
   `grep -nE '192\.168\.56\.101|192\.168\.56\.1\b|3000' README.md` includes lines inside that section.
4. `grep -nE 'direction: (src|dst|any)' README.md` → the three table rows; `grep -n 'source or destination' README.md`
   → only the `any` row.
5. `grep -n 'Inbound only' README.md` → no output; `grep -n 'LOCAL_OUT' README.md` → ≥ 3 lines (intro, diagram, limitations).
6. Versions: `grep -rnE '"[0-9]+\.[0-9]+\.[0-9]+"' firewall-agent/src/agent_version.h kernel/firewall_module.c` →
   `2.0.0` twice; `grep -nE '1\.0\.[01]' README.md` → only "History" lines;
   `git diff <start>..HEAD -- kernel/firewall_module.c | grep -E '^[-+][^-+]'` → exactly the two `MODULE_VERSION` lines.
7. `grep -nE '^## \[(2\.0\.0|Unreleased|1\.0\.1)\]' CHANGELOG.md` → `[2.0.0]` above `[1.0.1]`, no `[Unreleased]`;
   `grep -n 'currently `2`' CHANGELOG.md` → 1 line.
8. Citations: `grep -noE '(kernel|firewall-agent|deploy)/[A-Za-z_./-]+:[0-9]+(-[0-9]+)?' README.md` → the
   list, each row in the A4 table with what the cited lines contain at HEAD.
9. Frozen: `git diff --stat <start>..HEAD -- firewall-agent/src/rules.c firewall-agent/src/netlink.c firewall-agent/tests firewall-agent/probe kernel/firewall_protocol.h deploy tests AGENT.md Docs/stage12_verification.md` → empty.
10. Scope: `git diff --stat <start>..HEAD` → only `README.md`, `CHANGELOG.md`, `kernel/firewall_module.c`,
    `firewall-agent/src/agent_version.h`, `ralph/fix_plan.md`, `Docs/AI convertion.txt`.
11. Gates G1–G9 (G3: none new — state it; G9: the two version lines are string literals, scan them).

**Manual — not a loop criterion (REVIEW §6 M16):** the lock-out recovery drill on a snapshot: install a
lock-out rule, observe the agent cut off, run the README's recovery commands exactly as written, and
observe the agent back in sync.

## Out of scope (a finding if done)

Rewriting README sections the plan and A4 do not name; any behaviour change; the optional hardening
(Q3); `Docs/stage12_verification.md` and the plan's closing section (spec 17); `../firewall-Noammazouz`.

## If blocked

Spec 15 not Reviewed → "Blocked" once, no promise. A README claim the implementer cannot verify from
the repo (or from the firewall repo's source) → Questions, leave the old text, continue.
