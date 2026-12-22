# fix_plan.md — the work queue (stages 13–20)

Take the **first item whose "Implemented" box is unchecked**, if the item before it is **Reviewed**. The implementer ticks **Implemented**, the reviewer
ticks **Reviewed**, the user approves.

Plan: `docs/plans/stages13-20-ralph-plan.md`. Requirements and tasks: `docs/plans/project-review-stages-13-20.md`. The close-out's queue is
`ralph/archive/closeout-fix_plan.md`; specs 06–37a are in `ralph/archive/specs/`.

```text
# implement: new terminal in firewall/, Claude Code with Sonnet
/ralph-loop:ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "<PHRASE>" --max-iterations <N>

# review: new VS Code chat with Opus
Review spec NN per ralph/REVIEW.md.
```

---

## Stage 13 — branch `feature/stage-13-front-end`

- **38** — Environment, baseline, audit script → `ralph/specs/38-baseline-and-audit-script.md`
Promise: `<promise>BASELINE-COMPLETE</promise>` · max iterations 10
  - [x] Approved (user, 2026-12-22)
  - [ ] Implemented
  - [ ] Reviewed
- **39** — API input fixes and success tests (R28) → `ralph/specs/39-api-input-fixes.md`
Promise: `<promise>API-INPUT-COMPLETE</promise>` · max iterations 15
  - [x] Approved (user, 2026-12-22) — includes ruling 18, which makes `1.2.3.4` an invalid domain
  - [ ] Implemented
  - [ ] Reviewed
- **40** — Front-end project → `ralph/specs/40-frontend-project.md`
Promise: `<promise>FRONTEND-PROJECT-COMPLETE</promise>` · max iterations 20
  - [x] Approved (user, 2026-12-22) — includes the packages in ruling 16
  - [ ] Implemented
  - [ ] Reviewed
- **41** — Image and compose → `ralph/specs/41-frontend-docker.md`
Promise: `<promise>FRONTEND-DOCKER-COMPLETE</promise>` · max iterations 15 · needs H3, H4
  - [x] Approved (user, 2026-12-22)
  - [ ] Implemented
  - [ ] Manual M8 observed (user)
  - [ ] Reviewed
- **42** — Layout → `ralph/specs/42-layout.md`
Promise: `<promise>LAYOUT-COMPLETE</promise>` · max iterations 15
  - [x] Approved (user, 2026-12-22)
  - [ ] Implemented
  - [ ] Manual M9 observed (user)
  - [ ] Reviewed
- **43** — API client and read-only tabs → `ralph/specs/43-api-client-and-read-tabs.md`
Promise: `<promise>READ-TABS-COMPLETE</promise>` · max iterations 20
  - [x] Approved (user, 2026-12-22)
  - [ ] Implemented
  - [ ] Reviewed
- **44** — Add, switch and delete rules → `ralph/specs/44-write-rules.md`
Promise: `<promise>WRITE-RULES-COMPLETE</promise>` · max iterations 20 · needs H3, H4
  - [x] Approved (user, 2026-12-22)
  - [ ] Implemented
  - [ ] Manual M10 observed (user)
  - [ ] Reviewed
- **45** — Stage close-out → `ralph/specs/45-stage-13-closeout.md`
Promise: `<promise>STAGE-13-COMPLETE</promise>` · max iterations 10
  - [x] Approved (user, 2026-12-22)
  - [ ] Implemented
  - [ ] Manual M11 observed (user) — with the full stage run; needs the VM
  - [ ] Reviewed

Stages 14–20 have no specs yet. Opus writes them at the end of the stage before (outline in the plan).

## Human prerequisites

| # | Step | Status |
|---|---|---|
| H1 | Stage branch exists, planning files committed | ✅ 2026-12-22, `feature/stage-13-front-end` from `dev/feature` |
| H2 | Approve each spec (tick "Approved") **and confirm ruling 20: tutor mode is suspended for this loop** | ✅ ruling 20 confirmed by the user 2026-12-22 ("tutor mode off") · specs 38-45 all approved 2026-12-22 |
| H3 | Docker Desktop is running | ⏳ each session |
| H4 | Before specs 41 and 44: the queue in the CloudAMQP console is empty and has its bindings | ⏳ |
| H5 | Manual checks M8–M11 | ⏳ |
| H6 | Answer Q1 before spec 45 | ✅ 2026-12-22: A, stage 19 |

## Baseline

*(Measured in spec 38. Numbers from the review of 2026-12-21 are in the review file and are not a substitute.)*

## Blocked

*(empty)*

## Questions

- **Q1 — answered by the user 2026-12-22: A.** "build the filter logs in stage 19". Until then the "Logs & Testing" tab says that no log source is connected.

## Notes for the next iteration

- The repo is public. Nothing under `ralph/` or in the AI log may contain an env value, a private address beyond the documented `192.168.56.1`, or personal data.
