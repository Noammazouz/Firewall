# fix_plan.md — the work queue (Stage 1-12 close-out)

Ordered. Take the **first item whose "Implemented" box is unchecked** — but only if it is **Approved**
and the item before it is **Reviewed**. Do it fully, tick **Implemented**, commit. Never tick
**Approved**, **Manual Mnn observed** or **Reviewed**; those are the user's and the reviewer's boxes
(`ralph/REVIEW.md`).

Plan of record: `Docs/plans/closeout-ralph-plan.md` (source: `Docs/plans/kernel-repo-todo-stages-1-12.md`).
Stage 12's queue is archived at `ralph/archive/stage12-fix_plan.md` (its PROMPT and REVIEW beside it).

Order (plan rulings 5–9): the receiver before the sender — kernel protocol and sets (11), the
`LOCAL_OUT` hook (12), agent parse (13), agent send (14) — then the system test (15), the README (16),
the re-verification record (17). Item 1 of the plan is split over 11–14; item 4's README table lands in
16 and its VM re-run is manual M17. Item 5 has no spec (ruling 17). **Spec 11 cannot start before
firewall spec 32 is Reviewed** (ruling 5).

**Micro plans are approved by the user one at a time.** An item whose "Approved" line is not ticked is
**not yet approved** — reaching it means **stop**: write `Spec NN not yet approved` under "Blocked" and
end without a promise. A spec's "Manual — not a loop criterion" check lives in `ralph/REVIEW.md` §6; the
reviewer does not tick **Reviewed** until the user has observed it.

Promises must be emitted **wrapped in tags** — `<promise>PHRASE</promise>`.

How to run one spec:

```text
# implement — fresh terminal session, Sonnet (writes code only; ruling 20)
claude --model sonnet
/ralph-loop:ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "<PHRASE>" --max-iterations <N>

# review — fresh session / VS Code chat, Opus (static review, then the §6 manual item with you)
Review spec NN per ralph/REVIEW.md.
```

---

- **11** — Item 1a + 1b: protocol v2, `direction` attribute, the module's three IP sets, self-test and raw
  probe cases → `ralph/specs/11-protocol-v2-kernel-direction.md`
  Promise: `<promise>SPEC11-KERNEL-DIRECTION-COMPLETE</promise>` · max iterations 15 · **needs firewall spec 32 Reviewed; manual M11**
  - [x] Approved (user, H2 — 2026-12-08)
  - [x] Implemented (Sonnet) — 2026-12-16 pass 1 (log "SPEC 11 IMPLEMENTATION (pass 1)")
  - [x] Manual M11 observed (user — REVIEW §6) — 2026-12-16, blocks 1–8 ✅ (log "SPEC 11 REVIEW: pass" §6)
  - [x] Reviewed (Opus) — 2026-12-16 **pass** (log "SPEC 11 REVIEW: pass"); 3 Low log-documentation findings
    carried forward, facts recorded by the reviewer (N = 51)

- **12** — Item 1b: the second Netfilter hook at `LOCAL_OUT` → `ralph/specs/12-kernel-local-out-hook.md`
  Promise: `<promise>SPEC12-LOCAL-OUT-COMPLETE</promise>` · max iterations 8 · **manual M12**
  - [x] Approved (user, H2 — 2026-12-08)
  - [x] Implemented (Sonnet) — 2026-12-16 pass 1 (log "SPEC 12 IMPLEMENTATION (pass 1)")
  - [x] Manual M12 observed (user — REVIEW §6) — 2026-12-16, blocks 1–7 ✅ (log "SPEC 12 REVIEW: pass" §6)
  - [x] Reviewed (Opus) — 2026-12-16 **pass** (log "SPEC 12 REVIEW: pass"); 1 Low log finding carried; Q8 raised

- **13** — Item 1c (first half): the agent parses and validates `direction`; fixture; `test_rules.c` →
  `ralph/specs/13-agent-parse-direction.md`
  Promise: `<promise>SPEC13-AGENT-PARSE-COMPLETE</promise>` · max iterations 12 · **needs H4; manual M13**
  - [x] Approved (user, H2 — 2026-12-08)
  - [x] Implemented (Sonnet) — 2026-12-20 pass 1 (log "SPEC 13 IMPLEMENTATION (pass 1)")
  - [x] Manual M13 observed (user — REVIEW §6) — 2026-12-20, blocks 1–3 ✅ (log "SPEC 13 REVIEW: pass" §6)
  - [x] Reviewed (Opus) — 2026-12-20 **pass** (log "SPEC 13 REVIEW: pass"); 2 Low log notes carried; Q9 confirmed

- **14** — Item 1c (second half): the agent sends `direction`; `fw_nl_replace_size`; `test_netlink.c`; probe
  builder cases → `ralph/specs/14-agent-send-direction.md`
  Promise: `<promise>SPEC14-AGENT-SEND-COMPLETE</promise>` · max iterations 12 · **needs H4; manual M14**
  - [x] Approved (user, H2 — 2026-12-08)
  - [x] Implemented (Sonnet) — 2026-12-20 pass 1 (log "SPEC 14 IMPLEMENTATION (pass 1)")
  - [x] Manual M14 observed (user — REVIEW §6) — 2026-12-20, blocks 1–6 ✅ (log "SPEC 14 REVIEW: pass" §6)
  - [x] Reviewed (Opus) — 2026-12-20 **pass** (log "SPEC 14 REVIEW: pass"); 2 Low log notes carried (G6 Bounds row, G3 not fetched)

- **15** — Item 2: `tests/system_test.py` P3a / P3b / P3c → `ralph/specs/15-system-test-direction.md`
  Promise: `<promise>SPEC15-SYSTEM-TEST-COMPLETE</promise>` · max iterations 10 · **needs Q4; H4; manual M15**
  - [x] Approved (user, H2 — 2026-12-08)
  - [x] Implemented (Sonnet) — 2026-12-20 pass 1 (log "SPEC 15 IMPLEMENTATION (pass 1)")
  - [x] Manual M15 observed (user — REVIEW §6) — 2026-12-20, blocks 6–8 ✅ after the initramfs fix (log "SPEC 15 REVIEW: pass" §6)
  - [x] Reviewed (Opus) — 2026-12-20 **pass** (log "SPEC 15 REVIEW: pass"); Q10 accepted; 2 Low notes carried; Q11 raised

- **16** — Item 3 + item 1's lock-out warning + item 4's rule table: README, versions, CHANGELOG →
  `ralph/specs/16-readme-versions-changelog.md`
  Promise: `<promise>SPEC16-README-COMPLETE</promise>` · max iterations 8 · **needs Q2, Q5 (H6); manual M16**
  - [x] Approved (user, H2 — 2026-12-08)
  - [x] Implemented (Sonnet) — 2026-12-21 pass 1 (log "SPEC 16 IMPLEMENTATION (pass 1)")
  - [x] Manual M16 observed (user — REVIEW §6) — 2026-12-21, blocks 1–3 ✅ (log "SPEC 16 REVIEW: pass" §6)
  - [x] Reviewed (Opus) — 2026-12-21 **pass** (log "SPEC 16 REVIEW: pass"); Q12 (b)/(c) accepted; 4 Low notes carried
    (L4: `deploy/firewall-agent.conf.example:21` still says 100 requests — for 16a or 17)

- **16a** — Q11 (A): `deploy/install.sh` / `uninstall.sh` regenerate the initramfs; README Install/Uninstall;
  CHANGELOG → `ralph/specs/16a-initramfs-refresh.md`
  Promise: `<promise>SPEC16A-INITRAMFS-COMPLETE</promise>` · max iterations 6 · **manual M16a (two reboots)**
  - [x] Approved (user, H2 — 2026-12-20)
  - [x] Implemented (Sonnet) — 2026-12-21 pass 1 (log "SPEC 16a IMPLEMENTATION (pass 1)")
  - [x] Manual M16a observed (user — REVIEW §6) — 2026-12-21, blocks 1–5 ✅ (log "SPEC 16a REVIEW: pass" §6)
  - [x] Reviewed (Opus) — 2026-12-21 **pass** (log "SPEC 16a REVIEW: pass"); 3 Low log notes carried (L1 criterion 7
    wording, L2 outputs paraphrased, L3 G3 not fetched); L4 from 16 still open for 17

- **17** — Item 4: the re-verification record (`Docs/stage12_verification.md` §10) and the plan's closing
  section → `ralph/specs/17-reverification-record.md`
  Promise: `<promise>SPEC17-REVERIFY-COMPLETE</promise>` · max iterations 8 · **manual M17 (uninstall, install, Task 8 + reboot + direction)**
  - [x] Approved (user, H2 — 2026-12-08)
  - [x] Implemented (Sonnet) — 2026-12-21 pass 1 (log "SPEC 17 IMPLEMENTATION (pass 1)")
  - [x] Manual M17 observed (user — REVIEW §6) — 2026-12-21, blocks 10.0–10.11 ✅ (`Docs/stage12_verification.md` §10, log "SPEC 17 REVIEW: pass" §6)
  - [x] Reviewed (Opus) — 2026-12-21 **pass** (log "SPEC 17 REVIEW: pass"); 6 Low notes carried (L1 conf.example user-directed,
    L2 G6/G8 evidence, L3 snapshot placement, L4 10.10 (d) no VM command, L5 §10 `journalctl` needs `sudo`, L6 "Run order" note)

- **Item 5** — AI chat records under `Docs/ai/` — **no spec** (plan ruling 17: "Undecided" in the plan of
  record). See Q1.

---

## Human / pre-loop prerequisites

| # | Step | Status |
|---|---|---|
| H1 | Commit this session's files (plan, specs 11–17, PROMPT / REVIEW / fix_plan, `ralph/archive/stage12-*`); cut `feature/closeout-stages-1-12` from the tip of `feature/NetFilter` | ✅ files committed (8cb1553); branch cut by the user 2026-12-08 |
| H2 | Approve each micro plan (tick its "Approved" line) — **and confirm plan rulings 19 (tutor mode off) and 23 (branch)** | ✅ rulings 19 and 23 confirmed by the user 2026-12-08 · specs 11–17 all approved by the user 2026-12-08 |
| H3 | VM snapshot before each manual item that loads a module or reboots | ⏳ M11–M17 |
| H4 | App stack up with firewall spec 32 deployed (`GET /rules` returns `direction`) | ⏳ M13–M17 |
| H5 | REVIEW §6 manual items M11–M17, each observed before its spec is Reviewed | ⏳ |
| H6 | Rule on Q2 and Q5 before spec 16, Q4 before spec 15; Q1 and Q3 any time | ✅ Q1–Q5 answered by the user 2026-12-08 (all option A) |

Baseline at planning (HEAD `369f480`, 2026-12-08): 55 `RUN_TEST` lines in `firewall-agent/tests/*.c`;
23 self-test `ST_CHECK` cases; versions agent `1.0.1`, module `1.0.0`, protocol `1`; firewall spec 32
Approved, not Implemented.

## Blocked

Append here when an item cannot proceed: what you tried, the exact error, and what you believe is
needed. Then stop **without** emitting a completion promise.



## Questions

Append here when the plan is genuinely ambiguous and the reading changes the structure of the work.
Continue with the rest of the spec rather than guessing.

### From spec 11 pass 1 (2026-12-16) — for the user / reviewer

- **Q6 — Spec 11 criterion 1 cannot print `1` for firewall spec 32.** `grep -A5 '^- \*\*32\*\*'` stops before the
  "Reviewed" line (it is ~16 lines below, line 199 of the firewall `fix_plan.md`, and reads `[x] Reviewed (Opus)`).
  I read the real line and treated the dependency as met, but the literal command prints `0`. I therefore did
  **not** emit the completion promise; the reviewer should confirm criterion 1 and widen its `-A`.
- **Q7 — G3 gaps.** Bootlin returned no source to the fetch tool; raw GitHub v7.0 was used. Not verified
  verbatim: the `nla_get_u8` body, and that the nested-array policy path validates NLA_U8 length strictly
  (`dir-u16` in M11 observes it).
- **Reviewer (2026-12-16):** Q6 — confirmed: firewall `fix_plan.md:199` is `[x] Reviewed` (re-review pass), so the
  dependency was met; criterion 1's `-A5` is a defect in the spec, not the code (no action for spec 11). Q7 —
  closed: v7.0 `genetlink.c` parses `REPLACE_RULES` with `NL_VALIDATE_STRICT` (no `.validate`), `nlattr.c`
  passes `validate` unchanged into the nested array, and the `NLA_U8` length check rejects 2 bytes; M11
  block 5 observed `dir-u16` rejected.

### From the spec 12 review (2026-12-16) — for the user

- **Q8 — `ping` prints no "Operation not permitted" on this VM (iputils 20250605).** M12 block 2: the kernel
  drops the outgoing packet at `LOCAL_OUT` and the send returns EPERM (a UDP `sendto` shows it, dmesg shows
  `dropped 10.0.2.15 -> 1.1.1.1 (ip rule: dst)`), but `ping -c1 -W2` just waits out `-W2` and prints
  "100% packet loss". The plan's Done-when ("fails at once with Operation not permitted"), REVIEW §6 M12 steps
  2-3 and **spec 15's `ping_outcome()` classifier** (`"Operation not permitted"` in ping's stdout/stderr ->
  `'eperm'`) assume the text. As written, spec 15's P3a would classify `dst` as `'timeout'` and fail in M15.
  Options: (A) change spec 15's classifier to detect EPERM from a UDP `sendto` (ping only for `'reply'`)
  before spec 15 is run — recommended; (B) first check whether another ping invocation prints it. Needs your
  ruling, and the spec 15 / REVIEW M12, M14 wording edited, before spec 15.
  **Answer (user, 2026-12-16): (A).** Spec 15 §B, the "Why" paragraph, §G and criteria 3 / 5a rewritten: EPERM
  is read from a UDP `sendto` (`PermissionError`), `ping` only separates `reply` / `timeout`, ping's text is
  never matched. **Aligned the same day (wording only, no code):** `ralph/REVIEW.md` M12 (a `udp1` helper
  defined at the top of M12; steps 2–4 and 6) and M14 steps 4–5, spec 14's manual line, spec 17 §10.10 and
  its criterion 6 (`Operation not permitted` there is Python's `sendto` message, not ping's). The plan of
  record's "Done when" wording is left as written (rulings are final); this note is the correction.

### From spec 13 pass 1 (2026-12-20) — for the reviewer

- **Q9 — Spec 13 `<start>` is `6af5d6c`, but the Q8 docs commit `f8ba567` came after it.** Criterion 9's
  `git diff --stat <start>..HEAD` therefore also lists REVIEW.md, fix_plan.md and specs 14/15/17. Against
  `f8ba567` the diff is only rules.c, rules.h, the fixture and test_rules.c. No code impact.
- **Reviewer (2026-12-20):** Q9 — confirmed: the extra files come from the Q8 docs commits `505f4cc` / `f8ba567`;
  criterion 9's `<start>` is a spec defect, not a code one (no action for spec 13).

### From spec 15 pass 1 (2026-12-20) — for the reviewer

- **Q10 — When P3c clears `dir_id`.** Spec 15 §E lists "clear `self.dir_id` / `self.dir_posted`" after both waits
  (gone from GET, then `ping_outcome == "reply"`). I clear them as soon as `DIR_IP` is gone from GET, before the
  reply wait — the same point P3b uses — so a failing reply wait does not make `final_cleanup()` DELETE an id the
  app has already removed. Behaviour on the passing path is identical. Reviewer: confirm or send back.
- **Reviewer (2026-12-20):** Q10 — accepted (raised, not silent; same passing path; avoids a second DELETE).

### From the spec 15 review (2026-12-20) — for the user

- **Q11 — The boot-time module comes from a stale initramfs.** M15 block 2 failed P3a because the running module
  (srcversion `8F7F…`) had no `LOCAL_OUT` hook, while `/lib/modules/…/extra` and the build were `F49A…`. Ubuntu
  26.04's dracut copies the `modules-load.d` module into the initramfs (`/boot/initrd.img-7.0.0-30-generic`, built
  2026-12-16 16:27, held spec 11's module); `deploy/install.sh` never regenerates it, so every boot loads the
  module current at the last initramfs build. Fixed by hand in M15 block 5 (`sudo update-initramfs -u -k $(uname -r)`
  + `install.sh`). `uninstall.sh` has the mirror problem (the initramfs still loads a removed module). M17 reboots on
  purpose and would hit this. Options: (A) a small spec (16a, before 17) — `install.sh` / `uninstall.sh` run
  `update-initramfs -u -k "$(uname -r)"` after installing / removing the module and the `modules-load.d` file, the
  README states it, M17 checks srcversion after the reboot — recommended; (B) document only (README + spec 17 steps
  run the command by hand). Needs your ruling before spec 17.
  **Answer (user, 2026-12-20): (A).** Written as `ralph/specs/16a-initramfs-refresh.md` (after 16, before 17;
  approved by the user 2026-12-20). Aligned the same day (wording only, no code): spec 17 now depends on 16a
  (header, `<start>`, criterion 1) and its 10.2 / 10.9 expect the loaded srcversion to equal the build and the
  hook on both points; `ralph/REVIEW.md` gains M16a and M17's pass line names the srcversion check.

### From spec 16 pass 1 (2026-12-21) — for the reviewer

- **Q12 — Three spec-16 greps do not read literally.** (a) Criterion 10's `git diff --stat b555adc..HEAD` also lists
  `ralph/REVIEW.md`, `ralph/specs/16a-*.md` and `17-*.md`: the spec 16a docs commits (`cdeea1d`, `ca…`) came after
  `<start>`, as with Q9. Only README, CHANGELOG, the two version lines, fix_plan and the log are this pass's.
  (b) Criterion 4: the `any` row writes "source **or** destination" (bold), so the plain phrase matches nowhere.
  (c) Criterion 6: `grep '1\.0\.[01]' README.md` also hits line 210, the IP `1.0.0.1` in the Tests text, not a version.
  `deploy/firewall-agent.conf.example` still says "100 requests" (deploy/** is frozen by spec 16 D); the README now
  states 1000 reads / 100 writes (firewall spec 30 Reviewed). Reviewer: confirm or send back.
  **User (2026-12-21): (a) criterion 10 scope list — OK, accepted.** (b) and (c) still open for the reviewer.
- **Reviewer (2026-12-21):** Q12 (b) — accepted: spec A3's bold contradicts criterion 4's plain grep (spec defect);
  `7256b61` drops the bold, cosmetic only. (c) — accepted: README:210 is the IP `1.0.0.1`, not a version. The
  `conf.example` "100 requests" is carried as L4 (deploy/** frozen here).

### From spec 17 pass 1 (2026-12-21) — for the reviewer / user

- **Q13 — L4 still open.** `deploy/firewall-agent.conf.example:21` still says "100 requests" (the app's limits are
  1000 reads / 100 writes). Spec 17 forbids any script / config change, so it was not touched. **Fixed 2026-12-21 at the user's request:** the comment now says 1000 reads / 100 writes.
- **Reviewer (2026-12-21):** Q13 — the user confirmed in the spec 17 review that they asked for `f0525f6`; accepted as
  user-directed (carried as L1, scope only).

### From the planning session (2026-12-08) — for the user

- **Q1 — Item 5, AI chat records (plan of record: "Undecided").** (A) Keep the compiled
  `Docs/AI convertion.txt` as today; (B) from now on, one exported chat per stage under `Docs/ai/`
  replacing the compiled file for new entries (past entries kept). (B) also needs `AGENT.md`, PROMPT and
  REVIEW edits by you. Same question as the firewall repo's Q1 — answer both together.
  **Answer (user, 2026-12-08): (A) — keep the compiled `Docs/AI convertion.txt`; item 5 stays without a spec.**
- **Q2 — Version numbers (spec 16).** The wire protocol breaks (v1 ↔ v2 refuse each other), so both
  binaries change. (A) module `2.0.0`, agent `2.0.0` — recommended (SemVer: an incompatible interface
  change); (B) module `1.1.0`, agent `1.1.0` (the user-visible rule format only grows). Spec 16 is written
  for (A); (B) means the spec author edits spec 16 §B and criterion 6 before approval.
  **Answer (user, 2026-12-08): (A) — module `2.0.0`, agent `2.0.0`.**
- **Q3 — Optional hardening (plan item 1: "have the agent refuse to send a rule that matches its own API
  host").** Not specced (plan ruling 18). (A) leave it for later — recommended, the README warning and
  the recovery command cover it for this phase; (B) add a spec 16a after 16.
  **Answer (user, 2026-12-08): (A) — not in this phase.**
- **Q4 — Spec 15 uses `1.0.0.1`, not `1.1.1.1`, for the direction steps.** The plan says `dst 1.1.1.1`
  after P3, but P1's `1.1.1.1` (`any`) still exists then and the app's unique key `(user_id, type, value)`
  makes a second `1.1.1.1` a silently ignored duplicate. (A) a second reserved address `1.0.0.1`, steps
  after P3 as the plan says — recommended, written into spec 15; (B) keep `1.1.1.1` and move the direction
  steps after P5 (named P6a–P6c).
  **Answer (user, 2026-12-08): (A) — `1.0.0.1`, steps after P3 (spec 15 as written).**
- **Q5 — The lock-out warning is broader than the plan's sentence (spec 16 A2).** The plan says "never a
  `src` rule for the VM's own IP, or a `dst` / `any` rule for the API host". With hooks at `PRE_ROUTING`
  and `LOCAL_OUT`, **every** direction on either address cuts the agent off (e.g. `dst 192.168.56.101`
  drops the API's replies arriving at the VM; `src 192.168.56.1` too), and after spec 12 a **port rule on
  `3000`** drops the agent's own requests. (A) the broad, correct wording — recommended, written into
  spec 16; (B) the plan's sentence verbatim.
  **Answer (user, 2026-12-08): (A) — the broad wording (spec 16 A2 as written).**

## Notes for the next iteration

- **Firewall-side dependency:** spec 11's first criterion reads `../firewall-Noammazouz/ralph/fix_plan.md`;
  until firewall spec 32 shows `[x] Reviewed`, spec 11 writes "Blocked" and stops. The agent ignores the
  `direction` key until spec 13, so the running Stage 12 agent keeps working against firewall spec 32's API.
- **Between specs 11 and 14** the installed agent must be rebuilt with the v2 header (M11 step 8 does it via
  `install.sh`): a protocol-1 agent is refused by the protocol-2 module (`replace rejected (version)`), and
  the kernel then stays on its load-time empty ruleset until a v2 agent syncs.
- **`LOCAL_OUT` changes three Stage 12 observations** (M12, M15): a blocked IP now fails `ping` with EPERM
  instead of a timeout; a port rule also blocks the VM's own outgoing connections; loopback packets pass
  the hook twice.
- **VM facts (Stage 12 reviews):** no `git`, no `curl` — `wget`, `/tmp` restores, app writes via Windows
  `curl.exe`; `sudo env …` not `sudo -E`; reboot with `systemctl reboot -i`; `make -B` not `make clean`;
  `grep -cP` needs `LC_ALL=C.UTF-8` in Git Bash.
