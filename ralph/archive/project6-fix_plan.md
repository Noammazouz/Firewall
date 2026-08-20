# fix_plan.md — the work queue (Project 6, archived)

> **The `ralph/specs/01-…` – `05-…` paths below no longer resolve.** Those five spec files were
> deleted on 2026-08-20 once the loop was complete; they remain in git history. Recover one with
> `git log --diff-filter=D --name-only -- ralph/specs/` then `git show <commit>^:<path>`.

> **✅ Loop complete — all five specs done, 2026-08-19.** Kept as the execution record of
> how Project 6 was built, not as live work. Every item below is checked off and every
> "Notes for the next iteration" entry has been read and either acted on or carried into
> `docs/plans/pdf-compliance-plan.md`. The one Project 6 requirement still outstanding is
> the brief's page-5 pull request, which is a human step by design — `git push` is denied
> in `.claude/settings.local.json` so nothing leaves the machine unattended.

Ordered. Take the **first unchecked item only**, do it fully, check it off, commit.

Order follows the Project 6 brief's own task numbering (4 → 5 → 6), with the trusted-type refactors
deliberately last — brief page 5, convention 5: *"Refactor only after the behavior is protected."*

Promises must be emitted **wrapped in tags** — `<promise>PHRASE</promise>`. A bare phrase does not
terminate the loop.

- [x] **01** — Task 4: finish the PostgreSQL repository → `ralph/specs/01-task4-repository.md`
      Promise: `<promise>TASK4-COMPLETE</promise>` — all six acceptance criteria verified by
      command on 2026-08-19; see `docs/AI convestion.txt`, Session 41.
- [x] **02** — Task 5: the pytest suite → `ralph/specs/02-task5-tests.md`
      Promise: `<promise>TASK5-COMPLETE</promise>` — all eleven acceptance criteria verified by
      command on 2026-08-19; see `docs/AI convestion.txt`, Session 42.
- [x] **03** — Task 6: architecture check → `ralph/specs/03-task6-architecture.md`
      Promise: `<promise>TASK6-COMPLETE</promise>` — all seven acceptance criteria verified by
      command on 2026-08-19; see `docs/AI convestion.txt`, Session 44.
- [x] **04** — Trusted types (6b, 6c) → `ralph/specs/04-trusted-types.md`
      Promise: `<promise>TYPES-COMPLETE</promise>` — all twelve acceptance criteria
      verified by command on 2026-08-19; see `docs/AI convestion.txt`, Session 46.
- [x] **05** — Close-out: security audit, docs, plan updates → `ralph/specs/05-closeout.md`
      Promise: `<promise>CLOSEOUT-COMPLETE</promise>` — all fourteen acceptance criteria
      verified by command on 2026-08-19; see `docs/AI convestion.txt`, Session 48.

---

## Blocked

Nothing yet. Append here when an item cannot proceed: what you tried, the exact error, and what you
believe is needed. Then stop **without** emitting a completion promise.

## Questions

Nothing yet. Append here when a brief is genuinely ambiguous and the reading changes the structure
of the work. Continue with the rest of the spec rather than guessing.

## Notes for the next iteration

Use this for findings that outlive one pass — a surprising API, a command that needed different
flags on Windows, a fixture that had to be shaped a particular way.

### Verified environment facts (2026-08-19, before iteration 1)

Checked against the running dev database so you do not have to rediscover them. **Re-verify before
relying on any of it** — the database is a live system.

- **Docker is running**; the dev db container is **up**:
  `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db` from the repo root.
  `pg_isready` reports accepting connections.
- **Database `firewall_dev` has both tables**, `rules` and `users`.
- **`rules` is empty (0 rows).** A clean slate — if you find rows in it later, they are yours, and
  spec 01 requires you to clean them up.
- **A user with `id = 1` already exists.** Reuse it for the FK rather than creating one, and then
  **do not delete it** — spec 01 says clean up only what you created.
- **The `users` table has no `username` column.** It is `id`, `name`, `password`, `created_at`,
  `usersRoles`. Do not write a query against a `username` column; it will error.
- **Connect as `psql -U postgres -d firewall_dev`** inside the container.
- **`pytest` is not installed** in `python-rule-service/venv/`. Confirmed: `No module named pytest`.
  Spec 02 installs it; spec 01 does not need it.
- **Python is 3.14.2**, at `python-rule-service/venv/Scripts/python.exe` (Windows layout —
  `Scripts/`, not `bin/`).

### Findings from spec 01 (2026-08-19) that outlive that pass

- **`sqlalchemy`/`psycopg[binary]`/`pydantic`/`pydantic-settings`/`structlog` were already
  installed** in `venv/` before spec 01 ran — `requirements.txt` did not need a fresh
  `pip install`. Re-verify with `venv/Scripts/python -m pip show sqlalchemy` if a later spec
  suggests otherwise.
- **`models.py`'s `ForeignKey("users.id")` needs `users` registered in `Base.metadata`,
  not just a string reference.** SQLAlchemy resolves FK target tables when it topologically
  sorts tables at flush time, even though this service never maps `users` to an ORM entity.
  Fixed with a bare Core `Table("users", Base.metadata, Column("id", Integer,
  primary_key=True))` — not a mapped `User` class. If a later spec adds more FK-bearing
  tables, the same pattern applies rather than a full entity per referenced table.
- **`created_at`/`updated_at` need `server_default=func.now()`, not just `nullable=False`.**
  Without it SQLAlchemy sends an explicit `NULL` on insert, which overrides Postgres's own
  `DEFAULT now()` (from the Drizzle migration) and raises `NotNullViolation`. Any other
  timestamp column relying on a DB-side default needs the same treatment.
- **Running any script or import that touches `main.settings` requires real environment
  variables in the process**, not just the `.env.dev` files on disk — `Settings.model_config`
  points at a literal `.env` file, which doesn't exist here. Source both `../.env.dev` and
  `python-rule-service/.env.dev` into the shell (`set -a; source ...; set +a`) before running
  `python`, the same way Docker's `env_file:` would inject them in a containerized run.

### From the Opus review of spec 01 (2026-08-19)

Spec 01 passed all six of its original criteria — independently re-verified, they really do pass.
These four came from reviewing what the criteria **did not ask about**. Two were fixed on the spot,
two are carried forward.

- **🔴 `create_all()` is now a silent trap — spec 02 must not call it.** Spec 01 added
  `Table("users", Base.metadata, ...)` to make the FK resolve. Correct fix, but it removed the
  `NoReferencedTableError` that used to stop anyone calling `Base.metadata.create_all()`. That call
  now **succeeds** and builds a `users` table with only an `id` column, unlike the real one
  (`id`, `name`, `password`, `created_at`, `usersRoles`). Tests would pass against a schema that
  disagrees with production. Spec 02 carries an explicit prohibition and a grep for it.
- **🟡 `updated_at` has `server_default` but no `onupdate`** — it will not refresh on UPDATE.
  Harmless today: nothing in this service updates a rule. Revisit when an update path exists;
  spec 05 must rule on it rather than let it lapse.
- **✅ Fixed — cleanup on the success path only.** `verify_task4.py` committed the row in
  `save_many`, then deleted it in a trailing statement, so any failure in between leaked test data.
  Now in a `try/finally`. Generalised into criteria across the later specs: cleanup must survive
  failure, not just success.
- **🟡 `scripts/verify_task4.py:12` does its own `sys.path.insert`.** Correct while no declared
  config existed. Once spec 02 adds `pyproject.toml` with `pythonpath = src`, it becomes a second
  competing mechanism — reconcile it there, do not leave both.

**The general lesson, now encoded in `PROMPT.md`:** passing every criterion does not mean you are
finished thinking. The criteria are a floor. If you see something no box asks about, write it here.

### Findings from spec 03 (2026-08-19) that outlive that pass

- **Spec 04 will invalidate part of spec 03's trace - re-read it once spec 04 lands.**
  The trace in `docs/AI convestion.txt` Session 44 quotes
  `FirewallRule(id=0, user_id=user_id, ...)` from
  `add_ip_rules_use_case.py:27` as current code. Spec 04 retypes `id` to
  `Optional[int]` and removes that sentinel, so the quoted line will go
  stale the moment spec 04 commits. File and function names in the trace
  should stay stable (spec 04 is a type refactor, not a rename), but the
  `id=0` construction call needs a follow-up edit to the Session 44 entry
  or a superseding note - do not leave the stale quote uncorrected.

### Findings from spec 04 (2026-08-19) that outlive that pass

- **Entity split (unpersisted vs persisted `FirewallRule` as distinct types) was
  considered and deliberately not taken** - `FirewallRule.id` is `int | None`
  instead. Checked concretely before deciding: only two call sites construct an
  unpersisted rule, and `PostgresRuleRepository.save_many` never reads `rule.id`
  from its input list at all, so the split had no forcing function. Revisit only
  if a later spec adds more construction sites or needs a type-level (not
  runtime `None` check) guarantee.
- **`main/boundary.py` is now the service's conversion point for raw external
  input into trusted domain objects** (today: `parse_ip_values` for IPs). Any
  future spec adding a second input type (domains, ports) that needs the same
  raw-to-trusted-object treatment should add a sibling function here, not
  reimplement the conversion inside a use case.
- **The non-empty check for `values` lives inside `AddIpRulesUseCase.execute`,
  not in `main/boundary.py`.** `parse_ip_values([])` returns `[]` without
  raising - converting zero strings isn't an error. `execute([], ...)` is what
  raises `ApplicationError(code="EMPTY_VALUES")`, so any caller that builds
  `IPv4Address` objects itself (skipping `parse_ip_values`, e.g. a future queue
  consumer) is still protected against an empty batch.
- **`FakeRuleRepository` gained `received_batches`** - every `save_many()` call
  recorded exactly as received, before the fake assigns ids. Useful pattern for
  any future test needing to assert what a use case constructed rather than
  what a repository (real or fake) did afterward.

### From the Opus review of spec 04 (2026-08-19)

All twelve criteria independently re-verified and they pass — 45 tests (up from 41), the widened
`id=0` grep is clean across `src/ tests/ scripts/`, and `INVALID_IPV4` coverage was *moved* to
`tests/unit/test_boundary.py` rather than dropped when the use-case-level test was repurposed.

- **🟡 `domain/entities.py:15` is still `value: str | int` — the untouched half of item 6c.**
  Spec 04's Problem 2 named both the `id` sentinel and this loose union; the sentinel was fixed and
  this was not. It is the brief's own "Make Illegal States Unrepresentable" case: a port and an IP
  are indistinguishable by type. Runtime behaviour is correct — `_to_domain` casts ports to `int` —
  so this is a type-level gap only. **Spec 05 criterion 10 now forces a ruling on it.**
- **The reason it slipped is structural, and this is the third instance.** The requirement lived in
  the spec's prose (Problem 2) with no matching acceptance criterion, so nothing checked it and
  nothing recorded it. Same shape as spec 03 skipping its checklist (prose-only reporting rule) and
  spec 05 nearly skipping the README (prose-only doc target). **If a spec states a requirement, it
  needs a box; if it has no box, assume it will not happen.**


### Findings from spec 02 (2026-08-19) that outlive that pass

- **Integration tests do not load environment variables themselves.** `tests/integration/conftest.py`
  calls `bootstrap()`, which calls `load_settings()`, which reads `os.environ` - there is no
  autouse fixture that sources `.env.dev`. The process running pytest must already have
  `ENV`, `POSTGRES_*`, `DB_HOST`, `DB_PORT` etc. set (`set -a; source ../.env.dev; source
  .env.dev; set +a` from `python-rule-service/`, per `AGENT.md`) *before* invoking pytest, or
  every integration test fails on settings validation, not a connection error. A later spec
  that forgets this will see failures that look unrelated to the database.
- **`tests/integration/conftest.py`'s `db_session` fixture is function-scoped and calls
  `bootstrap()` fresh per test** - a new engine/connection pool and a full `structlog.configure()`
  reset every test. Correct and simple for six tests; if a later spec adds many more integration
  tests, consider a module-scoped engine fixture with a function-scoped session bound to it,
  rather than copy-pasting the current pattern at scale.
- **`pyproject.toml` puts both `src` and `tests` on `pythonpath`.** `tests` is on the path so
  `tests/unit` and `tests/integration` can do `from fixtures.fake_rule_repository import ...`
  as a bare top-level import (no `tests/__init__.py`, matching the `src` convention). A later
  spec adding a directory under `tests/` whose name collides with a top-level name under `src/`
  (e.g. `tests/domain/`) would shadow or be shadowed by it - keep `tests/` subdirectory names
  disjoint from `src/`'s.
- **Integration test fixture data is hardcoded and must stay unique.** IPs `203.0.113.21`-`.25`
  and port `58080` are used as fixture values in `tests/integration/test_postgres_rule_repository.py`
  specifically to avoid colliding with each other under `UniqueConstraint("user_id", "type",
  "value")`. `NONEXISTENT_USER_ID = 999_999_001` is assumed to never exist in the dev database -
  if a later spec ever seeds a user with that literal id, the `USER_NOT_FOUND` test would start
  inserting successfully instead of raising, and fail silently confusing. Pick fresh values,
  don't reuse these ranges, in any new integration test.
- **Every integration test cleans up via `try/finally`, deleting by the id `save_many` returned.**
  There is no module- or session-level teardown; each test is responsible for its own rows. A
  later spec adding a test that raises before `save_many` returns has nothing to clean up (nothing
  was inserted) - that pattern is safe by construction, keep it.

### From the Opus review of spec 02 (2026-08-19)

All eleven criteria independently re-verified and they genuinely pass — including the strongest
form of criterion 2 (35 unit tests green with the container **removed** and every env var stripped)
and the mutation test. These three come from what the criteria did not ask about.

- **🔴 `id=0` escaped spec 04's grep — fixed in the spec, not yet in the code.** The sentinel now
  exists twice: `add_ip_rules_use_case.py:27` and `tests/integration/test_postgres_rule_repository.py:25`
  (`_new_rule`). Spec 04's criterion 2 was scoped to `src/` and has been widened to
  `src/ tests/ scripts/`. The reason it mattered: once `id` becomes `Optional[int]`, `id=0` still
  type-checks — `0` is a valid `int` — so nothing would fail. Spec 04 must update the test helper
  alongside the entity.
- **🟡 Exactly one test guards the dev/prod split.** The mutation killed only
  `test_dev_and_production_resolve_to_different_database_name`. The brief states *"Development must
  never accidentally connect to production resources"* as an absolute, and the Node service has five
  tests on the equivalent property. Not a defect — the Python surface really is one property — but
  thin cover for the most safety-critical thing in the config. Worth widening if a later spec
  touches `database_name`.
- **🟡 Two test files with the same basename would break collection.** Distinct from the
  `tests/domain/` shadowing note above, which is about *directories*. There is no `__init__.py`
  anywhere under `tests/`, so pytest derives module names from the basename alone: adding both
  `tests/unit/test_entities.py` and `tests/integration/test_entities.py` fails with a duplicate
  module name. Four files today, all unique. Either keep basenames globally unique, or add
  `__init__.py` to each test directory — do not discover this mid-spec.

### Spec 05 (close-out, 2026-08-19) — this was the last spec; nothing carries beyond it

All prior notes in this file were walked and resolved-or-carried-forward this pass; see
`docs/AI convestion.txt` Session 48 for the full accounting. Two things worth keeping for
any *future* loop in this repo, not for this one:

- **The prose-vs-checkbox failure mode happened three times** (spec 03's checklist format,
  spec 05's README target nearly, the `value: str | int` union) before being named as a rule
  in Session 47: *if a spec states a requirement, it needs a numbered box.* If `PROMPT.md`
  is ever reused as a template, encode this directly rather than relying on each spec's
  author to remember it.
- **`node-service`'s `npm audit` carries a pre-existing moderate finding** (`esbuild` via
  `drizzle-kit`, dev-tooling only) that this loop correctly left untouched — Project 6 never
  touched `node-service`, and PROMPT.md's Scope forbids it. Still open for whichever future
  session does own Node dependency maintenance.
