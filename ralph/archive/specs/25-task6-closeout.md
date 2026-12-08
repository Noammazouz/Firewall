# Spec 25 — Task 6: architecture check, security audit and close-out

**Completion promise:** emit literally `<promise>PROJECT9-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 25

**Depends on specs 19–24, all Reviewed.** If anything is still open (spec 23's Part B, a Question
waiting on the user), state it as outstanding — do not paper over it, and do not emit the promise.

## Part A — Task 6: the final command flow and who owns what

Brief, Task 6: *"Draw the final command flow and identify the owner of each responsibility:
HTTP/authentication, request-format validation, queue transport, command processing, configuration
mutation and database reads. Be able to explain why there is one configuration writer and why a 202
response does not mean that the database mutation has already completed."*

Write `docs/ARCHITECTURE.md` (and link it from `README.md`), **quoting the code as it stands today with
real file paths and line numbers**, each line re-checked with `sed -n` (P6 shipped a trace quoting a
line a later spec had deleted). Each item below is its own numbered box:

1. **The diagram.** A Mermaid `flowchart` (renders on GitHub) of Client → Node (auth header, Zod, use
   case, publisher) → exchange → three bindings → one queue → Python (consumer, handler, routing check,
   conversion, dispatch, three use cases, repositories) → PostgreSQL, plus the dashed read path
   Node → PostgreSQL. It must match the brief's "System state after this phase" picture; say where it
   adds detail.
2. **Responsibility-owner table** — one row per brief responsibility: HTTP/authentication,
   request-format validation, queue transport, command processing, configuration mutation, database
   reads — owner, the file(s) and the line that does it, and what it deliberately does **not** do.
3. **Why one configuration writer.** Grounded in this code: one place enforces duplicates, ownership
   and the ledger; one transaction boundary (`handler.py` `session.begin()` line) to reason about; no
   two services racing on the same rows; the schema owned by the writer (P8 ruling 2). State honestly
   what a second writer would break, with one concrete interleaving.
4. **Why 202 ≠ committed.** The 202 is returned after `waitForConfirms()` (quote the line) — the
   broker has the message, nothing more. Walk one request through every point between that line and the
   commit, and list what can still happen after the 202: queue wait while the consumer is down (L7),
   semantic rejection (L6 — `RULES_NOT_FOUND`), temporary DB failure → requeue and pause, the
   requeue-once drop. State that the client has **no** status API (brief scope) and what that means for
   a user who needs certainty (read `GET /rules`).
5. **Synchronous vs asynchronous failures** — a table: each failure, where it is detected, how the
   client learns of it (HTTP status vs log only).
6. **The idempotency boundary for all three families** — the ledger insert and the mutation in one
   transaction, ack after; quote the lines; the ambiguous-commit walk-through from P8 still holds for
   delete and status (say why: the ledger makes the retry a duplicate even though the rows are gone).

## Part B — the Security Audit (MANDATORY, its own explicit step)

Full, whole-project — not only this spec's diff:

- `npm audit`, `npm audit --omit=dev`, `pip-audit -r requirements.txt` (and `-r requirements-dev.txt`
  for mypy) — vs the 2026-11-22 baseline.
- All twelve categories with the exact command and count per row. Must cover the surface Project 9
  opened (plan "Security surface"): unroutable publish, cross-user delete/status, routing-key
  mismatch, domain ReDoS in Python, `bool` as `int`, the `option` dependency, unbounded `ids`/`values`,
  log injection through ids/values, `command_type` in logs.
- Whole-tree + git-history secret count (counts only), as in spec 19.
- Severity for every finding; Critical/High fixed or Blocked; Medium/Low carried with a reason.

## Part C — documentation and version

- `CHANGELOG.md` **`[5.0.0] - <date>`**, **BREAKING** first: `POST /domains`, `POST /ports`,
  `DELETE /rules`, `PATCH /rules/status` now return `202 {status, operation_id}`; 404 `RULES_NOT_FOUND`
  and 207 partial results are now asynchronous outcomes visible only in the Python service log; rule IDs
  must be 1–2147483647. Then Added / Changed / Security.
- Version `5.0.0` in `node-service/package.json` (and the lockfile's root entry) and wherever else the
  version appears (grep `4.0.0`).
- `README.md`, `AGENT.md`, `docs/TESTING.md`, `docs/API_EXAMPLES.md`, `docs/SECURITY_AUDIT.md`
  consistent with the code: grep for every name/number changed in 19–24.
- Migration analysis: every row marked with the spec that implemented it.
- **Broker runbook `docs/BROKER_SETUP.md`** (written with the user during H4, 2026-11-22): keep it true
  to the code at the end of the phase — re-check every claim in its sections 2 and 4 against the code
  (`assertExchange` line, the passive check and its error text, the 503 for an unroutable publish) and
  fix any drift; link it from `README.md`; and correct `README.md:241`, which still says the production
  queue was created by hand — it does not exist on 2026-11-22 (most likely expired, see the runbook §3).
- **Closing section of `docs/plans/project9-ralph-plan.md`** ("How the loop actually went"), like P8's:
  per spec — passes, what each review found, why the loop missed it; what to keep; what to change.
  Must include the spec 19 incident (a widened shared type changed the frozen handler's behaviour; one
  red test was silenced by changing its input) and whether the "Frozen code stays frozen" rule + the
  outcome table caught anything in specs 20–24 — honestly, including "it never fired".
- **The post-Project-9 list** (memory: the briefs bind until Project 9 is done, then the carried fixes
  get made): a section in the plan listing every carried item from `ralph/fix_plan.md` with its severity
  and the order agreed with the user (authentication and ownership first, then not losing valid
  messages, limits on `values`/ids, rate-limiter order and error codes, logger safety). List only — do
  not start them.

## Part D — Criteria self-check

`Brief task | Status | Evidence` for Tasks 0–7 (7 optional: done or "skipped by the user").

## Acceptance criteria — commands

1. ☐ Specs 19–24 all Reviewed (paste the lines); outstanding items listed or "none".
2. ☐ `docs/ARCHITECTURE.md` with items 1–6; every quoted `file:line` re-checked (paste the `sed -n`
   commands and their first lines); the Mermaid block renders (paste the fenced block header; no
   syntax error in a Mermaid CLI/preview if available, else note it).
3. ☐ Part B: three audit outputs + twelve rows with commands and counts + history secret count.
4. ☐ CHANGELOG 5.0.0 with BREAKING; `grep -rn "4\.0\.0"` outside CHANGELOG history → 0 (paste).
5. ☐ Docs grep table: every changed name/number, before/after counts.
6. ☐ Closing section and post-P9 list in the plan.
7. ☐ Part D table, no ⚠️/❌ without a named follow-up.
8. ☐ Full gates G3 green incl. mypy, no new warnings; `scripts/test-all.sh` green; G1–G10 in the log.

## If blocked

Any earlier spec not Reviewed, spec 23 Part B unrecorded, a Critical/High finding → "Blocked"; stop
without the promise.
