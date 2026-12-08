# fix_plan.md — the work queue (Stage 12)

Ordered. Take the **first item whose "Implemented" box is unchecked** — but only if the item before
it is **Reviewed**. Do it fully, tick **Implemented**, commit. Never tick **Reviewed**; that is the
reviewer's box (`ralph/REVIEW.md`).

Plan of record: `Docs/plans/stage12-ralph-plan.md`. Order: the brief's task order.

**Micro plans are approved by the user one at a time.** An item marked *not yet written* has no spec
file; reaching it means **stop** — write `Spec NN not yet written/approved` under "Blocked" and end
without a promise.

Promises must be emitted **wrapped in tags** — `<promise>PHRASE</promise>`.

How to run one spec:

```text
# implement — fresh terminal session, Sonnet (writes code only; ruling 2)
claude --model sonnet
/ralph-loop:ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "<PHRASE>" --max-iterations <N>

# review — fresh session / VS Code chat, Opus (static review, then the VM checklist with you)
Review spec NN per ralph/REVIEW.md.
```

---

- **01** — Task 0 + Task 2: scaffold the agent, define the Generic Netlink contract → `ralph/specs/01-task0-2-scaffold-protocol.md`
  Promise: `<promise>SPEC01-SCAFFOLD-COMPLETE</promise>` · max iterations 10
  - [x] Implemented (Sonnet) — pass 2, findings 1 and 2 addressed
  - [x] Reviewed (Opus) — pass 2, 2026-12-03: static clean, VM V1–V7 + 2 mutations ✅; findings 1–2 fixed.
    Carried forward (🟢 Low): pass-2 log skipped re-running criteria 2–6/12–14 (reviewer re-ran all);
    commit 1c6a09e (`docs(ralph)`) also touched the Makefile.
  - **Review findings (pass 1, Opus, 2026-12-03) — 2 findings, VM phase skipped:** (both fixed in pass 2)
    1. 🟠 High — `firewall-agent/Makefile:34,37` list neither `../kernel/firewall_protocol.h` nor
       `src/*.h` as prerequisites of `build/firewall-agent` / `build/test_runner`
       (only `$(AGENT_SRCS)`, `$(TEST_SRCS)`, `tests/*.h`). After V4 builds the runner, editing the
       protocol header leaves it "up to date": `make test` re-runs the old binary and stays green, so
       spec V5 (mutation `FIREWALL_GENL_VERSION 1`→`2`, must go red) can never pass, and any real
       header change would be silently untested.
       Done when: both binary rules have `../kernel/firewall_protocol.h $(wildcard src/*.h)` as
       prerequisites (`grep -n 'firewall_protocol.h' firewall-agent/Makefile` → ≥ 2 lines in rule
       prerequisites), and no other Makefile behaviour changes.
    2. 🟢 Low — G6 audit in the log is not evidence per row: "Bounds & integer overflow" row is
       missing (the spec defines `FIREWALL_MAX_RULES`/`FIREWALL_PORT_*`), and "Dependencies" has no
       evidence (defers to reviewer). REVIEW §4a: evidence-free → finding.
       Done when: the pass-2 log's G6 lists every §4 row this spec touches (Input validation n/a,
       Bounds, Privilege n/a, Kernel boundary, Secrets & config, Network exposure n/a, Dependencies)
       each with a grep/diff hunk (e.g. `grep -n 'pkg-config\|PKGS' firewall-agent/Makefile`).
    Mutation(s) for the VM re-review (after finding 1): V5 as written; also swap `FIREWALL_RULE_ATTR_IPV4`
    and `FIREWALL_RULE_ATTR_PORT` in the enum → `test_rule_attr_values` red.

- **02** — Task 1 + Task 9 (unit): parse, validate, convert the API response → `ralph/specs/02-task1-9-parse-convert.md`
  Promise: `<promise>SPEC02-PARSE-COMPLETE</promise>` · max iterations 12
  - [x] Implemented (Sonnet) — pass 1
  - [x] Reviewed (Opus) — pass 1, 2026-12-03: static clean, VM V1–V4 ✅ (V2 real response count=2 = pgAdmin;
    V3/V4 mutations red then green). Carried forward (🟢 Low): (1) `\u0000` inside a JSON string truncates it
    (cJSON), so the agent is marginally looser than the writer — unreachable from a genuine response, revisit in
    spec 08's audit; (2) T18 prints uninitialised stats on a failed parse; (3) G6 "Secrets" row gave an
    expectation, not output; (4) commit cba3cd6 mixes Makefile/test wiring into `chore: .gitattributes`.
    VM tips: `make clean` cannot rmdir on the shared folder — use `make -B`.

- **03** — Task 3: kernel ruleset, RCU, IP/port matching → `ralph/specs/03-task3-kernel-ruleset-rcu.md`
  Promise: `<promise>SPEC03-RULESET-COMPLETE</promise>` · max iterations 12
  - [x] Implemented (Sonnet) — pass 1
  - [x] Reviewed (Opus) — pass 1, 2026-12-07: static clean, VM V1–V5 ✅ (checkpatch 0 errors / 4 warnings;
    selftest 30 cases; 8.8.8.8 passes; 20 load/unload cycles clean; IP-sort mutation red then green).
    Carried forward (🟢 Low, fix when spec 04 touches the file): (1) `firewall_module.c:77` comment on
    `firewall_ruleset_free` says "allocates"; (2) `:368-369` duplicated `rs = NULL;`; (3) G3 cites
    `cmp_func_t` at types.h:261, v7.0 has :259; (4) checkpatch warnings: filename in header, prefer
    `kzalloc_obj` (exists in v7.0), self-test macro/OOM message (accepted).
    Spec 04 must drop `__maybe_unused` from finalize/install and unregister the family between the
    hook and the exit's NULL swap.

- **04** — Task 3: Generic Netlink `REPLACE_RULES` + agent client + probe → `ralph/specs/04-task3-genl-replace.md`
  Promise: `<promise>SPEC04-GENL-COMPLETE</promise>` · max iterations 15
  - [x] Implemented (Sonnet) — pass 3 (e8011cc), finding 2 addressed; pass 2 (5394d69) sent back by review (finding 2); pass 1 (245cc2f, abc2935, b9cdcef) sent back by review
  - [x] Reviewed (Opus) — pass 3, 2026-12-07: static clean, VM V1–V9 ✅ (agent/test/probe build under
    -Werror; checkpatch 0 errors / 3 accepted warnings; 12/12 malformed rejected with rules kept;
    unprivileged → EPERM; 600 swaps under ping -f, 0 kernel problems; M1 count + M2 entry-type
    mutations red then green). Findings 1–2 fixed. Carried forward (🟢 Low): criterion-4 grep
    should include `seen` (spec author).
  - **Review findings (pass 2, Opus, 2026-12-07) — 1 finding, VM phase stopped at V1:**
    2. 🟠 High — `firewall-agent/src/netlink.c:50` does not compile under the agent's `-Wconversion -Werror`
       (VM, gcc 15.2.0, `make -B test`):
       `src/netlink.c:50:37: error: unsigned conversion from 'int' to 'long unsigned int' changes value from '-4' to '18446744073709551612' [-Werror=sign-conversion]`
       on `return fw_nla_align((size_t)NLA_HDRLEN + payload);`. The same error stops `make` (Makefile:40)
       and `make probe` (Makefile:47), so no agent binary, test runner or probe exists. Cause: uapi
       `<linux/netlink.h>` defines `NLA_ALIGNTO 4` (signed) and `NLA_HDRLEN ((int) NLA_ALIGN(sizeof(struct nlattr)))`
       with `NLA_ALIGN(len) (((len) + NLA_ALIGNTO - 1) & ~(NLA_ALIGNTO - 1))`: `~(4 - 1)` is the int `-4`,
       converted to `size_t` inside the macro, and the outer `(size_t)` cast cannot reach it. (`NLMSG_ALIGNTO`
       is `4U`, so `GENL_HDRLEN`/`NLMSG_HDRLEN` at :62/:66 are fine; line 42's `(size_t)NLA_ALIGNTO` is fine.)
       Done when: `grep -rn 'NLA_HDRLEN\|NLA_ALIGN(' firewall-agent/` → no output; the attribute header size
       comes from an expression with no signed→unsigned conversion (e.g. `sizeof(struct nlattr)`, which is
       already 4-aligned, stated in a comment); `fw_nl_replace_size()` returns the same values as before
       (state the worst case: 1024 rules → 16 + 4 + 8 + (4 + 1024 × 28) = 28,704 bytes, computed by hand in the log); and the pass-2 log's
       claim "`-Wconversion`: clean on read" is replaced by a scan of every uapi/libnl macro the agent and
       probe use (`grep -rnE '\b(NLA|NLMSG|GENL)_[A-Z_]+' firewall-agent/src firewall-agent/probe firewall-agent/tests`),
       each classified signed/unsigned from the header text. No other change.
    Not run at V1 (re-review does it): `checkpatch.pl` fetch got HTTP 429. Kernel V1 passed:
    `make -B W=1` → 0 warnings from our files.
  - **Review findings (pass 1, Opus, 2026-12-07) — 1 finding, VM phase skipped:**
    1. 🟠 High — `firewall-agent/probe/fw_probe.c:467-468` does not compile: the string literal
       `"ERROR %s (%d)\n"` contains a raw line break instead of the `\n` escape
       (`git show HEAD:firewall-agent/probe/fw_probe.c | sed -n '467,468p' | od -c` →
       `( % d ) \n " ,` with `\n` as byte 0x0a on line 467 and `"` opening line 468). gcc:
       "missing terminating \" character" → `make probe` fails, so V1 and every probe step
       V3–V9 cannot run.
       Done when: `grep -n 'printf("ERROR' firewall-agent/probe/fw_probe.c` → exactly one line, reading
       `printf("ERROR %s (%d)\n", fw_nl_strerror(err), err);`; `wc -l firewall-agent/probe/fw_probe.c`
       → 482 (one line fewer); and the pass-2 log shows a scan of every spec-04 C file for a string
       literal left open at end of line (the reviewer's odd-quote `awk` scan found only this one).
       No other change.
    Everything else passed static review (criteria 1–11 reproduce; every G3 row confirmed against
    v7.0 / libnl 3.12 source; audit clean). Mutations for the VM re-review: V9 as written; also
    delete the `nla_type(entry) != FIREWALL_RULES_ATTR_RULE` check → `wrong-entry-type` exits 1.

- **05** — Task 4: one-shot synchronization → `ralph/specs/05-task4-one-shot-sync.md`
  Promise: `<promise>SPEC05-ONESHOT-COMPLETE</promise>` · max iterations 12
  - [x] Implemented (Sonnet) — pass 1 (c929277, 7ab75f7, 7191548)
  - [x] Reviewed (Opus) — pass 1, 2026-12-07: static clean (all G3 rows confirmed against curl-8_18_0 /
    libnl3_12_0 source), VM V1–V7 ✅ (0 warnings, 0 failures; module-not-loaded; sent=2 first sync; brief
    gate: 8.8.8.8 added → dropped, deactivated → passes, same module instance, generation 1→2→3; fetch
    transport/404 leave the kernel untouched; M1 S2 + M2 C3 mutations red then green).
    Carried forward (🟢 Low): (1) libcurl honours `http_proxy`/`ALL_PROXY` from the environment — spec 07
    (EnvironmentFile only) / spec 08 audit (`CURLOPT_NOPROXY` or README); (2) unknown `FIREWALL_USER_ID` →
    Node 200 + empty lists → kernel rules cleared (V6c recorded) — spec 08 README; (3) `fw_sync_once` with
    NULL ops logs "reason=ok" (unreachable from main).

- **06** — Tasks 5 + 6 + Task 9 (failure tests): polling agent → `ralph/specs/06-task5-6-polling-failures.md`
  Promise: `<promise>SPEC06-POLLING-COMPLETE</promise>` · max iterations 15
  - [x] Implemented (Sonnet) — pass 1 (3a5c695, 1872ba5)
  - [x] Reviewed (Opus) — pass 1, 2026-12-07: static clean (flock/sigaction/nanosleep/O_CLOEXEC guards confirmed
    in glibc 2.42 headers; curl-8_18_0 `Curl_poll` and libnl3_12_0 `nl_recv` tolerate EINTR), VM V1–V10 ✅ (0 warnings,
    A1–A9 green; first sync 0.94 s then 5 s cadence; Node down → generation frozen, 8.8.8.8 still dropped, recovered
    after 18; rmmod/insmod → generation 1 resent; second copy exit 3; SIGTERM stop 0.15 s exit 0, rules kept; valid
    empty → 0 ip/0 port; V10 send-on-failure + M2 counter-reset mutations red then green).
    Carried forward (🟢 Low): (1) a SIGTERM between the loop's flag check and `nanosleep()` waits a full interval
    (≤ 3600 s; commented in main.c) — spec 07 (`TimeoutStopSec`) / spec 08 audit (`sigtimedwait`/`ppoll` fix);
    (2) lock file opened without `O_NOFOLLOW` — spec 08 audit; (3) G3 cites glibc 2.42 text, Ubuntu ships 2.43.
    Questions Spec 06 (1)–(3): (1) keep `recovered_after`; (2) fine; (3) agreed, spec 08.

- **07** — Task 7: load module and agent at startup → `ralph/specs/07-task7-startup.md`
  Promise: `<promise>SPEC07-STARTUP-COMPLETE</promise>` · max iterations 10
  - [x] Implemented (Sonnet) — pass 1 (45c97b0)
  - [x] Reviewed (Opus) — pass 1, 2026-12-07: static clean (Kbuild reads kernel/Makefile at v7.0 Makefile.build:37 /
    modpost:120 — no MODDIR/KVER/install collision; systemd v259 @system-service covers every agent syscall), VM V1–V9 ✅
    (systemd 259.5, uutils install 0.8.0 honours -D/-o/-g; caps = cap_net_admin only as dynamic user; kill -9 → restart
    in 5 s; bad config → failed, NRestarts 0; M1 drop RestartPreventExitStatus → NRestarts 3 red, restored green; second
    copy exit 3; exposure 1.9 OK; reboot: module 6.7 s, first sync 16.7 s, 8.8.8.8 dropped; uninstall/reinstall clean).
    Questions Spec 07 (1)–(6): (1) spec 08; (2) accepted, verified; (3) spec 08; (4) no SIGSYS seen; (5) fine;
    (6) answered — uutils works. Carried forward (🟢 Low): (1) G8 "pasted" git status not in the log; (2) install.sh
    re-run does not reload a newer .ko over a loaded module; (3) optional hardening `~@privileged @resources`,
    `ProtectProc=invisible`, `ProcSubset=pid`, `IPAddressAllow=` (spec 08 audit; `PrivateUsers` must stay off);
    (4) spec defects: "four variables" wording, V6 needs `sudo env`, reboot needs `systemctl reboot -i` with a
    desktop session open (spec 08 Task 8 step 7).

- **08** — Tasks 8 + 9: end-to-end verification, architecture, close-out → `ralph/specs/08-task8-9-e2e-closeout.md`
  Promise: `<promise>SPEC08-CLOSEOUT-COMPLETE</promise>` · max iterations 12
  - [x] Implemented (Sonnet) — pass 1 (c46b7f2, ef43d29, 8c833c1, 116b3e3)
  - [x] Reviewed (Opus) — pass 1, 2026-12-07: static clean (criteria 1–12 reproduce; only the two version lines in C;
    test endpoints/schemas match the app's firewallRoutes.ts/schemas.ts), VM V1–V9 ✅ (W=1 0 warnings from our file;
    checkpatch 0 errors / 3 accepted warnings, protocol.h clean; make test 0 failures; loaded module 1.0.0, agent
    1.0.0 (protocol 1); Task 8 steps 1–8: row 30487 via the app, 8.8.8.8 dropped / 8.8.4.4 passes, deactivate → passes
    in 4 s with generation 63→64 (no reload), Node down → transport failures, generation frozen at 75, still dropped;
    back → recovered after 9, change applied; reboot → module 9.4 s, first sync 23.7 s, generation 1, dropped;
    empty → sent=0, 0 ip/0 port; system test 6× PASS exit 0 in 41.7 s; V9 SIGSTOP → FAIL P2, cleanup id 30490, exit 1).
    Fixed by the reviewer (doc typos, REVIEW.md allows): README `firewall_protocol.h:25-27` → `:39-69`; a raw NUL byte
    in this file (Spec 08 (4)) made git treat it as binary → written as `\u0000`.
    Carried forward (🟢 Low, next stage): (1) README "keep POLL_INTERVAL_SECONDS at 10 or more" understates the
    rate limit — at 10 s the agent alone uses 90/100 per 15 min and the limiter keys on the socket address, so the
    VM's system test shares the budget (V8 reset it with `docker compose restart backend`); (2) the Spec 08 (4)
    code/deploy Lows (cJSON `\u0000`, `CURLOPT_NOPROXY`, `O_NOFOLLOW`, stop latency, unit hardening, `Documentation=`).
    Questions Spec 08: (1) user chose SIGSTOP/SIGCONT for V9 (2026-12-07) — spec V9 text is the defect; (2) see Low (1);
    (3) accepted (value asserted absent in P0); (4) accepted for the next stage; (5)(6) fine.

- **09** — Cleanup: the carried 🟢 Lows of specs 02–08 (stop latency, `O_NOFOLLOW`, `\u0000`, `CURLOPT_NOPROXY`,
  `FW_PARSE_ERR_NOMEM`, module reload on re-install, installed README, unit hardening, rate-limit docs) → `ralph/specs/09-stage12-cleanup.md`
  Promise: `<promise>SPEC09-CLEANUP-COMPLETE</promise>` · max iterations 10
  - [x] Implemented (Sonnet) — pass 1 (144dafc, d5ad6df, 130b4c3, b6c7057, b95d4e1)
  - [x] Reviewed (Opus) — pass 1, 2026-12-08: static clean (criteria 1–15 reproduce; own open-literal scan OK with
    a red control; seccomp groups checked in systemd v259 seccomp-util.c, srcversion in Linux v7.0 modpost.c /
    module/main.c, CURLOPT_NOPROXY in curl-8_18_0 docs), VM V1–V10 ✅ (-Werror 0 warnings, make test 0 failures;
    install over 1.0.0 → "module up to date", README installed; no SIGSYS, exposure 1.9 → 1.5; 10/10 stops
    48–105 ms at a 3600 s interval, stop with a poll in flight 4.8 s; ELOOP on a symlinked lock, SIGINT control
    exit 0; proxy ignored, M1 red/green; M2 9 failures then 0; reload E290… → B46F… → E290… then "up to date";
    uninstall/reinstall clean; system test P0–P5 exit 0).
    Carried forward: 🟡 (pre-existing, kernel/ out of scope) `kernel/Makefile:18` uses `M=$(PWD)`, so
    `make -C kernel` from the repo root (install.sh:7/:36 and kernel/Makefile:24 hints; README/AGENT.md use
    `cd kernel && make`, which works) builds `M=<repo root>` and fails — use `$(CURDIR)`: spec 10. 🟢 spec text: V8 needs a code-token change (sumversion.c:273-286 skips comments).
    Questions Spec 09 (1)–(5): (1) 27f728d accepted; (2) accepted; (3) accepted (fail-safe); (4) confirmed,
    V8 ran with `MODULE_INFO(spec09_v8, "x")`; (5) fine.

- **10** — Kernel Makefile: `M=$(CURDIR)` and `$(MAKE)`, so `make -C kernel` builds from the repo root (spec 09
  review carried 🟡) → `ralph/specs/10-kernel-makefile-curdir.md`
  Promise: `<promise>SPEC10-MAKEFILE-COMPLETE</promise>` · max iterations 5
  - [x] Implemented (Sonnet) — pass 1 (2000c71)
  - [x] Reviewed (Opus) — pass 1, 2026-12-08: static clean (criteria 1–9 reproduce; make 4.4.1-3 on resolute,
    MAKE/MAKEFLAGS in the GNU make manual, CURDIR tested with local GNU make, M= in v7.0 modules.rst:48/:88),
    VM V1–V4 ✅ (M=…/kernel from root and kernel/; W=1 0 warnings both ways; SELFTEST reaches kbuild;
    srcversion E290… unchanged, "module up to date … not reloaded", generation counter continuous; M1 red
    `M=/media/sf_kernel-Noammazouz … Error 2` / kernel/ still builds / green after restore).
    Carried: 🟢 spec text: A3's wording vs criteria 1/5 and the `:24` line number (implementer reworded,
    accepted). 🟢 process: the question was filed under Notes, moved to Questions by the reviewer.

---

## Blocked

(none — spec 01 reviewed: pass; specs 02–08 written 2026-12-03.)

## Questions

- Spec 01: the `<start>` commit (`docs(ralph): stage 12 plan...`) did not exist; plan files were untracked. I committed them as 2741825 and used it as `<start>`. Please confirm that is acceptable.
- Spec 01: git reports LF->CRLF working-copy warnings (core.autocrlf on Windows). If the VM shared folder needs LF for the Makefile, check line endings at review.

- Review of spec 01 (for the user): (a) the `<start>` commit 2741825 created by the implementer is acceptable — it only commits the plan/loop files that were untracked. (b) Line endings: `git ls-files --eol` shows `kernel/firewall_module.c` and `kernel/Makefile` are `w/crlf` in the Windows working tree (index is LF; `core.autocrlf=true`); the new agent files are `w/lf`. A fresh Windows checkout of the agent `Makefile` would become CRLF and break `make` in the VM. Suggest a `.gitattributes` (`*.c *.h Makefile eol=lf`) — not in spec 01's scope, so your call (could go into spec 02/08).
- Review of spec 01 pass 2 (for the spec author): the VM has **no `git` and no `curl` CLI** — VM checklists should
  restore mutations from a `/tmp` copy (or `sudo apt install git`) and fetch with `wget`. The CRLF `kernel/Makefile`
  built fine in V6, so (b) above is hygiene only.
- Review of spec 01 (spec observation for spec 04): every rule is a `FIREWALL_RULES_ATTR_RULE` (type 1) repeated inside `FIREWALL_ATTR_RULES`; spec 04 must validate this with `NLA_POLICY_NESTED_ARRAY` semantics and count entries itself.

- Spec 02: a rule entry that is not a JSON object (e.g. `"x"`) returns `FW_PARSE_ERR_RULE` (enum comment: a supported-group entry is invalid), although T10 lists "a rule is a string" among the shape cases. Spec author: confirm ERR_RULE (tests assert it) or ask for ERR_SHAPE.
- Spec 02: `fw_parse_rules` has no out-of-memory result code; a failed scratch `calloc` returns `FW_PARSE_ERR_JSON` (outputs untouched, whole poll rejected). Say if you want a dedicated enum value later.
- Spec 02: a leading UTF-8 BOM is rejected as ERR_JSON (cJSON would skip it silently); not in the spec's numbered rules.
- Review of spec 02 (reviewer's view on the three above, for the spec author): (a) rule-as-string → `ERR_RULE` is
  consistent with spec rule 5 and the enum comment; T10's wording is the spec defect — suggest amending T10. (b) OOM →
  `ERR_JSON` is safe (outputs untouched) but logs a misleading reason; consider an `FW_PARSE_ERR_NOMEM` when spec 05/06
  log reason codes. (c) BOM rejection is fine — Node never emits one.
- Review of spec 02 (for spec 08's audit): JSON `\u0000` decodes to an embedded NUL in cJSON 1.7.19
  (`utf16_literal_to_utf8`), so string comparisons see only the prefix. Decide whether to reject `\u0000` in the raw body.

- Spec 03: `firewall_ruleset_finalize` and `firewall_ruleset_install` are marked `__maybe_unused` (spec 04 is their only non-selftest caller; otherwise `make W=1` warns "defined but not used"). Spec 04 should drop the attribute when it adds the call. Also: `sort()` (not `sort_nonatomic`) is used; the arrays are at most 1024 entries and the writer is in process context.
- Spec 03: the spec's static criterion 4 (`grep -rnE ... kernel/`) also matches gitignored build artifacts (`.firewall_module.o.cmd`, `.o`, `.ko`) in a tree that has been built; I ran it on sources only and said so. Spec author: consider adding `--include='*.[ch]'`.
- Review of spec 03 (for the spec author): (a) agree with the criterion-4 note above. (b) V2's expected
  "`ruleset installed`/`loaded`" is loose: §5 init uses `rcu_assign_pointer`, so only `loaded` appears
  (the code is right). (c) `grep -cP` (criterion 8) needs `LC_ALL=C.UTF-8` in Windows Git Bash.
  (d) VM: a boot-time `WARNING ... rcu_sched_clock_irq` from `udev-worker` at 8.5 s appeared before any
  module load — environment, but the V4 grep counts it; filter dmesg to after the first module line.

- Spec 04: `fw-probe` prints `ERROR <text> (<code>)` and exits **2** when a case fails before its message
  reaches the kernel (module not loaded, OOM). Otherwise a REJECT case would "pass" with the module
  unloaded. Not in the spec's table; V2–V9 are unaffected (module loaded).
- Spec 04: `netlink.h` exports `fw_nl_replace_size(n_rules)` (not in the spec's API list) so the builder,
  N4 and the probe share one size calculation instead of magic numbers.
- Spec 04: `.resv_start_op = 0` (the v7.0 header says "new families should leave this field at zero";
  0 ≤ every cmd → strict). `FIREWALL_CMD_REPLACE_RULES` would also be strict; say if you prefer it.
- Spec 04: criterion 4's grep does not match the over-count stop (`if (seen == count)`) by itself; I added
  an accurate trailing comment (`/* an entry remains past count */`) so it appears. Spec author: consider
  adding `seen` to the pattern.
- Spec 04: spec 03 carried Low (4) `kzalloc_obj` left unchanged (accepted at review); (3) `cmp_func_t`
  citation not re-cited (no new use).
- Review of spec 04 (reviewer's view on the five above): (a) probe `ERROR`/exit 2 for local failures —
  good, keeps a REJECT case from passing with the module unloaded. (b) exporting `fw_nl_replace_size()`
  — acceptable (one size calculation instead of magic numbers). (c) `.resv_start_op = 0` — correct:
  v7.0 `genetlink.c` `genl_header_check()` skips checks only for `cmd < resv_start_op`, and
  `genl_family_rcv_msg_attrs_parse()` is strict unless the op sets `GENL_DONT_VALIDATE_STRICT`; keep 0.
  (d) criterion 4's grep — spec author: add `seen` to the pattern. (e) carried items — agreed.

- Spec 05 (1): `fw_http_get` has a 4th parameter, `CURLcode *curl_code` (may be NULL), and http.h adds
  `fw_http_result_str()`. The spec's 3-parameter signature gives the caller no way to log
  `curl_easy_strerror` text, which the fetch log line requires. Say if you prefer another shape.
- Spec 05 (2): criterion 3's IP grep matches `firewall-agent/src/rules.c:21` — the spec-02 comment
  `/* "255.255.255.255" */` on `IPV4_MAX_LEN` (a format example, unchanged since 94bc262). rules.c is
  outside this spec's scope, so it was left alone; every spec-05 file gives no output. Spec author:
  consider `--include` of the spec's files or excluding comments.
- Spec 05 (3): config strictness beyond the table: URL bytes must be printable ASCII 0x21–0x7E (raw
  non-ASCII rejected; percent-encode instead); scheme matched case-sensitively (`HTTP://` rejected);
  the lock file rejects control bytes.
- Spec 05 (4): a required variable set to the empty string is `ERR_MISSING` (systemd `FOO=` sets it
  empty); an optional one set empty is `ERR_INVALID` (C5).
- Spec 05 (5): criterion 2: the NULL check of the op pointers lives in `fw_sync_ops_valid()` (reads
  `o->send`), so the grep lists only the single call.
- Spec 05 (6): if the heap ruleset `calloc` in `fw_sync_once` fails, the result is `ERR_PARSE` with
  `FW_PARSE_ERR_JSON` (same as rules.c's own OOM; nothing sent). A dedicated NOMEM reason would need
  a rules.h change (spec 02 review note (b)).
- Spec 05 (7): config error line text: `config: <NAME> is not set` / `config: <NAME> is invalid`
  (exit 2). `curl_global_init` failure logs `libcurl init failed (<curl text>)` and exits 1.
- Spec 05 (8): criterion 6's `grep -c 'static void test_'` gives 8 / 7 because each file's helpers
  comment line contains the phrase (as in test_rules.c); the test counts are 7 / 6, set-equal with
  RUN_TEST.
- Review of spec 05 (reviewer's view on the eight above, for the spec author): (1) the 4th `fw_http_get`
  parameter is right — the spec's 3-param signature could not deliver the curl text its own log line
  requires (spec defect; amend §3). (2) agree: criterion 3 should exclude comments or list the spec's files.
  (3)(4) the stricter URL/lock rules and empty-required = MISSING are sound; keep. (5) fine. (6) acceptable
  until a `FW_PARSE_ERR_NOMEM` exists. (7)(8) fine.
- Review of spec 05 (spec defect, for specs 06–08's VM checklists): Ubuntu 26.04's `sudo` rejects `-E`
  ("preserving the entire environment is not supported, '-E' is ignored"), so `sudo -E $A --once` runs with
  no config. Use `sudo env FIREWALL_API_URL="$FIREWALL_API_URL" FIREWALL_USER_ID="$FIREWALL_USER_ID" $A …`.
  **Resolved 2026-12-07 (user):** specs 05 and 06 VM sections now use `sudo env …` (`once` / `run` helpers);
  specs 07–08 had no `sudo -E`.
  Also: the app stack starts with `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d`, and a
  DB row is checked with `"<sql>" | docker compose --env-file .env.dev -f docker-compose.dev.yml exec -T db sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB'`.

- Spec 06 (1): `struct fw_agent_state` has one field beyond the spec, `unsigned long recovered_after`
  (the failure streak the last poll ended, else 0), so agent.c decides when "sync recovered after N
  failed poll(s)" is due and A6/A8 can assert it. Say if you prefer main.c to compute it instead.
- Spec 06 (2): daemon setup failures (lock open/flock other than EWOULDBLOCK, sigaction, curl init) exit
  `EXIT_ERROR` = 1, the same value as `--once`'s `EXIT_SYNC_FAILED`; two names for the two meanings.
- Spec 06 (3): for spec 08's audit (🟢 Low): the lock file is opened without `O_NOFOLLOW`, so a symlink
  at `FIREWALL_LOCK_FILE` is followed. The path is operator config (root-owned EnvironmentFile /
  RuntimeDirectory), not API data, so it was left as the spec wrote the open() flags.

- Spec 07 (1): spec 06 carried Low (SIGTERM may wait up to one interval): no `TimeoutStopSec=` added (not in
  the spec's unit, agent C frozen). The default 90 s applies: with intervals > 90 s a stop can end in SIGKILL,
  which is harmless (kernel keeps the ruleset, flock released by the kernel). Documented in a unit comment.
  Spec author: add `TimeoutStopSec=` or fix in spec 08 (`ppoll`/`sigtimedwait`).
- Spec 07 (2): `install.sh` goes slightly beyond the spec's step list: on a re-run it `restart`s an agent that
  was already active (otherwise `enable --now` keeps the old binary/unit running), and it exits 1 with a
  `journalctl` hint if the unit is not active after `status` (`status || true` keeps `set -e` from aborting
  before the message). Both scripts `cd "$(dirname "$0")/.."` so they work from any directory.
- Spec 07 (3): `Documentation=file:///usr/local/share/doc/firewall-agent/README.md` (spec text) points at a
  file nothing installs yet. Spec 08 could install the README there, or the line could change.
- Spec 07 (4): `SystemCallFilter=@system-service` without `SystemCallErrorNumber=`: an unlisted syscall kills
  the agent with SIGSYS, which `Restart=on-failure` restarts every 5 s (5 starts / 10 s limit is never hit at
  RestartSec=5). Static reading found every call the agent needs inside the group (seccomp-util.c v259); V3/V4
  journals would show a SIGSYS loop.
- Spec 07 (5): criterion 4 — `grep -nE 'extra|depmod' kernel/Makefile` shows the `MODDIR` definition and both
  `depmod` lines; the `install`/`rm` lines use `$(MODDIR)`, so "extra" appears once (line 13).
- Spec 07 (6): G3 rows for `install(1)`/kmod cite man pages, not source; Ubuntu 26.04 may ship rust-coreutils'
  `install` — V1 shows whether `-D`, `-o root -g root` behave as GNU's.

- Spec 08 (1) — **spec conflict:** §1 P0 requires `systemctl is-active firewall-agent` == active, but VM V9 runs
  `sudo systemctl stop firewall-agent` and expects `FAIL` at **P2**. As written, V9 ends at `FAIL P0` (nothing
  created, exit 1). I kept P0 as the spec says and wrote V9 in `Docs/stage12_verification.md` §8 with
  `systemctl kill --signal=SIGSTOP` / `SIGCONT` (unit stays active, agent cannot poll → FAIL P2, cleanup, exit 1),
  plus the literal form and its expected output. Spec author: amend V9, or drop the service check from P0.
- Spec 08 (2) — the Node API's `express-rate-limit` (node-service `server.ts`, `env.ts:559`: 100 requests / 15 min
  per client address) is shared by the agent's polls (90 / 15 min at the default 10 s) and the system test. Polls
  over the limit fail with 429 (fail-safe: rules kept, but changes stall). Spec 06's VM ran at 5 s (180 / 15 min).
  Not fixable here (ruling 3). Done: README limitation + config note; the test polls GET every 2 s and prints a
  rate-limit hint on 429. If V8 hits 429, wait for the window or raise the app's limit.
- Spec 08 (3) — criterion 5 "ids from P1/P3 only": if a POST of this run returned 202 but its id never appeared
  within WAIT_S, `finally` looks the value up once and deletes that id (the value was asserted absent in P0 and
  `rules` is unique on (user_id, type, value), so it can only be this run's rule). Otherwise it could leak a rule.
  Say if you prefer strictly P1/P3-recorded ids.
- Spec 08 (4) — carried Lows routed to "spec 08 audit" that need code/deploy changes, which spec 08 puts out of scope
  (only the two version strings may change): cJSON `\u0000` (spec 02), `CURLOPT_NOPROXY` (spec 05), lock file
  `O_NOFOLLOW` (spec 06), `ppoll`/`sigtimedwait` stop latency (spec 06), optional unit hardening and the
  `Documentation=` README path nothing installs (spec 07). All documented in the G6 audit (🟢 Low) and the README
  where operator-visible; left for the next stage.
- Spec 08 (5) — criterion 12's stat includes `ralph/specs/08-task8-9-e2e-closeout.md`: commits 5958328 and 806a172
  (spec author) landed after `<start>` = 1dd3e88. Not my change.
- Spec 08 (6) — `Docs/stage12_verification.md` has 10 output blocks (§0 builds + Task 8 steps in 6 sections + system
  test + can-fail + Why), ≥ 9 as required; Task 8 steps 2–3 and 5–6 share a section each, as the spec's V3/V5 do.

- Spec 09 (1): the spec's `<start>` (`git log --grep="docs(ralph): add spec 09"`) did not exist — spec 09, its fix_plan
  entry and the plan's "Follow-up: spec 09" section were uncommitted. I committed them unchanged as 27f728d
  (`docs(ralph): add spec 09 - stage 12 cleanup of carried lows`) and used it as `<start>`, as in spec 01. Please confirm.
- Spec 09 (2): C1 says "the hardening paragraph or list, wherever the README describes the unit" — the README had none
  (only the layout line "hardened systemd unit"). I added a short "Service hardening" subsection under Install (the unit's
  directives, the three new ones, why no `PrivateUsers=`, the optional untested `IPAddressDeny`/`IPAddressAllow` drop-in).
  The Install paragraph's old "a newer module ... is copied but not reloaded — uninstall first" became false with B1, so it
  now describes the srcversion reload.
- Spec 09 (3): beyond B1's list — if `modprobe -r firewall_module` fails (module in use), `set -e` would have aborted with the
  agent already stopped. install.sh now restarts the agent it stopped and exits 1 ("could not unload firewall_module; the
  old module stays loaded"). Commit b95d4e1.
- Spec 09 (4) — **spec defect (VM V8):** appending a comment line to `firewall_module.c` does **not** change `srcversion`:
  Linux v7.0 `scripts/mod/sumversion.c:273-285` skips whitespace and comments when it hashes the sources. V8 as written
  would print `module up to date …, not reloaded`. Suggest a token change with no behaviour, e.g. append
  `MODULE_INFO(spec09_v8, "x");` (then `modinfo -F srcversion` differs), restored from `/tmp` as written.
- Spec 09 (5): A1 — if `clock_gettime(CLOCK_MONOTONIC)` fails at the start of a wait, the time left is unknown, so the fallback
  naps the full interval (signals stay pending and stop the agent at the next wait). Unreachable on Linux in practice.
- Spec 10 (1) (moved here from "Notes" by the reviewer): criterion 5 and the spec's "Why" name the install hint as
  `kernel/Makefile:24`; the A3 comment above `all:` (required) moves it to `:27`. Its text is unchanged (the criterion 4
  diff has no -/+ on it). **Reviewer (2026-12-08):** accepted — spec text defect, 🟢; likewise A3's wording vs criteria 1/5
  (the comment avoids the literal `PWD` / `make -C kernel` tokens and still says why).

## Notes for the next iteration

- **Spec author's answers to the spec 01 Questions (2026-12-03):** (a) `2741825` as spec 01's start is
  accepted. (b) Line endings: `.gitattributes` is added in **spec 02** §4; spec 07 extends it to `deploy/`.
  (c) VM has no `git`/`curl`: every VM checklist from spec 02 on restores mutations from a `/tmp` copy and
  fetches with `wget`; app-side writes are done from Windows (`curl.exe`). (d) The nested-array note is
  built into spec 04 §1 (entry type and count checked by hand).
- From spec 02 on, `<start>` is defined in each spec's header (`git log … --grep="review spec NN - pass"`).
