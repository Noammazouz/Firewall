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

   **Carried over from spec 01:** `scripts/verify_task4.py:12` currently does its own
   `sys.path.insert(0, .../src)` because no declared config existed yet. Once `pyproject.toml` lands,
   that line is a **second, competing mechanism** for the same job. Reconcile it — remove it and
   confirm the script still runs, or keep it and state why in a comment. Two mechanisms that drift
   apart is the failure mode; one of them silently winning is worse than either alone.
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

Properties of `models.py` that rule out an in-memory shortcut. Do not fight them:

- `postgresql.dialects.ENUM` is Postgres-only. **SQLite is not an option.** This alone settles it.
- A rule needs a **real `users` row** to satisfy `ForeignKey("users.id")`. User `id = 1` already
  exists in the dev database — reuse it, never delete it.

> ### ⚠️ Read before you type `create_all()` — spec 01 changed `models.py`
>
> Spec 01 added a bare Core `Table("users", Base.metadata, Column("id", Integer, primary_key=True))`
> so the FK resolves when SQLAlchemy sorts tables for insert. That fixed a real bug — and it
> **removed the error that used to stop you misusing `create_all()`.**
>
> `Base.metadata.create_all()` no longer raises `NoReferencedTableError`. It now **succeeds**, and
> builds a `users` table with a single `id` column — nothing like the real one (`id`, `name`,
> `password`, `created_at`, `usersRoles`). Against a scratch database that hands you a schema which
> quietly disagrees with production, so your tests pass while proving nothing.
>
> **Do not call `create_all()` anywhere in this spec.** The schema belongs to node-service's Drizzle
> migrations. Integration tests run against the existing dev database and create no tables.
>
> Related: `created_at`/`updated_at` now carry `server_default=func.now()`, so SQLAlchemy omits them
> from INSERT and Postgres fills them. Do not set them explicitly in a fixture — you would be testing
> the fixture instead of the adapter.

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

> **How to report these.** Reproduce this checklist **filled in** inside your
> `docs/AI convestion.txt` entry, with the **actual command output pasted** under each item. A tick
> on its own is a claim, not evidence. Never tick an item you did not run *this pass* — a result
> from three iterations ago is not a result. If an item cannot be run, leave it unticked and say
> why, rather than reasoning about what it would have printed.
>
> Leave the boxes below unticked; this file is the contract and stays clean for re-runs.

- [ ] **1.** `pytest` is in the dependency file **and** installed —
      `./venv/Scripts/python -m pytest --version` succeeds.
- [ ] **2.** **With the database actually stopped** (`docker compose ... down`, then confirm with
      `docker compose ps`), `python -m pytest tests/unit -v` exits **0**. This is the brief's third
      bullet and the item most likely to be faked — if the unit tests need a database they are not
      unit tests. Stop the container for real; do not assume it is down.
- [ ] **3.** With the db up, `python -m pytest -v` exits **0**, with unit *and* integration tests
      both collected. Paste the collection summary — "N passed" alone does not show that the
      integration tests ran at all.
- [ ] **4.** **Mutation test — the suite must be able to fail.** Edit `src/main/settings.py` so
      `database_name` returns `POSTGRES_DB_DEV` for both environments, run
      `python -m pytest tests/unit`, and confirm the ENV-selection tests **fail**. Then
      `git checkout src/main/settings.py` and confirm green again. Record the failure count. A green
      suite that cannot fail proves nothing.
- [ ] **5.** `git status --short python-rule-service` shows the new test files as tracked additions —
      the `tests/unit`, `tests/integration`, `tests/fixtures` structure now survives a fresh clone.
- [ ] **6.** `grep -rE "sqlalchemy|psycopg" src/domain/ src/application/` returns no matches.
- [ ] **7.** **Integration tests leave the database as they found it.** Record
      `select count(*) from rules;` before and after the full run — the numbers must match. Cleanup
      is in `finally`, so a failing test cleans up too.
- [ ] **8.** **`create_all()` appears nowhere.** `grep -rn "create_all" tests/ src/` returns nothing.
      See the warning above — it no longer errors, it silently builds a wrong `users` table.
- [ ] **9.** **No regressions.** Every module under `src/` still imports cleanly, and
      `python scripts/verify_task4.py` still exits 0 — spec 01's proof must survive spec 02's
      changes, especially the `sys.path` reconciliation.
- [ ] **10.** **No trap left for the next spec.** Anything a later spec could misuse — shared
      fixtures, conftest scope, metadata changes, a helper that only works with the db up — is
      written into `ralph/fix_plan.md` under "Notes for the next iteration".
- [ ] **11.** `docs/AI convestion.txt` has an entry for this work, containing the filled checklist.

## Forbidden

- Do not add `src/__init__.py`. The bare-name imports depend on `src` being a path root.
- Do not make the unit tests import anything that opens a connection.
- Do not use `--forceExit`-style escapes, `pytest.mark.skip`, or `xfail` to reach green.
- Do not change production code to make a test easier, except where this spec says to.

## If blocked

After 30 iterations, write into `ralph/fix_plan.md` under "Blocked": which criteria pass, which
fail, the exact error, what you tried. Stop **without** the promise.
