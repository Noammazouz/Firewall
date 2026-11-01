# fix_plan.md — the work queue (Project 8)

Ordered. Take the **first item whose "Implemented" box is unchecked** — but only if the item before
it is **Reviewed**. Do it fully, tick **Implemented**, commit. Never tick **Reviewed**; that is the
reviewer's box (`ralph/REVIEW.md`).

Plan of record: `docs/plans/project8-ralph-plan.md`. Project 7's queue is archived at
`ralph/archive/project7-fix_plan.md`.

Order: schema first (nothing idempotent can exist without the table), then the transaction that uses
it, then the failure handling that depends on the transaction's outcomes, then Node's half, then the
Task 5 suite, then the live runs, then close-out.

Promises must be emitted **wrapped in tags** — `<promise>PHRASE</promise>`.

How to run one spec (plan ruling 15):

```text
# implement — fresh session
/model sonnet
/ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "<PHRASE>" --max-iterations <N>

# review — fresh session
/model opus
Review the last implemented spec per ralph/REVIEW.md.
```

---

- **12** — Task 2a: alembic owns the schema → `ralph/specs/12-task2a-alembic-schema.md`
  Promise: `<promise>SCHEMA-OWNERSHIP-COMPLETE</promise>` · max iterations 30
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **13** — Task 2b: one transaction, insert-first idempotency → `ralph/specs/13-task2b-idempotent-transaction.md`
  Promise: `<promise>IDEMPOTENCY-COMPLETE</promise>` · max iterations 30
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **14** — Tasks 1, 3, 4 (Python): classification, requeue-once, pause/resume → `ralph/specs/14-task1-3-4-failure-handling.md`
  Promise: `<promise>FAILURE-HANDLING-COMPLETE</promise>` · max iterations 30
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **15** — Task 4 (Node): broker unavailable → degraded start and 503 → `ralph/specs/15-task4-node-broker-unavailable.md`
  Promise: `<promise>NODE-DEGRADED-COMPLETE</promise>` · max iterations 25
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **16** — Task 5: the reliability test suite → `ralph/specs/16-task5-reliability-tests.md`
  Promise: `<promise>RELIABILITY-TESTS-COMPLETE</promise>` · max iterations 20
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **17** — Tasks 0, 1, 3, 4 live, against the real broker → `ralph/specs/17-task0-1-3-4-live-failures.md`
  Promise: `<promise>LIVE-FAILURES-COMPLETE</promise>` · max iterations 25
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

- **18** — Task 6 + close-out: architecture, security audit, docs, 4.0.0 → `ralph/specs/18-task6-closeout.md`
  Promise: `<promise>PROJECT8-COMPLETE</promise>` · max iterations 25
  - [ ] Implemented (Sonnet)
  - [ ] Reviewed (Opus)

---

## Human / pre-loop prerequisites

- [ ] Cut branch `feature/reliable-processing` from `feature/cloudAMQP-task` (or `main` if Project 7
      is merged).
- [ ] **`npm audit --omit=dev` returns 0** before spec 12 starts. Measured 2026-11-01: 3 production
      advisories — `body-parser` 2.0.0–2.3.0 (high), `zod <4.6.6` (high), `qs` 6.7.0–6.16.0
      (moderate). The advisory database moved after spec 11 recorded 0. A gate that fails from the
      first iteration teaches the loop to explain failures away (Project 7, spec 07).
- [ ] Docker Desktop running at the start of each session.
- [ ] Before spec 17: the queue `noammazouz.rules` is **empty** and still bound to `firewall.commands`
      on `noammazouz.rule.create` (28-day idle expiry — CloudAMQP policy `zmwpncyb-max-length`).

## Blocked

Nothing yet. Append here when an item cannot proceed: what you tried, the exact error, and what you
believe is needed. Then stop **without** emitting a completion promise.

## Questions

Append here when a brief is genuinely ambiguous and the reading changes the structure of the work.
Continue with the rest of the spec rather than guessing.

## Notes for the next iteration

Findings that outlive one pass — a surprising API, a Windows flag, a fixture that had to be shaped a
particular way.

### Carried in from Project 7 (2026-10-14) — still true

- **`requeue=False` everywhere was provisional** (P7 ruling 10). This phase replaces it — spec 14.
- **`waitForConfirms()` waits for every outstanding confirm on the shared channel**, not just the
  caller's message: one nack can turn an unrelated concurrent publish into a 503. Fails safe (never a
  false 202). Still open; not this phase's subject unless spec 15's reconnect work touches it.
- **The Node log carries no `operation_id`** — the id exists in the 202 body and from Python onward.
  Still open.
- **`X-User-Id` is a trusted, unauthenticated header (High, out of scope).**
- **Unbounded sizes:** no cap on `len(values)` or body size. Still open.
- **Queue max-length overflow behaviour is unconfirmed** (drop-head vs reject-publish).
- **Python `re`: `$` matches before a trailing newline** — use `fullmatch` for every validator.
- **`aio_pika.connect_robust()` is not cancellation-safe** — `consumer.py` builds `RobustConnection`
  directly. Do not "simplify" back.
- **Running the Python container consumes REAL messages** from `noammazouz.rules`.
- **A real Ctrl+C harness broadcasts to the whole console** — run it last, alone.
- **Tests drive async code with `asyncio.run`**, not an async pytest plugin.
- **Integration tests refuse to run against a pre-existing row** (assert absence first) so cleanup can
  never delete data they did not create. Keep that pattern.
- **Never call `Base.metadata.create_all()`** — `models.py`'s `users` is one column on purpose.
- **Pre-existing lint warnings (5):** `any` in `PostgresRuleRepository.ts:168`, missing return types
  in `migrate.ts`/`seed.ts`, `console.log` in `seed.ts`. Spec 12 deletes `migrate.ts` (two of them go
  with it); the rest are not this phase's.
