# fix_plan.md — the work queue

Ordered. Take the **first unchecked item only**, do it fully, check it off, commit.

Order follows the Project 6 brief's own task numbering (4 → 5 → 6), with the trusted-type refactors
deliberately last — brief page 5, convention 5: *"Refactor only after the behavior is protected."*

Promises must be emitted **wrapped in tags** — `<promise>PHRASE</promise>`. A bare phrase does not
terminate the loop.

- [x] **01** — Task 4: finish the PostgreSQL repository → `ralph/specs/01-task4-repository.md`
      Promise: `<promise>TASK4-COMPLETE</promise>` — all six acceptance criteria verified by
      command on 2026-08-19; see `docs/AI convestion.txt`, Session 41.
- [ ] **02** — Task 5: the pytest suite → `ralph/specs/02-task5-tests.md`
      Promise: `<promise>TASK5-COMPLETE</promise>`
- [ ] **03** — Task 6: architecture check → `ralph/specs/03-task6-architecture.md`
      Promise: `<promise>TASK6-COMPLETE</promise>`
- [ ] **04** — Trusted types (6b, 6c) → `ralph/specs/04-trusted-types.md`
      Promise: `<promise>TYPES-COMPLETE</promise>`
- [ ] **05** — Close-out: security audit, docs, plan updates → `ralph/specs/05-closeout.md`
      Promise: `<promise>CLOSEOUT-COMPLETE</promise>`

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
