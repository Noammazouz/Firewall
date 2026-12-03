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

- **02** — Task 1 + Task 9 (unit): parse, validate, convert the API response → *not yet written*
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **03** — Task 3: kernel ruleset, RCU, IP/port matching → *not yet written*
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **04** — Task 3: Generic Netlink `REPLACE_RULES` + probe → *not yet written*
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **05** — Task 4: one-shot synchronization → *not yet written*
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **06** — Tasks 5 + 6: polling and failure handling → *not yet written*
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **07** — Task 7: load module and agent at startup → *not yet written*
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **08** — Tasks 8 + 9: end-to-end verification, architecture, close-out → *not yet written*
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

---

## Blocked

(none — spec 01 reviewed: pass. Spec 02 is not yet written/approved.)

## Questions

- Spec 01: the `<start>` commit (`docs(ralph): stage 12 plan...`) did not exist; plan files were untracked. I committed them as 2741825 and used it as `<start>`. Please confirm that is acceptable.
- Spec 01: git reports LF->CRLF working-copy warnings (core.autocrlf on Windows). If the VM shared folder needs LF for the Makefile, check line endings at review.

- Review of spec 01 (for the user): (a) the `<start>` commit 2741825 created by the implementer is acceptable — it only commits the plan/loop files that were untracked. (b) Line endings: `git ls-files --eol` shows `kernel/firewall_module.c` and `kernel/Makefile` are `w/crlf` in the Windows working tree (index is LF; `core.autocrlf=true`); the new agent files are `w/lf`. A fresh Windows checkout of the agent `Makefile` would become CRLF and break `make` in the VM. Suggest a `.gitattributes` (`*.c *.h Makefile eol=lf`) — not in spec 01's scope, so your call (could go into spec 02/08).
- Review of spec 01 pass 2 (for the spec author): the VM has **no `git` and no `curl` CLI** — VM checklists should
  restore mutations from a `/tmp` copy (or `sudo apt install git`) and fetch with `wget`. The CRLF `kernel/Makefile`
  built fine in V6, so (b) above is hygiene only.
- Review of spec 01 (spec observation for spec 04): every rule is a `FIREWALL_RULES_ATTR_RULE` (type 1) repeated inside `FIREWALL_ATTR_RULES`; spec 04 must validate this with `NLA_POLICY_NESTED_ARRAY` semantics and count entries itself.

## Notes for the next iteration

(none)
