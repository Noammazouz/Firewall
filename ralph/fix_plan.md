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
  - [x] Implemented (Sonnet) — re-run #2 done: R3 (G1–G10 + audit in log) and R4 (two-row test) addressed
  - [x] Reviewed (Opus) - third review 2026-11-01: PASS (R1-R4 verified; see AI log)
  - **Re-review findings (2026-11-01, second review, REVIEW.md §0–§8)** — R1 and R2 are **verified
    fixed** (no warnings in `pytest tests/unit -q -rw` / `pytest -q -rw`; `DB_PORT=1 alembic current`
    exit 1 in 12 s on localhost (::1 + 127.0.0.1, 5 s each), 7 s on a black-holed host, password count
    0). Everything else in spec 12 reproduced again (criteria 1–16, see the review entry in
    `docs/AI convestion.txt`). **Do not redo the code work.** The re-run is only R3 + R4 + the gates:
    - **R3. Security Audit and gate checklist missing (automatic finding, REVIEW.md §4a; spec 12
      criterion G).** The re-run's log entry ("Spec 12 re-run: review findings R1 + R2") has no G1–G10
      table and no Security Audit section — only `Security: no new dependency, no new input path`.
      The first pass's audit section also lacks per-row evidence: seven categories are "no change"
      with no grep or diff hunk, and full `npm audit` / `--omit=dev` are not in the audit section.
      Evidence: `git show 18d9775 -- "docs/AI convestion.txt" | grep -c "G6\|ReDoS"` → 0.
      **Done when:** a new log entry for this pass reproduces PROMPT.md's **G1–G10** with evidence on
      every line, and G6 contains `npm audit` (summary line), `npm audit --omit=dev`,
      `pip-audit -r requirements.txt`, **plus all 12 `FIREWALL_RULES.md` categories, scoped to the
      whole spec diff `a019ac3..HEAD`**, each row with its own grep/diff evidence and a severity for
      anything found. Writing "no change" without the grep that shows it does not count.
    - **R4 (Low). The schema check's "exact match" is untested.** Mutation `if versions != [head]:` →
      `if head not in versions:` in `src/main/__main__.py` leaves `tests/unit/test_main_entrypoint.py`
      at **9 passed**: no test has an `alembic_version` holding two rows. The real code is right (the
      reviewer's live run with rows `0002_processed_operations` + `0001_baseline` exited 1), but the
      test suite would not notice if it broke. **Done when:** a unit test feeds
      `["0002_processed_operations", "0001_baseline"]` and expects `DATABASE_SCHEMA_OUTDATED`; the
      mutation above turns it **red** (paste), reverting turns it **green** (paste); the counts
      become 134 unit / 141 Python / 374 overall with the arithmetic reported, and **every doc that
      states 133/140/373 is updated** (`grep -rnE "\b(133|140|373)\b" README.md AGENT.md
      docs/TESTING.md scripts/` — paste the before/after hits).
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
  - [x] Implemented (Sonnet) - first pass 2026-11-01 (AI log "SPEC 13"); re-run 2026-11-01 fixed R1 + R2 (AI log "SPEC 13 RE-RUN")
  - [x] Reviewed (Opus) - second review 2026-11-01: PASS (R1, R2 verified fixed; see AI log)
  - **Review findings (2026-11-01, REVIEW.md §0-§8)** - all code, gates and the 12-row audit
    reproduced (Python 142 unit / 153 total, Node 233, pip-audit clean, npm audit prod 0; mutations
    M1-M3 red; a 6-thread same-operation_id run gave 1 applied + 5 duplicate and 1 row). **Do not redo
    the code.** The re-run is docs only, plus the G1-G10 table and the full audit in a new log entry:
    - **R1. `docs/TESTING.md` per-file table and tree are stale.** `pytest --collect-only -q` per file:
      `test_rabbitmq_handler.py` 33 (doc says 29), `test_postgres_rule_repository.py` 7 (doc 6),
      `test_rabbitmq_handler_integration.py` 4 (doc 1), `test_main_entrypoint.py` 10 (doc 9, left over
      from spec 12), and `test_apply_create_rules_command_use_case.py` (4) is in neither the table nor
      the tree; the tree's `fixtures/` lists only `fake_rule_repository.py` (add
      `fake_processed_operation_repository.py` and `fake_session.py`). **Done when:** the table rows
      and the tree match `pytest --collect-only -q | grep :: | cut -d: -f1 | sort | uniq -c` (paste it)
      and the rows sum to 153.
    - **R2. `README.md` still describes the old write path.** Line 158 `PostgresRuleRepository -> INSERT
      -> commit -> ack`; line 122 lists only `PostgresRuleRepository`; line 129 omits the ledger and the
      duplicate-is-acked rule. **Done when:** 158 shows the real path (ledger insert-first + rules
      insert in ONE transaction, commit, then ack; a duplicate is acked without touching `rules`),
      122 names `PostgresProcessedOperationRepository`, and 129 mentions the ledger. Paste
      `grep -nE "PostgresRuleRepository|commit -> ack" README.md` before and after.

- **14** — Tasks 1, 3, 4 (Python): classification, requeue-once, pause/resume → `ralph/specs/14-task1-3-4-failure-handling.md`
  Promise: `<promise>FAILURE-HANDLING-COMPLETE</promise>` · max iterations 30
  - [x] Implemented (Sonnet) - first pass 2026-11-01 (AI log "SPEC 14"); re-run 2026-11-01 fixed R1 + R2 (AI log "SPEC 14 RE-RUN")
  - [x] Reviewed (Opus) - second review 2026-11-01: PASS (R1, R2 verified fixed; see AI log)
  - **Review findings (2026-11-01, REVIEW.md §0-§8)** - every criterion 1-16, all gates and the
    12-row audit reproduced (Python 169 unit / 180 total, Node 233, pip-audit clean, npm audit prod 0;
    mutations a, b, c, d, e, f red). **Do not redo the code that works.** Re-run = R1 + R2 + the
    gates + a new log entry with G1-G10 and the full audit (G6):
    - **R1 (Low). The "stop requested while re-consuming" guard is untested.** Mutation: in
      `consumer.py` `_pause_until_database_returns`, change the `if self._stopping:` that follows
      `queue.consume(...)` to `if False:` -> `pytest tests/unit -q -x` still **169 passed**. That
      guard is what stops a shutdown that lands during `consume()` from leaving a live consumer tag.
      **Done when:** a unit test makes `consume` wait (e.g. on an `asyncio.Event`), calls `stop()`
      while it waits, lets it finish, and asserts the new tag was cancelled and `consumer.resumed`
      was **not** logged; the mutation above turns it **red** (paste), reverting turns it **green**
      (paste).
    - **R2 (Medium). A pause that fails leaves the consumer deaf, and nothing restarts it.** If
      `queue.cancel` or `queue.consume` raises a `CONNECTION_EXCEPTIONS` error during a pause, the
      pause logs `consumer.pause_failed` and *ends*; the service keeps running but consumes nothing
      until someone restarts it. The implementer's note says the robust connection "normally
      restores consumers on reconnect" - it does not here: `aio_pika/robust_queue.py:193`
      (`RobustQueue.cancel`) pops the tag from `_consumers` before the RPC, and a failed `consume`
      is never stored. Task 4 bullet 3 asks that the command "can eventually complete" after
      PostgreSQL returns. The `pause_failed` and `pause_crashed` branches have no test.
      **Done when:** a pause that hits a connection error during cancel or re-consume does **not**
      end with a deaf consumer - it keeps waiting out the **same fixed interval** and tries again
      until it resumes or `stop()` is called (still no counter, no growing sleep, no new queue);
      a unit test using a fake queue whose `consume` raises `ConnectionError` once and then
      succeeds ends with `consumer.resumed` and a consumer tag; a second test shows `stop()` during
      such a failing pause still returns promptly. Mutate (make the loop end on the first
      connection error again) -> the first test goes **red** (paste), revert -> green (paste). If
      you read the brief differently, write it under "Questions" instead of deciding silently.
    - **Gates for the re-run:** counts are re-measured, not guessed: `pytest --collect-only -q`
      per file, `tests/unit` and the full suite, then **every doc that states 169 / 180 / 413**
      (`grep -rnE "\b(169|180|413)\b" README.md AGENT.md docs/TESTING.md scripts/` - paste the
      before and after hits, and update the TESTING.md per-file table and the sum).

- **15** — Task 4 (Node): broker unavailable → degraded start and 503 → `ralph/specs/15-task4-node-broker-unavailable.md`
  Promise: `<promise>NODE-DEGRADED-COMPLETE</promise>` · max iterations 25
  - [x] Implemented (Sonnet) - first pass 2026-11-01 (AI log "SPEC 15"); sent back R1; re-run 2026-11-01 fixed R1 (AI log "SPEC 15 RE-RUN")
  - [x] Reviewed (Opus) - second review 2026-11-01: PASS (R1 verified fixed; see AI log)
  - **Review findings (2026-11-01, REVIEW.md §0-§8)** - every criterion 1-15, all gates and the
    12-row audit reproduced (Node 250 / 19 suites, Python 173 unit / 184 total, pip-audit clean,
    npm audit prod 0; mutations a-g red; real process: degraded warn + 503 in 0.058 s, empty
    `RABBITMQ_QUEUE` exits 1 before any connect). **Do not redo the code that works.** Re-run = R1 +
    the gates + a new log entry with G1-G10 and the full audit (G6):
    - **R1 (Medium). A failed connection attempt leaks the connection it opened.**
      `openChannel`'s `catch` sets `this.connection = null` / `this.channel = null` but never closes
      the connection that `connect()` returned. Probe (mocked amqplib, throwaway test): (P1)
      `assertExchange` rejects, two publishes -> `connect` called 2x, `connection.close` called
      **0x**; (P2) `createConfirmChannel` rejects -> `close` called **0x**; (P3) `close()` while a
      connect is in flight, then the connect resolves -> the publish *resolves* after shutdown and the
      late connection is never closed. Before this spec the flaw ran once at startup and the
      process exited; now it runs **once per request** while the broker half-works (exchange exists
      with different arguments -> PRECONDITION_FAILED; channel limit; permissions), so each POST
      leaks an open AMQP connection until the broker's connection limit is hit, after which even a
      repaired broker refuses us until Node is restarted.
      **Done when:** (1) when any step after `connect()` succeeds fails (`createConfirmChannel`,
      `assertExchange`), the attempt closes the connection it opened (close errors swallowed, nothing
      from the error logged) before throwing the same fixed `ServiceUnavailableError`; (2) a
      connection/channel obtained by an attempt that settles **after** `close()` was called is closed
      and `publish()` rejects with `ServiceUnavailableError` instead of publishing; (3) unit tests:
      `assertExchange` rejects -> `mockConnection.close` called once and the next publish makes a new
      attempt; `createConfirmChannel` rejects -> same; `close()` during an in-flight connect ->
      publish rejects and `mockConnection.close` called once. Mutate (drop the close in the catch) ->
      the first two go **red** (paste), revert -> green (paste); the counts become 250 + N with the
      arithmetic reported and **every doc that states 250 / 434 / 22** (`grep -rnE "\b(250|434)\b"
      README.md AGENT.md docs/TESTING.md scripts/` and the TESTING.md publisher row) updated, before
      and after hits pasted. Still no timer, no loop, no `recovery` option.

- **16** — Task 5: the reliability test suite → `ralph/specs/16-task5-reliability-tests.md`
  Promise: `<promise>RELIABILITY-TESTS-COMPLETE</promise>` · max iterations 20
  - [x] Implemented (Sonnet) - first pass 2026-11-02 (AI log "SPEC 16"); sent back (R1); re-run 2026-11-02 fixed R1 (AI log "SPEC 16 RE-RUN")
  - [x] Reviewed (Opus) - second review 2026-11-02: PASS (R1 verified fixed; see AI log); third review 2026-11-04, on request: PASS, no findings
  - **Review findings (2026-11-02, REVIEW.md §0-§8)** - criteria 1-14, all gates and the 12-row
    audit reproduced (Node 256 / 20 suites, Python 173 unit with the db DOWN / 192 total, pip-audit
    clean, npm audit prod 0, test-all.sh exit 0, `rules`/`processed_operations` 2/24 before and after
    every run; mutations M1, M2, M3, M3b, M5, M6, M7b, N4a, N4b, N5, N6 all red). **Do not redo the
    tests that work.** Re-run = R1 + the gates + a new log entry with G1-G10 and the full audit (G6):
    - **R1 (Low). The outage engine does not set `connect_timeout` low, and the test says it is
      instant.** The spec's bullet 5 row says "`127.0.0.1:1` (nothing listens - `OperationalError`
      fast; **set `connect_timeout` low**)". `_handle_with_unreachable_database` uses `build_engine`
      unchanged (5 s), and the comment above `_UNREACHABLE_HOST` says "the connection is refused at
      once". On this host it is not: `pytest tests/integration/test_reliability.py --durations=8` ->
      `5.20s ... test_bullet2b_...`, `5.11s ... test_bullet5_...` (every other test <= 0.10 s). A raw
      socket to `127.0.0.1:1` is refused after **2.06 s** (Windows retries after RST); psycopg with
      `connect_timeout=5` fails at **5.01 s** with "timeout expired", with `=2` at **2.02 s**, with
      `=1` at **2.03 s** (libpq's floor is 2). Neither done nor written down in the log - PROMPT.md:
      "if you notice [a requirement] in prose with no box, do it anyway and say so".
      **Done when:** (1) the outage engine is built in the test with `connect_timeout` 2 (no
      production change, no URL or password literal in the file - derive it from `dead_settings`
      as now, e.g. `create_engine(dead_settings.DATABASE_URI, connect_args={"connect_timeout": 2})`,
      and log nothing but the redacted URI if anything); (2) the comment says what actually happens
      (refused after ~2 s of retries on Windows / at once on Linux, libpq may report it as a timeout;
      either way an `OperationalError`); (3) `--durations=8` pasted, both outage tests **<= 2.5 s**;
      (4) the 8 tests still pass and M5 (`is_temporary_database_error` returns `False`) still turns
      bullet 2b and bullet 5 **red** (paste), revert -> green (paste); (5) `grep -c` of the real
      `POSTGRES_PASSWORD` in the file -> 0 (print the count only). Counts do not change (192).

- **17** — Tasks 0, 1, 3, 4 live, against the real broker → `ralph/specs/17-task0-1-3-4-live-failures.md`
  Promise: `<promise>LIVE-FAILURES-COMPLETE</promise>` · max iterations 25
  - [x] Implemented (Sonnet) - Part A run live 2026-11-04 (AI log "SPEC 17"); Part B human UI checklist outstanding
  - [x] Reviewed (Opus) - first review 2026-11-04: PASS; Part A re-run live, Part B items 1-5 observed with the user (see AI log)

- **18** — Task 6 + close-out: architecture, security audit, docs, 4.0.0 → `ralph/specs/18-task6-closeout.md`
  Promise: `<promise>PROJECT8-COMPLETE</promise>` · max iterations 25
  - [x] Implemented (Sonnet) - first pass 2026-11-04 (AI log "SPEC 18"); re-run fixed R1 + R2; re-run #2 2026-11-04 fixed R3-R5 and part of R6 (AI log "SPEC 18 RE-RUN 2"); sent back (R7, R8) by the third review 2026-11-04; re-run #3 2026-11-04 fixed R8 and most of R7 (AI log "SPEC 18 RE-RUN 3"); sent back (R9, R10) by the fourth review 2026-11-04; re-run #4 2026-11-04 fixed R9 + R10 (AI log "SPEC 18 RE-RUN 4")
  - [x] Reviewed (Opus) - fifth review 2026-11-04: PASS (R9, R10 verified fixed; see AI log). Open for the user, none blocking: see "For the user" under Questions
  - **Fourth-review findings (2026-11-04, REVIEW.md §0-§8)** - R8 is **verified fixed**. R7 is fixed on rows 1-6, 8, 9, 10 and 11:
    every one of those commands was pasted as written from the repo root and printed what the log says. What remains of it is R9.
    Every gate reproduced (Node 256 / 20 suites, Python 173 unit / 192 total, pip-audit clean, npm audit prod 0, both `test-all`
    scripts exit 0, current-password counts 0 / 0 / 0 / 0, `rules`/`processed_operations` 2/24 before and after; mutations M1 22 red,
    M2 7 red, reverted 63 green). All of chapter 8's tasks are met. **Do not redo Task 6, R1-R6, R8, any code, or any audit row
    other than as a fresh G6 run.** The re-run is one sentence in `AGENT.md` and a new log entry.
    - **R9 (Low, audit text). G6 row 12 says "fixed texts" for messages that hold the HTTP client's input, so row 12 and row 7 do
      not equal their commands' output** (R7's done-when). Re-run 2 had this right ("logs a domain error's message"); re-run 3
      changed it to `errorHandler.ts:12-42 log domain error messages (fixed texts)`, the same mistake R7 named for `INVALID_MESSAGE`.
      `IPv4Address.ts:8` is `` `Invalid IPv4 address: ${ip}` ``; `Domain.ts:10` and `Port.ts:12` also embed the value. Real process
      (`PORT=3010`, dead `CLOUDAMQP_URL`, dev format), one POST whose value holds a newline:
      ```text
      2026-11-04 16:52:48 [warn] : Invalid IPv4 address: 999.1.1.1
      {"level":"error","message":"FORGED"} {"code":"INVALID_IPV4"}
      ```
      That is **two physical lines from an unauthenticated client**. A 90,000-character value gave a 90,075-character line (400;
      `express.json()`'s default 100 kb is the only bound). The shipped `Logger` with `IS_DEVELOPMENT` false writes one escaped
      JSON line, so the Project 7 audit's "JSON-encoded by winston" holds in production only. Python deliberately does not do this
      (`handler.py:157-159`: "may embed the rejected value (INVALID_IPV4 does), so for those the code alone is logged"). Row 12's
      "Operator-only" fits the `index.ts` lines, not this one. The command prints **22** hits and the row accounts for 15 (`errorHandler.ts:12-42`
      as a range); it does not mention `env.ts:448`, `errorHandler.ts:46` and `:51` (`:51` only in row 3), `connectWithRetry.ts:27` or
      the comments at `connectWithRetry.ts:10,12` and `RabbitMqCommandPublisher.ts:185`. Row 7 says "tests, specs only"; its command also
      prints `ralph/archive/project7-fix_plan.md`.
      **Done when:** a new G6 (run again, not quoted) has row 12 accounting for all 22 hits (a comment may be called a comment);
      states that `errorHandler.ts:12` logs the client's rejected value for `INVALID_IPV4`, `INVALID_DOMAIN` and `INVALID_PORT`, raw
      newline and all in the dev console format, one escaped line in production JSON, bounded only by the 100 kb body limit; pastes
      the two-line output above from its own run; names the contrast with `handler.py:157-159`; and gives it 🟢 Low, carried, with
      the reason (dev format only for forged lines, and it predates this phase: `git log -1 --format=%h -- node-service/src/domain/value-objects/IPv4Address.ts`
      -> `67b976f`). Row 7 names `ralph/archive/`. **No code change in this re-run**; the fix is a follow-up unless the user rules
      otherwise (see "From the spec 18 fourth review" below). The probe publishes nothing: an invalid IP is rejected before the
      publisher is called.
    - **R10 (Low). `AGENT.md:91` says "the 19 integration tests error out"; 18 do.** `docs/TESTING.md:154` has it right and names the
      test that passes. Reproduced: `DB_PORT=1 pytest -q` -> `18 failed, 174 passed in 201.81s`. **Done when:** the sentence says 18
      of the 19 fail and agrees with `docs/TESTING.md:154`; `grep -nE "19 integration tests error" AGENT.md` before (1) and after (0)
      is pasted.
    - **Gates for the re-run:** counts unchanged (256 / 173 / 192 / 448; say so after re-measuring); G1-G10 in a new log entry;
      `git diff --stat` shows docs only, no file under `src/`, `tests/` or `scripts/`; the plan's spec 18 row updated to 5
      implementations, 4 reviews, what the fourth found (R9, R10) and why the loop missed it (R9: the audit checked what each grep
      printed, never what the printed line's message is built from, and nobody ran the dev log format with a hostile value; R10: a
      total was checked against a number in the same sentence, not against the measurement in TESTING.md).
  - **Third-review findings (2026-11-04, REVIEW.md §0-§8)** - R3, R4 and R5 are **verified fixed**; R6 is fixed for row 12's
    `index.ts` and `connectWithRetry.ts` lines, and what remains of it is R7. Every gate reproduced (Node 256 / 20 suites,
    Python 173 unit / 192 total, pip-audit clean, npm audit prod 0, both `test-all` scripts exit 0, current-password counts
    0 / 0, `rules`/`processed_operations` 2/24 before and after; mutations M1 22 red, M2 4 red, reverted 63 green). All of
    chapter 8's tasks are met. **Do not redo Task 6, R1-R5, any code or any audit conclusion.** The re-run is one AGENT.md
    addition and a new log entry.
    - **R7 (Low, process). Five G6 rows still do not reproduce as written** (R6 asked for "the exact command on all 12 rows").
      No conclusion is wrong: the reviewer's own commands reached the same severity on every row.
      Row 1: `grep -c "safeParse|.parse(" IpController.ts` has no `-E`, so it prints **0**; the log says 1.
      Row 2: "2 regex sites". The command cannot see JavaScript regex literals; there are **4** sites (add `Domain.ts:28`,
      `env.ts:53`).
      Row 3: names `:65,:80,:110`; the command prints **5** (add `:120`, `:221`).
      Rows 4 and 7: contain a literal `...` in place of the path or pattern.
      Row 12: "Python logs ApplicationError code/message (fixed texts...)". `handler.py:159` logs `INVALID_MESSAGE`'s message,
      which holds the rejected message's field names (`handler.py:66`) and is unbounded (spec 17 note: a 5401-character line).
      **Done when:** a new G6 (run again, not quoted) has on all 12 rows a command that can be pasted and run from the repo
      root, with no `...` and with real paths, and each row's stated result equals that command's output. Row 1 prints 1
      (`grep -cE "safeParse|\.parse\("`). Row 2 finds all 4 sites (e.g. `grep -rnE "re\.(compile|match|fullmatch)|new RegExp|=
      /\^" python-rule-service/src node-service/src --include=*.py --include=*.ts` -> 4) with one line of ReDoS reasoning for
      each. Row 3 accounts for all 5. Row 12 states that `INVALID_MESSAGE` carries unbounded field names, Low, carried from
      spec 17.
    - **R8 (Low). Spec 18 Part C: `AGENT.md` does not say how to run the demo script.** Part C's `AGENT.md` row asks for "how
      to run the demo scripts". `AGENT.md:64-65` names `queue_status.py` and `publish_raw.py`, but not
      `demo_crash_before_ack.py`, whose own docstring opens "Task 1 demo". `git grep -n demo_crash_before_ack -- .
      ':!docs/AI convestion.txt' ':!ralph/'` -> only `CHANGELOG.md:45`, the plan and the script itself. It has no numbered box,
      and PROMPT.md says "if you notice one in prose with no box, do it anyway". Both earlier reviews missed it too.
      **Done when:** `AGENT.md`'s Python block has the command as the script's docstring gives it (`PYTHONPATH=src python
      scripts/demo_crash_before_ack.py`) and says, in one or two lines: consumer stopped first; exit 1 = crashed before ack as
      intended (a non-zero exit is the expected result), exit 2 = queue empty; run it twice to see `redelivered=False` then
      `True`. The grep above now also hits `AGENT.md`. The command is exercised only if it cannot take a message:
      `queue_status.py` pasted first; if `messages=0` run the demo and paste exit 2; otherwise do not run it and say so.
    - **Gates for the re-run:** counts unchanged (256 / 173 / 192 / 448; say so after re-measuring); G1-G10 in a new log entry;
      `git diff --stat` shows docs only, no file under `src/`, `tests/` or `scripts/`; the plan's spec 18 row updated to 4
      implementations, 3 reviews, what the third found (R7, R8) and why the loop missed it (R7: log commands were shortened
      after they were run, so the text was never run as written; R8: the requirement was a Part C table cell with no box, the
      same cause as spec 16 R1).
  - **Re-review findings (2026-11-04, second review, REVIEW.md §0-§8)** - R1 and R2 are **verified fixed**. Every gate
    reproduced (Node 256 / 20 suites, Python 173 unit / 192 total, pip-audit clean, npm audit prod 0, both `test-all`
    scripts exit 0, current-password counts 0 / 0, `rules`/`processed_operations` 2/24 before and after; ack-before-commit
    mutation 22 red, reverted 63 green). All of chapter 8's tasks are met. **Do not redo Task 6, the audit's conclusions,
    R1, R2 or any code.** The re-run is three doc fixes plus a new log entry. None of R3-R5 came from the last re-run;
    the first review should have caught them.
    - **R3 (Low). Criterion 12: layer subtotals are stale, so the breakdowns do not add up to the totals beside them.**
      `docs/TESTING.md:202` "Adapters and configuration - **80** tests": its own rows sum to 84, and 54+59+80+59 = 252 vs
      "256" at `:28`. `README.md:613` "256 Node tests", rows `:615-621` sum to **239**: `:617` E2E says 57 (measured 58:
      api 25 + ipPublishing 32 + negativeConfirm 1; brokerUnavailable's 1 is on `:620`), `:619` messaging says 26 (27),
      `:621` configuration says 26 (41). Measured with `npx jest --json` per file.
      **Done when:** the per-file counts are re-measured and pasted, and these commands print 84 and 256, each pasted
      before and after:
      ``awk -F'|' 'NR>=202 && NR<=211 && /^\| `/ {s+=$3} END {print s}' docs/TESTING.md`` and
      `sed -n '615,621p' README.md | grep -oE "[0-9]+ (HTTP )?tests?" | grep -oE "^[0-9]+" | awk '{s+=$1} END {print s}'`.
      Line numbers may move; if they do, adjust the ranges and say so.
    - **R4 (Low). `README.md:171` still says Node's npm scripts cover "migrations".** "build, test, lint, migrations":
      spec 12 removed them (`package.json` scripts: build start dev test test:watch test:coverage lint lint:fix format
      format:check db:seed test:connection). Greps by tool name cannot see the plain word.
      **Done when:** the sentence names only what the scripts do; `grep -nEi "migrat" README.md AGENT.md docs/TESTING.md`
      is pasted before and after and every remaining hit is about alembic.
    - **R5 (Low). Criterion 15: the closing table's spec 18 row is stale.** `docs/plans/project8-ralph-plan.md` still says
      `18 close-out | 1 (this pass) | pending review | -`. **Done when:** the row states the passes so far (3
      implementations, 2 reviews, final outcome in `ralph/fix_plan.md`), what each review found (R1-R2, R3-R6), and why
      the loop missed it (the greps searched old totals and tool names, never summed a subtotal, never searched by topic).
    - **R6 (Low, process). The re-run's G6 claims more than it did.** Its closing note says "every row above names its
      grep", and fix_plan asked for "12 rows each with its own command": rows 3, 8, 9 and 11 give file:line only. Row 12
      calls `index.ts:37,129,178` "startup messages for env errors": `:37` is `reportFatal` (full stack of an uncaught error
      to stderr), `:129` a broker close failure on shutdown, `:178` any startup failure. It calls `connectWithRetry.ts` a
      "sanitised formatter": `describeConnectionError` removes nothing, it guarantees a non-empty message. No conclusion
      was wrong (reviewer's probe with a fake password: 0 in message + stack + JSON for wrong password, dead port, bad host).
      **Done when:** a new G6 (run again, not quoted) has the exact command on **all 12** rows, and row 12 describes those
      lines as they are.
    - **Gates for the re-run:** counts unchanged (256 / 173 / 192 / 448; say so after re-measuring); G1-G10 in a new log
      entry; `git diff --stat` shows docs only, no file under `src/`, `tests/` or `scripts/`.
  - **Review findings (2026-11-04, REVIEW.md §0-§8)** - Task 6 (every quoted line number re-checked with `sed -n`,
    all 12 named tests exist), the 12-row audit, CHANGELOG `[4.0.0]`, both plans, 4.0.0, and every gate
    reproduced (Node 256 / 20 suites, Python 173 unit / 192 total, pip-audit clean, npm audit prod 0, the
    whole-tree + history password counts 0 / 0, the db-down run 18 failed / 174 passed in 192 s with no hang,
    `rules`/`processed_operations` 2/24 before and after). **Do not redo Task 6, the audit or the plans.** The
    re-run is two docs-only fixes plus a new log entry with G1-G10 and the full audit (G6, run again, not
    quoted from the first pass):
    - **R1 (Low). Criterion 12 does not reproduce: two script comments still carry old integration counts.**
      `grep -rnE "\b[0-9]+ (Python )?integration" scripts/` shows `scripts/test-all.sh:36`
      "required by the **6** Python integration tests" and `scripts/test-all.ps1:114` "required by the
      **11** Python integration tests". Measured: 19 (`pytest --collect-only -q`: 7 + 4 + 8). The first
      pass's stale-number grep (`233|135|128|368|...`) did not include 6 or 11, and its criterion-12 line
      says both scripts "all state 256 / 173 / 192 / 448 (19 integration)" - true at `test-all.sh:60` and
      `test-all.ps1:147`, false at these two lines.
      **Done when:** both comments say 19; `grep -rnE "\b[0-9]+ (Python )?integration|[0-9]+ tests are
      integration" scripts/ README.md AGENT.md docs/TESTING.md` is pasted before and after and every hit
      says 19; `git diff --stat -- scripts/` shows comment lines only (no behaviour change; paste it);
      `bash -n scripts/test-all.sh` exits 0 and `test-all.ps1` still parses (paste how you checked); the
      log entry names the grep pattern it used this time.
    - **R2 (Low). `README.md:258` still lists a `drizzle` config.** "so any edit - source, tests,
      lint/drizzle config - takes effect immediately": `drizzle.config.ts` was deleted in spec 12 and
      criterion 11's grep (`db:migrate|db:generate|drizzle-kit`) could not see it.
      **Done when:** the sentence names only files that exist (`ls node-service/` pasted);
      `grep -rniE "drizzle" README.md AGENT.md docs/TESTING.md` is pasted before and after and every
      remaining hit is `drizzle-orm`, `schema.ts` or the "database drizzle built" stamp wording.
    - **Gates for the re-run:** counts unchanged (256 / 173 / 192 / 448 - say so after re-measuring); the
      G1-G10 table and a fresh G6 (full `npm audit`, `--omit=dev`, `pip-audit`, 12 rows each with its own
      command, and the whole-tree + history password count) in a new log entry. No code changes.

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
- [x] Before spec 17: the queue `noammazouz.rules` is **empty** and still bound to `firewall.commands`
      on `noammazouz.rule.create` (28-day idle expiry — CloudAMQP policy `zmwpncyb-max-length`) — seen
      2026-11-04 in the spec 17 review (`messages=0`; binding in the user's screenshot).
- [x] **The dev Postgres password in `docs/AI convestion.txt`** (lines 4381, 4392, commit `3495dfa`; found in
      the spec 17 review) — rotated by the user and redacted 2026-11-04; old value rejected by the database
      (AI log "DEV DATABASE PASSWORD ROTATED"). Now 🟢 Low: the retired value stays in history, on three pushed
      branches of the private org repo, not on `main`; not rewritten.
- [x] **Confirm the old dev password was not used anywhere else.** The user confirmed 2026-11-04: "I didn't
      use it". History is not being rewritten; that stays the user's call.

## Blocked

(Spec 12 reviewed and passed 2026-11-01.) Spec 13 reviewed and passed 2026-11-01 (R1, R2 fixed). Spec 14 reviewed and passed 2026-11-01 (second review; R1, R2 fixed). Spec 15 reviewed and passed 2026-11-01 (second review; R1 fixed). Spec 16 reviewed and passed 2026-11-02 (second review; R1 fixed), passed again 2026-11-04 (third review, no findings). Spec 17 reviewed and passed 2026-11-04 (first review; Part B observed with the user). Spec 18 sent back 2026-11-04 (first review; R1, R2, docs only), re-run, sent back again 2026-11-04 (second review; R1, R2 fixed; R3-R6, all Low, docs and process), re-run, sent back a third time 2026-11-04 (third review; R3-R5 fixed, the rest of R6 is R7; R7, R8, both Low), re-run, sent back a fourth time 2026-11-04 (fourth review; R8 fixed, the rest of R7 is R9; R9, R10, both Low), re-run 2026-11-04 (AI log "SPEC 18 RE-RUN 4"), reviewed and passed 2026-11-04 (fifth review; R9, R10 fixed). (The 2026-11-01 audit-gate block below is **RESOLVED** — kept as a record.)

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

- **Spec 15 (2026-11-01): "Spec 08's tests must all still pass unmodified" vs the spec's own
  requirements.** Passing a second `connect` argument (socket `timeout`) makes
  `toHaveBeenCalledWith(URL)` fail, and a lazy reconnect in `publish()` makes "publishing before
  connect() has succeeded" succeed against a mock whose `connect` resolves. I changed the first to
  `mockedConnect.mock.calls[0][0]).toBe(URL)` (same claim) and gave the second a rejecting `connect`
  in its setup (assertions untouched). Reviewer: say if you read it differently.
- **Spec 15 criterion 10 asks for SIGINT shutdown lines.** SIGINT cannot be delivered to node on
  this Windows host (Git Bash `kill -INT`, a Python CTRL_C_EVENT harness both failed). I ran the same
  built dist in a throwaway Linux container and used `docker stop` (SIGTERM, same handler): 1 s,
  exit 0, "SIGTERM received, shutting down gracefully".
- **Spec 18 R9 (2026-11-04): the finding's list of codes does not match the measurement.** R9 asks the row to
  say `errorHandler.ts:12` logs the client's value for `INVALID_IPV4`, `INVALID_DOMAIN` and `INVALID_PORT`, "raw newline
  and all". Measured: true for the first two. `INVALID_PORT` cannot carry a newline over HTTP, and was not reached: `schemas.ts:17`
  (`z.number().int().min(1).max(65535)`) runs first and accepts the same range as `Port.isValid`. `INVALID_TYPE`
  (`RulesController.ts:55`, through the query string) does forge a line and was not named. Row 12 states what was measured.
  Reviewer: say if you read R9 differently.
  **Reviewer's ruling (fifth review, 2026-11-04):** the re-run is right and R9's list was wrong. Reproduced: `INVALID_TYPE` forges a line;
  a string with a newline, 70000, 1.5 and 0 all stop at the Zod schema, so `INVALID_PORT` is not reachable over HTTP.
- **For the user (2026-11-04), two related decisions, neither made by this loop; no code changed:**
  (Fifth review: decision 2 is re-graded 🟡 Medium, carried, see "From the spec 18 fifth review" below. Neither blocks Project 8.)
  (1) Should Node log the code alone for client-value errors, as `handler.py:157-159` does? (R9's carried Low.)
  (2) A malformed or oversized JSON body returns **500** and **skips the rate limiter**, because `server.ts:47` runs `express.json()`
  before `requestLogger` and `limiter`: 125 of 125 malformed requests got 500, including after the same IP was at 429, each writing about
  1.1 kB of error-level stack to the log. Fixing it means moving the limiter above the parser and mapping body-parser errors to 400/413,
  which changes `api.test.ts:334` (it pins the 500) - a deliberate test change, so yours to approve. `README.md:591` says malformed
  input is a 400; it is left alone until you rule, because the answer decides which side is wrong. Graded 🟢 Low (log volume, no data,
  no database work); it predates Project 8.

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

### From the spec 12 re-review (2026-11-01) — carried, not sent back

- **AGENT.md line 82 is stale (and so is the matching PROMPT.md note):** "With the database down, the
  full Python suite hangs … no connect timeout on the engine." `main/db.py` has had a 5 s libpq
  `connect_timeout` since Project 6, and since R2 alembic uses it too. Spec 12 didn't cause this.
  Spec 18 should re-measure the db-down behaviour and correct both docs.
- `migrations/env.py` calls `engine.dispose()` outside a `finally`. A failed migration skips it, but
  the CLI process exits straight away, so nothing leaks. 🟢 Low, cosmetic.
- `alembic` CLI failures print psycopg's traceback (host, port, "connection timeout expired") to
  the operator's stderr. It's an operator tool and the password count was 0, so this is acceptable.
  Don't wrap it.
- **Schema-diff helper trap (hit again by the reviewer):** if the scratch DB isn't created, both
  dumps are empty and `diff` exits 0. Assert each dump has >100 lines before trusting an empty diff.
- In Git Bash, `docker compose run … ls /app` gets its path rewritten to `C:/Program Files/Git/app`.
  Prefix the command with `MSYS_NO_PATHCONV=1`.
- Brief path corrected in PROMPT.md, REVIEW.md and the plan: the PDF is `instraction/chapter 8.pdf`,
  not `docs/chapter 8.pdf` (that file doesn't exist; PDFs are gitignored).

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

### Added by spec 13 (2026-11-01)

- Integration fixture IPs used beyond the assigned .41-.44: `203.0.113.45` and `.46` (repository batch-skip test). Spec 14+ should start from `.47`.
- `session.begin()` on a session that already autobegan raises; repository integration tests therefore commit with `_save_and_commit` rather than wrapping in `begin()`.
- `FakeSession` (tests/fixtures/fake_session.py) is class-based on purpose: `@contextmanager` re-raises through code that assigns `__traceback__`, which fails on the frozen-dataclass `ApplicationError`.
- The literal mutation "remove session.begin()" does not turn the FK-atomicity test red (an uncommitted session rolls back on close); mutating the ledger to commit on its own does. Reviewer: use that mutation.
- `_translate_error`'s DUPLICATE_RULE branch is unreachable through `save_many` now; leave or remove in spec 18.
- A reused operation_id with a different payload is acked as a duplicate (Low, by design of the brief).

### Added by spec 14 (2026-11-01)

- Counts now: Python 169 unit / 180 total, Node 233, overall 413. Integration fixture IPs: none added (.47 onward free).
- `redelivered` is a per-delivery flag, not a counter: "requeue once" means one extra attempt for an unexpected error.
- A pause whose cancel/re-consume hits a connection error logs `consumer.pause_failed` (field `stage`: cancel/resume) and keeps waiting the same fixed interval, retrying until it resumes or stop() (fixed in the spec 14 re-run, R2; aio-pika's RobustQueue does not restore a failed consume). Spec 17: watch for repeated `pause_failed` lines.
- `stop()` waits for an in-progress pause, up to the 5 s connect timeout if it is mid-probe.
- Unit tests that call `_on_message` directly must run it in its own task: it registers the current task as in flight, and `stop()` would wait on the test itself.

### From the spec 14 review (2026-11-01) - carried, not sent back

- **Deterministic `OperationalError`s are classified temporary** (plan ruling 9 says so). psycopg maps
  `ProgramLimitExceeded`, `QueryCanceled`, `InvalidPassword`, `InvalidAuthorizationSpecification` and
  `DeadlockDetected` to `OperationalError`. With a healthy `SELECT 1` the consumer pauses and resumes
  immediately, so a deterministic one requeues forever with no delay. 🟢 Low: IPv4 values cannot
  reach `ProgramLimitExceeded` and no `statement_timeout` is set. Spec 18's audit or Phase 9 may
  narrow the rule (e.g. look at `error.orig.sqlstate`).
- `consumer.py` imports `main.logger` (pre-existing, from Project 6/7); only the probe is injected.
- Mutation harness that worked on Windows: a `python -` heredoc that asserts `s.count(old) == 1`
  and rewrites with `newline=''`, then `git checkout -- <files>` after each run.
- `pdftoppm` is not installed, so the Read tool cannot render the brief PDF; `pdftotext` works.

### Added by spec 15 (2026-11-01)

- Counts now: Node 250 tests / 19 suites, Python 173 unit / 184 total, overall 434.
- After our own `close()`, `publish()` does NOT reconnect (`closed` flag; `connect()` clears it) -
  the existing "clears the handles even when closing failed" test relies on it.
- A lost *channel* closes its connection in the background; a late event from a replaced
  connection/channel is ignored by an identity check.
- Dev `backend` container holds port 3000; run the real-process check with `PORT=3010`.
- Windows host cannot send SIGINT to node from bash/python; use a Linux container + `docker stop`.
- Low: during an outage each POST makes one connect attempt of up to 5 s (timeout-bounded).

### From the spec 15 review (2026-11-01) - carried, not sent back

- **Accepted as written:** the two edits to existing publisher tests (`toHaveBeenCalledWith(URL)` ->
  `mock.calls[0][0]` toBe(URL); a rejecting `connect` in the "publishing before connect()" setup)
  - both forced by the spec's own requirements, logged under Questions, no assertion weakened.
  SIGINT could not be delivered on Windows; the Linux-container `docker stop` run is accepted.
- Windows trap: `node dist/main/index.js &` from Git Bash reports the shell's PID, not node's;
  `taskkill //F //PID $!` misses it. Find it with `netstat -ano | grep :PORT.*LISTENING` and check
  the listener count is 0 afterwards.
- `dotenv` re-reads the `.env.dev` file, so `unset RABBITMQ_QUEUE` does not unset it for node; set
  it to the empty string (`RABBITMQ_QUEUE=''`) to exercise the fail-fast path.
- Mutation set that worked for the publisher (all red): `if (true)` for single-flight, rethrow in
  `connectOrStartDegraded`, `reason.message` in the log, drop the identity check, drop the timeout
  option, drop the `closed` guard in `reportLost`, drop `this.closed = true`.

### From the spec 15 second review (2026-11-01) - carried, not sent back

- **L1 (Low) - spec 16 should add the test:** `ensureChannel`'s `if (this.closed)` guard
  (`RabbitMqCommandPublisher.ts:79`, "no reconnect after our own close()") is untested - changing it
  to `if (false)` leaves all 26 publisher tests green. Add: after `close()`, `publish()` rejects with
  `ServiceUnavailableError` and `connect` is not called again.
- **L2 (Low) - needs a user ruling, not decided by the loop:** a step that never settles after the TCP
  connect (`createConfirmChannel`, `assertExchange`, or - since the R1 fix - `connection.close()` on a
  silently dead socket) leaves the single-flight attempt pending forever, so every later POST hangs
  instead of answering 503. amqplib's `timeout` bounds only the socket connect. Bounding the rest
  needs a timer, which spec 15 forbids in the adapter. Spec 17: watch for a hanging POST; spec 18 may
  raise it.
- **L3 (Low) - process:** the spec 15 re-run's audit rows for Input Validation, Injection, Path
  Traversal, XSS and CORS were claims with no command. They were true (reviewer's greps in the log),
  but G6 wants the grep on every row, every pass.
- Counts now: Node 254 tests / 19 suites, Python 173 unit / 184 total, overall 438.
- Mutation set that worked for the publisher cleanup (all red): drop `closeQuietly(opened)`, drop the
  post-assert `if (this.closed)` (line 107, not line 79), make `closeQuietly` rethrow, drop `opened = connection`.
  Use `sed -i '<line>s/...'` with an explicit line number: `if (this.closed) {` appears three times.
- When a channel is closed by the broker (e.g. PRECONDITION_FAILED), its `error`/`close` events fire
  before `assertExchange` rejects, so the connection is closed twice (`releaseConnection` and
  `closeQuietly`). The second close is swallowed; harmless.

### Added by spec 16 (2026-11-02)

- Counts now: Node 256 tests / 20 suites, Python 173 unit / 192 total (19 integration), overall 448.
- Integration fixture IPs `.51`-`.56` used; spec 17 can start from `.57`.
- **Integration tests leaked rows**: the spec 13 happy-path handler test never deleted its
  `processed_operations` row (one leaked per run). Fixed in the test cleanup. Always compare
  `count(*)` of `rules` and `processed_operations` before and after the whole suite (psql in the db
  container: `docker compose ... exec -T db psql -U $POSTGRES_USER -d $POSTGRES_DB_DEV`).
- A permission classifier refuses `git checkout -- <dir>` as a mutation revert; revert with the inverse
  edit (helper in scratchpad) and confirm with `git diff --stat -- src`.
- Windows Python cannot read `/tmp/...` paths made in Git Bash; keep helper scripts in the scratchpad dir.
- Mutating `parse_ip_values` only turns bullet 3's `invalid-ipv4` case red; mutate `parse_command` for
  the malformed-json and schema-invalid cases.
- Spec 15 review note L1 (no reconnect after our own `close()`) is now tested.

### From the spec 16 review (2026-11-02) - carried, not sent back

- **The permanent-`SQLAlchemyError` branch is covered by fakes only.** Mutation: that branch's
  `nack(requeue=False)` -> `ack()` leaves `test_reliability.py` at 8 passed (the FK failure there
  surfaces as an `ApplicationError`, not a raw `IntegrityError`); two unit tests in
  `test_rabbitmq_handler.py` go red. Guarded, just not against the real database. Low.
- **Whole-table `count(*)` checks (bullet 1b, bullet 3) assume nobody else writes to the dev DB.**
  Spec 17 runs the real consumer: do not run the integration suite while `python-rule-service` is
  consuming, or those tests can fail spuriously.
- Mutation-form note: "ack before `to_thread`" that also *removes* the final ack gives 5 red
  (bullet 2 stays green); leaving the final ack in (double ack) gives 6. Both turn bullet 1 red.
- `_ledger_count` / `_cleanup` exist in both handler integration files (different signatures:
  session vs factory). Two copies, below the 3+ extraction threshold; a third copy -> `conftest.py`.
- Harness that worked (Windows): byte-exact replace asserting `count(old) == 1`, restore the original
  bytes in `finally` and assert they match; subprocess output needs `encoding="utf-8",
  errors="replace"` (cp1255 console otherwise crashes the reader thread).

### From the spec 17 review (2026-11-04) - carried, not sent back

- **The dev Postgres password was committed** in `docs/AI convestion.txt` (🟡 Medium when found; rotated and
  redacted 2026-11-04, see the human prerequisites). Not from spec 17. Earlier audits missed it because
  they counted the password only in the files each spec changed. The retired value stays in history, so
  do not treat it as a new leak. **Spec 18's audit must search the whole tree and history for the current
  value, counts only:** `git grep -c -F -e "$POSTGRES_PASSWORD" -- .` and
  `git log --all --format=%h -S"$POSTGRES_PASSWORD"`. Never print a `blame` or matching line unmasked: the
  reviewer's did, and it showed 2 characters of the value.
- **🟢 Low - `_silence_client_loggers` is in 3 scripts** (the 3+ threshold). The implementer's G7 promised
  a note and wrote none. Spec 18 may extract it to a shared `scripts/` helper; a fourth script that forgets
  it could log the broker URL.
- **🟢 Low - rejected field names reach the log unbounded.** A 5000-character key gave a 5401-character
  `message.rejected` line. Newlines and control characters are escaped (no forged lines). Needs broker
  publish rights. Spec 18 may cap `detail`; it belongs with the carried "Unbounded sizes" note.
- **Ruling on S3's evidence wording:** the spec says the log shows `requeue=False`; the log has `outcome=rejected`
  and no such field. Accepted, because the behaviour is proven: one delivery each, `redelivered=True` count 0,
  queue at 0. The implementer should have stopped per the spec's "If blocked" text; it recorded the mismatch and
  continued, which cost nothing here.
- **A pause can deliver once more.** S4b's message arrived a second time 0.2 s after `consumer.paused`, as the
  implementer noted; reproduced twice (three deliveries in total). Harmless, and worth a sentence in Task 6.
- Process (🟢 Low): the implementer's audit rows 2, 6, 8 and 9 cite no real command, as in specs 15 and 16.
- **Live mutations that worked:** temporary branch `nack(requeue=False)` + S4b, and `ack()` right after
  `message.received` + S1a. Both lose the message. `src/` is bind-mounted, so `docker compose restart` picks them up.
- **Live-run traps:** `docker compose pause db` allows about 5 s before `connect_timeout` fires, so poll the log and
  kill at once. In the CloudAMQP UI the exchange page has **two** Routing key boxes: Add binding's is above Publish
  message's, and a key in the wrong one gives "published, but not routed".
- Dead address and wrong password both give Node's 503 (0.04 s and 0.91 s). No hanging POST (spec 15 L2 not seen).
- The UI shows a consumer timeout of 7200000 ms (2 h): a delivery held unacked for longer would have its channel closed.

### From the spec 18 review (2026-11-04) - carried, not sent back

- **Stale-count greps must be built from the measured numbers, not from the old ones.** Spec 18's grep looked for the
  *previous* totals (233, 135, ...) and so missed "6" and "11" in script comments. Search by *topic* instead:
  `grep -rnE "\b[0-9]+ (Python )?integration" scripts/ README.md AGENT.md docs/TESTING.md`.
- **🟢 Low - `~107 s host vs ~433 s container`** (AGENT.md:133, docs/TESTING.md:82, README.md:287) is a dated Node
  figure (README says "measured when it was 155 tests"); AGENT.md:133 says "the same suite" without naming it. Not
  re-measured (the container run takes ~7 min). Re-measure or label it as Node-only next time the docs are touched.
- **🟢 Low - the audit's single-flight citation is one line off** (`RabbitMqCommandPublisher.ts:26` is the comment,
  `connectAttempt` is line 27). Harmless.
- Db-down measurement reproduced by the reviewer: `pytest -q -rw` with the container stopped -> **18 failed, 174 passed
  in 192.12 s**, no hang; `docker compose ... up -d db` and the 2/24 counts came back unchanged.
- A bash heredoc with a very long body failed in this shell ("unexpected EOF"); write the text with the Write tool to the
  scratchpad and `cat >>` it instead.

### From the spec 18 second review (2026-11-04) - carried, not sent back

- **A total can be right while its breakdown is wrong.** Every count grep so far matched totals; none added up a table.
  When a doc has rows and a heading, sum the rows (R3's `awk`). The stale word "migrations" shows the same gap for names:
  search by topic (`migrat`), not only by tool name.
- **🟢 Low - `reportFatal` (`index.ts:37`) writes an uncaught error's full stack to stderr**, and `index.ts:178` prints any
  startup failure's message. Operator-only, and postgres.js's connect errors carried no password (fake-password probe: wrong
  password, dead port, bad host, all 0 in message + stack + JSON). Keep it unless a driver starts embedding the URL.
- **postgres.js leaves `message` empty on ECONNREFUSED**, as `connectWithRetry.ts` says; reproduced.
- Ack-order mutation that worked: insert `await message.ack()` before `asyncio.to_thread(persist_command, ...)` in `handler.py`:
  22 red across `test_reliability.py` + `test_rabbitmq_handler.py`. Harness: byte-exact replace, restore in `finally`, assert equal.
- In `node -e '...'` under Git Bash, a backslash in the JS gets mangled; put the script in a scratchpad file.

### From the spec 18 third review (2026-11-04) - carried, not sent back

- **🟢 Low - `settings.py:87` uses `_SAFE_HOST_PATTERN.match(value)`, Node's `env.ts:94` uses `.test`.** The Python pattern's
  `$` matches before a trailing newline, so that pattern accepts `"host\n"` and the JS one does not (pattern tried on its own,
  not through the settings validator). Only the operator sets this value, it predates spec 18, and the Project 7 note above
  says to use `fullmatch` for every validator. Fix when `settings.py` is next touched.
- **Regex greps must also match JS literals.** `re\.compile|new RegExp` misses `/^.../`. All 4 sites were timed on hostile
  inputs up to 1 MB (`Domain.ts:28`, `env.ts:53`, `ip_address.py:9`, `settings.py:20`): worst 12.74 ms, no backtracking blowup.
- **Copy a command into the log only after running that exact text.** G6 row 1's `grep -c "a|b"` prints 0 without `-E`.

### From the spec 18 fourth review (2026-11-04) - carried, not sent back

- **🟢 Low - Node logs the HTTP client's rejected value; Python deliberately does not.** `errorHandler.ts:12` logs `err.message`,
  which holds the value for `INVALID_IPV4`, `INVALID_DOMAIN` and `INVALID_PORT`. In the dev console format a newline in the value makes
  a second physical log line. Production JSON escapes it. The length is bounded only by `express.json()`'s 100 kb default. It predates
  this phase. The likely fix mirrors `handler.py:159` (log the code, keep the message in the 400 response) but is **not** this
  re-run's work and is the user's call. The "no cap on body size" part of the Project 7 "Unbounded sizes" note above is imprecise
  for the same reason: that default does apply.
- **Winston replaces the first argument when meta has a `message` key.** `logger.warn('Validation error', { message })` prints the
  meta's text, so the words "Validation error" never reach the log, and a grep for them finds nothing. It tripped this review's probe.
- **Reading a grep hit is not reading the message.** Follow any logged `err.message` to where the text is built before calling it fixed.
- Db-down shortcut: `DB_PORT=1 pytest -q` reproduces 18 failed / 174 passed in about 200 s without stopping the container.
- The Node probe needs no repo file: `npx tsc --outDir <scratchpad>/dist`, then `NODE_PATH=$PWD/node_modules PORT=3010
  CLOUDAMQP_URL=<dead placeholder> node <scratchpad>/dist/main/index.js` from `node-service/`. Stop it via `netstat -ano` and `taskkill`.
- On this console, Python printing a Node log line needs `PYTHONIOENCODING=utf-8` (the log holds a check mark; cp1255 cannot encode it).

### Added by the spec 18 re-run 4 (2026-11-04)

- Counts unchanged: Node 256 / 20 suites, Python 173 unit / 192 total, overall 448.
- **`curl --retry` retries a 500.** A probe that uses it to wait for start-up sent one oversized body 31 times. Wait with a separate
  request, then send the probe without `--retry`.
- **Audit rows that only grep cannot see order.** `rateLimit(` is found at `server.ts:35`, and that says nothing about what reaches it.
  Send the hostile request and read the status code.
- The production log format can be checked without a production database: in a scratchpad script, require the built `main/env`, set
  `config.IS_DEVELOPMENT = false`, then require `main/Logger`.

### From the spec 18 fifth review (2026-11-04) - carried, not sent back

- **🟡 Medium (re-graded from Low) - a malformed or oversized body skips the rate limiter AND the request log.** `server.ts:47-49` runs
  `express.json()` before `requestLogger` and `limiter`. Measured from one IP: 1000 malformed requests in 778 ms, all 500, none limited, about 1.2 kB of
  error-level stack each, and no line says who sent them. `docker-compose.prod.yml:18-19` keeps 3 x 10 MB, so about 26,700 requests (about 21 s at that
  rate; arithmetic, not a run against docker's rotation) could rotate away the retained log. Carried: no data, no database work, no response leak; it
  predates Project 8; the fix changes the test that pins the 500 (`api.test.ts:333`), the user's call under Questions. `README.md:591` stays wrong until then.
- **🟢 Low - `X-User-Id` shape.** `requestHelpers.ts:5` accepts 1.5, -1, Infinity, 1e3, 0x10 and ' 7 ' (run against the built function); Python's contract rejects
  1.5, -1 and null at `payload.user_id`. By composition, not run through the real broker: a 202 for a command Python then drops. Belongs with the carried
  High on that header: fix both together.
- **🟢 Low - `errorHandler.ts:51` can log a short snippet of the body**, JSON-escaped on one line (V8's `Unexpected token` message). The longest possible snippet was not measured.
- **Wording only, no conclusion changes:** G6 row 6's "JSON only" (Express's default 404 is HTML; the path is percent-encoded and no raw `<script>` appears); Part D's Task 0
  label (the brief's Task 0 is the offline consumer, which S0 is); `api.test.ts:334` should be `:333`; the plan's closing row says 4 reviews, and there were 5
  (this review may not edit the plan; the row points here for the final outcome: **pass**).
- `/health` sits behind the limiter (`server.ts:49` precedes its route): a start-up poll uses up a request, so a 100-request probe gives `{"400":99,"429":21}` after one poll.
- Mutations that worked again: M1 22 red, M2 7 red, `errorHandler` 503 -> 500 turns `brokerUnavailable.test.ts` red. IPv4 Node vs Python: 0 differences on 18 hostile inputs.

### From the spec 14 second review (2026-11-01) - carried, not sent back

- **The `consumer.pause_crashed` branch is untested.** `_resume` / `_cancel_consumer_tag` catch only
  aio-pika's `CONNECTION_EXCEPTIONS` (AMQPError, ConnectionError, OSError, RuntimeError,
  StopAsyncIteration, PAMQPException). An exception of any other type from `consume()` (a bug, not a
  broker fault) ends the pause task, which logs `consumer.pause_crashed` with the type and leaves the
  consumer deaf. Verified with a fake queue raising `ValueError`. Low. Spec 17: watch for
  `pause_crashed` in the live logs; spec 18 may add a test or widen the catch.
- Mutation set that worked for the pause code (all red): stop guard to `if False`, resume's error
  branch to `return True`, cancel's catch to `KeyError`, remove `_wait_for_next_probe()`, do not forget
  the tag before cancel.

### Added by the spec 16 re-run (2026-11-02)

- libpq clamps `connect_timeout` below 2 to 2; connecting to `127.0.0.1:1` takes ~2 s on Windows
  either way. The outage tests now take ~2.2 s each (was 5.2 s). Counts unchanged: 173 / 192 / 448.

### From the spec 16 second review (2026-11-02) - carried, not sent back

- **The outage engine in `test_reliability.py` copies `build_engine`'s options by hand** (`pool_pre_ping`,
  plus its own `connect_timeout` 2). If `build_engine` gains an option, the test copy will not get it.
  This is test-only and R1's done-when asked for it. 🟢 Low. If it ever matters, let `build_engine` take
  an optional timeout.
- Mutation that proves the low timeout is wired: `_OUTAGE_CONNECT_TIMEOUT_SECONDS = 5` puts bullet 2b and
  bullet 5 back at ~5.2 s and ~5.1 s. M5 still turns both red.

### From the spec 16 third review (2026-11-04) - carried, not sent back

- **The "full suite hangs with the db down" claim is false today - spec 18 should correct it.** This
  extends the spec 12 re-review note, which named only AGENT.md and PROMPT.md. Measured with the db
  stopped: `pytest -q` -> 18 failed, 174 passed in 187.60 s, exit 1, no hang (~10 s per integration
  test). Fix `AGENT.md:84-85`, `docs/TESTING.md:150-154` (also its "0.3s": unit is now ~5 s) and
  `ralph/PROMPT.md:188-189`. Not caused by spec 16.
- **The `app` fixture in `test_reliability.py` never disposes `bootstrap()`'s engine**, so each test leaves
  a pool behind until GC. No warning under `-rw`, and `test_rabbitmq_handler_integration.py` does the same.
  🟢 Low. Only worth fixing if the suite grows enough to approach the connection limit.
- Process (🟢 Low): rows 1 and 3 of the spec 16 re-run's G6 cite no command. Both claims hold, but G6 wants
  a grep on every row; same as spec 15's L3.
- Mutations added to the known-good set (all red): temporary branch `nack(requeue=False)`, rejected
  branch `nack(requeue=True)`, duplicate not acked, `session.begin()` dropped, `errorHandler` 503 -> 500.
- With the db down, the one integration test that passes is
  `test_save_many_empty_list_returns_empty_without_touching_the_database`. That is expected.
- Mutation harness on this console: set `PYTHONIOENCODING=utf-8`, or printing jest's `●` crashes on cp1255.
