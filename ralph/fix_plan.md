# fix_plan.md — the work queue

Ordered. Take the **first unchecked item only**, do it fully, check it off, commit.

Order follows the Project 6 brief's own task numbering (4 → 5 → 6), with the trusted-type refactors
deliberately last — brief page 5, convention 5: *"Refactor only after the behavior is protected."*

- [ ] **01** — Task 4: finish the PostgreSQL repository → `ralph/specs/01-task4-repository.md`
      Promise: `TASK4-COMPLETE`
- [ ] **02** — Task 5: the pytest suite → `ralph/specs/02-task5-tests.md`
      Promise: `TASK5-COMPLETE`
- [ ] **03** — Task 6: architecture check → `ralph/specs/03-task6-architecture.md`
      Promise: `TASK6-COMPLETE`
- [ ] **04** — Trusted types (6b, 6c) → `ralph/specs/04-trusted-types.md`
      Promise: `TYPES-COMPLETE`
- [ ] **05** — Close-out: security audit, docs, plan updates → `ralph/specs/05-closeout.md`
      Promise: `CLOSEOUT-COMPLETE`

---

## Blocked

Nothing yet. Append here when an item cannot proceed: what you tried, the exact error, and what you
believe is needed. Then stop **without** emitting a completion promise.

## Questions

Nothing yet. Append here when a brief is genuinely ambiguous and the reading changes the structure
of the work. Continue with the rest of the spec rather than guessing.

## Notes for the next iteration

Nothing yet. Use this for findings that outlive one pass — a surprising API, a command that needed
different flags on Windows, a fixture that had to be shaped a particular way.
