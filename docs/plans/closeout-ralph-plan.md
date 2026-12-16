# Stage 1-12 close-out — father plan, executed as a Ralph loop

**Close the remaining Stage 1-12 gaps in `firewall-Noammazouz`.** JSON errors on every path, a current
Node LTS image, a migrate step that runs itself, rate limits the kernel agent can live with, a `direction`
on IP rules, 100% statement coverage, a Node system test, a Postman collection and a README that takes a
newcomer from zero to a running stack.

Source of record: [`firewall-repo-todo-stages-1-12.md`](./firewall-repo-todo-stages-1-12.md) (reviewed
branch `feature/complete-commands`, 8 Dec 2026). Its "Decisions" line and its ordering notes are **final
rulings**; this file numbers them and adds the loop's process rulings. Companion file in the kernel repo:
`kernel-repo-todo-stages-1-12.md`. Successor to [`project9-ralph-plan.md`](./project9-ralph-plan.md)
(Project 9 closed 2026-12-03).

**Written 2026-12-08.** The micro plans (specs 26–37) are all written in this session and are
**approved by the user one at a time** (H2), as in Projects 8 and 9.

---

## Context — where the code stands (verified 2026-12-08)

| Fact | Where |
|---|---|
| A malformed JSON body reaches the generic branch → **500 `INTERNAL_SERVER_ERROR`** with an "Unexpected error" + stack log line | `node-service/src/adapters/in/http/middleware/errorHandler.ts` (last branch) |
| `express.json()` runs **before** the limiter, so a malformed body also skips the limiter | `node-service/src/adapters/in/http/server.ts` (`app.use(express.json())` → `requestLogger` → `limiter`) |
| No catch-all: an unknown route gets Express's **HTML** 404; `NotFoundError` exists but nothing throws it | `server.ts`; `src/domain/errors/NotFoundError.ts` |
| `ConflictError` exists and has a 409 branch; nothing throws it since spec 22 | `src/domain/errors/ConflictError.ts`, `errorHandler.ts` |
| Both Node image stages are `node:20-alpine` (Node 20 EOL April 2026) | `node-service/Dockerfile:2`, `:15` |
| No migrate step; Python refuses to start below alembic head; dev `db` has **no** healthcheck, prod `db` has one | `docker-compose.dev.yml`, `docker-compose.prod.yml`, `python-rule-service/src/main/__main__.py` |
| Python's production image already ships `alembic.ini` (`prepend_sys_path = src`) and `migrations/` | `python-rule-service/Dockerfile:40-41` |
| One limiter on every route: `CONSTANTS.RATE_LIMIT` = 100 requests / 15 min / IP | `server.ts`, `src/main/env.ts:559-562` |
| Migrations `0001_baseline.py`, `0002_processed_operations.py`; `rules` has no `direction`; unique key `(user_id, type, value)` | `python-rule-service/migrations/versions/`, `models.py` `RuleRow` |
| Python consumer models are `extra="forbid"` + `strict` | `python-rule-service/src/adapters/inbound/rabbitmq/messages.py:21` |
| Node's contract test pins the **exact list** of `contracts/commands/valid/*.json` and deep-equals each against what the Node use case builds | `node-service/tests/unit/application/use-cases/PublishWriteUseCases.test.ts:250-259` |
| Python's outcome table enumerates **every** `contracts/commands/**/*.json` (completeness enforced) | `python-rule-service/tests/unit/test_handler_outcome_table.py:38` |
| Jest statement coverage 85.47% (plan, measured 8 Dec); `collectCoverageFrom: ['src/**/*.ts', '!src/**/*.d.ts', '!src/main/index.ts']` | `node-service/jest.config.js` |
| `db:seed` runs `tsx src/adapters/database/seed.ts` | `node-service/package.json` |
| No `docs/postman/`; version `5.0.0` | — ; `node-service/package.json:3` |
| Last measured counts (P9 close-out, 2026-12-03): jest 454, pytest 575 unit / 611 full, lint 0 errors / 4 warnings | `ralph/archive/project9-fix_plan.md` — **re-measure in spec 26, never copy** |

---

## Rulings (the loop executes these, it does not revisit them)

### From the plan of record's "Decisions" line (final)

1. **`?type=` stays `ip` / `domain` / `port`.** No rename, no alias.
2. **Production logs stay on stdout.** No file logger, no log volume; Docker's json-file rotation in both
   compose files stays the policy.
3. **The mock-data script is dropped.** Nothing in this phase creates one; the README's decisions table
   says so (spec 37).
4. **IP rules get `direction`: `src` | `dst` | `any`, default `any`.** Every rule that exists today, and
   every create without the field, behaves as today (`any`). **Domain and port rules always store `any`**
   and their payloads must not carry the field.
5. **Port rules keep matching the destination port only.** No `direction` on port payloads; the README
   states the semantics.
6. **One IP is one rule with one direction.** The unique key stays `(user_id, type, value)`; a second
   create of the same IP with a different direction is a duplicate (`ON CONFLICT DO NOTHING`), not a
   second row. (Plan item 6, "Keep the unique key".)

### From the plan's ordering notes (final)

7. **Python accepts `direction` before Node sends it.** `messages.py` is `extra="forbid"`, so Node sending
   the field first would make Python reject every IP create. Spec 31 (alembic + Python) is Reviewed
   before spec 32 (Node + GET + contracts) starts. The kernel repo's agent ignores unknown JSON keys, so
   this repo ships its part first; the kernel side is the companion file's job.
8. **The contract files for `direction` land with the Node half (spec 32), except the invalid ones.**
   Reason (verified above): Node's `PublishWriteUseCases.test.ts` pins the exact `valid/` file list and
   deep-equals each file against the Node use case's output, so a `valid/create_ip_with_direction.json`
   added in spec 31 would turn an existing Node test red with nothing in Node able to produce it. Spec 31
   proves Python acceptance with Python tests on inline payloads **plus** the two new `invalid/` files
   (Node reads only `*_too_many*` from `invalid/`); spec 32 adds the `valid/` file and the Node list
   update as a named replacement.
9. **The migrate service (spec 29) comes before the migration that needs it (spec 31).** Plan item 4:
   "after every new migration (item 6 adds one)".
10. **Coverage is measured after every code-adding item (specs 26–32).** Plan item 7: "Do this after items
    1-6". From spec 34 on, `All files | 100 |` is part of gate G3 for every later spec.
11. **Work top to bottom.** Spec order = the plan's item order, with item 6 split in two and item 7 split
    in two (rulings 7, 8, 10).

### From the plan's item bodies (final — each is the plan's own "Change" text)

12. **Malformed / oversized body (item 1):** body-parser errors are recognised by `type ===
    'entity.parse.failed'` (400) and `'entity.too.large'` (413), answered with their own status and a
    stable code (`INVALID_JSON`; the 413 code named in spec 26), logged at `warn` without a stack.
13. **Unknown routes (item 2):** a catch-all after `app.use('/api/firewall', firewallRoutes)` and before
    `app.use(errorHandler)` calls `next(new NotFoundError(…, 'ROUTE_NOT_FOUND'))`. **In scope although it
    is new routing** — P9's "no new endpoint" fence is lifted for this one middleware.
14. **Node image (item 3): `node:24-alpine`** in both stages (the plan's first choice). `node:22-alpine`
    only if 24 cannot build or test — that is a Question, not a silent switch. `"engines"` optional.
15. **Migrate service (item 4)** exactly as the plan's "Change" block: a `migrate` service from
    `./python-rule-service` target `production`, same `env_file` + `DB_HOST: db` / `DB_PORT: 5432`,
    `command: python -m alembic upgrade head`, `restart: "no"`; dev `db` gets the prod healthcheck;
    `migrate` depends on `db: service_healthy`; `backend` and `python-rule-service` depend on
    `migrate: service_completed_successfully`. Both compose files.
16. **Two rate limiters (item 5).** The strict limiter covers writes (POST / PATCH / DELETE); reads (GET)
    get their own, much higher limit — both numbers in `CONSTANTS`. **A second limiter is in scope** (P9's
    scope fence is lifted for it). The GET number must leave room for the agent at a 5 s poll (180 / 15
    min) plus manual traffic; spec 30 names it.
17. **`direction` touches exactly the files the plan lists** — alembic `0003_rule_direction.py` (enum
    `rules_direction`, column `NOT NULL DEFAULT 'any'`, downgrade written), `RuleRow`, `schema.ts`,
    `RuleDirection`, entity/commands, `CreateIpRulesPayload` only, `conversion.py`,
    `add_rules_use_case.py`, `postgres_rule_repository.py`, the contract files, Node `addIpSchema`
    (`z.enum(['src','dst','any']).default('any')`), `CreateIpRulesPayload` in `CommandPublisherPort.ts`,
    `PublishIpRulesUseCase.ts`, `FirewallRule.ts`, `PostgresRuleRepository.toDomain`. **The new
    `direction` field is in scope** (a message-contract change P9 would have fenced off).
18. **Coverage (item 7):** `ConflictError` and its `errorHandler` branch are **deleted** (duplicates are
    Python's job); `seed.ts` **moves** to `node-service/scripts/seed.ts` (outside `collectCoverageFrom`);
    everything else is covered by tests, **never** by excluding a file from `collectCoverageFrom` or by
    `/* istanbul ignore */`.
19. **System test (item 8)** lives in `node-service/tests/system/happyFlow.test.ts`, excluded from the
    default run by `testPathIgnorePatterns`, run by `"test:system": "jest tests/system --runInBand"`
    against a base URL from an env var; cleans up even on failure.
20. **Postman (item 9):** `docs/postman/firewall.postman_collection.json` +
    `docs/postman/dev.postman_environment.json` (`baseUrl`, `userId`); a test script per request; writes
    assert 202 + `operation_id`; one negative case asserts 400 + `code`. **No `newman` dependency** — the
    Collection Runner run is a manual check (REVIEW §7).
21. **README (item 10):** run order, the agent URL `http://192.168.56.1:3000/api/firewall/rules`, and a
    decisions / deviations table with the seven rows the plan lists. CHANGELOG once, in spec 37.

### Undecided in the plan — not a spec

22. **Item 11 (AI chat records under `docs/ai/`) is "Undecided"** in the plan of record. It gets **no
    spec** and is a Question for the user in `ralph/fix_plan.md`. Until the user rules, the existing rule
    stands: every pass appends to `docs/AI convestion.txt`.
    **Ruled 2026-12-16 (H6, Q1 A): keep the compiled `docs/AI convestion.txt`.** No `docs/ai/`, no
    rules-file change; past entries are never rewritten.

### Process rulings (carried from Project 9 — confirm at H2)

23. **Tutor mode is suspended for this loop** (implementer and reviewer), as in Projects 6–9.
    `CLAUDE.local.md` makes tutor mode mandatory unless the user invokes implement mode, so **this needs
    your confirmation at H2** — the loop must not start without it.
24. **Model split and review gate unchanged** (P9 ruling 15): Opus writes plan/specs/PROMPT/REVIEW and
    reviews each spec in a fresh VS Code chat; Sonnet implements each spec in a fresh terminal
    `/ralph-loop:ralph-loop` session; Implemented/Reviewed box pair; findings sent back, never silently
    fixed.
25. **Branch `feature/closeout-stages-1-12`**, cut by you (H1) from the tip of `feature/complete-commands`
    (neither P9 nor this phase is on `main`). Never commit to `main`, never push from the loop.
26. **Numbering continues at 26.** P9's `PROMPT.md`, `fix_plan.md` and `REVIEW.md` are archived to
    `ralph/archive/project9-*.md`; all three are rewritten for this phase.
27. **Anything that needs the VM, a reboot, the destruction of the dev volume, a GUI or a human is not a
    loop acceptance criterion.** It goes into `ralph/REVIEW.md` §7 (manual checklist) and is observed by
    you before the spec is ticked Reviewed: the `down -v` from-zero run, the 20-minute agent run, the
    kernel-side ping check, the Postman Collection Runner, the newcomer README test.
28. **No new dependency** is expected in this phase. `express-rate-limit`, `jest`, `supertest`, `alembic`
    are already installed. Any new package (incl. `newman`) is a Question, not an install.
29. **The Security Audit runs on every pass** (memory + `CLAUDE.local.md`): `npm audit`, `npm audit
    --omit=dev`, `pip-audit -r requirements.txt`, all 12 categories with an exact command or a diff hunk
    per row and a same-pattern control per grep. Never deferred to spec 37.

---

## Scope fence for this phase

**In scope that P9 fenced off:** the catch-all 404 middleware (ruling 13), a second rate limiter
(ruling 16), the `direction` field on the IP create contract (rulings 4, 17), the `migrate` compose
service (ruling 15), deleting `ConflictError` (ruling 18).

**Still out of scope (carried, see `project9-ralph-plan.md` "After Project 9"):**
- **🚫 Production blockers stay open:** row 1 (`X-User-Id` unauthenticated) and row 1a (identity before
  format on all five write routes). This plan does not include them; **production must not be deployed
  after this phase either.** Spec 37's README says so.
- `express.json()` still runs before the limiters (carried row 12, the "skips the limiter" half). Spec 26
  closes the "500" half only; spec 30 adds the second limiter **where the current one is** and must not
  reorder the body parser.
- DLQ, retry/backoff, a second queue, a status API, async SQLAlchemy, auth rewrite, Node logging client
  values (carried rows 15–17).

---

## Human prerequisites

| # | Step | When |
|---|---|---|
| H1 | Commit or stash `docs/plans/firewall-repo-todo-stages-1-12.md` and the Ralph files from this session; cut `feature/closeout-stages-1-12` from the tip of `feature/complete-commands` | before spec 26 |
| H2 | Approve each micro plan (specs 26 … 37) — **and confirm ruling 23 (tutor mode suspended for the loop)** | before each spec |
| H3 | Docker Desktop running | each session |
| H4 | Queue empty and the four bindings present (28-day idle expiry) in the CloudAMQP UI | before specs 29 and 35 (the Python container consumes real messages) |
| H5 | The manual checks in `ralph/REVIEW.md` §7, each observed by you before the spec is ticked Reviewed | specs 29, 30, 32, 36, 37 |
| H6 | Rule on item 11 (AI records) and on the version number (Questions in `fix_plan.md`) | before spec 37 |

---

## The specs (micro plans — each approved separately)

| # | Spec | Plan item | Needs live broker? | Manual check (REVIEW §7) | Max iter |
|---|---|---|---|---|---|
| 26 | `26-json-400-malformed-body.md` | 1 | No | — | 15 |
| 27 | `27-json-404-unknown-routes.md` | 2 | No | — | 10 |
| 28 | `28-node-lts-image.md` | 3 | No | — | 10 |
| 29 | `29-migrate-service.md` | 4 | Yes (stack `up`) | M1 from-zero `down -v` run | 15 |
| 30 | `30-read-write-rate-limits.md` | 5 | No | M2 20-minute agent run | 15 |
| 31 | `31-direction-alembic-python.md` | 6, first half | No | — | 30 |
| 32 | `32-direction-node-get-contracts.md` | 6, second half | No | M3 agent + ping on the VM | 30 |
| 33 | `33-coverage-dead-code-and-seed.md` | 7, first half (+ Q9, Q10 rulings, amended 2026-12-09) | No | M6 from-zero seed | 20 |
| 34 | `34-coverage-100-statements.md` | 7, second half | No | — | 30 |
| 35 | `35-node-system-test.md` | 8 | **Yes** | — | 20 |
| 36 | `36-postman-collection.md` | 9 | No | M4 Collection Runner | 15 |
| 37 | `37-readme-and-closeout.md` | 10 (+ CHANGELOG, closing section) | No | M5 newcomer README test | 20 |

Item 11 has no spec (ruling 22).

---

## Project rules every spec carries

Unchanged from `project9-ralph-plan.md` "Project rules every spec carries": G1–G10 on every pass;
Security Audit as its own section, every pass; hexagonal fences; type precision (`RuleDirection` is an
enum on both sides, never a bare string); TS error classes + central handler / Python `ApplicationError`;
docs part of done with a stale-doc grep; ambiguity → Questions; **frozen code stays frozen** (every
importer of a changed type listed; the outcome table's diff is empty except for rows a spec names);
mutation run for every new guard; counts measured, subtotals re-added; never print a secret.

---

## Verification, end to end

```bash
cd node-service && npx tsc --noEmit && npm run lint && npm test && npx jest --coverage && npm audit && npm audit --omit=dev
cd python-rule-service   # set -a; source ../.env.dev; source .env.dev; set +a
python -m mypy src && python -m pytest tests/unit -q -rw && python -m pytest -q -rw && pip-audit -r requirements.txt
python -m alembic current     # 0003 (head) from spec 31 on
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build && docker compose --env-file .env.dev -f docker-compose.dev.yml ps -a migrate
cd node-service && SYSTEM_TEST_BASE_URL=http://localhost:3000 npm run test:system
"C:/Program Files/Git/bin/bash.exe" ./scripts/test-all.sh
```

Manual (REVIEW §7): from-zero `down -v` run, 20-minute agent run, VM ping check, Postman Runner,
newcomer README test.

---

## After approval — next steps

1. You: H1 (branch) and approve spec 26 + confirm ruling 23 (H2).
2. Run spec 26: `/ralph-loop:ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "JSON-400-COMPLETE" --max-iterations 15`.
3. Review it in a fresh chat: `Review spec 26 per ralph/REVIEW.md.` Then 27, 28, … one at a time.

---

## How the loop actually went (closing section, 2026-12-16)

Fifteen specs (26-37, plus 33a and 35a written by the reviewer after a ruling, and 37a after Q23), each
implemented in a `/ralph-loop` session (or an interactive implementer session when the loop hit its limit)
and reviewed against `ralph/REVIEW.md` in a fresh session. **Of the fourteen reviewed before this close-out,
ten were sent back at least once** after the implementer said it was done; 27, 28, 33 and 37a passed their
first review (28 and 37a after a ruling-driven re-run). **No send-back in this phase concerned a behaviour bug in shipped code** - every send-back
was evidence that did not reproduce as written, a doc made stale by the spec, or a requirement written in
prose and narrowed. Review notes and manual checks did find two real ones: the spec 33 review's N1 (the seed's
wrong-id guard was not atomic → spec 33a) and M1 in the spec 29 re-review (`npm run db:seed` -> `tsx: not found`,
a broken script → Q9, fixed in spec 33). Spec 37 (this close-out) is awaiting its review and M5 at the time of writing.

| Spec | Passes (implement + reviews) | What the reviews found | Why the loop missed it |
|---|---|---|---|
| 26 JSON 400 + baseline | 2 + 2 | Stale Node count (454) in both `scripts/test-all.*`; a G6 row's pasted output did not match its command (1 line shown, 6 printed) | The stale-doc grep covered README / docs / AGENT.md only; output was summarised, not pasted |
| 27 JSON 404 | 1 + 1 | Pass. Notes: G6 greps in table cells with `\|` do not reproduce; `routeNotFound.ts` JSDoc tidy | — |
| 28 Node 24 image | 2 + 1 | Pass after Q5 (A): the compose `test` service never mounted `contracts/` - pre-existing, found by the spec's own container criterion | — (a spec criterion found a pre-existing gap and the implementer wrote a Question instead of working around it) |
| 29 migrate service | 3 + 2 | A prod compose comment made false by the spec ("unlike dev"); G6 controls did not reproduce (a count of 3 for 2, a regex matching its own quote in the log). M1 found `tsx: not found` (Q9) | Comments next to a changed block were not re-read; a grep whose pattern the log quotes matches itself |
| 30 read / write limits | 2 + 2 | Criterion 6 not met (AGENT.md never stated the limits; the spec's grep never run); ARCHITECTURE line still named the removed `limiter`; OPTIONS bypass undocumented (Q11); G6 controls without paths | A criterion's command was replaced by a different check; docs quoting the old middleware were not grepped by name |
| 31 direction: Python | 2 + 2 | Stale integration count (36 → 40) in AGENT.md | The stale grep searched a phrase, not the bare number |
| 32 direction: Node | 3 + 2 | G6 controls that could match nothing and a deferred audit in the Q13 pass; five criteria described instead of pasted; a test edit outside the permitted list mislabelled (Q14) | A ruling-closure pass was treated as too small to need G1-G10; "the reviewer can reproduce it" was mistaken for evidence |
| 33 ConflictError + seed | 1 + 1 | Pass (after the spec was amended for Q9 / Q10 and re-approved; Q15 lint scope ruled). N1: the seed's wrong-id guard was not atomic → spec 33a | — |
| 34 coverage 100% | 2 + 2 | The mutation harness left 12 files CRLF, so `npm run lint` failed on this machine while the log said 0 errors; per-file tables summarised; a row-4 control that matched 0 | Restoring files in Windows text mode; git normalises line endings, so `git status` hid it |
| 33a seed upsert | 2 + 2 | G6 control matching 0 under a different pattern's count; criterion 12 described | Same evidence class as 29 / 30 / 34 |
| 35 system test | 2 + 2 | Commit 891c122 rewrote a reviewed spec's log entry; G6 rows as prose; criterion 8 substituted silently | An edit aimed at "the row-5 line" matched an older entry's text; append-only was a convention, not a check |
| 35a CORS 403 + hardening | 3 + 2 | Stale Node count (569) in `scripts/test-all.*` again; README system-test paragraph made untrue by part B; a test header comment still saying 500 (Q21) | The G8 grep again left out `scripts/`; prose describing the changed test was not grepped |
| 36 Postman | 3 + 3 | "Every rule `type === 'ip'`" narrowed to the one found rule without a Question; G6 written with shorthands (`D`, `h`, "(same)") and evidence in a vanished scratchpad - twice | A requirement inside prose (§1 item 3) had no numbered box; shorthands felt like evidence to the writer |
| 37a npm audit fix | 2 + 1 | Pass. Criterion 8's container run never green (wall-clock timeouts, pre-existing) - Q26 (A), carried to the README | — (the implementer proved it pre-existing on the old lockfile) |
| 37 close-out | 1 + pending | — | — |

**What was missed and why, in one line each:** (1) *evidence that does not reproduce as written* - specs 26,
29, 30, 32, 33a, 34, 35, 36 (×2): commands shortened after running, controls with a different pattern or
matching 0, results summarised, helper scripts left in a session scratchpad. It cost more re-runs than every
other cause together. (2) *docs made stale by the spec itself* - 26, 29, 30, 31, 35a: the stale-doc grep
searched old totals or phrases in a fixed file list instead of the bare number and every file that names it
(`scripts/test-all.*` twice). (3) *requirements in prose without a box* - 30 (criterion's own command), 36
(every rule): narrowed silently instead of a Question. (4) *working-tree side effects* - 34 (CRLF): a gate
that passed in the log failed on the machine. (5) *append-only history broken once* - 35.

**What worked:** the Implemented / Reviewed pair and the manual checks M1-M4, M6, M7 observed by the user (M1
found Q9, which no automated gate could, because `db_data` kept the seeded row); Questions instead of silent
readings - 26 Questions, every structural change ruled by the user (Q5, Q6, Q9, Q10, Q12-Q17, Q19-Q21, Q23,
Q25, Q26); the named test-replacement list (every test edit in the phase is named in PROMPT.md); reviewer
mutations (R1-R32), each red then green; the frozen-code differentials (status codes changed only on the
rows a spec named). No dependency was added; `npm audit --omit=dev` stayed 0 and `pip-audit` clean all phase.

**What to keep:** everything above, plus the rule from spec 36 on: every G6 command and its same-pattern
control written out in full, on its own line, at a named commit, with no file outside the repo.
**What to change next time:** make the G6 table a script committed to the repo (`scripts/audit-g6.sh`, its
output pasted) rather than hand-typed commands - most send-backs were transcription; run the stale-doc grep
for the bare old number over `git ls-files '*.md' 'scripts/*'`, not a hand-picked list; give every
requirement in a spec's prose a numbered box when the spec is written; check that a new log entry's diff
touches only lines after the previous entry (`git diff` of `docs/AI convestion.txt` has one hunk, at the end).
