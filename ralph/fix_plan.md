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
# implement — fresh terminal session (Sonnet 5)
/ralph-loop:ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "<PHRASE>" --max-iterations <N>

# review — fresh VS Code chat (Opus 5.5)
Review spec NN per ralph/REVIEW.md.
```

---

- **12** — Task 2a: alembic owns the schema → `ralph/specs/12-task2a-alembic-schema.md`
  Promise: `<promise>SCHEMA-OWNERSHIP-COMPLETE</promise>` · max iterations 30
  - [x] Implemented (Sonnet) — re-run 2026-11-01 addressed R1+R2 (commit 18d9775); awaiting re-review
  - [ ] Reviewed (Opus)
  - **Review findings (2026-11-01)** — each is an extra acceptance criterion for the re-run. Everything
    else in spec 12 reproduced and does **not** need redoing: re-run only what these touch, plus the
    gates (`pytest tests/unit`, full `pytest`, `alembic current`).
    - **R1. New deprecation warning.** `python -m pytest tests/unit -q -rw` shows, from
      `test_expected_schema_head_reads_the_shipped_migrations`: `alembic/config.py:604:
      DeprecationWarning: No path_separator found in configuration; falling back to legacy splitting
      on spaces, commas, and colons for prepend_sys_path. Consider adding path_separator=os to
      Alembic config.` Spec 12 introduced it (the suite had no warnings before).
      **Done when:** `alembic.ini` sets `path_separator = os`; `python -m pytest tests/unit -q -rw`
      reports **no warnings**; `python -m alembic current` (run exactly as AGENT.md documents, no
      `PYTHONPATH`) still prints `0002_processed_operations (head)`.
    - **R2. `migrations/env.py` builds its engine without a connect timeout.** It calls
      `create_engine(load_settings().DATABASE_URI)` directly, bypassing `main.db.build_engine`, which
      sets libpq `connect_timeout` (5 s) for exactly this reason: without it an unreachable host makes
      the command *hang* for the OS TCP timeout instead of failing (the integration suite hit this in
      Project 6). An operator running `alembic upgrade head` against a wrong host gets a silent hang.
      **Done when:** `env.py` builds the engine through `main.db.build_engine(settings)` (one place
      for connection options; it also logs only the redacted URI), and with `DB_HOST` pointed at an
      address where nothing answers (e.g. `DB_PORT=1`) `python -m alembic current` **fails within
      ~10 s** with a connection error rather than hanging. Paste the elapsed time. Confirm the
      failure output contains no password (`grep -c` for the real password value's absence — print
      the count only).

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

- [x] Cut branch `feature/reliable-processing` from `feature/cloudAMQP-task` — done 2026-11-01
      (plan commit `e97393c`).
- [x] **`npm audit --omit=dev` returns 0** before spec 12 starts — done 2026-11-01 with a plain
      `npm audit fix` (no `--force`, `package.json` untouched, lockfile only): `body-parser` 2.3.0 →
      2.4.0, `qs` 6.16.0 → 6.17.1, `zod` 4.4.3 → 4.6.7, plus in-range dev-tooling updates (jest 30.5.x).
      `express` stays 5.2.1 — its own range already accepts `body-parser` 2.4.0. Gates after:
      `npm audit --omit=dev` **0**; full `npm audit` 35 dev-only (4 low, 31 moderate, **0 high/
      critical**; was 27 incl. 3 high); `tsc` clean; lint 0 errors / 5 pre-existing warnings;
      `npm test` 233 passed.
- [ ] Docker Desktop running at the start of each session.
- [ ] Before spec 17: the queue `noammazouz.rules` is **empty** and still bound to `firewall.commands`
      on `noammazouz.rule.create` (28-day idle expiry — CloudAMQP policy `zmwpncyb-max-length`).

## Blocked

Awaiting review of spec 12

Nothing else currently. (The 2026-11-01 audit-gate block below is **RESOLVED** — kept as a record.)

- **RESOLVED 2026-11-01 by the user's decision: `npm audit fix` (non-breaking).** The loop's
  reading that `body-parser`/`qs` needed "a different express line" was mistaken: `express@5.2.1`
  depends on `body-parser@^2.x`, so `npm audit fix` updated them in place without touching
  `express`. Lesson for the next iteration: check `npm audit fix --dry-run` before concluding a
  transitive advisory is not fixable. See the prerequisites section for the measured gates.
- **2026-11-01 — Spec 12 cannot start: pre-loop gate `npm audit --omit=dev` is not 0.**
  Ran `npm audit --omit=dev` in `node-service/`: **3 production advisories** — `body-parser@2.3.0`
  (high, DoS via trailing bytes after a compressed body, GHSA-27r3-jxmh-p828), `qs@6.16.0`
  (moderate, DoS via `arrayFormat: 'comma'`, GHSA-6pq8-jhm2-2vcw), `zod@4.4.3` (high, memory
  exhaustion on oversized constrained collections, GHSA-mrhx-c7xc-m3w5). Matches the plan's
  2026-11-01 measurement exactly (`docs/plans/project8-ralph-plan.md`, "Where the code stands
  today" and prerequisite #2) — not a regression, still unresolved.
  Ran `npm ls body-parser qs zod` to check whether `npm audit fix` (non-breaking) clears it:
  `body-parser@2.3.0` and `qs@6.16.0` are **transitive, pulled directly by `express@5.2.1`** (the
  installed `express` version itself depends on exactly these vulnerable versions) — not
  independently upgradable without forcing a different express line. `zod@4.4.3` is a **direct**
  dependency declared `^4.4.3`; `^4.4.3` already permits `4.6.6` (the fixed version) under semver,
  so that one looks like a plain non-breaking bump, but spec 12's instruction is explicit: this gate
  is listed as a **human pre-loop prerequisite** precisely because Project 7 learned that a loop
  deciding dependency-version judgment calls on its own is how gates get explained away. I did not
  run `npm audit fix` or edit `package.json`.
  What's needed: a human decision on (a) whether to bump `zod` to `^4.6.6` now, and (b) how to
  handle `body-parser`/`qs`, which are express's own transitive pins — wait for an express patch,
  or evaluate a forced upgrade's blast radius. Spec 12 (and every later spec in this phase) is
  blocked until `npm audit --omit=dev` returns 0. Stopping without the completion promise.

Append here when an item cannot proceed: what you tried, the exact error, and what you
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

### Added by spec 12 (2026-11-01)

- **Python on Windows rewrites LF files as CRLF** when edited via text-mode `open(...).write` -
  use `newline=''` (or the Edit tool). The repo is `eol=lf`; CRLF makes prettier report one error per line.
- `main/__main__.py` holds `check_schema_is_current` / `expected_schema_head`; spec 13+ can rely on
  the consumer refusing to start below head. `ProcessedOperationRow` exists in `models.py`, unused until spec 13.
- Schema-diff helper (scratchpad, not committed) = recreate scratch DB, `alembic upgrade head` with
  `POSTGRES_DB_DEV=firewall_schema_check`, `pg_dump` both, drop `alembic_version`/`drizzle` blocks, `diff`.

### From the spec 12 review (2026-11-01)

- **`pg_dump` 18 writes a random `\restrict <token>` / `\unrestrict <token>` pair per dump.** Any
  schema diff must strip those two lines or it is never empty. The review's independent diff
  (`pg_dump --schema-only --no-owner --no-privileges -N drizzle -T alembic_version`) matched
  194/194 lines apart from those tokens.
- **Carried forward, not sent back:** `check_schema_is_current` maps *any* `SQLAlchemyError` to
  `DATABASE_SCHEMA_OUTDATED`, so a database that drops between `wait_for_database` and the check
  tells the operator to run `alembic upgrade head` when the real problem is connectivity. Fails
  safe (the service still refuses to start); the window is milliseconds. Spec 18's audit may
  revisit the wording.
- Production dependency tree is byte-identical across spec 12 (the 11k-line lockfile diff is all
  dev tooling: `drizzle-kit` and its `esbuild` tree). Dev-only audit 35 → 31.

### Protocol tightened (2026-11-01) — applies from the next pass on

- `ralph/PROMPT.md` now has a **mandatory gate checklist G1–G10** (G6 = full Security Audit: `npm
  audit` full + `--omit=dev`, `pip-audit`, all 12 `FIREWALL_RULES.md` categories) for **every pass**,
  re-runs included; every spec 12–18 gained criterion **G** for it. Deferring the audit is a
  guaranteed send-back.
- `ralph/REVIEW.md` is rewritten as §0–§8 (preflight, re-run, hunt, **own 12-row audit**, rules
  compliance, criteria table vs the PDF, spec-17 human steps, verdict + What/Why/Best-practice).
- **Spec 12's pending re-review must use the new protocol.** Known going in: the re-run's log says
  the Security Audit was deferred to spec 18 (now gate G6 / criterion G), and the first review
  skipped `pip-audit` and the 12-row table.
