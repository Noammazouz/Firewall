# fix_plan.md — the work queue (Stage 1-12 close-out)

Ordered. Take the **first item whose "Implemented" box is unchecked** — but only if the item before
it is **Reviewed**. Do it fully, tick **Implemented**, commit. Never tick **Reviewed**; that is the
reviewer's box (`ralph/REVIEW.md`).

Plan of record: `docs/plans/closeout-ralph-plan.md` (source: `docs/plans/firewall-repo-todo-stages-1-12.md`).
Project 9's queue is archived at `ralph/archive/project9-fix_plan.md` (its PROMPT and REVIEW beside it).
Specs 06–25 (Projects 6–9) are archived at `ralph/archive/specs/` (moved 2026-12-08); older log entries and
archived fix_plans cite them by their former path `ralph/specs/NN-*.md`.

Order: the plan's item order, top to bottom (plan ruling 11) — item 6 split into 31 (alembic + Python)
and 32 (Node + GET + contracts) because Python must accept `direction` before Node sends it (ruling 7);
item 7 split into 33 (structural) and 34 (tests) (ruling 10). Item 11 has no spec (ruling 22).

**Micro plans are approved by the user one at a time.** An item whose "Approved" line is not ticked is
**not yet approved** — reaching it means **stop**: write `Spec NN not yet approved` under "Blocked" and end
without a promise. A spec's "Manual — not a loop criterion" checks live in `ralph/REVIEW.md` §7; the
reviewer does not tick **Reviewed** until the user has observed them.

Promises must be emitted **wrapped in tags** — `<promise>PHRASE</promise>`.

How to run one spec (plan ruling 24):

```text
# implement — fresh terminal session (Sonnet)
/ralph-loop:ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "<PHRASE>" --max-iterations <N>

# review — fresh VS Code chat (Opus 5.5)
Review spec NN per ralph/REVIEW.md.
```

---

- **26** — Item 1: JSON 400 for a malformed request body (+ phase baseline) → `ralph/specs/26-json-400-malformed-body.md`
Promise: `<promise>JSON-400-COMPLETE</promise>` · max iterations 15
  - [x] Approved (user, H2)
  - [x] Implemented (Sonnet) — 2026-12-08 iteration 1 sent back by review (2 findings below); code itself passed;
    re-run 2026-12-08 addressed both (log "CLOSE-OUT SPEC 26 RE-RUN"): F1 both script comments now "Node: 480 tests"
    (`npm test` 480 this pass; `\b454\b` grep → no output); F2 G6 rebuilt this pass, row 12 pastes all 6 lines,
    56 marked the only new one.
  - [x] Reviewed (Opus) — 2026-12-08 re-review **pass** (log "SPEC 26 RE-REVIEW: pass"): both findings reproduced
    closed as written; gates = baseline; new mutation M3 (guard's known-type check) red then green.
  - **Review findings (2026-12-08, Opus — `docs/AI convestion.txt` "SPEC 26 REVIEW: sent back") — both closed:**
    1. **Stale test count in both test-all scripts** (REVIEW §3 "Stale docs" names `scripts/test-all.*`; the G8 grep
       covered only README / docs / AGENT.md). Evidence:
       `grep -nE "[0-9]{3,4} (tests|Node|Python)" scripts/test-all.sh scripts/test-all.ps1` →
       `scripts/test-all.sh:32:# ---- Node: 454 tests, needs no database` and
       `scripts/test-all.ps1:107:    # ---- Node: 454 tests, needs no database` — measured Node count is 480.
       **Done when:** both lines say 480 (measured this pass with `npx jest 2>&1 | tail -5`);
       `grep -nE "\b454\b" scripts/test-all.sh scripts/test-all.ps1` → no output; the re-run log's G8 stale-doc
       grep includes `scripts/test-all.*` and is pasted with its output.
    2. **G6 row 12 pasted output does not match its command** (REVIEW §4a). The log gives
       `grep -n "logger\.\(warn\|error\)" $E -> 56: logger.warn(...)`; run as written from `node-service/` it prints
       **6** lines: 13, 23, 33, 43 (the four frozen domain branches), 56 (new), 65 (frozen generic 500). The
       conclusion stands, but a pasted result must be the command's real output.
       **Done when:** the re-run's G6 table (all 12 rows, re-run this pass, plus the three audits) pastes row 12's
       full output and marks 56 as the only new line, the others frozen.
- **27** — Item 2: JSON 404 for unknown routes → `ralph/specs/27-json-404-unknown-routes.md`
Promise: `<promise>JSON-404-COMPLETE</promise>` · max iterations 10
  - [x] Approved (user, H2)
  - [x] Implemented (Sonnet) — 2026-12-08 (log "CLOSE-OUT SPEC 27"): `routeNotFound` middleware + 8 tests; Node 488 / 25 suites.
  - [x] Reviewed (Opus) — 2026-12-08 **pass** (log "SPEC 27 REVIEW: pass"): 23-request differential start vs HEAD, only
    unmatched rows changed (HTML -> JSON, still 404); reviewer mutations M4/M5/M6 red then green; gates and audits = baseline.
- **28** — Item 3: Node image to `node:24-alpine` → `ralph/specs/28-node-lts-image.md`
Promise: `<promise>NODE-LTS-COMPLETE</promise>` · max iterations 10
  - [x] Approved (user, H2)
  - [x] Implemented (Sonnet) — 2026-12-08 (log "CLOSE-OUT SPEC 28" + "SPEC 28 RE-RUN"): both Dockerfile stages
    `node:24-alpine` (v24.23.0); Q5 ruling A: `./contracts:/contracts:ro` on compose `test` + `test-debug` ->
    `run --rm test` 488/488 = host. Gates and audits = baseline.
  - [x] Reviewed (Opus) — 2026-12-08 **pass** (log "SPEC 28 REVIEW: pass"): all 9 criteria reproduced; Node 20 vs 24
    16-request differential identical; reviewer mutations M7 (prod-stage FROM) / M8 (contracts mount) red then green;
    G6 rows and controls reproduce as written; gates and audits = baseline. No manual item.
- **29** — Item 4: one-shot `migrate` service + dev db healthcheck → `ralph/specs/29-migrate-service.md`
Promise: `<promise>MIGRATE-SERVICE-COMPLETE</promise>` · max iterations 15 · **needs H4; manual M1**
  - [x] Approved (user, H2)
  - [x] Implemented (Opus 5.5 as implementer; review findings re-run by Sonnet 5.5, log "CLOSE-OUT SPEC 29 RE-RUN 2") — 2026-12-09 (log "CLOSE-OUT SPEC 29" + "SPEC 29 RE-RUN"): `migrate` service
    in both compose files, dev db healthcheck; Q6 ruling A: env.py `fileConfig` -> `logs migrate` shows `Running upgrade`;
    Q7: criterion 2 with `--profile debug`. All 9 criteria pass; gates and audits = baseline.
    Unticked by the 2026-12-09 review (2 findings below); both closed in re-run 2: F1 prod comment now true
    (`grep -n "unlike dev" docker-compose.prod.yml` -> no output), F2 G6 restated for all 12 rows with real counts.
  - [x] Manual M1 observed (user — REVIEW §7) — deferred by the user 2026-12-09 ("for spec 29 we will do the M1 in
    the re-review"); **observed 2026-12-09 in the re-review** (log "SPEC 29 RE-REVIEW: pass", §7 verbatim): `down -v`
    -> `up -d --build` -> db Healthy, migrate exited 0 with both `Running upgrade` lines, backend + python running, no
    manual step. Seed: `npm run db:seed` -> `tsx: not found` (pre-existing, Q9); `npx ts-node` workaround -> user id 1;
    pytest 611 passed.
  - [x] Reviewed (Opus) — 2026-12-09 first review **sent back** (log "SPEC 29 REVIEW: sent back"); 2026-12-09
    re-review **pass** (log "SPEC 29 RE-REVIEW: pass"): both findings closed as written; every re-run 2 G6 row
    reproduces; criteria 2-8 re-run; reviewer mutation M10 (migrate db condition -> service_started) red then green.
  - **Review findings (2026-12-09, Opus — `docs/AI convestion.txt` "SPEC 29 REVIEW: sent back"):**
    1. **Stale comment made false by this spec** (REVIEW §3 "Stale docs"). `docker-compose.prod.yml:84-85` says
       python-rule-service is "Gated on the db healthcheck rather than a retry loop, unlike dev, because prod has one to
       gate on." Since spec 29, dev's `db` has the same healthcheck and dev's python-rule-service also waits on
       `db: service_healthy` (+ `migrate: service_completed_successfully`). Evidence:
       `grep -n "unlike dev" docker-compose.prod.yml` -> `85:  # healthcheck rather than a retry loop, unlike dev, ...`;
       `docker compose --env-file .env.dev -f docker-compose.dev.yml config --format json | python -c "import json,sys;
       print(json.load(sys.stdin)['services']['python-rule-service']['depends_on']['db']['condition'])"` -> `service_healthy`.
       **Done when:** the comment states what is true now (both files gate on the healthcheck and on `migrate`);
       `grep -n "unlike dev" docker-compose.prod.yml` -> no output; criteria 2 and 3 re-run unchanged (comment-only).
    2. **Entry 1's G6 table does not reproduce as written on two rows** (REVIEW §4a). The re-run entry rebuilt G6 for
       env.py only, so entry 1's table is still the audit evidence for the compose change.
       (a) Row 6 control `git diff 9268e81 --stat -- docker-compose.dev.yml | wc -l` -> log **3**; real **2** in every
       form (`9268e81 0c9b767`, `9268e81 8ca0473`, `9268e81`): a one-path `--stat` prints the file line + the summary.
       (b) Row 2 `git diff 9268e81 | grep -c -E '<row 2 regex>'` now gives **2**, not 0: both hits are the AI log quoting
       the row's own pattern (`-- . ':!docs/AI convestion.txt'` -> 0). Row 7 was guarded against exactly this; row 2 was not.
       **Done when:** the re-run's G6 restates **all 12 rows** for the compose diff (`9268e81..HEAD`), each written on
       its own line exactly as run, with its real count; every grep whose pattern the log will quote either excludes
       `docs/AI convestion.txt` or is written so it cannot match itself; the reviewer can paste each one and get the
       logged number.
- **30** — Item 5: separate read / write rate limits → `ralph/specs/30-read-write-rate-limits.md`
Promise: `<promise>RATE-LIMITS-COMPLETE</promise>` · max iterations 15 · **manual M2**
  - [x] Approved (user, H2 — 2026-12-08; read limit 1000 confirmed after discussion)
  - [x] Implemented (Sonnet) — 2026-12-09 (log "CLOSE-OUT SPEC 30"): `CONSTANTS.RATE_LIMIT.WRITE` 100 / `.READ` 1000,
    `writeLimiter` + `readLimiter` (own counters, `skip` + `isReadRequest`); 12 new tests, Node 500 / 27 suites; 5 mutations
    red then green (b and e needed a new test first). Gates and audits = baseline.
    **Unticked by the 2026-12-09 review (3 findings below).** The code passed review; the findings are docs and evidence only.
    Re-run 2026-12-09 (log "CLOSE-OUT SPEC 30 RE-RUN", c58fa3f): F1 AGENT.md states both limits + the spec's grep before/after;
    F2 ARCHITECTURE:109 -> `server.ts:71-74`, OPTIONS/header wording in API_EXAMPLES and the server.ts comment; F3 G6 restated
    for `3c3afee..HEAD`, every command and control on its own line with its real count. Code unchanged; 500/500, 12/12.
  - [x] Manual M2 observed (user — REVIEW §7) — **deferred by the user 2026-12-09: "for spec 30 we will do the M2 in the
    re-review"**. The code M2 exercises is final (the findings are docs-only), so an M2 run at the re-review is valid.
    **Observed 2026-12-09 in the re-review** (log "SPEC 30 RE-REVIEW: pass", §7 verbatim): agent at
    `POLL_INTERVAL_SECONDS=5` 14:04:55-14:24:55 UTC -> `grep -c 429` **0**, 239 `sync ok`; rule 191 (203.0.113.129) POSTed
    14:11:40 -> agent `sent=1` + dmesg `generation 482, 1 ip` at 14:11:43; interval restored to 10, rule 191 deleted.
  - [x] Reviewed (Opus) — 2026-12-09 first review **sent back** (log "SPEC 30 REVIEW: sent back"); 2026-12-09
    re-review **pass** (log "SPEC 30 RE-REVIEW: pass"): findings 1-3 reproduced closed as written; gates and audits =
    baseline; reviewer mutation M13 (READ_METHODS without HEAD) red then green; M2 observed.
  - **Review findings (2026-12-09, Opus — `docs/AI convestion.txt` "SPEC 30 REVIEW: sent back"):**
    1. **Criterion 6 not met** (REVIEW §3 "Requirements in prose" / §2). The spec requires README / `docs/API_EXAMPLES.md` /
       `AGENT.md` to state both limits, with the grep `100 requests\|RATE_LIMIT\|429` pasted before/after. Evidence:
       `grep -c -i -E 'rate.?limit|1000|429' AGENT.md` -> **0** (control, same command on `README.md` -> 4). The log's
       criterion 6 pastes count-staleness greps only; the spec's grep was never run.
       **Done when:** `AGENT.md` states write 100 / read 1000 per 15 min per IP (GET/HEAD = read) and names
       `CONSTANTS.RATE_LIMIT.WRITE` / `.READ`; the re-run log pastes
       `grep -n "100 requests\|RATE_LIMIT\|429" README.md docs/API_EXAMPLES.md AGENT.md` run at `3c3afee` (via
       `git show 3c3afee:<file> | grep -n …`) and at HEAD, with its real output.
    2. **Docs made untrue by this spec** (REVIEW §3 "Stale docs"). (a) `docs/ARCHITECTURE.md:109` still reads
       `server.ts:47-49` — `app.use(express.json());` / `app.use(requestLogger);` / `app.use(limiter);`. `limiter` no longer
       exists, and the lines are now 70-73 (the range was already off by one at 3c3afee, where the lines are 48-50).
       (b) `docs/API_EXAMPLES.md` "Rate Limits" says writes are `POST`, `PATCH`, `DELETE` "(and any other method)", and that
       `RateLimit-*` headers come "on every response". The `server.ts:49-52` comment likewise says every other method counts
       against the write limit. Reviewer probe at HEAD (real app): `1001x OPTIONS /health -> {"204":1001}`, with no
       `RateLimit-*` header, because `cors()` answers every OPTIONS with 204 before the limiters. The malformed-body 400,
       the foreign-Origin 500 and OPTIONS carry no `RateLimit-*` header. The implementer's log noted the OPTIONS behaviour
       but did not carry it here.
       **Done when:** line 109 names `writeLimiter` / `readLimiter` with the real line numbers; API_EXAMPLES and the
       `server.ts` comment say that OPTIONS is answered by CORS before the limiters and counts against neither, and that
       the headers are on responses that pass through a limiter; a comment-only change in `server.ts`, so
       `npm test` 500/500 and the 12 spec tests are re-run unchanged; `grep -n "app.use(limiter)" docs/ARCHITECTURE.md`
       -> no output; the OPTIONS observation is under "Notes for the next iteration".
    3. **G6 does not reproduce as written** (REVIEW §4a; the same class as spec 29 finding 2). Row 7's control is
       logged as "control on env.ts -> 25". The real
       `grep -c -i -E 'password|secret|token|api.?key|amqps?://' node-service/src/main/env.ts` gives **26** at HEAD and
       at 3c3afee. The controls of rows 2, 3, 4, 6, 7, 9, 11 and 12 are written as "control on X.ts", with no path and,
       on row 4, no case flag (`-i` -> 5, without -> 4). This goes against the spec 27 review note and the spec 29 finding
       ("each written on its own line exactly as run"). Every row's own value reproduces (all 0, r8 = 2, 46 added lines).
       **Done when:** the re-run's G6 restates all 12 rows for `3c3afee..HEAD`. Each command and each control is on its
       own line with its full path and flags, exactly as run, with its real count, so that the reviewer can paste each
       one and get the logged number.
- **31** — Item 6 (first half): `direction` — alembic `0003` + Python → `ralph/specs/31-direction-alembic-python.md`
Promise: `<promise>DIRECTION-PYTHON-COMPLETE</promise>` · max iterations 30
  - [x] Approved (user, H2)
  - [x] Implemented (Sonnet) — re-run 2026-12-09 (log "CLOSE-OUT SPEC 31 RE-RUN"): finding 1 closed (`AGENT.md:20` now says 40,
    measured 609 unit / 649 full; `\b36\b` grep -> `docs/TESTING.md:301` only; bare-number grep pasted; G1-G10 and G6 restated).
    First pass: 2026-12-09 iteration 1 (log "CLOSE-OUT SPEC 31", commit 380ec37); Q12 ruled (A) by the user, iteration 4: all 12 criteria pass
    (Python 609 unit / 649 full, mypy clean, probe round trip, dev db at 0003, mutations a-f red then green, audits = baseline).
    Q12 (two forced test-setup edits) was the only open point; ruled (A) below.
    **Unticked by the 2026-12-09 review (1 finding below, docs-only).** The code passed review: pre-spec differential 40/40,
    non-vacuous GET /rules differential identical, reviewer mutations R1-R3 red then green, hostile inputs rejected, G6 reproduces.
  - [x] Reviewed (Opus) — 2026-12-09 first review **sent back** (log "SPEC 31 REVIEW: sent back (1 finding)"); 2026-12-09
    re-review **pass** (log "SPEC 31 RE-REVIEW: pass"): finding 1 reproduced closed as written; every re-run G6 row and control
    reproduces; criterion 2 probe round trip re-run; reviewer mutation R4 (Literal accepts "SRC") red then green; gates and
    audits = baseline. No manual item.
  - **Review findings (2026-12-09, Opus — `docs/AI convestion.txt` "SPEC 31 REVIEW: sent back") — closed:**
    1. **Stale integration-test count in AGENT.md** (REVIEW §3 "Stale docs"; preflight.mdc §2). `AGENT.md:20` still reads
       "36 of the Python tests need it"; measured integration count is **40** (649 full − 609 unit). The G8 grep used the phrase
       `Python integration, 36`, which cannot match this wording. Evidence:
       `grep -rnE "\b36\b" README.md AGENT.md docs/TESTING.md docs/QUICK_START.md scripts/test-all.sh scripts/test-all.ps1` ->
       `AGENT.md:20` (stale) and `docs/TESTING.md:301` (dated 2026-12-03 history line, intentionally kept).
       **Done when:** `AGENT.md:20` says 40 (measured this pass with `pytest --collect-only -q`); the same grep prints only
       `docs/TESTING.md:301`; the re-run's G8 pastes a bare-number stale grep (`\b(575|611|1111|36)\b`) over README.md, AGENT.md,
       docs/*.md and scripts/test-all.* with its real output; G1–G10 incl. G6 (all 12 rows) restated for the re-run's diff.
- **32** — Item 6 (second half): `direction` — Node, `GET /rules`, contracts → `ralph/specs/32-direction-node-get-contracts.md`
Promise: `<promise>DIRECTION-NODE-COMPLETE</promise>` · max iterations 30 · **needs H4; manual M3**
  - [x] Approved (user, H2)
  - [x] Implemented (Sonnet) — re-run 2026-12-09 (Opus 5.5 as implementer; log "CLOSE-OUT SPEC 32 RE-RUN"): findings 1-3 closed, no code
    change. All 11 criteria re-run with output pasted (live ids 776 `src` / 777 `any`, fixture IPs .94-.96; mutations a-d red then green;
    cross-language 5/5 Ok with source inline); G6 restated, 12 rows + any over every path of 056536c..HEAD, each with a same-pattern
    all-history control; real secrets 0 in tree and history (controls 1); audits = baseline; G5 names api.test.ts:44 (Q14). Node 521 / 30,
    Python 613 / 653, mypy clean, lint 3 warnings.
    First pass: 2026-12-09 (log "CLOSE-OUT SPEC 32" + "SPEC 32 Q13 CLOSURE"): Q13 ruled (A); all 11 criteria pass; Node 521 / 30 suites, Python 613 unit / 653 full.
    **Unticked by the 2026-12-09 review (3 findings below, evidence/docs only).** The code passed review: criteria 1-9 reproduce
    (live run ids 730/731), reviewer mutations R5/R6 red then green, 11 hostile `direction` values -> 400 with no publish and no echo,
    Node/Python/schema.ts/live column identical, gates and audits = baseline. Finding 3 waits on Q14.
  - [x] Manual M3 observed (user — REVIEW §7) — **observed 2026-12-09 in the first review** (log "SPEC 32 REVIEW: sent back", §7
    verbatim): agent active; 1.1.1.1 pinged before; rule 732 (`direction` `any`) POSTed 17:18:17 UTC -> agent `sent=1` + dmesg
    `generation 1463, 1 ip` at 17:18:27, ping 100% loss, no `direction` error in the journal; rule deleted 17:19:10 -> `generation
    1470, 0 ip`, ping replies again. The code M3 exercises is final (the findings are evidence-only), so it need not be repeated.
  - [x] Reviewed (Opus) — 2026-12-09 first review **sent back** (log "SPEC 32 REVIEW: sent back (3 findings)"); 2026-12-09
    re-review **pass** (log "SPEC 32 RE-REVIEW: pass"): findings 1-3 reproduced closed as written (every criterion command, the
    cross-language source verbatim, all 13 G6 rows + controls and the secret counts); code diff since the first review 0 lines; live run
    ids 821 `any` / 822 `dst`; reviewer mutations R7 (`.default` -> `.catch`) and R8 (use case drops direction) red then green; gates and
    audits = baseline; M3 observed in the first review.
  - **Review findings (2026-12-09, Opus — `docs/AI convestion.txt` "SPEC 32 REVIEW: sent back") — closed (confirmed by the
    re-review, log "SPEC 32 RE-REVIEW: pass"):**
    1. **G6 incomplete and the Q13 pass deferred it** (REVIEW §4a; `CLAUDE.local.md`: a deferred audit is an automatic send-back).
       (a) Only rows 7 and 12 have a same-pattern control; rows 2-6, 8, 9, 11 cite the `'^\+.*direction'` grep (a different
       pattern) as their control. Rows 4 and 6's patterns match nothing anywhere: `git log -p --format= -U0 -- node-service/src |
       grep -cE '^\+.*(exec\(|spawn|eval\(|sql`|\.raw\()'` -> 0 and the same with `'^\+.*(innerHTML|res\.send\(|\.html\()'` -> 0, so
       their 0 proves nothing. (b) Scope is `node-service/src` only. The spec's diff also reads a file in Python
       (`test_rule_direction.py`: `json.loads(path.read_bytes())`), and row 5's regex lacks `read_bytes`/`read_text`, which the
       spec 31 review N3 carried "from spec 32 on". Row 7 has no whole-tree + history count. (c) "SPEC 32 Q13 CLOSURE" re-ran only
       `tsc` and `npm audit --omit=dev`; full `npm audit`, `pip-audit` and the 12 rows were "those of the CLOSE-OUT SPEC 32 entry",
       with no G1-G10 table.
       **Done when:** the re-run's G6 restates all 12 rows for `056536c..HEAD` over **every** path of the diff (node-service,
       python-rule-service, contracts, docs, ralph), each command and each **same-pattern control** on its own line, exactly as run,
       with its real count. A control is the same regex run on a path or range where it must match (e.g. `git log -p` of the repo).
       Row 5 includes `read_bytes\(|read_text\(|readdirSync`. Row 7 gives a whole-tree and all-history count of the real secrets
       (counted, never printed). All three audits are re-run this pass, and G1-G10 are restated with evidence.
    2. **Criteria described instead of pasted** (spec: "each needs pasted output in the log"; spec 29 N6 / spec 30 N4). The log
       gives prose for: c2 (the `grep -E '^-[^-]'` output), c3 (the `@ts-expect-error` lines, "paste"), c6 (the probe's source and
       its per-file output), c8 ("git diff of those test blocks -> empty, paste" replaced by an inference), and c9 (responses cut to
       `"b8cd8bf7-..."`, requests summarised). The reviewer reproduced each, so the conclusions stand.
       **Done when:** the re-run pastes, run this pass: c2's command and its full output; the three `@ts-expect-error` lines
       (`grep -n "ts-expect-error" tests/unit/application/ports/CreateRulesPayload.types.test.ts`); c6's builder and parser source
       inline plus each command's result line; c8 as a command whose output shows that no line in the domain / port / delete /
       status test blocks changed; c9 with every request and its full response verbatim (fixture IPs from .94 on, since .90-.93 were
       used by the review).
    3. **A test edit outside both permitted lists, mislabelled in G5** (REVIEW §3 "Weakened tests"). `api.test.ts:44` adds
       `direction: RuleDirection.ANY` to the **expected payload** of "should accept a valid request, publish it and return 202".
       That is a `toMatchObject` expectation, not a seed fixture, and it was not forced (`toMatchObject` passes without it). The log
       lists it under "api.test.ts seed fixtures". It makes the test stricter (no weakening), the same shape as the named
       `ipPublishing.test.ts:65`.
       **Done when:** the user rules Q14. With (A), PROMPT.md's spec 32 addendum names `api.test.ts:44`. With (B), the line is
       reverted and `npx jest` passes. Either way, the re-run's G5 lists the line under its true name.
- **33** — Item 7 (first half): delete `ConflictError`, move `seed.ts` to `scripts/` (ts-node, Q9), idempotent seed + dev `seed` service (Q10) → `ralph/specs/33-coverage-dead-code-and-seed.md`
Promise: `<promise>COVERAGE-CLEANUP-COMPLETE</promise>` · max iterations 20 · **manual M6**
  - [x] Approved (user, H2) — approved 2026-12-08; unticked 2026-12-09 by the reviewer (Opus) because the rulings
    changed the spec: Q9 (A) (`ts-node`, not `tsx`) and Q10 (A) (dev `seed` service + idempotent seed). Spec amended
    2026-12-09 (Opus) for both; **re-approved by the user 2026-12-09: "approve spec 33"**.
  - [x] Implemented (Opus 5.5 as implementer, interactive session) — 2026-12-12 (log "CLOSE-OUT SPEC 33"): `ConflictError` + its
    409 branch deleted (grep 0/0); `seed.ts` -> `node-service/scripts/seed.ts`, idempotent (user 1 only if missing, exit 1 on error
    or a wrong id); `db:seed` / `test:connection` on `ts-node -P tsconfig.scripts.json` (option (a)), `tsx` 0; lint covers
    `scripts/` with the TS rules (Q15 ruled (A)); dev-only `seed` compose service, `backend` waits on it. All 14 criteria pass
    (probe `1|1` -> `1|1`, mutations guard/a/b/c red then green); Node 521 / 30, 90.88 % stmts (spec 26 baseline 85.47);
    Python 613 / 653, mypy clean; lint 0 errors / 10 warnings (Q15); audits = baseline. Worked on branch `spec33-closeout`
    (a worktree; the closeout branch was checked out in the main folder) — the user fast-forwards
    `feature/closeout-stages-1-12` to it.
  - [x] Manual M6 observed (user — REVIEW §7) — **observed 2026-12-13 in the review** (log "SPEC 33 REVIEW: pass", §7 verbatim):
    `down -v` -> `up -d --build` -> db Healthy, migrate exited 0, seed exited 0 with `Created user: {"id":1,...}`, backend started
    0.25 s after seed finished (`docker inspect`); `pytest -q` 653 passed with no manual step; second `up` -> "already present",
    users `1|1|1`.
  - [x] Reviewed (Opus) — 2026-12-13 **pass** (log "SPEC 33 REVIEW: pass"): criteria 1-14 reproduced as written (probe
    `closeout_seed_review_probe` 1|1 -> 1|1, dropped); every G6 row + control reproduces; real secrets 0 in diff/tree/history; reviewer
    mutations R9 (raw-SQL rules write in a non-seed script) and R10 (seed id guard off) red then green; gates and audits = baseline.
    Spec criterion 14 "611" -> "653" (docs-only typo).
- **34** — Item 7 (second half): 100% Jest statement coverage → `ralph/specs/34-coverage-100-statements.md`
Promise: `<promise>COVERAGE-100-COMPLETE</promise>` · max iterations 30
  - [x] Approved (user, H2)
  - [x] Implemented (Sonnet) — re-run 2026-12-13 (log "CLOSE-OUT SPEC 34 RE-RUN"): findings 1-3 closed, no src/tests change (CRLF restored from the index, lint 0 errors; START/END tables pasted; row 4 own-regex control 79). First pass: 2026-12-13 (log "CLOSE-OUT SPEC 34"): 8 new test files (+48 tests), no existing test touched, `src/` diff 0
    lines (no seam); `coverageThreshold` added; `npx jest --coverage` -> `All files | 100 | 94.93 | 99.42 | 100`, Node 569 / 38 suites;
    9 per-file mutations red then green, gate mutation exit 1; docs re-added (569 + 653 = 1222). Q16 (CORS foreign Origin is a 500) written.
    **Unticked by the 2026-12-13 review (3 findings below, evidence/working-tree only).** The code and tests passed review: every gate
    reproduces (100 stmts, 569/38, audits = baseline), the START table reproduces exactly, reviewer mutations R11-R14 + a gate mutation
    red then green, all 24 G6 commands reproduce as written, real secrets 0 in diff/tree/history. A re-run needs **no commit to `src/` or
    `tests/`**.
  - [x] Reviewed (Opus) — 2026-12-13 first review **sent back** (log "SPEC 34 REVIEW: sent back (3 findings)"); 2026-12-13
    re-review **pass** (log "SPEC 34 RE-REVIEW: pass"): findings 1-3 reproduced closed as written (node-service CRLF 0, lint 0 errors;
    START/END tables identical; row 4 control 79 at 6c5f620 + 4 = 83 at HEAD); node-service diff since 4bdb902 0 lines; every G6 row + control
    reproduces; secrets 0 in re-run diff/tree/history; new reviewer mutations R18 (CORS allow-list inverted), R19 (publisher warn leaks broker
    text), R20 (schema FK dropped) red then green, tsc 0 each; gate mutation 99.71% exit 1; gates and audits = baseline. No manual item.
  - **Review findings (2026-12-13, Opus — `docs/AI convestion.txt` "SPEC 34 REVIEW: sent back (3 findings)") — closed (confirmed by the
    re-review, log "SPEC 34 RE-REVIEW: pass"):**
    1. **The mutation harness left `src/` files CRLF in the working tree, so `npm run lint` fails on this machine; the log saw it and
       called it harmless** (REVIEW §3 "Unrecorded notes"; §2 "a command that does not reproduce as written"). The harness restored each
       mutated file "from a saved copy", written back with CRLF (Python text-mode write on Windows). `.gitattributes` pins `eol=lf` and
       `.prettierrc.json` `endOfLine: "lf"`. Git normalises, so `git status` / `git diff --stat` show nothing. Prettier does not.
       Evidence at review start: `git ls-files --eol node-service | grep -c "w/crlf"` -> **12** (exactly the 9 mutated `src/` files plus
       3 new tests); `npm run lint` -> `✖ 1501 problems (1491 errors, 10 warnings)`, all `prettier/prettier`, only in those 9 files. The
       committed blobs are clean: `git show HEAD:node-service/<f> | npx eslint --stdin --stdin-filename <f>` -> 0 errors for all 9, and
       `--rule '{"prettier/prettier":["error",{"endOfLine":"auto"}]}'` -> `0 errors, 10 warnings`. The log's G3 says lint `0 errors`, and
       criterion 6 says "git status shows "M" only from CRLF/LF stat refresh" without saying that a gate now fails. A later session already
       read it as "an uncommitted change made outside this session" (log "fix_plan RESTORED", last line). The review's own reverts
       (`git checkout --`) restored 5 of them; **7 remain**. Every later G3 on this machine will fail until this is fixed.
       **Done when:** each remaining file is rewritten from the index. From the repo root, in Git Bash:
       `for f in $(git ls-files --eol node-service | grep "w/crlf" | awk '{print $NF}'); do rm "$f" && git checkout -- "$f"; done`
       (**no** `reset --hard` / `clean`). Then `git ls-files --eol node-service | grep -c "w/crlf"` -> `0` and `npm run lint` on
       the working tree -> `0 errors`, both pasted. The harness rule goes under "Notes for the next iteration": restore with
       `git checkout -- <file>` (or write bytes / `newline=''`), then check `git ls-files --eol` -> no `w/crlf`.
    2. **Criterion 2: the per-file tables are not pasted as run** (spec: "each needs pasted output"; spec 32 finding 2 precedent). START is a
       hand-condensed list under a command that cannot be run (`… | <rows below 100 in every column removed>`). END is one line plus a
       sentence ("no file below 100 in % Stmts"). The values are right: the reviewer reproduced START exactly (`src/` is identical at
       8192993, so the run equals HEAD minus the 8 new files) and END.
       **Done when:** the re-run pastes, verbatim, the coverage table rows of a runnable command for START (e.g. the reviewer's
       `npx jest --coverage --coverageThreshold='{}' --testPathIgnorePatterns /node_modules/ /tests/system/ getRulesAndCors DatabaseInit
       QueryLogger connectDatabaseWithRetry 'database/schema' staleEvents 'main/Logger' envLoading 2>&1 | awk -F'|' 'NF>5 && ($2 ~
       /File|All files/ || $2+0<100)'`, which prints `All files | 90.88 |` … and `Tests: 521 passed`) and for END (the same awk on
       `npx jest --coverage`, which prints the header and `All files | 100 |` only).
    3. **G6 row 4's control is a same-pattern grep that matches nothing** (PROMPT G6: "a same-pattern control that must match"; spec 32
       finding 1 defined it). `git log -p --format= -- node-service/src node-service/scripts | grep -cE '^\+.*(sql`|\.raw\(|eval\(|execSync|spawn)'`
       -> **0**. The log says so openly and offers a different-pattern control instead (`\.where\(|\.select\(` -> 1). A matching
       same-pattern control exists: `git log -p --format= -- 'docs/AI convestion.txt' | grep -cE '^\+.*(exec\(|spawn|eval\(|sql`|\.raw\(|new Function|execSync)'`
       -> 78 at 4bdb902 (the log quotes the pattern). The other 23 commands reproduce as written.
       **Done when:** the re-run's G6 restates row 4 with the row's own regex as the control, on a range where it matches, with its count
       and the HEAD it was taken at. G1–G10 are restated for the re-run, with all three audits re-run.
- **33a** — spec 33 review N1 (Q17 A): the dev seed becomes an upsert with explicit id 1 + `setval`, in one transaction → `ralph/specs/33a-seed-upsert.md`
Promise: `<promise>SEED-UPSERT-COMPLETE</promise>` · max iterations 15 · **manual M7**
  - [x] Approved (user) — written 2026-12-13 by the reviewer (Opus) after Q17 (A); **approved by the user 2026-12-13: "approve spec 33a"**
  - [x] Implemented (Sonnet) — re-run 2026-12-13 (log "CLOSE-OUT SPEC 33a RE-RUN"): findings 1-2 closed, no code change (`scripts/`, `src/`, `tests/`, compose,
    packages diff 0). F1: G6 restated, 12 rows for `6be9846..HEAD` (HEAD 40e7a4d), each command and same-pattern control on its own line with its count (row 4 control 137, row 7
    runnable via `python -I`, diff/tree/history 0, `.env.dev` control 1); three audits = baseline. F2: criterion 12's grep pasted verbatim at `6be9846` (24) and HEAD (25), changed vs
    left lines marked. First pass: 2026-12-13 (log "CLOSE-OUT SPEC 33a"): `scripts/seed.ts` is one transaction: insert user 1 with an explicit id,
    `onConflictDoNothing({ target: id })`, explicit `.returning`, then `setval` (only when a row was inserted, never 0/NULL). The read-first select and the
    "did not get id" branch are gone. All 13 criteria pass on probe databases (empty, N1 deleted-user-1 case, re-run leaves `last_value` 3|t) and on the dev
    stack; mutations a, b, c1, c2 red/green as specified; Node 569 / 38 at 100 %, Python 613 / 653, mypy clean, lint 0 errors / 10 warnings (seed 3);
    audits = baseline. AGENT.md and README updated. No change under `src/`, `tests/`, compose or packages.
    **Unticked by the 2026-12-13 review (2 findings below, evidence only).** The code passed review: criteria 2-10 reproduce as written (probes
    `closeout_seed33a_review_probe_*`, dropped), reviewer mutation R21 (setval runs on every run) red then green, gates and audits = baseline, real
    secrets 0 in diff/tree/history, M7 observed. A re-run needs **no change to `scripts/`, `src/`, `tests/`, compose or packages**.
  - [x] Manual M7 observed (user — REVIEW §7) — **observed 2026-12-13 in the first review** (log "SPEC 33a REVIEW: sent back", §7 verbatim): `down -v` ->
    `up -d --build` -> migrate + seed exited (0), `Created user: {"id":1,...}` 13:48:26; user 1 deleted by hand (`DELETE 1`, count 0) -> plain `up -d` ->
    seed exited (0), second `Created user: {"id":1,...}` 13:52:58 after `setval`, users `1|1`; `pytest -q` 653 passed, no manual seed step. The code M7
    exercises is final (the findings are evidence-only), so it need not be repeated.
  - [x] Reviewed (Opus) — 2026-12-13 first review **sent back** (log "SPEC 33a REVIEW: sent back (2 findings)"); 2026-12-13 re-review **pass**
    (log "SPEC 33a RE-REVIEW: pass"): findings 1-2 closed as written, criteria 2-12 re-run on fresh probes, reviewer mutation R22 red/green, M7 stands
    (code diff `27aadf4..HEAD` = 0).
  - **Review findings (2026-12-13, Opus — `docs/AI convestion.txt` "SPEC 33a REVIEW: sent back (2 findings)"):**
    1. **G6 does not reproduce as written** (REVIEW §4a; spec 34 finding 3 and spec 30 finding 3 precedent). (a) Row 4's second control is logged as
       "control same pattern on src (summed) -> 20 (drizzle .execute( etc.)". The same pattern on src matches nothing:
       `grep -rcE 'exec\(|spawn|eval\(|\.raw\(|new Function' node-service/src | awk -F: '{s+=$2} END{print s}'` -> **0** (and `grep -rE … | wc -l` -> 0).
       The 20 only comes from a different pattern: `grep -rcE 'execute\(' node-service/src | awk -F: '{s+=$2} END{print s}'` -> 20 (`exec\(` needs the
       paren right after `exec`, so `.execute(` never matches). A same-pattern control that matches exists:
       `git log -p --format= | grep -cE '^\+.*(exec\(|spawn|eval\(|\.raw\(|new Function)'` -> 133 at 27aadf4. (b) Row 7 gives descriptions, not
       commands ("CLOUDAMQP_URL's password in `git diff 6be9846` -> 0, control on .env.dev -> 1"), and no whole-tree or all-history count (REVIEW §4b
       row 7 minimum). Rows 1, 2, 5 and 6 say "(summed)" without the summing command; they reproduce with `| awk -F: '{s+=$2} END{print s}'`.
       **Done when:** the re-run's G6 restates all 12 rows for `6be9846..HEAD`, each command and each **same-pattern** control on its own line exactly as
       run (summing included), with its real count and the HEAD it was taken at; row 4's control matches (≥ 1) with the row's own regex; row 7 gives a
       runnable count-only command (the secret read from `.env.dev` inside the command, never printed) for the diff, the tree (`git grep -c -F`) and all
       history (`git log -p --all`), with the `.env.dev` control. All three audits re-run; G1–G10 restated.
    2. **Criterion 12 described instead of pasted** (spec: "each needs pasted output in the log"; spec 32 finding 2 / spec 34 finding 2 precedent). The
       log gives the command `grep -rnE "did not get id|does not get id|already present|db:seed|moved on|sequence" README.md AGENT.md docs/*.md
       scripts/test-all.* node-service/package.json docker-compose.dev.yml node-service/scripts/*.ts`, then a prose summary for "Before" and "After".
       Run as written it prints **21** lines at HEAD; at the start (`git grep -nE "<same pattern>" 6be9846 -- README.md AGENT.md 'docs/*.md'
       'scripts/test-all.*' node-service/package.json docker-compose.dev.yml 'node-service/scripts/*.ts' | wc -l`) **24**. The conclusion stands (the
       reviewer reproduced it: no current-tense line still describes the wrong-id exit).
       **Done when:** the re-run pastes, verbatim, the full output of that grep at `6be9846` (via `git grep … 6be9846 -- …`) and at HEAD, and marks
       which lines changed and which were left as still true.
- **35** — Item 8: Node-side happy-flow system test → `ralph/specs/35-node-system-test.md`
Promise: `<promise>SYSTEM-TEST-COMPLETE</promise>` · max iterations 20 · **needs H4 (live broker)**
  - [x] Approved (user, H2)
  - [x] Implemented (Sonnet) — re-run 2026-12-13 (log "CLOSE-OUT SPEC 35 RE-RUN"): findings 1-3 closed, no change under `node-service/` or elsewhere but the log:
    F1 the 33a entry restored (2f95dc6, `grep -c '^@@ -2402'` -> 0); F2 G6 restated, 12 rows for `9921949..HEAD`, every control >= 1, row 7 script body + counts 0/0/0 (control 1);
    F3 criteria 5, 8 (the test's own 3 x 202 ids = the 3 `message.persisted` ids, via a fetch tap outside the repo), 10, eol count 0, G5 command pasted. Criteria 1-10 re-run live (2 passes 13.5 s / 12.1 s wall;
    Python stopped -> exit 1 in 39 s naming `create`; mutation red/green; leftover 0); Node 569 / 38 at 100 %, Python 613 / 653, audits = baseline.
    First pass: 2026-12-13 (log "CLOSE-OUT SPEC 35"): `tests/system/happyFlow.test.ts` + `test:system` script; all 10 criteria pass (2 consecutive passes, Python-stopped failure names the step in 38 s, mutation red/green); Node 569 / 38 at 100 %, Python 613 / 653, audits = baseline.
    **Unticked by the 2026-12-13 review (3 findings below, log/evidence only).** The code passed review: criteria 2-8 reproduce live (2 passes 12 s /
    10 s wall; Python stopped -> exit 1 in 41 s naming `create`; restart -> pass, leftover 0; the test's own three 202 ids = Python's three
    `message.persisted` ids), reviewer mutation R23 (status route always `active: true`) red at `deactivate` then green, `afterAll` cleaned up after
    the red run, `src/`/Python/compose/contracts diff 0, no existing test changed, gates and audits = baseline, real secrets 0 in diff/tree/history.
    A re-run needs **no change under `node-service/` or the docs it edited** — only `docs/AI convestion.txt`.
    *(Review notes N1-N4 — test hardening — were placed here as "findings 4-7" by 1c20c87 after this spec was already Reviewed; moved the same day,
    at the user's request, to spec 35a part B, where the loop will reach them.)*
  - [x] Reviewed (Opus) — 2026-12-13 first review **sent back** (log "SPEC 35 REVIEW: sent back (3 findings)"); 2026-12-13 re-review **pass**
    (log "SPEC 35 RE-REVIEW: pass"): findings 1-3 closed as written (log at 9921949 a byte-identical prefix of HEAD; every re-run G6 command and control
    reproduces, row 7 script 0/0/0 control 1); code diff since the first review 0; criteria 2-10 re-run live (2 passes 8 s / 8 s; Python stopped -> exit 1 in
    40 s naming `create`; tapped 202 ids = persisted ids 3/3; leftover 0); reviewer mutation R24 (read side reports `src` for `any`) red at the `direction`
    assertion then green, cleanup held; gates and audits = baseline. No manual item.
  - **Review findings (2026-12-13, Opus — `docs/AI convestion.txt` "SPEC 35 REVIEW: sent back (3 findings)") — closed (confirmed by the re-review, log
    "SPEC 35 RE-REVIEW: pass"):**
    1. **Commit 891c122 rewrote a reviewed spec's log entry instead of spec 35's** (REVIEW §5 "Docs part of done"; §4a). Titled "spec 35 log - row 5
       same-pattern control that matches", it edits lines 24025-24026, which belong to "CLOSE-OUT SPEC 33a" (heading line 23921, reviewed in 9921949):
       33a's row 5 (`grep -cE 'readFile|…' $S -> 0 ; control … node-service/tests (summed) -> 13`) is replaced by spec 35's row text, and 33a's
       row 6 (XSS) is **deleted**. Evidence: `git show 891c122 | grep -c '^-.*6 XSS'` -> 1; `grep -n "^CLOSE-OUT SPEC 33a (" "docs/AI convestion.txt"`
       -> 23921, the next heading is 24045. Spec 35's own row 5 (the "CLOSE-OUT SPEC 35" entry) still says its control "printed 0 … (control not
       matching …)", so the row 891c122 meant to fix is unfixed. (Its corrected control reproduces: `grep -cE "readFile|readdirSync|read_bytes|path\.join"
       node-service/tests/unit/application/use-cases/PublishWriteUseCases.test.ts` -> 3.)
       **Done when:** the two 33a lines are restored byte-for-byte —
       `git diff 9921949 HEAD -- 'docs/AI convestion.txt' | grep -c '^@@ -2402'` -> 0 (no hunk inside the 33a entry) — and spec 35's row 5 is restated
       with the matching control in the re-run's own entry (append-only: earlier entries are history and are never edited).
    2. **G6 does not reproduce as written** (REVIEW §4a; spec 29 F2 / 30 F3 / 32 F1 / 34 F3 / 33a F1 precedent). Rows 1, 3, 6, 8, 9, 10, 11, 12 are prose
       with no command and no count; row 2 has no control; row 4's "over the 3 files -> 0 each" names no files; row 5's control reads 0 (finding 1); row 7
       has no whole-tree or all-history count of the real secrets (REVIEW §4b row 7 minimum; the spec 33a re-review N1 asked for the counting script's body
       in the row). The reviewer's rows, each with a matching same-pattern control, are in the review entry (e.g. row 6 needs `\)\.json\(` — Node always
       writes `res.status(..).json(..)`, so `res\.(send|json)` matches nothing anywhere, control 0).
       **Done when:** the re-run's G6 restates all 12 rows for `9921949..HEAD`, each command and each same-pattern control on its own line exactly as run,
       with its real count (≥ 1 for every control) and the HEAD it was taken at; row 7 pastes the body of a count-only script (secret read from `.env.dev`,
       never printed) and its diff / tree / history / control counts. All three audits re-run; G1–G10 restated.
    3. **Criteria described instead of pasted, and one substituted silently** (spec: "each needs pasted output in the log"; spec 32 F2 / 34 F2 / 33a F2;
       PROMPT G9). c5: the spec says "`ps -a` pasted" — the log gives a summary. c8: the spec asks for the passing **test run's** three `operation_id`s
       matched to its 202 bodies; the log substitutes a manual curl round trip on `203.0.113.111` without a Question, while G9 says "no ambiguity decided
       silently". The test discards its 202 ids, but they are observable without a code change: the reviewer's `NODE_OPTIONS="--require <scratch>/tap_fetch.js"
       npm run test:system` printed `d086a0a8-…`, `43fc060d-…`, `dd22c954-…`, exactly the next three `message.persisted` ids (source in the review entry).
       c10: the `package.json` diff is described. G3's eol command is written `git ls-files --eol ... | grep -c` (does not run); G5 gives no command or count.
       **Done when:** the re-run pastes, run this pass: `… ps -a` verbatim; c8 for the test's own run (the tap, or a Question if another reading is
       wanted) with the 202 ids and the three persisted ids side by side; `git diff 9921949..HEAD -- node-service/package.json node-service/package-lock.json
       | grep -E '^[+-][^+-]'` output; `git ls-files --eol node-service | grep -c "w/crlf"` with its count; G5 as `git diff 9921949..HEAD --name-status --
       '*test*'` with its output.
- **35a** — (A) Q16: a foreign `Origin` answers 403 `CORS_ORIGIN_DENIED` (logged at `warn`), not the generic 500; (B) system-test hardening from
  the spec 35 review notes N1-N4 → `ralph/specs/35a-cors-origin-403.md`
Promise: `<promise>CORS-403-COMPLETE</promise>` · max iterations 20 · **needs H4 (live broker, part B)**; no manual item
  - [x] Approved (user, in the loop session 2026-12-13: "I approved it") — written 2026-12-13 by the reviewer (Opus) after Q16 (A); part B added the same day at the user's request (N1-N4 had been
    put on spec 35 after it was Reviewed). Placed before 36 because Postman (36) and the README (37) document status codes. Approved by the user 2026-12-13.
  - [x] Implemented (Opus 5.5 as implementer) — re-run 2 2026-12-13 (log "CLOSE-OUT SPEC 35a RE-RUN 2"): findings 1-3 closed in c6fdadf, no src change
    (scripts/test-all.* 569 -> 576 measured; README system-test paragraph = TESTING.md; getRulesAndCors.test.ts header comment-only, addendum 2); criteria 1-15
    and G1-G10 re-run (BEFORE probe regenerated at 1e10f41; part B live, tap 3/3). Earlier: 2026-12-13 (log "CLOSE-OUT SPEC 35a" + "SPEC 35a RE-RUN"): a08af1f 403 `CORS_ORIGIN_DENIED`;
    a1acd1e / 047b568 / 8854a5e system-test hardening (B1-B4, Q20 B hint); criterion 13 met under Q19 (A). Node 576 / 40 suites, coverage 100.
    **Unticked by the 2026-12-13 review (2 findings below, docs only).** The code passed review: criteria 1-15 reproduce as written (probe
    BEFORE = the log byte for byte, 22 no-Origin / allowed rows identical, 11 foreign rows 500 -> 403; live backend 403 x3, warn 5, leaks 0;
    system test 2 passes; Python stopped -> `create` hint; R23 -> `deactivate` hint, id python 2 / backend 0; silent server 10 012 ms; tap 3/3);
    reviewer mutations R25 (callback back to a plain `Error`) and R26 (403 branch echoes the origin in ACAO) red then green; all 12 G6 rows +
    controls reproduce; secrets 0/0/0; gates and audits = baseline. A re-run needs **no change under `node-service/src` or `node-service/tests`**
    (Q21 ruled (A): the one exception is finding 3's comment-only edit in `getRulesAndCors.test.ts`).
  - [x] Reviewed (Opus) — 2026-12-13 first review **sent back** (log "SPEC 35a REVIEW: sent back (2 findings)"); 2026-12-13 re-review **pass**
    (log "SPEC 35a RE-REVIEW: pass"): findings 1-3 reproduced closed as written (test-all.* 576, README paragraph = happyFlow.test.ts, header
    comment-only, 7/7); code diff since the first review 0; criteria 3, 5, 7, 11-15 re-run live (2 passes 8.2 s / 7.7 s; Python stopped -> `create`
    hint; R23 -> `deactivate` hint, id python 2 / backend 0; silent server 10 013 ms; tap 3/3); reviewer mutation R27 (stack in the CORS warn) red then
    green; all 12 G6 rows reproduce (row 1's control only with the diff anchor dropped - review N1, carried 🟢); gates and audits = baseline. No manual item.
  - **Review findings (2026-12-13, Opus — `docs/AI convestion.txt` "SPEC 35a REVIEW: sent back (2 findings)") — closed (confirmed by the re-review, log
    "SPEC 35a RE-REVIEW: pass"):**
    1. **Stale Node test count in both test-all scripts** (REVIEW §3 "Stale docs" names `scripts/test-all.*`; spec criterion 8 "grep every doc
       for the old Node test count"; the same class as spec 26 finding 1). The G8 grep `grep -rnE "\b569\b|\b1222\b|38 suites|212 tests" README.md
       AGENT.md docs/*.md` left out `scripts/`. Evidence: `grep -rnE "\b569\b" scripts/test-all.sh scripts/test-all.ps1` ->
       `scripts/test-all.ps1:107:    # ---- Node: 569 tests, needs no database` and `scripts/test-all.sh:32:# ---- Node: 569 tests, needs no database`;
       measured `npm test` -> `Tests: 576 passed, 576 total`.
       **Done when:** both lines say 576 (measured this pass); `grep -rnE "\b569\b|\b1222\b|38 suites" README.md AGENT.md docs/*.md scripts/test-all.sh
       scripts/test-all.ps1` -> no output, pasted with the command; the re-run's G8 grep includes `scripts/test-all.*`.
    2. **README's system-test paragraph made untrue by part B** (REVIEW §3 "Stale docs"; G8). `README.md:695` still says "(30 s per step; a timeout
       names the step and asks whether the Python service is running)". Since a1acd1e / 8854a5e the `deactivate` / `delete` steps say the consumer
       already applied the create and point at the python-rule-service logs (Q20 B), every message carries the step's `operation_id`, and every
       request has a 10 s timeout with its own message. `docs/TESTING.md:130` was updated; the README was not. Evidence: reviewer run under R23 ->
       `deactivate (operation_id d7fb2beb-…): … - the consumer already applied the create, so this command was published or applied wrongly - look for
       its operation_id in the python-rule-service logs (the backend logs the request line, not the id)`.
       **Done when:** README:695 states the per-step hints (self-heal / create -> is python-rule-service running; deactivate / delete -> the command
       went wrong, look in the python-rule-service logs), the `operation_id` in the message and the 10 s per-request timeout, in line with
       `docs/TESTING.md:130`; `grep -n "asks whether the Python service is running" README.md` -> no output; the re-run restates G1-G10 incl. G6
       (all 12 rows with same-pattern controls, all three audits) for its own diff.
    3. **Stale header comment in `getRulesAndCors.test.ts` (Q21, ruled (A) 2026-12-13).** Lines 14-16 still say the CORS rejection answers 500 and
       that Q16 is open; since a08af1f it is 403 `CORS_ORIGIN_DENIED`. Evidence: `grep -nE "answers 500|Question Q16|does not change it"
       node-service/tests/integration/adapters/in/http/getRulesAndCors.test.ts` -> 15, 16.
       **Done when:** the comment states the 403 (PROMPT.md "spec 35a addendum 2"); that grep -> no output; `git diff <re-run start>..HEAD --
       node-service/tests/integration/adapters/in/http/getRulesAndCors.test.ts | grep -E '^[+-][^+-]'` pasted, every line a ` * ` comment line;
       `npx jest getRulesAndCors` -> all passed, count unchanged; G5 lists it under addendum 2.
- **36** — Item 9: Postman collection → `ralph/specs/36-postman-collection.md`
Promise: `<promise>POSTMAN-COMPLETE</promise>` · max iterations 15 · **manual M4**
  - [x] Approved (user, H2)
  - [x] Implemented (Sonnet 5.5) — re-run 2 2026-12-16 (log "CLOSE-OUT SPEC 36 RE-RUN 2"): re-review finding 1 closed, log only (G6 restated, 12 rows each with its literal command + same-pattern control, range 65a366e..42e3c1c, row 7 script body inline, counts 0/0/0 control 2; all three audits, G1-G10). Earlier: **unticked by the 2026-12-16 re-review (1 finding, "Re-review findings" below).** Re-run 2026-12-16 (log "CLOSE-OUT SPEC 36 RE-RUN", 4b4b96c): finding 1 closed (the `?type=ip` script asserts only key `ip` + every rule `type === 'ip'` on every attempt, mutation red against the live body); finding 2 closed (G6 restated, 12 rows with literal commands + same-pattern controls, row 7 script body inline, counts 0/0/0 control 2). First pass: 2026-12-16 (log "CLOSE-OUT SPEC 36", e549bdd): `docs/postman/` collection (v2.1, 6 folders, 18 scripts) + `dev` environment + 9-test structure test (route list read from the real router); README "Postman" section; Node 585 / 41 suites, coverage 100, Python 613 / 653, mypy clean. Criteria 1-9 pass (curl run in folder order leaves 0 rules; mutations a-c red then green). `npm audit` 20 moderate vs baseline 19 (new `semver` advisory, package files untouched) - see Notes. Q22 written.
    **Unticked by the 2026-12-16 review (2 findings below).** The rest passed review: criteria 2, 3, 5, 7 reproduce as written; criterion 6 re-run
    live (ids 670-672, every lookup on attempt 1, `direction` `src`, leftover 0/0/0); mutations a-c + reviewer R28 (new route in `firewallRoutes`
    with no request) and R29 (`X-User-Id` dropped from one request) red then green; frozen-code diff 0; no existing test changed; every logged G6
    count reproduces once its shorthand is expanded at e549bdd; secrets 0/0/0 (control 2); gates = baseline, `npm audit` 20 = lockfile drift.
    A re-run changes **only** the `?type=ip` request's test script (finding 1) and the log (finding 2) — nothing under `node-service/` or the docs.
  - [x] Manual M4 observed (user — REVIEW §7) — **deferred by the user 2026-12-16: "defer M4 to the re-review"** (finding 1 changes the
    collection, so the Runner must run on the final file). **Deferred again at the 2026-12-16 re-review: "defer M4 to the next re-review"**
    (the collection is final at 4b4b96c; the open finding is log-only, so a Runner run on that file counts). **Observed 2026-12-16 in the
    second re-review** (log "SPEC 36 RE-REVIEW 2: pass", §7): both files imported, `dev` = `baseUrl` http://localhost:3000 + `userId` 1 only;
    Runner (Functional, Local, 15/15, 1 iteration, `dev`) ran 14:00:03 -> All 19 / Passed 19 / Failed 0 / Skipped 0 / Errors 0, 5 s 18 ms; every
    lookup on attempt 1; afterwards `GET /rules` -> 0 rules with 203.0.113.120 / closeout-postman.example.test / 59120.
  - [x] Reviewed (Opus) — 2026-12-16 first review **sent back** (log "SPEC 36 REVIEW: sent back (2 findings)"); 2026-12-16 re-review **sent
    back** (log "SPEC 36 RE-REVIEW: sent back (1 finding)"); 2026-12-16 second re-review **pass** (log "SPEC 36 RE-REVIEW 2: pass"):
    re-review finding 1 closed as written (every G6 row + control copy-pasted at 42e3c1c gives the logged count, row 7 script 0/0/0 control 2,
    G1 one rule per file); re-run 2 append-only, nothing outside the log; reviewer mutation R32 (`operation_id` out of "Delete port rule") red
    then green; gates and audits = baseline; M4 observed.
  - **Re-review findings (2026-12-16, Opus — log "SPEC 36 RE-REVIEW: sent back (1 finding)"):** first-review finding 1 is **closed** (reviewer:
    `node -e` check -> `true`; the collection's real scripts run live in folder order 19/19 passed, leftover 0; reviewer mutation "one domain rule
    leaked into the `ip` group" -> HEAD script red, 65a366e script green). A re-run changes **only** `docs/AI convestion.txt` (a new entry) and
    this file — nothing under `docs/postman/`, `node-service/`, `python-rule-service/` or the README.
    1. **First-review finding 2 not closed — G6 still does not reproduce as written** (REVIEW §4a). Its Done-when: "each command and each
       same-pattern control written out in full on its own line (no `D`, no "(history)", no "(same)"), exactly as run". The re-run's G6
       (log "CLOSE-OUT SPEC 36 RE-RUN", lines ~26172-26202) writes only row 1 in full; rows 2-6, 8, 9, 11, 12 are `... | grep -cE '…' -> N ;
       control -> N`, with a closing note "the "..." stands for the same `git diff …`"; row 4 reads "control (same regex, h) -> 71"; `d` / `h`
       are defined once. Evidence: `grep -nE "^\s+[0-9]+ +[A-Za-z ]+ +\.\.\. \|" "docs/AI convestion.txt" | sed -n '1,20p'` lists those rows;
       expanded at 4b4b96c every count does reproduce (reviewer: 0/30, 1/55, 0/122, 0/71, 0/72, 0/47, 0/64, 0/58, 0/41, 0/164; row 10 0 / 8) —
       the evidence is right, the form is not. Also G1 names a rule for 2 of the 7 files it read (PROMPT.md G1: "+ one rule each").
       **Done when:** the re-run's G6 restates all 12 rows for its own range at a named commit: every row's diff command **and** its control
       written out in full, each on its own line, as one copy-pasteable command (no `...`, no `d` / `h` / `D`, no "(same …)", no "control ->"
       without its command), with its count (every control ≥ 1); row 7 its script body + diff / tree / history / control counts; all three
       audits re-run; G1 names one rule for each file read; G1-G10 restated. A reviewer copy-pastes any row and gets the logged count.
  - **Review findings (2026-12-16, Opus — `docs/AI convestion.txt` "SPEC 36 REVIEW: sent back (2 findings)"):**
    1. **A requirement in the spec's prose only partly done, narrowed without a Question** (REVIEW §3 "Requirements in prose"; §5 "ambiguity
       resolved on its own"). Spec 36 §1 item 3: "`GET /api/firewall/rules?type=ip` (200, every rule `type === "ip"`)". The collection's
       "Get IP rules (wait for create)" checks `to.have.property('ip')` and `found.type === 'ip'` on the one rule it finds — never every rule.
       The log reframes it ("every rule type === ip is checked on the rule it finds"); Q22 does not mention it. Evidence:
       `node -e "const c=require('./docs/postman/firewall.postman_collection.json');const r=c.item[2].item[1];console.log(/every\(/.test(r.event.find(e=>e.listen==='test').script.exec.join('\n')))"`
       -> `false`. Live, the full check would pass (reviewer curl run: `?type=ip` -> `keys=ip`, every rule `type` `ip`, 0 others).
       **Done when:** that request's test script asserts, in a `pm.test` on **every** attempt (not only when the rule is found), that the body's
       only key is `ip` and that every rule in `ip.blacklist` + `ip.whitelist` has `type === 'ip'`; the same `node -e` prints `true`; criteria
       2, 3 and 6 re-run (criterion 6 shows the every-rule check's field); one mutation of the new assertion (e.g. `'ip'` -> `'domain'` in it)
       shown failing by running the script logic against the live `?type=ip` body, then reverted; `npx jest` 585 unchanged.
    2. **G6 does not reproduce as written** (REVIEW §4a; spec 35a re-review N1: "From spec 36 on, write every H-control's regex out
       literally"; spec 35 F2 / 33a F1: row 7 pastes its script body). The log says "Exact commands are in the scratchpad script g6.sh" and
       gives row 7 as `python -I g6_secrets.py` — both lived in the implementer's session scratchpad and are gone. Rows 1-6, 8, 9, 11, 12 write
       `D | grep …` with D defined once and the control as "control (history) -> N" under a one-line definition, not as a command. Every logged
       count does reproduce once expanded at e549bdd (reviewer: 0/30, 33/53, 1/122, 0/70, 6/71, 0/47, 0/64, 0/58, 0/41, 0/163; row 10 0 / 8);
       the reviewer's own row 7 count is 0 diff / 0 tree / 0 history, control 2.
       **Done when:** the re-run's G6 restates all 12 rows for its own range, each command and each same-pattern control written out in full on
       its own line (no `D`, no "(history)", no "(same)"), exactly as run, with its real count (every control ≥ 1) and the commit it was taken
       at; row 7 pastes the full body of its count-only script (secret read from `.env.dev`, never printed) and its diff / tree / history /
       control counts; no evidence refers to a file outside the repo. All three audits re-run; G1-G10 restated.
- **37a** — Q23: `npm audit fix` (no `--force`), lockfile only; accept the rest in writing → `ralph/specs/37a-npm-audit-fix.md`
Promise: `<promise>AUDIT-FIX-COMPLETE</promise>` · max iterations 10 · no manual item
  - [x] Approved (user) — written 2026-12-16 by the reviewer (Opus) after Q23; **approved by the user 2026-12-16: "approve spec 37a"**. Placed
    before 37 so the close-out audit starts from the lower count.
  - [x] Implemented (Opus 5.5 as implementer) — 2026-12-16 (log "CLOSE-OUT SPEC 37a" + "SPEC 37a RE-RUN (Q25 A)"): `npm audit fix` -> 6afb081, lockfile
    only, 3 dev `semver` entries (6.3.1 -> 6.3.2 x2, 7.8.5 -> 7.8.6), 0 added / 0 removed / 0 crossing a major; GHSA-rfgr-cjwv-66j6 gone, full `npm audit`
    20 -> 19, `--omit=dev` 0, prod tree identical (104 lines). Q25 (A): 989b221 `./docs:/docs:ro` on the dev `test` + `test-debug` services -> the
    container counts 585 and the Postman suite runs. The container's wall-clock timeouts (584/585, 580/584) reproduce on an image built from the
    e851803 lockfile (579/582) - pre-existing, per the user's choice "Prove it's pre-existing". Node 585 / 41 at 100 %, system test pass, Python 613 / 653,
    mypy clean, audits as above. Q24 (two readings) open for the reviewer.
  - [x] Reviewed (Opus) — 2026-12-16 **pass** (log "SPEC 37a REVIEW: pass"). Criterion 8's container line accepted under Q26 (A) (user:
    "Accept, carry to 37"; spec 37a + spec 37 addenda); Q24 readings confirmed. No manual item.
- **37** — Item 10: README for setup from zero + phase close-out → `ralph/specs/37-readme-and-closeout.md`
Promise: `<promise>CLOSEOUT-COMPLETE</promise>` · max iterations 20 · **needs H6; manual M5**
  - [x] Approved (user, H2)
  - [x] Implemented (Opus 5.5 as implementer, Ralph loop) — re-run 2026-12-16 (log "CLOSE-OUT SPEC 37 RE-RUN", work commit 8db7414): findings
    1-3 closed, only `README.md` + `docs/plans/closeout-ralph-plan.md` changed. F1: step 5 opens with the wait (ts-node under nodemon), the ready
    signal `Firewall API listening on port 3000` (checked on the live backend log) and "Empty reply / refused = wait and retry", plus `logs backend` in
    its block (`grep -n "Firewall API listening" README.md` -> 92, 98). F2: step 6 names `test-all.sh` and `test-all.ps1` + host tools (`grep -c` -> 1).
    F3: grep -> no output; sentence now "No send-back ... concerned a behaviour bug", with 33 N1 -> 33a and M1 -> Q9 named. Criteria 1-10 re-run (links
    40 / 28 / 0 missing, anchors 12 + 3 / 0; arch refs 65 identical as a set + 8); Node 585 / 41 at 100 %, Python 613 / 653, mypy clean, test-all exit 0,
    test:system pass; audits = baseline; G6 12 rows + controls, secrets 0 everywhere (control 1/1). M5 re-check is the reviewer's.
    First pass: 2026-12-16 (log "CLOSE-OUT SPEC 37", work commit 7371dd4): README top-level 🚫
    warning, "Run it from zero (dev stack)" (6 steps, three env files by name, one `up`, no manual migrate/seed), the VM agent URL + read-limit note,
    the 7-row decisions table (before "## API Endpoints"), stale lines fixed (prod `down`, 413 / 429 rows, `exec -w`, Q26 `run --rm test` wording);
    QUICK_START / TESTING stale counts; ARCHITECTURE.md 73 refs re-checked (8 fixed), diagram + §5; CHANGELOG [5.1.0] + package.json 5.1.0 (H6);
    close-out plan "How the loop actually went"; carried list rows 10/12 (500 half), 13, 19, 25 marked + rows 26-32 added. All 10 criteria pass:
    links 28 paths 0 missing, anchors 11 + 3 resolved; Node 585 / 41 at 100 %, Python 613 / 653, mypy clean, test-all exit 0, test:system pass;
    audits = baseline (19 / 0 / clean); secrets 0 in diff / whole phase / tree / history (control 1/1). Questions Q27, Q28 (non-blocking).
    **Unticked by the 2026-12-16 review (3 findings below, docs only).** Everything automated passed review: criteria 1-10 reproduce as
    written (ARCHITECTURE refs the same 65 + 8 as a set; link checker 28 / 0 missing, anchors 11 + 3 / 0); gates and audits = baseline;
    test:system 1/1, leftover 0; test-all exit 0; every G6 row + control reproduces, row 7 0/0/0/0 control 1/1; reviewer mutations R33-R35
    (broken path / in-page anchor / cross-file anchor in a README copy) red; code + test diff 0. A re-run changes **only** `README.md`,
    `docs/plans/closeout-ralph-plan.md`, the log and this file — no code, compose, test, lockfile or other doc.
  - [x] Manual M5 observed (user — REVIEW §7) — **re-checked 2026-12-16 in the re-review, 0 deviations** (log "SPEC 37 RE-REVIEW: pass", §7
    verbatim): the user re-read README steps 5-6 (lines 90-110) as the newcomer of the first run; on "wait / ready signal / Empty reply = retry",
    "PowerShell test command + what to install" and "anything else to guess", user verbatim: "1 yes 2 yes 3 none".
    First run: **observed 2026-12-16 in the review, 2 deviations** (log "SPEC 37 REVIEW: sent back", §7
    verbatim): fresh clone of 2d6f225 (local, origin is 19 behind) + `down -v`, PowerShell, env files copied from the examples; `up -d --build`
    -> db healthy, migrate + seed exited (0), `Created user` id 1, backend + python running, no manual step; first `curl.exe /health` ->
    `curl: (52) Empty reply from server` (backend listening only at 14:40:20, ~12 s after `up` returned), retried -> `{"status":"ok"}` + empty
    rule lists. User on the four candidate points: "1,2 no I don't. 3 yes 4 yes" -> findings 1 and 2 below. **Re-check at the re-review:** the
    user reads the fixed steps 5 and 6 and confirms (the stack-up behaviour is unchanged: code / compose diff 0, so no second from-zero run).
  - [x] Reviewed (Opus) — 2026-12-16 first review **sent back** (log "SPEC 37 REVIEW: sent back (3 findings)"); 2026-12-16 re-review **pass**
    (log "SPEC 37 RE-REVIEW: pass"): findings 1-3 closed as written (F1 grep 92 / 98; F2 grep 1; F3 grep no output, new facts match fix_plan);
    criteria 1-10 re-run (links 40 / 28 / 0 missing, anchors 12 + 3 / 0); Node 585 / 41 at 100 %, Python 613 / 653, mypy clean, test:system 1/1,
    test-all exit 0; audits = baseline; every G6 row + control reproduces, row 7 0 everywhere (control 1/1); reviewer mutations R36-R38 red; M5 0 deviations.
  - **Review findings (2026-12-16, Opus — `docs/AI convestion.txt` "SPEC 37 REVIEW: sent back (3 findings)"):**
    1. **README step 5 does not say the backend needs time after `up -d` returns** (M5, user: "3 yes"). The newcomer ran step 5's curls at once:
       `curl.exe http://localhost:3000/health` -> `curl: (52) Empty reply from server` (same for `/api/firewall/rules`), with `ps -a` showing
       `backend … Up 7 seconds`. `logs backend` -> `Firewall API listening on port 3000` at 14:40:20 (seed `Created user` 14:40:06): nodemon +
       ts-node compile before the port answers. Retried later -> `{"status":"ok"}` / 200.
       **Done when:** step 5 says the API answers some seconds after `up` returns (dev runs ts-node under nodemon), how to tell it is ready
       (`docker compose … logs backend` shows `Firewall API listening on port 3000`), and that `Empty reply` / connection refused right after
       `up` means wait and retry; the re-run pastes `grep -n "Firewall API listening" README.md` (≥ 1, inside "Run it from zero") and
       `sed -n` of the new step 5; criteria 3-5 re-run (headings, run-order grep, links/anchors 0 missing).
    2. **README step 6 names only the Git Bash test script** (M5, user: "4 yes"). "Run it from zero" opens with "Git Bash or a Linux shell
       (Windows PowerShell 5.1: use `curl.exe` …)", but step 6 gives only `./scripts/test-all.sh`; `.\scripts\test-all.ps1` exists and AGENT.md
       names it. Evidence: `sed -n '/^## Run it from zero/,/^## Decisions/p' README.md | grep -c "test-all.ps1"` -> 0.
       **Done when:** step 6 names both scripts (and, in one clause, that the host run needs Node 24 + `npm install` and the Python venv — or a
       link to where the README says so); the same command -> ≥ 1, pasted; criterion 5 re-run (0 missing).
    3. **The close-out section opens with a claim its own table contradicts** (REVIEW §3 "Stale docs" / accuracy; 🟢). `docs/plans/
       closeout-ralph-plan.md` "How the loop actually went": "**No review in this phase found a behaviour bug in shipped code**". The same section's
       spec 33 row says "N1: the seed's wrong-id guard was not atomic → spec 33a", and "What worked" says "M1 found Q9" (`npm run db:seed` ->
       `tsx: not found`, a broken script). Evidence: `grep -n "No review in this phase found a behaviour bug" docs/plans/closeout-ralph-plan.md` -> 1.
       **Done when:** the sentence says that no **send-back** concerned a behaviour bug, while review notes / manual checks found two real ones
       (33 N1 -> 33a, M1 -> Q9); the grep above -> no output, the corrected line pasted. Also add spec 37's own row result once reviewed (not now).
- **Item 11** — AI chat records under `docs/ai/` — **no spec** (plan ruling 22: "Undecided" in the plan
of record). See Questions.

---

## Human / pre-loop prerequisites

| # | Step | Status |
|---|---|---|
| H1 | Commit or stash the todo file and this session's Ralph files; cut `feature/closeout-stages-1-12` from the tip of `feature/complete-commands` | ✅ files were committed (5d24296); branch cut by the spec 26 implementer from that tip, 2026-12-08 — see Q3 |
| H2 | Approve each micro plan (tick its "Approved" line) — **and confirm plan ruling 23: tutor mode suspended for this loop** | ✅ ruling 23 confirmed by the user 2026-12-08 (tutor mode suspended for this loop — implementer and reviewer only) · specs 26–37 written and all approved by the user 2026-12-08 |
| H3 | Docker Desktop running | ⏳ each session |
| H4 | Queue empty, the four bindings present (28-day idle expiry) in the CloudAMQP UI | ⏳ before specs 29, 32, 35 · **spec 35: observed by the user 2026-12-13 16:45:56-16:46:01** (CloudAMQP screenshots): `noammazouz.rules` classic, durable, idle; Ready 0 / Unacked 0 / Total 0; Consumers 1 (the dev `python-rule-service`, up); Bindings (4) = (Default exchange binding) + `firewall.commands` -> `noammazouz.rule.create` / `.delete` / `.status`, no arguments; policy `expires 2419200000` (28 d), `max-length 10000` |
| H5 | REVIEW §7 manual checks M1–M7, each observed before its spec is Reviewed | M1 ✅ 2026-12-09 (spec 29 re-review) · M2 ✅ 2026-12-09 (spec 30 re-review) · M3 ✅ 2026-12-09 (spec 32 review) · M6 ✅ 2026-12-13 (spec 33 review) · M7 ✅ 2026-12-13 (spec 33a review) · M4 ✅ 2026-12-16 (spec 36 second re-review) · M5 ✅ 2026-12-16 (spec 37 re-review: "1 yes 2 yes 3 none"; first run had 2 deviations, findings 1-2, closed) |
| H6 | Rule on the two Questions below (item 11, version number) | ✅ 2026-12-16, user verbatim: "Q1 A, Q2 A" — keep the compiled `docs/AI convestion.txt`; close-out version `5.1.0` |

Audit baseline: **measured in spec 26 (criterion 0).** Last known (2026-12-02, P9): `npm audit --omit=dev`
**0**; full `npm audit` **19 moderate**, dev-only (`glob` / `minimatch` via nodemon and test-exclude, fix is a
breaking `--force`); `pip-audit -r requirements.txt` **clean**.
Re-measured in spec 37a (Q23), 2026-12-16, after `npm audit fix` (no `--force`; lockfile only, 3 dev `semver` entries 6.3.1 -> 6.3.2 /
7.8.5 -> 7.8.6): full `npm audit` **19 moderate**, dev-only (GHSA-rfgr-cjwv-66j6 gone; the 19 are listed under "Accepted (Q23)" in the
Notes), `npm audit --omit=dev` **0**, `pip-audit -r requirements.txt` **clean**. Before the fix: 20 moderate (spec 36 run).

## Blocked

Append here when an item cannot proceed: what you tried, the exact error, and what you believe is
needed. Then stop **without** emitting a completion promise.

- **Spec 28 criterion 5 blocked on Q5 (2026-12-08).** Dockerfile moved to `node:24-alpine` and committed; criteria
  1-4 and 6-9 pass. `docker compose ... run --rm test` fails 4 suites with ENOENT on `/contracts/...` because the
  compose `test` service mounts only `./node-service`. This is pre-existing: the same command on a `node:20-alpine`
  image fails the same 4 suites. With `-v <repo>/contracts:/contracts:ro` added on the command line, Node 24 passes
  488/488 (= host). Needs the user's ruling on Q5; then a re-run closes criterion 5. Implemented left unticked.
  - **Resolved 2026-12-08:** the user ruled Q5 → (A); criterion 5 now passes (488/488). No longer blocking.
- **Spec 29 blocked on Q6 and Q7 (2026-12-09).** The compose change is implemented, and the changes to compose and
  docs are committed (log "CLOSE-OUT SPEC 29"). Criteria 1, 3, 6, 7 and 8 pass, and so does 9 (gates and audits
  are at baseline; the config-output check gives 0). Criteria 4 and 5 expect alembic's own `Running upgrade` and
  `Context impl PostgresqlImpl` lines, which alembic never prints in this repo (Q6). Criterion 2's literal command
  raises KeyError, because the `-debug` service is profiled; with `--profile debug` it prints the expected line
  (Q7). The behaviour itself is proven: probe `current` goes from empty to `0002 (head)`, the diagnostic run prints
  both upgrade lines, the run is idempotent, and the probe is dropped (count 0). The exit-3 mutation leaves backend
  and python both "not started". Implemented is left unticked. A re-run closes the block once both are ruled.
  - **Resolved 2026-12-09:** user ruled Q6 (A), Q7 (accept `--profile debug`), Q8 (A, later spec); re-run passed all
    9 criteria (log "SPEC 29 RE-RUN"). No longer blocking.

- **Spec 31 awaiting a ruling on Q12 (2026-12-09).** The work is committed (380ec37) and passes every criterion; G5 forbids the
  promise while a test change outside the permitted list stands. Rule on Q12, then a re-run (or the reviewer) closes it.
  - **Resolved 2026-12-09:** user ruled Q12 (A); PROMPT.md's permitted list carries the addendum. No longer blocking.

- **Spec 32 awaiting a ruling on Q13 (2026-12-09).** Work committed, criteria 1-11 pass (log "CLOSE-OUT SPEC 32"); G5 forbids the promise while edits outside the permitted list stand. Implemented left unticked until Q13 is ruled.
  - **Resolved 2026-12-09:** user ruled Q13 (A); PROMPT.md's permitted list carries the spec 32 addendum. No longer blocking.

- **Spec 35a not yet approved** (2026-12-13). Its "Approved (user)" box is unticked and the item says **Not yet approved**; no work
  started. Tick Approved (and confirm H4 for part B), then re-run the loop.
  - **Resolved 2026-12-13:** the user approved spec 35a in the loop session ("I approved it"). No longer blocking.

- **Spec 35a awaiting a ruling on Q19 (2026-12-13).** Parts A and B committed (a08af1f, a1acd1e, 047b568); criteria 1-12, 14 and 15 pass and
  G1-G10 hold (log "CLOSE-OUT SPEC 35a"). Criterion 13 fails only its wall-clock bound (22 s vs 20 s; the test itself fails at 10.0 s with the
  named message). Implemented left unticked, no promise, until Q19 is ruled. Q20 (hint wording) is open too, not blocking.
  - **Resolved 2026-12-13:** user ruled Q19 (A) and Q20 (B) after the loop hit its 20-iteration limit; applied in the same session (log "SPEC 35a RE-RUN").

- **Spec 37a criterion 8 blocked on Q25 (2026-12-16).** `npm audit fix` done and committed (lockfile only: 3 dev `semver` entries); criteria
  1-7 and 9-10 pass and the rest of criterion 8 passes (log "CLOSE-OUT SPEC 37a"). `docker compose … run --rm test` gives 576 tests with
  `postmanCollection.test.ts` failing to run (ENOENT `/docs/postman/…`, no `docs` mount since spec 36 — pre-existing, not the lockfile); with
  `-v <repo>/docs:/docs:ro` the suite runs (9/9) and the total is 585, but that full run had 5 tests time out at 5 s (corsOriginDenied,
  writeRoutesRouting, unknownRoute — the spec 28 N1 bind-mount load flake; `run --rm test npx jest tests/integration/adapters/in/http` alone ->
  217/217). Implemented left unticked, no promise, until Q25 is ruled; then a re-run closes criterion 8 (a run with all 585 green).
  - **Resolved 2026-12-16:** user ruled Q25 (A); the mount is added in the same session (log "SPEC 37a RE-RUN (Q25 A)").

## Questions

Append here when the plan is genuinely ambiguous and the reading changes the structure of the work.
Continue with the rest of the spec rather than guessing.

- **Q1 — Item 11, AI chat records (plan of record: "Undecided").** (A) Keep the compiled
`docs/AI convestion.txt` as today; (B) from now on, one exported chat per stage under `docs/ai/`
replacing the compiled file for new entries (past entries kept, never rewritten). `FIREWALL_RULES.md`
names `docs/AI convestion.txt` in several places, so (B) also needs a rules-file edit by you. Needed
before spec 37 (H6).
  - **User ruling (2026-12-16): (A)** — "Q1 A". Keep the compiled `docs/AI convestion.txt`; no `docs/ai/`, no rules-file change. Spec 37
    criterion 10 / §10 applies (A). Closed.
- **Q2 — Version number for the close-out CHANGELOG entry.** The phase adds a field (`direction`), two
error responses and a limiter; no response that a correct client relied on changes, except malformed
bodies (500 → 400) and unknown routes (HTML → JSON). (A) `5.1.0` (additive); (B) `6.0.0`. Needed before
spec 37 (H6).
  - **User ruling (2026-12-16): (A)** — "Q2 A". The close-out CHANGELOG entry and `node-service/package.json` `version` are `5.1.0` (spec 37
    criterion 7). Closed.

- **Q3 — H1 done by the implementer (spec 26).** H1 was ⏳ and the branch did not exist, but its precondition held
(clean tree, Ralph files committed in 5d24296). Rather than block the phase on a mechanical step, the implementer ran
`git checkout -b feature/closeout-stages-1-12` at 5d24296. Nothing pushed. Confirm, or rename/re-cut before spec 27.
- **Q4 — spec 26 named replacement also adds one import line** to `api.test.ts`
(`INVALID_JSON_MESSAGE` from `bodyParserErrors`): the spec says "message → the constant", which needs the import.
It is an addition, not a removed/changed assertion or input; the reviewer should confirm it is inside the replacement.
  - **Reviewer (2026-12-08): confirmed inside the replacement.** "message → the constant" cannot be written without
    importing it; the import adds no assertion and changes no input (`.send('{"invalid": json}')` identical).
    Closed — no user ruling needed. **Q3 stays open for the user.**
- **Q5 — spec 28 criterion 5: the compose `test` container cannot see `contracts/`.** Four Node suites read
  `../contracts` (PublishWriteUseCases, writeRoutes, valueObjectContract, routingKeysContract), but
  `docker-compose.dev.yml`'s `test` (and `test-debug`) service mounts only `./node-service:/app`. As a result,
  `run --rm test` has never passed in full since those contract tests were added, on Node 20 or Node 24 (log "CLOSE-OUT
  SPEC 28"). (A) Add `- ./contracts:/contracts:ro` to `test` and `test-debug` in spec 28, as a named extra change
  (one line each, test-only, no runtime effect). (B) Leave compose alone and amend criterion 5 to accept the
  `-v …/contracts:/contracts:ro` command-line run (488/488). Then carry the mount gap as a row for a later spec
  (spec 29 already edits the compose files).
  - **User ruling (2026-12-08): (A).** Done in the spec 28 re-run (log "SPEC 28 RE-RUN"). Closed.
- **Q6 — spec 29 criteria 4/5: alembic prints no log lines.** `python-rule-service/migrations/env.py` never calls
  `logging.config.fileConfig(config.config_file_name)`, so alembic.ini's `[loggers]` section is never applied, and
  `alembic upgrade head` prints nothing beyond our own `database.connect` line, on the host and in the container.
  `grep -n "Running upgrade\|Context impl" "docs/AI convestion.txt"` found no earlier occurrence. The spec rules out
  "any Python code change". Options:
  (A) A named extra in spec 29: add the standard alembic preamble to `env.py`
      (`if config.config_file_name is not None: fileConfig(config.config_file_name, disable_existing_loggers=False)`).
      It is two lines plus an import, with no schema effect. Then `logs migrate` shows the upgrade, as the plan's
      "Done when" asks.
  (B) Amend criteria 4/5 to accept the evidence already gathered: `alembic current` before (empty) and after
      (`0002 (head)`), the table list, and the labelled diagnostic run that shows both `Running upgrade` lines.
      Carry the missing log lines as a row (the plan's "logs migrate shows the upgrade" then stays partial until fixed).
  Recommendation: (A). Without it, the `logs migrate` line in the plan's own "Done when" can never be met, on prod
  either.
  - **User ruling (2026-12-09): (A).** Done in the spec 29 re-run (log "SPEC 29 RE-RUN"). Closed.
- **Q7 — spec 29 criterion 2's command cannot pass as written.** `python-rule-service-debug` has `profiles: [debug]`,
  and `docker compose config` omits profiled services, so `c['python-rule-service-debug']` raises KeyError whatever
  the YAML says. With `--profile debug` added, the output is exactly the expected line (log, criterion 2). Ruling
  needed: accept the `--profile debug` form as criterion 2.
  - **User ruling (2026-12-09): accept the `--profile debug` form.** Closed.
- **Q8 — `python-test` cannot run in a container (pre-existing, spec 29 criterion 7).** Its image dated from
  2026-08-19 (`ModuleNotFoundError: option`). After `build python-test` it fails on
  `/contracts/value-object-cases.json`, because the service mounts only `./python-rule-service`, the same gap as Q5.
  With `-v <repo>/contracts:/contracts:ro` on the command line: 611 passed. Spec 29 says not to change it here.
  (A) Add `- ./contracts:/contracts:ro` to `python-test` in a later spec (as Q5 did for Node); (B) leave it and
  document `run --rm python-test` as needing the extra `-v`.
  - **User ruling (2026-12-09): (A), in a later spec** — not spec 29. Carried as an open row (spec 37 or a spec
    that already edits compose).
- **Q9 — `npm run db:seed` (and `test:connection`) fail on any fresh install: `tsx: not found`** (found by M1, spec 29
  re-review). `tsx` is in no `package.json`; it came transitively via `drizzle-kit`, removed in 0af42cc (2026-11-01, P8:
  alembic owns the schema). Hidden since then because `db_data` kept the seeded row. (A) point both scripts at
  `ts-node` (already a devDependency; no new package); (B) add `tsx` as a direct devDependency (new package, ruling 28).
  - **User ruling (2026-12-09): (A)**, in **spec 33** (it already moves `seed.ts` and edits `db:seed`):
    `"db:seed": "ts-node <seed path>"`, `"test:connection": "ts-node scripts/test-connection.ts"`. The command people
    type does not change. Done when: from a fresh volume, `docker compose … exec backend npm run db:seed` creates user
    id 1, and `npm run test:connection` runs. Spec 37's README may then say `npm run db:seed`.
- **Q10 — seed as a compose step (ruled).** M1's only manual step left is the users seed. Docker's docs
  ([init containers](https://docs.docker.com/compose/how-tos/init-containers/)) model it as a one-shot service with
  `service_completed_successfully`, like `migrate`. Proposal: a **dev-only** `seed` service after `migrate`, `backend`
  waiting on it; prod gets none (the row is test data with a fixed password - never in a migration). Needs `seed.ts` to
  be idempotent first (today a second run inserts another user) and Q9 (A). New scope: spec 29 and the plan leave
  seeding to the README run order. (A) add it in spec 33 or a later spec; (B) keep the seed a documented manual step.
  - **User ruling (2026-12-09): (A), in spec 33, dev only** — "if we only talk about dev then Q10 in spec 33". A dev-only
    `seed` service in `docker-compose.dev.yml` (after `migrate`, `backend` waits on it with `service_completed_successfully`;
    `restart: "no"`); `seed.ts` made idempotent first (creates user 1 only if missing); **prod gets no seed** (fixed
    test password). Done when: from a fresh volume, `up -d --build` alone leaves user id 1, `ps -a` shows `seed exited (0)`,
    and a second `up` adds no user. The spec 33 re-review re-runs M1 from zero. Closed as a ruling; spec 33 must be amended.
- **Q11 — OPTIONS is never rate-limited (ruled; found by the spec 30 review).** `cors()` runs before both limiters and
  ends every OPTIONS with 204. The reviewer's probe: 1001 OPTIONS from one IP -> 1001 x 204, identical at 3c3afee
  (pre-existing, not a regression). The spec's prose ("Write = every other method") and its mount rule ("where the
  current limiter is", i.e. after `cors()`) cannot both hold for OPTIONS. (A) Accept it: an empty 204 is cheap; spec 30's
  re-run documents it (finding 2), and this is carried as 🟢 Low. (B) A later spec mounts the limiters before `cors()`,
  which is a middleware reorder and is out of scope for this phase. Recommendation: (A).
  - **User ruling (2026-12-09): (A)** — "Q11 A". OPTIONS stays unlimited and is carried as 🟢 Low; the docs and comment
    say so (spec 30 finding 2). Closed.

- **Q12 — spec 31 forced two edits to existing tests that PROMPT.md's permitted list does not name.** (1)
  `tests/unit/test_main_entrypoint.py::test_expected_schema_head_reads_the_shipped_migrations` asserted
  `expected_schema_head() == "0002_processed_operations"`; the spec's own migration makes the head `0003_rule_direction`, so the
  expected value is now `"0003_rule_direction"`. (2) `tests/unit/test_rabbitmq_handler.py::_SpyUseCase.execute` (a test double that
  overrides `AddRulesUseCase.execute`) had the 3-argument signature; the spec has the apply use case pass `command.direction`, so it
  raised `TypeError: takes 4 positional arguments but 5 were given`. I added the `direction` parameter (default ANY) and forwarded
  it; the recorded tuple and every assertion are identical. Both are forced by the spec (the head cannot stay 0002; the call carries
  a fourth argument) - the alternative for (2) was passing `direction` only when not ANY, i.e. a production seam for a test, which
  I rejected. (A) Accept both as inside spec 31's named change (and add them to the permitted list); (B) rule otherwise.
  Recommendation: (A).
  - **User ruling (2026-12-09): (A).** Both edits are inside spec 31's named change (schema head `0003_rule_direction`; `_SpyUseCase.execute` gains `direction`). Closed. Spec 32's Node change will hit the same class of issue only in Node, where its list already names the files.

- **Q13 — spec 32 forced test edits beyond PROMPT.md's permitted list (ruled).** Making `FirewallRule.direction` and the IP use case's
  `direction` parameter required (as the spec says) turns these existing tests red at compile/assert time, so setup had to change: (1)
  `GetRulesUseCase.test.ts` and `api.test.ts` seed `FirewallRule` literals - each gains `direction: RuleDirection.ANY` (additions only);
  (2) `PublishIpRulesUseCase.test.ts` five `execute(...)` calls gain the 4th arg `RuleDirection.ANY`; (3) `ipPublishing.test.ts:89` exact key list
  gains `'direction'` (same pin as the named :65); (4) Python `test_rule_direction.py::test_the_existing_create_ip_contract_file...` strips
  `direction` from the (now direction-carrying) create_ip.json before sending, to keep spec 31's "absent means any" proof. Alternative for (1)/(2):
  optional field / defaulted parameter = weaker types or a production seam. (A) Accept all four as inside spec 32's named change (add to the
  permitted list); (B) rule otherwise. Recommendation: (A).
  - **User ruling (2026-12-09): (A).** All four edits are inside spec 32's named change. Closed.

- **Q14 — spec 32: `api.test.ts:44` expected-payload addition (ruled; found by the spec 32 review).** In "should accept a valid
  request, publish it and return 202" the `toMatchObject` expectation gains `direction: RuleDirection.ANY`. It is neither in spec 32
  §6 nor in the Q13 addendum, which names only api.test.ts **seed fixtures**. It was not forced (the partial matcher passes without it)
  and it only strengthens the test. (A) Accept it into the spec 32 addendum (one line in PROMPT.md); (B) revert it. Recommendation: (A).
  Closes review finding 3 of spec 32.
  - **User ruling (2026-12-09): (A)** — "Q14 A". The line stays; PROMPT.md's spec 32 addendum names `api.test.ts:44`. Closed.
    Finding 3's remaining "Done when": the re-run's G5 lists it under its true name (expected payload, Q14).

- **Q15 — spec 33: `scripts/` was never linted with the TypeScript rules (ruled).** `npm run lint` (`eslint . --ext .ts`) did reach
  `scripts/`, but the flat config's TS block matched `src/**/*.ts` only, so ESLint parsed `scripts/*.ts` as plain JavaScript with
  none of the project rules (`npx eslint scripts/test-connection.ts` -> "File ignored because no matching configuration"). The old
  seed had no TS-only syntax, so it never showed; the new seed's `enum` is a parse **error** under it. Linting `scripts/` properly
  (TS parser, `project: tsconfig.scripts.json`) surfaces test-connection.ts's 8 pre-existing warnings (7 `no-console`, 1 return
  type), against criterion 4's "warnings <= 3". (A) same rules, count them (fix the return type; 0 errors / 10 warnings, all
  `no-console`: seed 3, test-connection 7; `src/` still 0); (B) turn `no-console` off for `scripts/` only; (C) keep the seed
  free of TS syntax. Recommendation: (A).
  - **User ruling (2026-12-12): (A)** — "Same rules, count them". Criterion 4 is read like for like: `src/` warnings 0, the
    seed's 3 stay 3 (now all `no-console`), test-connection's 7 are newly visible, not added. Closed.

- **Q16 — a foreign `Origin` is answered with a generic 500 (found by spec 34, criterion 10; pre-existing, NOT changed).**
  `server.ts` calls `callback(new Error('Not allowed by CORS'))`; the plain `Error` reaches `errorHandler`'s generic branch, so a
  browser request from an origin outside `CONSTANTS.ALLOWED_ORIGINS` gets **500** `{status:'error', ...}` with no
  `Access-Control-Allow-Origin` header (pinned by `getRulesAndCors.test.ts`; the body echoes neither the origin nor the CORS text).
  A client mistake answered as a server fault, and the generic branch logs it at `error` with the stack. (A) a later spec: a
  `CorsOriginDeniedError` -> 403 `CORS_ORIGIN_DENIED`, logged at `warn`, plus the test's expectation updated by name; (B) accept
  and document. Recommendation: (A), a small spec of its own (it changes a named response). Needed before spec 37's README if it
  documents the status codes.
  - **User ruling (2026-12-13): (A)** — "about Q16 do A". Spec written: `ralph/specs/35a-cors-origin-403.md` (queue item 35a, after 35 and before 36,
    **not yet approved**). The error lives in `adapters/in/http/middleware/corsErrors.ts`, beside `bodyParserErrors.ts`, not in `domain/errors/`
    (CORS is HTTP). Reviewer probe at 891c122 widened the scope: `GET`, `POST` **and the preflight `OPTIONS`** with a foreign `Origin` all answer 500
    and each logs "Not allowed by CORS" at `error`. The test change is named in PROMPT.md's "spec 35a addendum". Closed as a ruling.
  - **Done by spec 35a (2026-12-13, a08af1f):** `CorsOriginDeniedError` -> 403 `CORS_ORIGIN_DENIED`, logged at `warn` (code only), no
    `Access-Control-Allow-Origin`; every method incl. `OPTIONS`; no-`Origin` and allowed-`Origin` requests unchanged (log "CLOSE-OUT SPEC 35a").

- **Q17 — spec 33 review N1: how should the seed handle "user 1 missing, id sequence moved on"? (ruled)** Today the seed reads, then
  inserts, then checks the id. On a wrong id it exits 1, but the inserted row stays committed. Each later `up` adds another `Test User`
  and fails again, and the seed can never recreate user 1 because the sequence only goes up (R10 control: users `1|2`). Options:
  (A) **upsert + `setval` in one transaction**: insert user 1 with an explicit `id`, `ON CONFLICT (id) DO NOTHING` (drizzle
  `onConflictDoNothing({ target: usersTable.id })`), then resync the sequence (`setval(pg_get_serial_sequence('users','id'), max(id))`,
  guarding the empty-table case). It removes the failure mode: a deleted user 1 is recreated as 1, and re-runs stay idempotent and
  atomic. This is the conventional seed pattern (Rails `reset_pk_sequence!`, Django `sqlsequencereset`). `users.id` is a plain `serial`
  (alembic 0001), so an explicit id needs no OVERRIDING clause. It reverses spec 33 §3's "no sequence manipulation, no explicit id
  insert". (B) **transaction + rollback on a wrong id**: no stray rows from now on, but every `up` still fails until someone steps in
  (`nextval` is never rolled back), and rows left earlier stay. (C) leave it (🟢, dev only, loud). Neither (A) nor (B) deletes rows the
  seed did not make. Recommendation: (A). Scope (user ruling 2026-12-13, option A of the N2 question): a new small spec **33a** carries
  N1 only, placed after 33 and before 34 (it touches `scripts/` only, outside coverage, so spec 34 is unaffected; spec 37's README and M5
  then describe and test the final seed). Re-run M6 from zero plus the deleted-user-1 case. Spec 33a is written once Q17 is ruled and
  then needs its own approval.
  - **User ruling (2026-12-13): (A)** — "Q16 A" (said as Q16 before the renumbering below; it is this question). Upsert with explicit id 1 + `setval`, in one transaction. Spec written:
    `ralph/specs/33a-seed-upsert.md` (queue item 33a, **not yet approved**). Manual check M7 added to REVIEW §7. Closed as a ruling.

- **Q18 — spec 33 review N2: keep the driver error as `cause` in `connectWithRetry` (ruled).** The idea: `throw new Error(msg,
  { cause: lastError })` so that the seed's `Seed: failed` line could show the driver code instead of `code: "none"`.
  - **User ruling (2026-12-13): (A) won't fix.** Reasons, recorded so it is not re-raised: (1) no new information, because
    `connectWithRetry` already logs every failed attempt with its message and code (e.g. `database "…" does not exist 3D000`) right
    above the seed's last line; (2) it changes shared `src/` startup code that the backend uses, which needs new coverage before spec
    34 and an Error Leakage review of every place that logs errors; (3) a chained `cause` makes the driver text (db name, db
    username) travel further if a later change ever logs whole error objects. These errors are startup-only and go to container
    logs, never to an HTTP client. Postgres never echoes the password, and the review counted 0 password/URI matches in the seed's
    failure log. The `code: "none"` in the seed's last line stays, accepted. Closed.
  - **Renumbered 2026-12-13 (reviewer):** these two were first written as Q16/Q17, but spec 34's run (4bdb902) had already
    written a different Q16 (CORS foreign Origin, above). Final numbers: **Q17** = seed upsert (ruled A), **Q18** = error cause
    (won't fix). AI-log entries call them Q16/Q17 (first) and Q18/Q19 (commit 2f1fe7e, a skipped number, corrected the same day).
    Spec 33a moved **after** 34 (34 was implemented against spec 33, before 33a existed); 33a touches only `scripts/`, outside coverage.

- **Q19 — spec 35a criterion 13: the 10 s margin is smaller than this machine's fixed start-up cost (open).** The criterion asks
  `SYSTEM_TEST_BASE_URL=http://localhost:3999 npm run test:system` to exit non-zero "within `REQUEST_TIMEOUT_MS` + 10 s" = 20 s. It
  fails with the named message ("GET http://localhost:3999/api/firewall/rules?type=ip: the gateway did not answer within 10 s",
  `Exceeded timeout` 0), and jest's own `--json` puts the **test's** duration at **10 025 ms**, but the **wall** time is **22 s**: npm +
  jest boot ~3.6 s and ts-jest compiling the suite ~8.4 s (suite start->end 18 399 ms) - a fixed cost, so a shorter
  `REQUEST_TIMEOUT_MS` would not help (spec 35's runs show the same ~7-12 s overhead). Options: (A) read "within" as the test's own
  duration (jest `--json` `duration` <= `REQUEST_TIMEOUT_MS` + 10 s) - met, 10.0 s; (B) widen the wall-clock margin to e.g. + 20 s -
  met, 22 s; (C) something else. Recommendation: (A) - it measures what B2 is about (the request timeout, not jest's start-up).
  Criterion 13 is the only one not met as written; Implemented is left unticked until this is ruled.
  - **User ruling (2026-12-13): (A)** — "for Q19 do A". Criterion 13 is judged by the test's own duration (jest `--json`
    `duration` <= `REQUEST_TIMEOUT_MS` + 10 s), not the wall clock. Closed as a ruling.
- **Q20 — spec 35a B1: the backend never logs the `operation_id` the new hint sends the reader to (open, no code change made).**
  The spec's B1 text has the `deactivate` / `delete` hint say "look for its operation_id in the backend and python-rule-service logs",
  and the test says exactly that. Under R23 (criterion 12b) the status step's id `a86a64d0-...` counted **0** in `logs backend` and
  **2** in `logs python-rule-service` (`message.received`, `message.persisted`): Node's request logger writes method, path and ip only,
  and no Node log line carries the id. Options: (A) keep the wording (spec text) - the Python half is right, the backend half finds
  nothing; (B) reword the hint to "in the python-rule-service logs (the backend logs the request line, not the id)" - a test-only
  change; (C) a later spec makes Node log the `operation_id` it publishes (production code, out of 35a's scope). Recommendation: (B)
  now, (C) as a carried row if wanted. Nothing changed; not blocking on its own.
  - **User ruling (2026-12-13): (B)** — "Q20 do B". The `deactivate` / `delete` hint now points at the python-rule-service logs and says the
    backend logs the request line, not the id (`HINT_COMMAND_WRONG`, test-only; docs/TESTING.md to match). (C) not taken. Closed as a ruling.

- **Q21 — spec 35a: `getRulesAndCors.test.ts:13-16` header comment is false since a08af1f (open; found by the implementer, spec 35a N1;
  confirmed by the review).** It still says the CORS rejection is "pinned, not endorsed … should be a 403 is Question Q16 … this spec does not
  change it". The named replacement (PROMPT "spec 35a addendum") covers the `describe` / `it` titles and the expectation, not this comment, so
  the implementer rightly left it. (A) Add it to the spec 35a addendum as a comment-only edit (no assertion, no input), made in the 35a re-run;
  (B) leave it for spec 37 / a later tidy. Recommendation: (A) - the re-run already touches docs, and a test comment that contradicts the test
  misleads the next reader.
  - **User ruling (2026-12-13): (A)** — "Q21 A". PROMPT.md carries "spec 35a addendum 2" (comment lines 14-16 only). Done in the 35a re-run as
    review finding 3. Closed as a ruling.

- **Q22 — spec 36: `GET /rules` is not an array.** The spec says "`GET /api/firewall/rules` (200, array)"; the API answers an object grouped by type and mode (`{"ips":{"blacklist":[],"whitelist":[]},...}`; `?type=ip` -> `{"ip":{...}}`, README section 4). The collection asserts the real shape and the README says "grouped, not an array"; `src/` untouched. Reviewer: confirm the reading or rule that the API should change (out of scope here).
  - **User ruling (2026-12-16): (A)** — "Q22 A". The collection's reading stands; spec 36 §1 item 3 amended by the reviewer from "(200, array)" to
    "(200, an object grouped by type and mode)". No API change. Closed. (The "every rule `type === "ip"`" half of the same line is review finding 1, not Q22.)

- **Q23 — the new `semver` advisory (spec 36 run: full `npm audit` 20 moderate vs baseline 19).** Raised by the reviewer 2026-12-16 after the
  spec 36 review. The implementer's note said the fix needs a breaking `--force`; a read-only `npm audit --json` shows otherwise: `semver`,
  `glob`, `test-exclude` and the jest chain report `fixAvailable: true` (non-breaking; `semver` 7.8.6 published); only `nodemon` -> `minimatch`
  reports `isSemVerMajor: true`. `npm audit fix --dry-run` at bc44a13: `added 31 packages, changed 3 packages` (transitive, lockfile only).
  Options: (A) accept all 20 in writing; (B) `npm audit fix` without `--force` in its own spec, accept the remainder in writing.
  - **User ruling (2026-12-16): (B)** — "Q23: npm audit fix without --force in a spec 37a, accept the rest". Ruling 28 is satisfied for this one
    change. Spec 37a written (`ralph/specs/37a-npm-audit-fix.md`), awaiting the user's approval. Closed as a ruling.

- **Q24 — spec 37a: two readings the spec's text did not foresee (raised by the implementer 2026-12-16; not blocking, decided by the ruling's
  own words "accept the rest").** (1) Spec §3 asks, per accepted advisory, "why its fix is breaking (`fixAvailable.isSemVerMajor`)". Only
  `minimatch` / `nodemon` have `isSemVerMajor: true`; the other 17 report `fixAvailable: true`, yet `npm audit fix` applies nothing to them,
  because no in-range parent release accepts `glob > 14.0.5` (Notes, "Accepted (Q23)"). They are accepted with that reason instead of a
  breaking-fix reason. (2) PROMPT.md authorizes real-broker messages only in specs 29, 32, 35, 35a B; spec 37a criterion 8 (user-approved)
  names `npm run test:system`, so it was run (fixture values of spec 35, cleaned up by the test). Reviewer: confirm both readings or rule
  otherwise.
  - **Reviewer (2026-12-16, spec 37a review): both readings confirmed.** (1) `npm audit fix --dry-run` at 1079fd7 changes nothing (only the 32
    optional platform binaries); `npm view @jest/reporters@latest dependencies.glob` -> `^13.0.6`, `test-exclude@latest` -> `^13.0.6`,
    `babel-plugin-istanbul@latest` -> `test-exclude ^7.0.1` while `glob@latest` is 15.0.5 - "not fixable in range" is the true reason. (2) The
    user-approved spec names `npm run test:system` in its criteria; that is an authorization by the spec. Closed.

- **Q25 — spec 37a criterion 8: `docker compose … run --rm test` cannot reach 585 since spec 36 (raised by the implementer 2026-12-16;
  BLOCKING spec 37a's promise).** Spec 36's `tests/unit/docs/postmanCollection.test.ts` reads `../docs/postman/…` (= `/docs/postman/…` in the
  container); the compose `test` service mounts only `./node-service:/app` and `./contracts:/contracts:ro` (Q5), so the suite fails to run:
  `ENOENT: no such file or directory, open '/docs/postman/firewall.postman_collection.json'` and the total is **576**, not 585. Not caused by the
  lockfile: the same compose block at e851803 has no `docs` mount (`git show e851803:docker-compose.dev.yml | awk '/^  test:/,/command: npm test/'
  | grep -c docs` -> 0), and with `-v <repo>/docs:/docs:ro` on the command line the suite passes 9/9 on the new image. Spec 37a forbids any
  change outside the package files, so it is not fixed here. Options: **(A)** a one-line `./docs:/docs:ro` on the compose `test` and
  `test-debug` services (the Q5 shape), as an addendum to spec 37a or in spec 37; **(B)** accept criterion 8 with the `-v` mount on the command
  line for this spec and carry the compose line to spec 37; **(C)** something else. The structure test itself is not changed either way.
  - **User ruling (2026-12-16): (A)** — "Q25 A". `./docs:/docs:ro` on the dev compose `test` + `test-debug` services, as an addendum to spec 37a
    (spec file "Addendum — Q25 (A)"). Closed.

- **Q26 — spec 37a criterion 8: `run --rm test` -> 585 passed is never observed (raised by the reviewer 2026-12-16).** Three full plain runs
  on the new lockfile: 584/585, 580/584 (implementer), 584/585 (reviewer: `brokerUnavailable` "Exceeded timeout of 5000 ms"; alone 1/1 in
  13 s). The implementer showed the same class on an image from the e851803 lockfile (579/582). The implementer's session had the user's choice
  "Prove it's pre-existing", but the spec was not amended. Options: accept with the flake carried to spec 37 (recommended); accept without
  carry; send back and fix the flake (needs a new ruling on the container command).
  - **User ruling (2026-12-16): (A)** — "Accept, carry to 37". Spec 37a addendum Q26 states what criterion 8's container line now means;
    spec 37 addendum Q26: the README / QUICK_START must not promise a green `run --rm test`. No compose-command or test change. Closed.

- **Q27 — spec 37: `node-service/package-lock.json`'s own root `"version"` stays `5.0.0` (raised by the implementer 2026-12-16; not blocking).**
  Spec 37 criterion 7 asks for `package.json` to match H6; it is `5.1.0`. The lockfile repeats the root package's version twice (`"version": "5.0.0"`
  at the top and under `packages[""]`); PROMPT.md allows lockfile changes only in spec 37a. (A) leave it - the next `npm install` rewrites both lines,
  nothing reads them (no test or code reads a version: `grep -rn "5\.0\.0\|package.json" node-service/src node-service/tests --include=*.ts` -> no
  output); (B) a two-line lockfile edit as a named exception. Implementer's reading: (A), so the lockfile is untouched in 7371dd4.
  - **User ruling (2026-12-16, spec 37 review): (A)** — "Q27 A". The lockfile's root `"version"` stays `5.0.0` until the next `npm install`. Closed.
- **Q28 — spec 37 criterion 10 runs `npm run test:system`, which publishes and consumes real messages (a reading, not blocking).** PROMPT.md lists
  real-broker messages for specs 29, 32, 35, 35a B; spec 37 (user-approved) names the system test in criterion 10. Same shape as Q24 (2) for 37a,
  which the reviewer confirmed. Done with the phase's fixture value (`203.0.113.110`), queue checked read-only first (`messages=0 consumers=1`),
  nothing left behind (`grep -c 203.0.113.110` -> 0).
  - **User ruling (2026-12-16, spec 37 review): confirmed** — "Q28 confirm". Spec 37's criterion 10 authorises `npm run test:system` (queue read
    first, phase fixture value, leftover 0). The reviewer re-ran it the same way (`messages=0 consumers=1`; 1/1; leftover 0). Closed.

## Notes for the next iteration

### From the planning session (2026-12-08)

- **Not in this phase, still 🚫 production blockers:** carried rows 1 (`X-User-Id` unauthenticated) and 1a
(identity before format on all five write routes, user ruling A 2026-12-03) in
`docs/plans/project9-ralph-plan.md` "After Project 9". The plan of record does not list them; spec 37's
README must say production stays blocked.
- **Carried row 12 is only half closed by spec 26:** a malformed body becomes a 400, but `express.json()`
still runs before the limiters, so it is not rate-limited. Spec 30 must not reorder it.
- **Spec 35's script differs from the plan's literal text** on purpose: `jest tests/system --runInBand`
would find 0 tests because `testPathIgnorePatterns` also applies to a CLI path; the script adds
`--testPathIgnorePatterns=/node_modules/`. Same intent.
- **Spec 31/32 split of the contract files** (ruling 8): the two `invalid/` files land in 31, the `valid/`
file and the `create_ip.json` update in 32 — Node's exact-list contract test is the reason.
- **From spec 26 (2026-12-08):** phase baseline measured at 5d24296 — Node 454 / 22 suites, lint 4 warnings,
coverage All files 85.47 stmts, Python 575 unit / 611 full, `npm audit` 19 moderate (dev-only), `--omit=dev` 0,
pip-audit clean. After spec 26: Node 480 / 24 suites, coverage 85.94; `errorHandler.ts` still has the NotFound
and Conflict branches uncovered (lines 23-29, 33-39) — specs 27 / 33 / 34.
- **From spec 26:** jest `--verbose` per-test lines do not reach a piped console here; use
`--json --outputFile=<scratch>` and print `assertionResults` for per-test tables. ts-node probes outside the repo
need `-P tsconfig.json` (TS5109 otherwise).
- **From spec 26:** body-parser also raises `charset.unsupported` / `encoding.unsupported` (415) — still answered
by the generic 500. Not in ruling 12; a candidate for a later row, not added silently.
- **From the spec 26 review:** that generic-500 path also **logs client input**: `charset.unsupported`'s message is
`unsupported charset "<client value>"` (`body-parser/lib/read.js:79,95,140`) and the frozen 500 branch logs
`err.message` + stack at `error`. 🟢 Low (header value only, upper-cased; no response echo — the body is fixed
text). Pre-existing, frozen by spec 26; carry with the 415 row above, never fix silently. (`encoding.unsupported`'s
message is fixed text — no echo.)
- **From the spec 26 review:** a malformed body on `GET /health` and `GET /rules` now answers 400 `INVALID_JSON`
(was 500) — express.json() runs for every method. Covered by ruling 12's intent; spec 27's catch-all and spec 30's
limiter differentials should expect it.
- **From spec 27 (2026-12-08):** README "HTTP Status Codes" table (Validation & Error Handling) still has no **413**
row - spec 26 documented 413 in the write-route table and API_EXAMPLES only. Spec 37 (README) should add it.
- **From spec 27:** README's per-layer Testing breakdown summed to 454 after spec 26 (its 14 + 12 tests were never
added); fixed in spec 27 with measured per-suite counts (Integration 182, new "HTTP adapter: 12" line). Re-add it
whenever a suite changes.
- **From spec 27:** `requestLogger` logs `req.path` (raw, percent-encoded) at `info` for every request incl. unknown
routes - pre-existing, frozen; 🟢 Low, the carried rows 15/17 shape. `OPTIONS` on an unknown path is answered 204 by
`cors()` before the catch-all (unchanged) - spec 30's per-method limiter differential should expect it.
- **From the spec 27 review (2026-12-08):** G6 grep commands are written in table cells with `\|` for `|`. Pasted
literally, the controls of rows 2, 3, 4, 5, 7 do not match (e.g. r7 -> 0, not 39); with `|` they reproduce. Same as
spec 26's log, so not a send-back yet — **from spec 28 on, write each G6 grep on its own line outside the table, exactly
as run**, or a reviewer must treat it as "does not reproduce as written" (REVIEW §4a).
- **From the spec 27 review:** `routeNotFound.ts` style nit — the module JSDoc block sits above the constants rather than
the exported function, and `ROUTE_NOT_FOUND_MESSAGE` has no doc comment. Spec 34 (which touches coverage) or spec 37 may
tidy it; no behaviour change.
- **From the spec 28 review (2026-12-08):** N1 — `docker compose … run --rm test` can fail one test on jest's 5 s
  default timeout when the host is busy (reviewer: `negativeConfirm.test.ts:53`, 1 of 2 runs; implementer: 2 of 5);
  suites take 60–240 s on the Windows bind mount; alone it is 488/488. 🟢 test infra; spec 29/35 runs of the container
  suite should run it alone. N2 — Node 24 is **maintenance** LTS since Oct 2026 (Node 26 Active LTS): still supported,
  ruling 14 stands; spec 37's README should say "Node 24 LTS", not "current". N3 — `@types/node ^26` types a newer
  runtime than the image (pre-existing). N4 — `origin/feature/closeout-stages-1-12` exists (push of 71e3018 at
  2026-12-08 17:13); the loop may not push — **user to confirm it was theirs.**
- **From spec 29 (2026-12-09):** (a) `backend` exits 137 on `docker compose stop`: SIGKILL after the 10 s grace,
  because nodemon/node does not end on SIGTERM in time. Pre-existing, dev only 🟢. (b) README "Production":
  `down  # stop and remove, including the db_data volume` is wrong, since only `down -v` removes volumes. Spec 37
  should fix it. (c) `up -d --build` does not recreate a running service whose only change is `depends_on`, so the
  new gate first applies to `backend` on its next recreate or M1's from-zero run. (d) migrations use the runtime
  services' db role (single-role design) 🟢. (e) The spec 29 G6 checker `svc_keys.py` lives in scratch. It prints
  len(ports), len(volumes), logging.driver and restart per named service, from `config --format json` on stdin.
- **From the spec 29 review (2026-12-09):** N1 — criterion 5's `logs python-rule-service | grep -c service.ready` run
  straight after `up -d --build` read **0**; ~2 s later **1** (debugpy start-up). Poll, don't read once. 🟢
  N2 — `docs/QUICK_START.md:40` "All 215, both services" is stale since 2026-08-19 (ddcae5e); measured total 1099. Not
  spec 29's; spec 37. N3 — compose header comments are pre-existing and out of date: "Both services log to stdout"
  (dev:5, prod:6) and "four copies" (dev:11). Spec 37 can tidy them. N4 — the local, untracked `.env.prod` still has
  the `.env.example` placeholder db password (count-checked, never printed; already known:
  `docs/plans/project7-ralph-plan.md:196`). Prod is blocked anyway; spec 37's README must say to set a real one. 🟡
  pre-existing. N5 — `python-test` keeps short `depends_on: - db`, gated on neither the healthcheck nor `migrate`.
  The spec puts a migrate step in test profiles out of scope; on a fresh volume it needs the stack `up` first. Carry
  with the Q8 row.
- **From the spec 29 re-review (2026-12-09):** N6 — G6 checkers that live in a session scratch folder (`svc_keys.py`)
  vanish; the reviewer had to rebuild one from its description. From spec 30 on, write the checker inline (`python -c`)
  or paste its source in the log. 🟢 process. N7 — `python-rule-service` exited **137** on `docker compose stop` in C6
  (review 1 saw 0); AGENT.md says "exits 0 in ~2 s". Same shape as spec 29 note (a) for backend. 🟢 dev only.
  N8 — "consumes create_rules commands" in `docker-compose.dev.yml:101` / `docker-compose.prod.yml:83` is stale since
  spec 22 (three commands); spec 37 with N3. M1 steps from zero, for spec 37's README: `down -v` -> `up -d --build`
  (nothing else for the stack) -> seed users (Q9/Q10) -> tests.
- **From the spec 30 review (2026-12-09):** N1 — the Python unit test `test_the_domain_pattern_is_fast_on_hostile_input`
  failed once (53.69 ms) with the docker stack running, then passed 3 out of 3 re-runs. It is timing-sensitive and
  pre-existing (already in the log 5 times); spec 30 changes no Python. 🟢 N2 — a 429 produces no log line
  (express-rate-limit answers it itself and `errorHandler` never sees it), so a throttled agent shows up only in the
  agent's own journal. That is why M2 reads `journalctl`. Pre-existing 🟢. N3 — Windows refused to delete
  `.git/worktrees/pre30` and `.git/worktrees/base` (Permission denied, probably OneDrive). `git worktree list` shows
  only the main tree, so they are harmless; delete them by hand once OneDrive releases them. N4 — criterion 3's
  probe.ts source was not pasted. The reviewer rebuilt it and got the same summaries. From now on, paste a probe's source
  or write it inline (as with spec 29 N6).
- **From the spec 30 re-run (2026-12-09):** OPTIONS is answered 204 by `cors()` before both limiters, so it counts against
  neither and carries no `RateLimit-*` header (probe: 1001 x OPTIONS -> 1001 x 204). Documented in API_EXAMPLES, AGENT.md and the
  server.ts comment; the fix (mount limiters before cors) is a reorder, out of scope - Q11, 🟢 Low.
- **From the spec 30 re-review (2026-12-09), how-to for M3 and later VM checks:** (a) the agent's interval lives in
  `/etc/firewall-agent.conf` (unit `EnvironmentFile=`), not the unit. Edit it, restart, and confirm with the agent's
  `started: poll_interval=Ns` line. `journalctl -u firewall-agent` needs `sudo`. (b) The VM has no `curl`; use
  `wget -q -S -O /dev/null --header=... URL 2>&1`. (c) The host shell is Windows PowerShell 5.1 (`curl` = Invoke-WebRequest,
  no `grep`): use `curl.exe` for GETs and `Invoke-WebRequest -Headers @{...} -Body '...'` for JSON writes, or Git Bash.
  (d) The kernel's "applied" signal is `sudo dmesg -T | grep "ruleset installed"` (`generation G, I ip, P port`, kernel
  repo README:183). The agent re-sends the whole active set on every poll, so look at the 0->1 transition, not one line.
  (e) TEST-NET 203.0.113.x is unroutable, so a ping proves nothing for it; M3 needs an address the VM can really ping.
  (f) VM and host clocks agreed to the second (server `Date:` vs `date -u`). 🟢 process.
- **From spec 31 (2026-12-09, implementer's log notes, carried by the review):** (1) `tests/fixtures/fake_rule_repository.py`
  `save_many` rebuilds `FirewallRule` **without** `direction`, so `stored` always reads `ANY` while the real adapter round-trips it -
  a test double that diverges from the port. Spec 32/34 tests asserting direction through the fake must read `received_batches`, or
  a spec must fix the fake (a named change). 🟢 (2) A running `python-rule-service` started before 0003 keeps the old code until
  restarted; harmless (an INSERT without the column gets `any`). (3) The dev `rules` table is empty, so criterion 3's GROUP BY
  printed no rows.
- **From the spec 31 review (2026-12-09):** N1 — **spec defect for spec 32:** a GET-before/after or "every row any" check on the
  dev db is vacuous while `rules` is empty. The reviewer made the differential non-vacuous on a probe (0002 + 5 seeded rules ->
  Node GET -> upgrade head -> Node GET -> identical). Spec 32's GET criteria should seed their own fixture rows (203.0.113.90–.129)
  or use a probe. N2 — Python rejects `direction` on domain/port **even when it is `"any"`** (ruling 4), so spec 32's Node must
  never put the field on a domain/port command, not even as a default. N3 — G6 row 5's regex (`open\(|readFile|...`) does not see
  `Path.read_bytes()` / `read_text()`; add them from spec 32 on. 🟢 N4 — INVALID_MESSAGE rejections log at `error`, not `warn`
  (pre-existing, frozen, identical at 49eea8f); REVIEW §4's "warn not error for client mistakes" is not met by the Python
  handler - a candidate row for spec 37's carried list, never fixed silently. 🟢 N5 — host-side probe trick for Node with no
  broker: `CLOUDAMQP_URL=amqps://nobody:placeholder@127.0.0.1:1/none PORT=3099 POSTGRES_DB_DEV=<probe> npx ts-node
  src/main/index.ts` starts degraded; on Windows `taskkill //T //F` the PID, or the probe database cannot be dropped.
- **From the spec 32 review (2026-12-09):** N1 — `docs/AI convestion.txt` holds 8 credential-shaped CloudAMQP URLs (host and a
  username, password parts placeholders); the real broker and db passwords count **0** in the tree and in all history (control:
  1 each in `.env.dev`). Pre-existing, not this spec's 🟢. N2 — no test covers a whitespace-padded `" src"`; the reviewer's probe shows
  Zod rejects it (400, no publish). A row for spec 34's coverage work, not a send-back. N3 — README:433 "Node starts sending it in
  spec 32" reads as future; spec 37 may say "since spec 32". N4 — the controller's `direction as RuleDirection` and `mode as RuleMode`
  casts are redundant (Zod's enum output is already the enum type) 🟢 style. N5 — M3 recipe that worked: blacklist `1.1.1.1` (the VM
  can reach it), wait one poll (10 s), `ping`, `journalctl`, `dmesg | grep "ruleset installed"`, delete, repeat.
- **Spec 34 may surface a CORS 500:** a foreign `Origin` reaches `errorHandler`'s generic branch; it is
pinned and asked, not changed.
- **From the spec 32 re-run (2026-12-09):** N1 — an object spread (`...(x ? {} : { direction })`) gets past TypeScript's excess-property
  check on `CreatePortRulesPayload` (mutation d compiled, tsc 0); the `@ts-expect-error` type test pins object literals only, and the
  runtime ipDirection test is what catches it. 🟢 nothing to change. N2 — a mutation that leaves ts-jest with a compile error can hang
  `npx jest` here; run mutation jests with `timeout 240 npx jest … --forceExit`. N3 — G6 grep script with all-history controls takes ~2 min
  (`git log -p --all` x13); the AI log itself quotes the patterns, so later (D) counts include those quotes — read the (C) line for code.
- **From the spec 32 re-review (2026-12-09):** N1 — the re-run's per-file attribution line wrote its command as `grep -c...`. It reproduces
  exactly with the six row patterns OR'd, and it is not a G6 row, so this is not a send-back. From spec 33 on, write every command in full,
  annotations included. 🟢 process. N2 — G6 (D) and (K) counts move with every later docs commit, because the log quotes its own
  patterns. To reproduce them, a reviewer runs (D) at the HEAD the log names and subtracts the later commits' own lines from (K). Implementers:
  name the HEAD each count was taken at. 🟢 process.
- **From spec 33 (2026-12-12):** N1 — **Note for the user (not editable by the loop):** `.cursor/rules/FIREWALL_RULES.md:178` still
  lists `ConflictError` as an example TypeScript error class; it no longer exists (spec 33, ruling 18). Suggested text:
  "(`ValidationError`, `NotFoundError`, `ServiceUnavailableError`)". Line 161's naming example (`ValidationError`, `NotFoundError`)
  is still true. N2 — criterion 14's "611 passed" predates specs 31/32; measured **653** (= AGENT.md, post-spec-32), all passed.
  Spec text only. 🟢 N3 — `docs/project9-migration-analysis.md:20,78,81,95` still name `ConflictError` / `409`: a dated analysis of
  commit `6381553` (its header says so), left as history like `SECURITY_AUDIT.md`. 🟢 N4 — the seed's "new user did not get id 1"
  guard was also exercised by mutation (a): with the check removed, the second run inserted user 2 and exited **1**, so a
  compose `up` would have kept `backend` down rather than silently doubling users. N5 — `scripts/test-connection.ts` still prints
  `error.message` on a failed connection (pre-existing, host-only diagnostic, the redacted URI only); out of this spec. 🟢
  N6 — `npm run build` writes into `dist/` without cleaning it, so a deleted module's old `.js` survives in a reused `dist/`
  (here `ConflictError.js`, `seed.js`); criterion 4 was proven with a fresh `--outDir`. The production image builds from a
  clean stage, so it is unaffected. 🟢
- **From the spec 33 review (2026-12-13):** N1 — the seed's "new user did not get id 1" guard fails loudly (exit 1, backend stays
  down) but is not atomic: the row it inserted stays, so while the condition lasts every `up` adds another `Test User` (R10 control:
  users `1|2` after one failing run). A transaction rolled back on the wrong id would leave nothing; a later spec may do it, never
  silently. 🟢 dev only. N2 — `Seed: failed` logs `code: "none"` for connection failures, because `connectWithRetry` rethrows a plain
  `Error` after its attempts (the driver's `3D000` only appears in its own attempt lines). Harmless, but the `code` field is
  uninformative on the most likely failure. 🟢 N3 — `noRuleWrites.test.ts:28` ("anywhere in src/") and `:63` ("in src/") JSDoc still
  name src/ only; the scans cover scripts/ too. Spec 34 may tidy. 🟢 nit. N4 — criterion 12 and M6 start `python-rule-service`, which
  consumes the dev queue, though PROMPT.md lists only specs 29/32/35 for consuming; the queue was `messages=0` (checked read-only first).
  Later specs whose criteria run a full `up` should say "check the queue first". 🟢 process. N5 — PowerShell 5.1 strips inner double
  quotes passed to native exes, so `exec db sh -c '... "SELECT ..."'` prints nothing there; give users Git Bash for psql one-liners, or
  PowerShell's `Get-Content … | Set-Item env:` loader for env sourcing. 🟢 process.
- **From the spec 34 review (2026-12-13):** N1 — **CRLF drift outside node-service too (older, not spec 34's):** `git ls-files --eol | grep -c
  "w/crlf"` -> 57 at review start: 45 besides finding 1's 12. They are 33 `contracts/**/*.json`, 7 Python files from specs 31/32
  (`conversion.py`, `models.py`, `add_rules_use_case.py`, `entities.py`, `enums.py`, `fake_rule_repository.py`, `test_rule_direction.py`),
  2 `docs/` files and 3 `ralph/archive` files. No gate reads their endings today (Python 613/653 green, the JSON parses), so nothing fails.
  The same `rm` + `git checkout --` loop over the whole repo clears them; the user's call. 🟢 N2 — spec 34 criterion 4 quoted an older Jest
  wording (`coverage threshold for statements (100%) not met`). The real message is `Jest: Coverage for statements (NN%) does not meet
  "global" threshold (100%)`. The implementer recorded this; the reviewer amended the spec text (docs-only). 🟢 N3 — `getRulesAndCors.test.ts`'s
  JSDoc says the 400s are answered "reading nothing from the repository", but no test asserts it (a `SeedableRuleRepository` spy would). The
  claim is true by inspection (the controller validates before calling the use case). 🟢 nit. N4 — still not covered, carried: the spec 32
  review N2 whitespace-padded `" src"` direction test (not in spec 34's boxes); the spec 27 review's `routeNotFound.ts` JSDoc tidy and the
  spec 33 review N3 `noRuleWrites.test.ts` JSDoc (spec 34 may not edit `src/` or existing tests). Spec 37 or a later spec. 🟢 N5 — the
  implementer's note stands: `RabbitMqCommandPublisher.staleEvents.test.ts` copies the mock channel/connection builders of the existing
  publisher test; extract them to `tests/fixtures/` when that file may be edited. 🟢
- **From the spec 34 re-run (2026-12-13):** mutation-harness rule — restore a mutated file with `git checkout -- <file>` (or write bytes / `newline=''`), then check `git ls-files --eol node-service | grep -c "w/crlf"` -> 0; never write the saved copy back in Windows text mode.
- **From the spec 34 re-review (2026-12-13):** N1 — a mutation that does not compile fails the whole suite under ts-jest (the reviewer's first
  `if (false && …)` form on db.ts: TS2322, "4 failed, 4 total"). That looks red but proves nothing about the tests. Run `npx tsc --noEmit` on
  every mutation and count it only if tsc exits 0 and the named test fails on an assertion. 🟢 process. N2 — the re-run's G5 sentence for
  `git diff 4bdb902..HEAD -- node-service | wc -l` gives no number (measured 0). Write the count. 🟢 nit. N3 — the re-run loop was launched with
  33a's promise while 34 was first in the queue; the implementer re-ran 34 only and emitted no promise, which was correct. 33a is next. 🟢 process.
- **From spec 33a (2026-12-13):** N1 — the spec's criterion 7 wording "no insert, no setval" on a re-run: the upsert still executes one `INSERT ... ON CONFLICT (id) DO NOTHING`, which writes no row, consumes no sequence value (`last_value` 3|t before and after) and runs no `setval`. The observable claim holds; the literal "no insert statement" would need the read-first select the spec removes (item 4). Reviewer to confirm that reading. 🟢 N2 — M7 is the user's (needs `down -v`, off-limits for the loop). N3 — the seed's compose comment (`docker-compose.dev.yml:77-84`) and README scripts table still say "creates user 1 only if missing" — true, left (compose is out of scope).
- **From the spec 33a review (2026-12-13):** N1 — implementer's N1 **confirmed**: "writes nothing" on a re-run means no row and no sequence change; executing
  `INSERT … ON CONFLICT (id) DO NOTHING` is the only form item 4 allows. Not a finding. N2 — **criterion 7 cannot catch a `setval` that runs on every run**:
  in its state `max(id)` = `last_value` = 3, so an unconditional `setval(max)` leaves `3|t` too. Reviewer mutation R21 (the `if (user === undefined) return`
  guard removed; tsc 0) on a probe with the sequence ahead of `max(id)` (users {1,2}, `last_value` 3): real code `3|t` -> `3|t`, mutant `3|t` -> **`2|t`**,
  red; reverted, green. The behaviour is right; a later seed spec should use a sequence-ahead state for its "re-run writes nothing" check. 🟢 N3 — REVIEW §7
  M7 step 3's `exec db sh -c '… "DELETE …"'` fails in PowerShell 5.1 (inner quotes stripped -> `ERROR: syntax error at end of input`, nothing deleted; the
  two SELECTs print nothing). A form that works in PowerShell: `"DELETE FROM users WHERE id = 1;" | docker compose … exec -T db sh -c 'psql -U $POSTGRES_USER
  -d $POSTGRES_DB -tA'` (SQL on stdin, no inner double quotes). Env loading for pytest in PowerShell: `Get-Content ..\.env.dev, .env.dev | Where-Object { $_
  -match '^\s*[A-Za-z_][A-Za-z0-9_]*=' } | ForEach-Object { $k, $v = $_ -split '=', 2; Set-Item "env:$($k.Trim())" $v.Trim().Trim('"').Trim("'") }`. Use
  both in spec 37's README and in later manual checks. 🟢 process. N4 — the `db.transaction` callback (`async tx => …`) has no explicit return type;
  `@typescript-eslint/explicit-function-return-type` allows typed function expressions, so lint is silent. FIREWALL_RULES says "always". 🟢 nit, a later
  touch of the seed may annotate it. N5 — a re-run never resyncs a sequence that is *behind* `max(id)` (e.g. someone inserted an explicit id by hand while
  user 1 existed): by design (spec 33a item 3, "a re-run writes nothing"); dev only. 🟢
- **From the spec 33a re-review (2026-12-13):** N1 — G6 row 7's command is `python -I /tmp/g6_secrets.py`; the script reproduced this session (counts
  0/0/0, control 1, prints counts only - read before running), but it lives in `/tmp` and its body is not in the log, so a later reviewer may not have it.
  From the next spec on, paste the counting script's body (it holds no secret) in the G6 row, or keep it under the scratchpad and quote it. 🟢 process.
  N2 — row 11's first control (`grep -c 'X-User-Id' … server.ts middleware/*.ts`) matched 0; the implementer disclosed it and added a matching
  same-pattern control (`grep -rci 'x-user-id' node-service/src/adapters/in` -> 1). Accepted because disclosed; a control that reads 0 is not a control. 🟢
  N3 — reviewer mutation R22: `setval(…, false)` (off-by-one: is_called false) -> probe from empty `1|f`, plain insert **duplicate key on users_pkey**
  (red); reverted -> `1|t`, insert -> 2 (green). Criterion 5's collision proof catches it.
- **From the spec 35 review (2026-12-13):** *N1-N4 are spec 35a part B (user 2026-12-13); N5-N6 stay notes.* N1 — the poll's failure text always ends "is python-rule-service running and bound to the queue?", also for
  `deactivate` / `delete`, where Python ran the create fine (R23 showed it at `deactivate`, the cause there was Node). Naming the step keeps it diagnosable;
  a per-step hint would be better. 🟢 N2 — `fetch` has no per-request timeout: a gateway that accepts the connection and never answers ends in jest's bare
  150 s timeout, not the named message. A stopped gateway fails fast (`fetch failed`). 🟢 N3 — `tests/` is in ESLint's `ignores` and no format gate reads it;
  `happyFlow.test.ts:193` is not Prettier-formatted (`npx prettier --check "tests/**/*.ts"` -> 9 files, 8 pre-existing). 🟢 pre-existing class. N4 — the
  test types `IpRule.mode` / `.direction` as `string` and four `pollRule` callbacks have no explicit return type (contextually typed; lint never sees
  tests). A black-box client asserting wire values may keep `string`; FIREWALL_RULES says "always" for return types. 🟢 nit. N5 — a `node-service/` file
  edit while the stack is up restarts `backend` (nodemon on the bind mount); a mutation run must wait for `/health` after the edit and after the revert. 🟢
  process. N6 — criterion 8 is easiest with a fetch tap preloaded from outside the repo (`NODE_OPTIONS=--require`), no test change; the reviewer's source
  is in the review entry. 🟢 process.
- **From the spec 35 re-review (2026-12-13):** N1 — the re-run's G1 names 8 files but only 3 rules (PROMPT G1: "one rule each"). 🟢 process. N2 — G6 row 12b
  calls the two `\bany\b` hits "comment words"; line 190 is the string literal `'any'` in `toBe()`. The count and the conclusion (no `: any` / `as any`) are
  right. 🟢 nit. N3 — reviewer mutation R24 (`PostgresRuleRepository.ts:37` reports `src` for `any`) failed at the `direction` assertion in 12 s, and
  `afterAll` removed the rule after an assertion failure too (R23 showed it after a poll failure).
- **From the spec 35a run (2026-12-13):** N1 — `getRulesAndCors.test.ts` header comment (lines 13-15) still says the CORS 500 is "pinned, not
  endorsed ... this spec does not change it"; stale since a08af1f, but outside the named replacement, so not edited. A comment-only fix needs a
  ruling. 🟢 docs. N2 — mutation (a) as a one-liner (`false && ...`) breaks tsc narrowing; "drop the branch" is the valid form (log). 🟢 process.
  N3 — `instanceof Error` is false for fetch's `DOMException` inside jest's context; the system test checks `name` (047b568). 🟢 fixed.
- **From the spec 35a review (2026-12-13):** N1 — `CorsOriginDeniedError.code` is typed `string`; `typeof CORS_ORIGIN_DENIED_CODE` would be
  tighter (type precision). 🟢 nit. N2 — the no-echo test (`corsOriginDenied.test.ts`) reads `response.text` only. Reviewer mutation R26 (the 403
  branch sets `Access-Control-Allow-Origin` to the request's origin) was caught by the three ACAO assertions, not by it, so headers are covered,
  just elsewhere. 🟢 N3 — hostile `Origin` probe on the live backend: `null`, `<script>…`, trailing slash, upper case, `…3000.evil.test`, a 10 KB
  host, `%00` -> 403, no echo, no ACAO, warn only (8 lines, 0 error); `" http://localhost:3000"` -> 200 (HTTP strips leading whitespace, so it *is*
  the allowed origin); empty `Origin` -> 200 (treated as none; pre-existing). 🟢 N4 — Q20 (C) (Node logs the `operation_id` it publishes) was not
  taken; spec 37's carried list should name it. 🟢 N5 — `.git/worktrees/pre35a` could not be deleted (Permission denied, OneDrive; same as spec 30
  review N3); `git worktree list` shows only the main tree. 🟢

### From the spec 35a re-run 2 (2026-12-13)

- The first pass's saved probe tables (`probe_before.txt` / `probe_after.txt`) were written before `cors_probe.ts` masked UUIDs, so their 202 body
  hashes are random; comparing a new run against them shows false diffs on the 202 rows. Re-run 2 regenerated BEFORE at 1e10f41 in a scratch worktree
  with the masked probe (status / code / ACAO / log columns identical to the saved BEFORE). 🟢
- `.git/worktrees/wt_before` (that scratch worktree) could not be deleted: Permission denied (OneDrive), as with `pre30` / `pre35a` / `base`;
  `git worktree list` shows only the main tree. The user may delete the `.git/worktrees/` leftovers by hand. 🟢

### From the spec 35a re-review (2026-12-13)

- N1 — G6 row 1's control is written "control H RulesController.ts (same pattern) -> 3". Read literally (with the row's `^\+.*` diff anchor) on a
  `git show` file it gives **0**; with the anchor dropped, as rows 3 / 6 / 11 / 12 write their H-controls, it gives the logged **3**. Carried, not sent
  back: one control, path given, count correct under the convention its sibling rows spell out, and the row's own 0 is visible in the 6-line diff.
  **From spec 36 on, write every H-control's regex out literally** (no "(same pattern)" / "(same)"). 🟢 process.
- N2 — row 4's control `git log -p --format= | grep -cE '^\+.*(exec\(|…|execSync)'` is 147 at c6fdadf (as logged) and 148 at HEAD: b94c8e5's log
  entry quotes the pattern. A control taken on the whole history drifts with every log entry that quotes it; name the commit it was taken at. 🟢 process.

### From the spec 36 run (2026-12-16)

- `npm audit` full is **20 moderate** (baseline 19): a new dev-only `semver` advisory (GHSA-rfgr-cjwv-66j6, ReDoS in range parsing); `package.json` / lockfile untouched, `--omit=dev` 0, `pip-audit` clean. Advisory-database drift, not this spec; the fix is a breaking `--force` / new dependency decision. 🟡 for spec 37's close-out audit.
  **Corrected 2026-12-16 (reviewer):** the `semver` fix is **not** breaking (`fixAvailable: true`); ruled in Q23 (B) -> spec 37a.
- One unidentified failing test in the first `npx jest --coverage` of the pass (584/585); three clean re-runs after. If it recurs: `npx jest --coverage 2>&1 | grep "●"`. 🟢
- Spec 36 criterion 6 proves the expectations by curl; the Postman scripts are only compile-checked (`new Function`) here. M4 (the Runner) is the user's. `pm.execution.setNextRequest` needs a current Postman. 🟢

### From the spec 36 review (2026-12-16)

- N1 — the implementer's unidentified 584/585 coverage run did not recur in the reviewer's 3 `npx jest --coverage` runs + 1 `npm test` (all 585). Still 🟢 carried.
- N2 — collection variables (`ruleId`, `domainRuleId`, `portRuleId`) persist in Postman between runs. If a later run's lookup fails, its PATCH / DELETE
  reuse the previous run's id and answer 202 (async, the id is already deleted) — the failed lookup test is still red, so the run is not green. 🟢 —
  optional hardening: `pm.collectionVariables.unset('ruleId')` etc. in the Create requests.
- N3 — the structure test hardcodes the mount prefix `/api/firewall` and `GET /health` (both live in `server.ts`, not in the router). A new route on
  `app` directly, outside `firewallRoutes`, would not be required by the test. 🟢 (spec asked for "every route `firewallRoutes` registers plus `/health`").
- N4 — G6 evidence must live in the log itself: a scratchpad is session-only, so "commands are in g6.sh" cannot be reproduced later (finding 2). 🟢 process.

### From the spec 36 re-review (2026-12-16)

- N1 — "leaves nothing behind" holds only on a **green** run: when a lookup exhausts its 10 attempts, the created rule stays (reviewer's mutated
  run left id 766, deleted by the reviewer). In Postman the PATCH / DELETE then send a stale `ruleId` (spec 36 review N2) or an unresolved
  `{{ruleId}}`; the run is red either way. 🟢 — M4 step 3 is the check; if it shows a leftover, delete it by id.
- N2 — the lookups' 500 ms wait is a pre-request `setTimeout(function () {}, 500)`, which relies on the Postman sandbox waiting for pending
  timers. Not observable outside Postman; M4 observes it. 🟢
- N3 — the live 400 for `999.1.1.1` echoes the value in `message` — already carried (post-P9 #17, 🟢 Low), not new.

### From the spec 37a run (2026-12-16)

**Accepted (Q23)** — the 19 advisories `npm audit` still reports after `npm audit fix` (no `--force`), all **moderate, dev-only**: none is in
the production tree (`npm audit --omit=dev` -> `found 0 vulnerabilities`; `npm ls --omit=dev --all --parseable` identical before and after
the fix, 104 lines). Measured at the spec 37a lockfile. Spec 37's CHANGELOG and close-out audit use this list.
- `minimatch` — GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 (range 7.0.0 - 11.0.7). Paths: `nodemon@3.1.14 > minimatch@10.2.6`;
  `ts-jest > @jest/transform > babel-plugin-istanbul@8.0.2 > test-exclude@7.0.2 > glob@10.5.0 > minimatch@9.0.9`. Not prod (`--omit=dev` 0).
  Fix is breaking: `fixAvailable {name: nodemon, version: 3.1.11, isSemVerMajor: true}` (a downgrade of a direct dev dependency; nodemon latest
  3.1.14 still wants `minimatch ^10.2.1`).
- `nodemon` (direct devDependency) — via `minimatch` above. Not prod. Fix is breaking: same `isSemVerMajor: true`.
- `glob` — GHSA-3g3m-2fjr-6pw4, GHSA-qxr8-q827-836c, GHSA-c6wh-w8c3-cv3g (range `<=14.0.5`), + via `minimatch`. Paths:
  `jest > @jest/core > @jest/reporters@30.5.2 > glob@13.0.7`; `ts-jest > @jest/transform > babel-plugin-istanbul > test-exclude@7.0.2 > glob@10.5.0`.
  Not prod. **Not breaking per npm (`fixAvailable: true`), but not fixable:** `npm audit fix` applies nothing to it, because no in-range release
  of a parent accepts `glob > 14.0.5` — `@jest/reporters@latest` (30.5.2, installed) and `test-exclude@latest` (8.0.0) both depend on
  `glob ^13.0.6`; `babel-plugin-istanbul@latest` (8.0.0) on `test-exclude ^7.0.1`. Clears when jest ships a `glob` 15 range. See Q24.
- `test-exclude` — via `glob`, `minimatch`. `ts-jest > @jest/transform > babel-plugin-istanbul > test-exclude@7.0.2`. Not prod. `fixAvailable: true`,
  not fixable (same reason as `glob`).
- `babel-plugin-istanbul` — via `test-exclude`. Not prod. `fixAvailable: true`, not fixable (same reason).
- The jest chain, each "via" the packages above, each not prod, `fixAvailable: true`, not fixable (same reason): `jest` (direct devDependency),
  `jest-cli`, `@jest/core`, `@jest/reporters`, `@jest/transform`, `@jest/expect`, `@jest/globals`, `babel-jest`, `jest-circus`, `jest-config`,
  `jest-resolve-dependencies`, `jest-runner`, `jest-runtime`, `jest-snapshot` (14).
- Count: 5 above + 14 = **19** = `npm audit` total. 🟡 Medium carried, dev-only; re-check at spec 37 (`npm audit fix --dry-run`).

Other notes:
- The reviewer's dry-run "added 31 packages" (bc44a13) and this run's dry-run after the fix ("added 32 packages") are **not** lockfile
  additions: the 32 `add` lines are optional platform binaries (`fsevents`, 20 `@unrs/resolver-binding-*`, 11 `@parcel/watcher-*`) already in the
  lockfile but not installed on Windows. The real `npm audit fix` printed `changed 3 packages` and the lockfile diff adds 0 entries. 🟢
- The Python timing test `test_the_domain_pattern_is_fast_on_hostile_input` (50 ms bound) failed again under load (`npm ci` / container jest
  running): 54-78 ms; passes on a quiet machine. Already carried (spec 30 review N1); Python untouched by this spec. 🟢
- The first `docker compose run --rm test` ran concurrently with the Python suite and showed `3 failed` suites (570 total) — the spec 28 C5
  load flake; re-run alone for the logged result. 🟢
- **The container suite is never reliably green on this machine** (after Q25 A): three full `run --rm test` runs 584/585, 580/584 and, on the pre-fix
  e851803 lockfile, 579/582 - all wall-clock timeouts (5 s default, 60 s in rateLimits) or a suite lost to teardown, 265-571 s per run; every failing
  suite passes alone. Spec 28 N1, now affecting the close-out: spec 37's M5 / any "run --rm test -> 585" criterion should expect it. Possible fix
  (needs a ruling, not done): `--runInBand` or a higher `testTimeout` for the container `test` command only. 🟡

### From the spec 37a review (2026-12-16)

- N1 — the container flake (above) recurred in the reviewer's run: 584/585, `brokerUnavailable` 5 s timeout, 278.995 s; alone 1/1 in 13.297 s.
  Ruled Q26 (A): carried 🟡 to spec 37 (addendum). A real fix (`--runInBand` or `testTimeout` on the container `test` command) needs its own
  ruling - not done.
- N2 — the implementer wrote spec 37a's Q25 addendum itself (989b221). The user's option (A) text said "as an addendum to spec 37a", so it is
  covered, but amending a spec is the reviewer's role (REVIEW §3 "Spec defects"); from spec 37 on the implementer writes a Question and the
  reviewer writes the addendum. 🟢 process.
- N3 — the implementer read PROMPT.md, fix_plan.md and the spec "in full via cat" (G1). It is a tool read, not an `@` mention, so it counts;
  noted only because PROMPT step 2 names the Read tool. 🟢
- N4 — the implementer's log quotes the user's AskUserQuestion answer "Prove it's pre-existing" as the basis to tick Implemented with a criterion
  unmet. A criterion changed by a user answer needs a Q number and a spec addendum before Implemented is ticked (here: Q26, done in the
  review). 🟢 process.

### From the spec 37 run (2026-12-16)

- Carried, not edited (spec 37 "Out of scope: any code change"): compose header comments (spec 29 review N3 / N8) -> carried row 31; the
  `routeNotFound.ts` JSDoc tidy (spec 27 review) and the `noRuleWrites.test.ts` JSDoc (spec 33 review N3); the seed transaction callback's
  return type (33a review N4); `python-test`'s contracts mount (Q8, carried row 30). 🟢
- `docs/TESTING.md` sections 1-4 (Node per-file tables) are the P9 spec 22 snapshot (449); spec 37 labels them as such and adds the measured
  close-out breakdown (585) rather than rewriting ~40 rows. A later docs tidy may regenerate them from `jest --json`. 🟢
- README's own `exec -w /app/node-service backend ...` lines (Testing section) had been wrong since the mount became `./node-service:/app`
  (`ls -d /app/node-service` in the container -> No such file); fixed. 🟢
- `docs/plans/project9-ralph-plan.md`'s working copy was CRLF (index LF) before this pass; normalised. Repo-wide `git ls-files --eol | grep -c
  "w/crlf"` -> 44, none in `node-service/` (spec 34 review N1 class; the user's call). 🟢
- `grep -c "🚫"` reads 0 in this Git Bash locale although the file has 3; count emoji with Python (criterion 8 does). 🟢 process.
- M5 (REVIEW §7) is the user's: a fresh clone + fresh volume following only the README.

### From the spec 37 review (2026-12-16)

- N1 — M5 ran from `C:\Users\mazou\m5-fresh` (a local clone; `origin` is 19 commits behind, so a GitHub clone has the old README). The compose
  project name is fixed (`name: firewall-noammazouz-dev`), so that clone's stack **is** the dev stack (same `db_data`, ports, containers), with
  its bind mounts pointing at `m5-fresh`. The user switches back with `down` there and `up -d` in the main folder (no `-v`), and deletes
  `m5-fresh` (it holds a real `.env.dev`). 🟢 housekeeping.
- N2 — M5 candidate points the user did **not** confirm ("1,2 no I don't"): how to copy the env files in PowerShell, and which of the eight root
  variables must change. Not findings; recorded so a later reviewer does not re-raise them. 🟢
- N3 — `README.md:277` "`[node-service/](node-service/)`" is a link inside backticks (renders as literal text); present at 7560d2a, pre-existing.
  🟢 docs tidy, optional in the re-run.
- N4 — criterion 6's script prints the line at each ref but does not compare it with the doc's quote; "N match" is a human read. The reviewer
  spot-checked the refs spec 37 did not touch (handler 226 / 235 / 257 / 264, consumer 197-198, outcomes 45-47, env.ts 383-386, __main__ 93,
  requestHelpers 5 / 6-7, responseHelpers 13): all describe the quoted line. 🟢 process.
- N5 — the stack's logs after the M5 run contain neither real password (count-only: amqp 0, pg 0; control `.env.dev` 1/1). 🟢

### From the spec 37 re-review (2026-12-16)

- N1 — `docs/plans/closeout-ralph-plan.md` "How the loop actually went" still says "Spec 37 (this close-out) is awaiting its review and M5 at the
  time of writing", and its table has no spec 37 row (finding 3: "add spec 37's own row result once reviewed"). The reviewer may not edit that
  file beyond typos, so it is left for the user: suggested row "37 README + close-out | 2 + 2 | M5: no wait before step 5, no PowerShell test
  command; one inaccurate close-out sentence | a README is only tested by a newcomer following it (M5), which the loop cannot do". 🟢 docs.
- N2 — README step 5's "15 s or more" is one M5 measurement, not a bound (the implementer said so). 🟢
- N3 — the spec 37 review's N1 housekeeping still applies if `C:\Users\mazou\m5-fresh` exists (it holds a real `.env.dev`). 🟢
- N4 — the branch is 22 commits ahead of `origin/feature/closeout-stages-1-12`; nothing pushed (PROMPT.md). Push / PR to `main` is the user's call. 🟢
