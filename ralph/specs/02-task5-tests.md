# Spec 02 — Project 6 Task 5: the pytest suite

**Completion promise:** emit literally `<promise>TASK5-COMPLETE</promise>` — the tags are required,
a bare phrase does not terminate the loop. · **Max iterations:** 35

**Depends on spec 01.** Do not start until item 01 is checked off in `ralph/fix_plan.md`.

## What the brief asks

> Install and use `pytest` as the Python test runner for the unit and integration tests in this
> phase.
> - Invalid environment configuration prevents startup.
> - The application use case can store a valid rule through the repository port.
> - The domain and application tests do not require PostgreSQL.
> - The database adapter is covered by an integration test against the development/test database.

All four bullets are required. Bullet 3 is a **constraint on** bullets 1–2, not a separate test.

## Harness problems to clear first

1. **`src/` is not importable.** Every module imports bare `domain.x`, `application.x`,
   `adapters.x`, `main.x`, so `src/` must be on `sys.path` — and `src` is deliberately *not* a
   package (no `src/__init__.py`; do not add one). There is no `pyproject.toml`, `pytest.ini` or
   `conftest.py` anywhere in the repo. Use pytest's `pythonpath = src` ini option in a new
   `python-rule-service/pyproject.toml` — a declared, committed config, not a `sys.path` hack.
2. **pytest is not installed and not a dependency.** `requirements.txt` is 5 unpinned lines with no
   test runner.
3. **`tests/` will vanish on a fresh clone.** `tests/unit`, `tests/integration` and `tests/fixtures`
   exist locally but are completely empty, and git cannot track empty directories — verify with
   `git ls-files python-rule-service` (currently 21 paths, none under `tests/`). Project 6 Task 1
   requires that structure to exist. Files you add fix this.

## Bullets 1–3 — `tests/unit/`, no PostgreSQL

`Settings` is directly constructible with keyword arguments, so none of this needs a server, a
container, or a `.env` on disk.

| Must cover | Notes |
|---|---|
| Invalid `ENV` is rejected | `Literal["dev", "production"]` |
| Missing `POSTGRES_DB_DEV` when `ENV=dev` fails validation | `_require_selected_database` |
| Missing `POSTGRES_DB_PROD` when `ENV=production` fails validation | same validator, other branch |
| `DB_PORT` outside 1–65535 is rejected | `Field(ge=1, le=65535)` |
| `DB_HOST` containing `/`, `@` or `:` is rejected | `_reject_unsafe_host` — this guard stops a hostname from redrawing the URL's component boundaries |
| `ENV=dev` and `ENV=production` resolve to **different** `database_name` | This is the brief's *"development must never accidentally connect to production resources"* (p7) |
| `DATABASE_URI_REDACTED` does not contain the password | And `DATABASE_URI` does — assert both, or the first assertion proves nothing |
| A password with `@`, `:` and `/` is percent-encoded in `DATABASE_URI` | Otherwise it moves the URL boundaries |
| `IPv4Address` accepts valid addresses | |
| `IPv4Address` rejects leading-zero octets (`192.168.001.1`) and raises `ApplicationError(code="INVALID_IPV4")` | Assert the **code**, not the message — the brief says codes are what callers and tests depend on |
| `AddIpRulesUseCase` stores a valid rule through a fake repository | **Bullet 2** |
| `AddIpRulesUseCase` skips duplicates within one batch and duplicates already in storage | Existing behavior at `add_ip_rules_use_case.py:18-23` |
| `AddIpRulesUseCase` raises on an invalid IP without calling the repository | |

**Bullet 1 wording matters.** *"Invalid environment configuration prevents startup"* — after spec
01, `load_settings()` is what startup calls, and it exits non-zero on bad config. Test both layers:
that `Settings(...)` rejects bad values, and that `load_settings()` actually halts. Do not test the
halt by letting it kill the pytest process.

**The fake repository goes in `tests/fixtures/`** — Project 2's structure list defines that
directory as *"reusable test data, mocks, factories, and helper functions"*. `RuleRepositoryPort` is
a structural `Protocol`, **not** an ABC and not `@runtime_checkable`, so the fake needs only matching
method signatures — no inheritance.

## Bullet 4 — `tests/integration/`, against the real dev database

Three properties of `models.py` rule out an in-memory shortcut. Do not fight them:

- `ForeignKey("users.id")` targets a table **not declared on this `Base`**, so
  `Base.metadata.create_all()` raises `NoReferencedTableError`. A rule also needs a real `users` row
  to exist.
- `postgresql.dialects.ENUM` is Postgres-only. **SQLite is not an option.**
- `created_at`/`updated_at` are `nullable=False` with no Python-side default, relying on the DB
  defaults from the Drizzle migration.

This is what the brief meant by *"against the development/test database"*. Start it with
`docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db` from the repo root.

Cover `PostgresRuleRepository` specifically — the class with **zero** coverage today:

- `save_many` inserts and returns rules with real auto-generated ids
- `find_duplicate` finds an existing rule and returns `None` when there is none
- a unique violation surfaces as `ApplicationError(code="DUPLICATE_RULE")`
- a rule for a non-existent `user_id` surfaces as `ApplicationError(code="USER_NOT_FOUND")`
- `_to_domain` converts a port's stored string back to an `int` (`postgres_rule_repository.py:70`)
- `save_many([])` returns `[]` without touching the database

**Every integration test must clean up after itself**, including on failure. Leaving rows behind
makes the next run's results depend on the previous one.

## Acceptance criteria — commands, not judgements

Run from `python-rule-service/`.

1. `pytest` is in the dependency file and installed.
2. **With the database stopped** (`docker compose ... down`), `python -m pytest tests/unit -v` exits
   **0**. This is bullet 3 and it is the criterion most likely to be faked — if the unit tests need
   a database, they are not unit tests. Verify with the db actually down, not merely assumed down.
3. With the db up, `python -m pytest -v` exits **0** with unit and integration tests both collected
   and passing.
4. **Mutation test — the suite must be able to fail.** Edit `src/main/settings.py` so
   `database_name` returns `POSTGRES_DB_DEV` for both environments, run `python -m pytest tests/unit`,
   and confirm the ENV-selection tests **fail**. Then `git checkout src/main/settings.py` and confirm
   green again. Record the number of failures in `docs/AI convestion.txt`. A green suite that cannot
   fail proves nothing.
5. `git status --short python-rule-service` shows the new test files as tracked additions — the
   `tests/unit`, `tests/integration`, `tests/fixtures` structure now survives a clone.
6. `grep -rE "sqlalchemy|psycopg" src/domain/ src/application/` returns no matches.
7. `docs/AI convestion.txt` has an entry for this work.

## Forbidden

- Do not add `src/__init__.py`. The bare-name imports depend on `src` being a path root.
- Do not make the unit tests import anything that opens a connection.
- Do not use `--forceExit`-style escapes, `pytest.mark.skip`, or `xfail` to reach green.
- Do not change production code to make a test easier, except where this spec says to.

## If blocked

After 30 iterations, write into `ralph/fix_plan.md` under "Blocked": which criteria pass, which
fail, the exact error, what you tried. Stop **without** the promise.
