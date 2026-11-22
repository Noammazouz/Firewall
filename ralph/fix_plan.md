# fix_plan.md — the work queue (Project 9)

Ordered. Take the **first item whose "Implemented" box is unchecked** — but only if the item before
it is **Reviewed**. Do it fully, tick **Implemented**, commit. Never tick **Reviewed**; that is the
reviewer's box (`ralph/REVIEW.md`).

Plan of record: `docs/plans/project9-ralph-plan.md`. Project 8's queue is archived at
`ralph/archive/project8-fix_plan.md` (its PROMPT and REVIEW beside it).

Order: Python types first (nothing can be validated without them), then the message contract and
dispatch, then the handlers and transactions that use them, then Node's half, then the Task 5 suite,
then the live runs, then close-out.

**Micro plans are approved by the user one at a time.** An item marked *not yet written* has no spec
file; reaching it means **stop** — write `Spec NN not yet written/approved` under "Blocked" and end
without a promise.

Promises must be emitted **wrapped in tags** — `<promise>PHRASE</promise>`.

How to run one spec (plan ruling 15):

```text
# implement — fresh terminal session (Sonnet)
/ralph-loop:ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "<PHRASE>" --max-iterations <N>

# review — fresh VS Code chat (Opus 5.5)
Review spec NN per ralph/REVIEW.md.
```

---

- **19** — Task 1a: precise domain types in Python + Task 3 migration analysis → `ralph/specs/19-task1a-domain-types.md`
  Promise: `<promise>DOMAIN-TYPES-COMPLETE</promise>` · max iterations 30
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **20** — Tasks 0, 1: command contract and dispatch → *not yet written*
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **21** — Task 2: command handlers and transactions → *not yet written*
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **22** — Task 3: Node write-endpoint migration → *not yet written*
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **23** — Task 5: test suite → *not yet written*
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **24** — Task 4 (+ optional 7): live verification, with the user → *not yet written*
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **25** — Task 6: architecture check and close-out → *not yet written*
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

---

## Human / pre-loop prerequisites

| # | Step | Status |
|---|---|---|
| H1 | Commit or stash the pending edits on `feature/reliable-processing`; cut `feature/complete-commands` from its tip | ⏳ before spec 19 |
| H2 | Approve each micro plan as it is written | spec 19 ⏳ |
| H3 | Docker Desktop running | ⏳ each session |
| H4 | Create bindings `<prefix>.rule.delete` / `.rule.status` (dev + `-prod`) in the CloudAMQP UI — guided walkthrough | ⏳ before spec 24 |
| H5 | Queue empty, bindings present (28-day idle expiry) | ⏳ start of spec 24 |
| H6 | End-to-end trace with CloudAMQP + pgAdmin; optional Task 7 | ⏳ spec 24 |

Audit baseline measured 2026-11-22 (planning session): `npm audit --omit=dev` **0**; full `npm audit`
**26 moderate**, all dev-only (jest/nodemon transitive `glob` / `minimatch`; the offered fix is a
breaking `--force` downgrade); `pip-audit -r requirements.txt` **clean**.

## Blocked

Append here when an item cannot proceed: what you tried, the exact error, and what you believe is
needed. Then stop **without** emitting a completion promise.

## Questions

Append here when a brief is genuinely ambiguous and the reading changes the structure of the work.
Continue with the rest of the spec rather than guessing.

- **Carried from Project 8 — the user's decisions, deferred until after Project 9 (memory, 2026-11-04):**
  (1) Should Node log the error code alone for client-value errors (`INVALID_IPV4`, `INVALID_DOMAIN`,
  `INVALID_TYPE` can forge a log line in the dev format)? (2) A malformed/oversized JSON body returns
  500 and skips the rate limiter (`server.ts` runs `express.json()` first) — 🟡 Medium. **Spec 22
  touches the controllers that raise `INVALID_DOMAIN`/`INVALID_PORT`;** it must not make either worse,
  and must say so in its G6 Logging row.

## Notes for the next iteration

### Carried in from Project 8 (2026-11-04) — still true

- **`X-User-Id` is a trusted, unauthenticated header (🟠 High, carried).** Its shape is also loose
  (`requestHelpers.ts` accepts 1.5, -1, Infinity, ' 7 ') while Python rejects non-positive ints — a
  202 for a command Python drops. Fixed after Project 9, together.
- **Unbounded sizes:** no cap on `values` / `ids` length or body size beyond Express's default. Carried.
- **`waitForConfirms()` waits for every outstanding confirm on the shared channel** — one nack can turn
  an unrelated concurrent publish into a 503. Fails safe. Relevant to ruling 8's `basic.return`
  handling in spec 22: correlate by a per-message property.
- **The Node log carries no `operation_id`** before the 202 body. Still open.
- **`consumer.pause_crashed` branch untested** (non-connection exception from `consume()`), 🟢 Low.
- **The outage engine in `test_reliability.py` copies `build_engine`'s options by hand**, 🟢 Low.
- **Python `re`: `$` matches before a trailing newline** — `fullmatch` for every validator.
- **`aio_pika.connect_robust()` is not cancellation-safe** — `consumer.py` builds `RobustConnection`
  directly. Do not "simplify" back.
- **Running the Python container consumes REAL messages** from the CloudAMQP queue.
- **Integration tests refuse to run against a pre-existing row** (assert absence first) so cleanup can
  never delete data they did not create. Keep that pattern.
- **Never call `Base.metadata.create_all()`** — `models.py`'s `users` is one column on purpose.
- Known-good mutation set from P8 (all red): temporary branch `nack(requeue=False)`, rejected branch
  `nack(requeue=True)`, duplicate not acked, `session.begin()` dropped, `errorHandler` 503 → 500.
