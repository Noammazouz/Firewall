# Spec 18 — Task 6: architecture check, security audit and close-out

**Completion promise:** emit literally `<promise>PROJECT8-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 25

**Depends on specs 12–17, all Reviewed.** If spec 17's human checklist is still outstanding, state it
here as outstanding — do not paper over it, and do not emit the promise (see "If blocked").

## Part A — Task 6: delivery is not processing

Brief: *"Explain why RabbitMQ delivery is not the same as exactly-once processing. Be able to point
to the exact database transaction and acknowledgement boundary that makes repeated delivery safe in
your implementation."*

Write it into `docs/AI convestion.txt`, **quoting the code as it stands today with real file paths
and line numbers** (Project 6 shipped a trace quoting a line a later spec deleted). It must cover,
each as its own numbered box below:

1. **At-least-once.** RabbitMQ guarantees a message is not dropped while unacked; it does **not**
   guarantee it is delivered once. Name the concrete ways one command arrives twice in *this*
   system: consumer crash before ack (S1a), channel/connection loss before ack, `nack(requeue=True)`
   after a temporary failure (S4b), a requeue-once unexpected error, a human re-publish (S2), and
   Node retrying nothing — but a client retrying an HTTP request produces a *new* `operation_id`
   (state what that means for idempotency, honestly).
2. **The boundary.** Quote the `with session_factory() as session, session.begin():` block in
   `handler.py` and the `await message.ack()` line after it. Explain: commit happens strictly before
   ack; the ack can therefore be lost, the commit cannot be half-done.
3. **Every failure window, walked through:** crash before commit → rollback, redelivered, applied
   once; crash after commit before ack → redelivered → `processed_operations` conflict → `DUPLICATE`
   → ack; ambiguous commit (COMMIT landed, reply lost → temporary error → requeue) → `DUPLICATE`;
   two deliveries in flight at once → the second `INSERT` blocks on the primary key, then conflicts.
4. **Why `processed_operations` and not the rules unique index alone** — an operation can create zero
   or many rules, and "already have this rule" is not "already processed this command".
5. **Permanent vs temporary vs unexpected** — the classification table as implemented, and why a
   malformed message is never requeued.
6. **What is deliberately not built** — no DLQ, no backoff, no second queue (brief); what that costs:
   a dropped message's only record is its error log line. Phase 9 follow-ups listed.

## Part B — the Security Audit (MANDATORY, its own explicit step)

```bash
cd node-service && npm audit && npm audit --omit=dev
cd ../python-rule-service && pip-audit -r requirements.txt
```

Then the full `FIREWALL_RULES.md` category checklist with a real finding per row. This phase's
specific surface:

| Category | What to check |
|---|---|
| Sensitive Data / Logging | `alembic.ini` has no URL; `migrations/env.py` never logs `DATABASE_URI`; the three dev scripts log only the redacted broker URL; the new Node `error`/`close` listeners never log `error.message`; Python failure logs carry error *type*, not `str(error)`. Grep, do not assume. |
| Input Validation | Queue input still Pydantic `extra="forbid"` before any transaction opens; `processed_operations` written only after validation. |
| Injection | `record_if_new` and the rules insert use SQLAlchemy constructs with bound parameters — no f-string SQL in `src/`. The baseline migration's raw SQL is static text with no interpolation. |
| Error Leakage | 503 from a degraded Node (S4a evidence) names no broker, host or stack. |
| DoS / loops | No permanent error can requeue; the pause loop cannot spin (fixed interval, single-flight); Node reconnect is single-flight (no storm). |
| Dependencies | `alembic` added (pinned, audited); `drizzle-kit` removed — state the dev-audit count before and after. |
| Authentication | `X-User-Id` still unauthenticated — carried, with severity. |
| Rate Limiting | Unchanged; one line on whether degraded-mode 503s change anything. |

## Part C — documentation targets

| File | What changes |
|---|---|
| `docs/AI convestion.txt` | Task 6 write-up, the audit, this checklist filled in |
| `CHANGELOG.md` | `[4.0.0]` entry; **breaking**, prominently: migrations moved to alembic (`npm run db:migrate`/`db:generate` removed; `alembic upgrade head` now required; `alembic stamp 0001_baseline` for existing databases) — plus the reliability behaviour (idempotency, requeue rules, pause, Node degraded start) |
| `README.md` | Architecture: alembic owns the schema; reliability behaviour; commands table |
| `AGENT.md` | Test counts; alembic commands; the schema gate; how to run the demo scripts |
| `docs/TESTING.md` | Counts; the Task 5 mapping (spec 16) still accurate |
| `docs/plans/pdf-compliance-plan.md` | Project 8 Tasks 0–6 marked; the interpretations recorded (ruling 10's "probe is not backoff", ruling 13's degraded start, ruling 2's alembic scope) |
| `docs/plans/project8-ralph-plan.md` | Closing section: how the loop and the review gate actually went |
| `ralph/fix_plan.md` | Every "Notes" entry acted on or explicitly carried forward |
| `package.json` / version | `4.0.0` (plan ruling 17) |

## Part D — Criteria self-check

A table against **Project 8 Tasks 0–6**, ✅ Met / ⚠️ Partial / ❌ Missing, with evidence per row — a
command that was run or a spec/review log entry, not memory. Anything ⚠️/❌ gets a named follow-up.

## Acceptance criteria — commands

> Reproduce this checklist **filled in** in your `docs/AI convestion.txt` entry with the actual
> output under each item. Leave the boxes unticked.

- [ ] **1.** `"C:/Program Files/Git/bin/bash.exe" ./scripts/test-all.sh` exits 0. Paste totals.
- [ ] **2.** `cd node-service && npx tsc --noEmit && npm run lint` exits 0 (0 errors).
- [ ] **3.** `npm audit` and `npm audit --omit=dev` — full output; every finding fixed or given a
      severity and a written reason.
- [ ] **4.** `pip-audit -r requirements.txt` — full output.
- [ ] **5.** The complete `FIREWALL_RULES.md` security checklist with a real per-row finding.
- [ ] **6.** **No credential anywhere.** `git grep -c "amqps://[^<]*:[^@*<]*@" -- ':!*.lock'` lists
      only test/placeholder files (count form — never print matches that could be real);
      `git check-ignore -v .env.dev .env.prod`; `grep -c "sqlalchemy.url" python-rule-service/alembic.ini`
      = 0. Paste.
- [ ] **7.** Task 6 write-up exists; spot-check **three** quoted line numbers by `sed -n` and paste the
      lines, proving they are current — including the `session.begin()` line and the `ack()` line.
- [ ] **8.** Part A points 1–6 each addressed — list them with where.
- [ ] **9.** Part A point 3's four failure windows each reference the test (spec 13/14/16) or live
      scenario (spec 17) that demonstrates it. Paste the mapping.
- [ ] **10.** `CHANGELOG.md` `[4.0.0]` with the breaking change called out as breaking. Paste it.
- [ ] **11.** `grep -rn "db:migrate\|db:generate\|drizzle-kit" README.md AGENT.md docs/TESTING.md`
      returns nothing; `grep -rn "requeue=False" README.md AGENT.md docs/TESTING.md` returns nothing
      that describes it as the universal behaviour. Paste.
- [ ] **12.** Test counts in README, AGENT.md, `docs/TESTING.md` and both `scripts/test-all.*` equal
      the numbers just measured. Paste the grep and the measurement.
- [ ] **13.** `AGENT.md`'s alembic commands actually run — run `python -m alembic current` and
      `python -m alembic history` from the documented location and paste.
- [ ] **14.** `docs/plans/pdf-compliance-plan.md` marks Project 8 Tasks 0–6 and records the three
      interpretations.
- [ ] **15.** `docs/plans/project8-ralph-plan.md` has a "how the loop actually went" section: per
      spec, passes needed, what each review found, what was missed and why, what to keep.
- [ ] **16.** The Criteria Self-Check table is present with evidence per row.
- [ ] **17.** Every "Notes for the next iteration" entry in `ralph/fix_plan.md` accounted for, one by
      one.
- [ ] **18.** `git log --oneline` for this phase: Conventional Commits, on
      `feature/reliable-processing`, never on `main`. Paste.
- [ ] **19.** `git status --short` clean — no scratch files, no `__pycache__`, no temp JSON bodies
      from spec 17.
- [ ] **20.** `package.json` version is `4.0.0`.
- [ ] **21.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item.

- [ ] **G.** `ralph/PROMPT.md`'s **mandatory gate checklist G1–G10** is reproduced in the
      `docs/AI convestion.txt` entry with evidence on every line — including **G6, the full Security
      Audit** (`npm audit`, `npm audit --omit=dev`, `pip-audit` + all 12 `FIREWALL_RULES.md`
      categories). Applies to every pass, re-runs included; never deferred to a later spec.

## If blocked

If spec 17 ended Blocked or its human checklist is still outstanding, do everything else, state
plainly in the Criteria Self-Check that the live tasks are outstanding and why, record that under
"Blocked" in `ralph/fix_plan.md`, and **do not** emit `PROJECT8-COMPLETE` — Project 8 is not
complete while its failure behaviour is unproven against the real broker.
