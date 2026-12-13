# Spec 33a — the dev seed becomes an upsert with explicit id 1 + `setval`, in one transaction (Q18)

**Completion promise:** emit literally `<promise>SEED-UPSERT-COMPLETE</promise>` — the tags are required. ·
**Max iterations:** 15

**Depends on spec 34, Reviewed** (it sits between 34 and 35 in `fix_plan.md`; spec 34 was implemented first, and 33a touches only
`scripts/`, outside coverage — G3's `All files | 100 |` must still hold).

## Why this exists

The spec 33 review found N1 (`ralph/fix_plan.md`, "From the spec 33 review"; Q18). Spec 33's seed reads, inserts, then checks the
id. When user 1 is missing but the `users` id sequence has moved on (user 1 was deleted from a seeded volume), it:

- inserts a `Test User` under id 2 (then 3, 4, … on each `up`), **commits it**, and exits 1, so a stray row accumulates on every
  `up`;
- can **never** recreate user 1, because the sequence only goes up. Every `up` keeps `backend` down until someone runs `down -v`
  or resets the sequence by hand.

Reviewer evidence (R10 control, probe database): one failing run → `SELECT count(*), min(id) FROM users` → `1|2`.

**User ruling Q18 (A), 2026-12-13:** upsert with explicit id 1 + `setval`, in one transaction. This is the conventional seed pattern:
an idempotent upsert keyed on the identity that matters, then a resync of the sequence (Rails `reset_pk_sequence!`, Django
`sqlsequencereset`). It **reverses** spec 33 §3's "no sequence manipulation, no explicit id insert" on purpose. `users.id` is a
plain `serial` (alembic `0001_baseline`, `schema.ts:30`), so an explicit id needs no `OVERRIDING SYSTEM VALUE`.

**Q19 (A), won't fix:** `connectWithRetry` is **not** touched; the seed's `code: "none"` on connection failures stays.

## What to do — `node-service/scripts/seed.ts` only

1. **One transaction** (`db.transaction(async (tx) => …)`) holds every write of a run. If anything in it throws, nothing it wrote
   stays.
2. **Upsert user 1:** insert with `id: SEED_USER_ID` and the same name / password / role as today, then
   `.onConflictDoNothing({ target: usersTable.id })` and the explicit `.returning({ id, name, role })` (never a bare `.returning()`,
   which would fetch the password).
   - Returned row → `Created user: …` as today.
   - No row returned (a user 1 exists) → `Seed: user 1 already present - nothing to do` (the same fixed line), exit 0.
3. **Resync the sequence, only when a row was inserted, inside the same transaction:**
   `setval(pg_get_serial_sequence('users', 'id'), <max(id) of users>)`, so the next default insert gets `max(id) + 1`. Write it with
   drizzle's `sql` template and **no client input** (constants only). Handle the empty-table case explicitly (it cannot be empty after
   the insert, but `setval` refuses a value below 1 — use a form that can never pass 0 or NULL, and say which in the log entry).
   A re-run where user 1 exists **writes nothing**: no insert, no `setval`.
4. **Remove** the read-first `select` and the "new user did not get id 1" branch. With an explicit id that branch cannot run, and an
   unreachable branch is the dead code spec 33 removed `ConflictError` for. `SEED_USER_ID` and `SeedExitCode` stay.
5. **Unchanged from spec 33:** any error → `Seed: failed` + `{ name, code }` only, exit 1; top-level `.catch`; explicit return types; no
   `any`; `console` logging (seed lint warnings may not exceed spec 33's 3); dev only. Rows the seed did not make are **never** deleted or
   changed (a leftover user 2 stays).
6. **Docs:** every current-tense line that describes the seed's behaviour (`AGENT.md:163-167` "Dev user 1", README "Dev only: the `seed`
   service", README scripts table, `docs/QUICK_START.md:54`). In particular `AGENT.md:167` "exits 1 … if the new user does not get id 1"
   becomes false. Grep `did not get id|does not get id|already present|db:seed` before and after.

Nothing else changes: no test file (the guard's one allowed write is still `scripts/seed.ts: insert(usersTable)` — prove it by running it,
not by editing it), no file under `src/`, no compose file, no Dockerfile, no package.

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 34 Reviewed and Q18 ruled (paste both lines).
2. ☐ Static: `grep -c "onConflictDoNothing" node-service/scripts/seed.ts` → `1`; `grep -c "setval" node-service/scripts/seed.ts` ≥ `1`;
   `grep -c "transaction" node-service/scripts/seed.ts` ≥ `1`; `grep -c "did not get id" node-service/scripts/seed.ts` → `0`;
   `grep -cE "\.returning\(\)" node-service/scripts/seed.ts` → `0`; `git diff <start>..HEAD --stat -- node-service/src node-service/tests
   docker-compose.dev.yml docker-compose.prod.yml node-service/Dockerfile node-service/package.json | wc -l` → `0`.
3. ☐ `npx tsc -p tsconfig.scripts.json` → exit 0; `npx tsc --noEmit` → exit 0; `npm run lint` → 0 errors, warnings ≤ 10, seed's ≤ 3.
4. ☐ `npx jest tests/unit/architecture/noRuleWrites.test.ts --verbose` → 11 passed, with the test file unchanged.
5. ☐ **From empty, on a probe database you own** (as spec 33 criterion 6: created with `psql` inside the `db` container, credentials
   never echoed): `run --rm --no-deps -e POSTGRES_DB_DEV=<probe> migrate` → exit 0; `seed` → exit 0, `Created user` with id 1;
   `SELECT count(*), min(id) FROM users` → `1|1`; **the collision proof:** a plain insert with no id
   (`INSERT INTO users (name, password) VALUES ('probe', 'x') RETURNING id`) → `2` (not a duplicate-key error); `seed` again → exit 0,
   "already present"; count `2`.
6. ☐ **The N1 case, on a probe:** after migrate, two default inserts (ids 1, 2), then `DELETE FROM users WHERE id = 1` (the sequence
   is now at 2) → `seed` → exit 0, `Created user` with id 1; `SELECT array_agg(id ORDER BY id) FROM users` → `{1,2}` (the leftover 2 is
   untouched); a plain insert → `3`; `seed` again → "already present", exit 0, still 3 rows.
7. ☐ **Re-run writes nothing:** on criterion 6's probe, `SELECT last_value FROM users_id_seq` before and after the "already present"
   run → identical.
8. ☐ Error path unchanged: `run --rm --no-deps -e POSTGRES_DB_DEV=<a database that does not exist> seed` → exit non-zero,
   `Seed: failed`, and 0 password/URI-shaped lines in its output (count, with a same-pattern control on `.env.dev` ≥ 1).
   Drop every probe; paste `SELECT count(*) FROM pg_database WHERE datname LIKE '<probe prefix>%'` → `0`.
9. ☐ **Mutations** (red → revert → green, `git diff --stat` clean):
   (a) remove the `setval` → criterion 5's plain insert fails with a duplicate key on `users_pkey` (red);
   (b) remove `.onConflictDoNothing(…)` → the second `seed` run exits 1 (red: must be 0);
   (c) the transaction: add a `throw` right after the insert **inside** the transaction → `seed` exits 1 and `count(*)` is unchanged
       (green — the real code); then move the insert **outside** the transaction with the same `throw` → count grows by 1 (red). Revert both.
10. ☐ Dev stack (user 1 already there): `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build` → `seed` exited (0),
    `logs seed` shows "already present", `backend` running, `SELECT count(*) FROM users` the same before and after. **Check the queue
    first** (`PYTHONPATH=src python scripts/queue_status.py` → paste it): a full `up` starts the consumer (spec 33 review N4).
11. ☐ `python -m pytest -q -rw` (db up) → all passed (paste the measured count; 653 after spec 32).
12. ☐ Docs grep before/after (criterion 6 of "What to do") pasted; no current-tense line still describes the old wrong-id exit.
13. ☐ Full gates G3, audits vs the phase baseline, G1–G10. G6 **Injection** row: the `setval` SQL contains no interpolated variable
    (paste the line and a grep for `${` inside the `sql` template → `0`, control ≥ 1 on a file that has one). G6 **Sensitive Data**: no
    password in any log line (criteria 5/6 output), `.returning` explicit.

**Manual — not a loop criterion (REVIEW §7 M7):** from zero, `up -d --build` leaves user 1; after deleting user 1 by hand, a plain
`up -d` recreates it with no other step and `pytest -q` is green.

## Out of scope

`connectWithRetry` and anything under `src/` (Q19 won't fix); deleting or changing any row the seed did not create; seeding any other
table or user; production (no seed, no migration, no image change); compose, Dockerfiles, packages; the seed's `console` logging; tests
(none change — spec 34 is the coverage spec).

## If blocked

drizzle's `onConflictDoNothing` with a `target`, or `db.transaction`, is unavailable with this driver/version → Question + Blocked, never a
new package. `setval` needs a privilege the dev role lacks → Question + Blocked (paste the error code only).
