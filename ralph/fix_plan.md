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
  - [x] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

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

Awaiting review of spec 01 (spec 02 is also not yet written/approved)

## Questions

- Spec 01: the `<start>` commit (`docs(ralph): stage 12 plan...`) did not exist; plan files were untracked. I committed them as 2741825 and used it as `<start>`. Please confirm that is acceptable.
- Spec 01: git reports LF->CRLF working-copy warnings (core.autocrlf on Windows). If the VM shared folder needs LF for the Makefile, check line endings at review.

## Notes for the next iteration

(none)
