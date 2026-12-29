# Spec 31 — Item 6, first half: `direction` in the schema and in Python

**Completion promise:** emit literally `<promise>DIRECTION-PYTHON-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 30

**Depends on spec 30, Reviewed.** Spec 29's `migrate` service must exist (ruling 9). Needs Docker
Desktop (H3) and the dev db up.

## Why this exists

Plan of record, item 6: *"Stage 11 Task 9 asks for separate source and destination lists. Today an IP
rule has no direction, and the kernel matches it against both. Decision: `direction` = `src` | `dst` |
`any`, default `any`, so every existing rule keeps today's behaviour. Domain and port rules always store
`any`."* And: *"**Order matters.** The Python consumer validates with `extra="forbid"`
(`adapters/inbound/rabbitmq/messages.py`), so Python must accept the field **before** Node starts sending
it."*

This spec is the schema + Python half. **Node does not change** (spec 32). Plan rulings: **4, 5, 6, 7, 8,
17**, 29.

## What to build

### 1. Alembic — `python-rule-service/migrations/versions/0003_rule_direction.py`

- `revision = "0003_rule_direction"`, `down_revision = "0002_processed_operations"`.
- `upgrade()`: create the Postgres enum **`rules_direction`** (`'src'`, `'dst'`, `'any'`); add column
  `rules.direction rules_direction NOT NULL DEFAULT 'any'` (a **server** default, so every existing row
  becomes `any` and Node's read path, which never inserts, is unaffected).
- **The unique key `(user_id, type, value)` is untouched** (ruling 6) — one IP is one rule with one
  direction.
- `downgrade()`: drop the column, **then** drop the enum type. Both, in that order.
- Type hints on both functions; the file's docstring says why (`Stage 11 Task 9`, ruling 4).

### 2. Persistence model — `src/adapters/outbound/persistence/models.py`

`rules_direction_enum = ENUM("src", "dst", "any", name="rules_direction", create_type=False)` beside the
other two (same comment convention); `RuleRow.direction: Mapped[str] = mapped_column("direction",
rules_direction_enum, nullable=False, server_default="any")`.

### 3. Domain — `src/domain/`

- `enums.py`: `class RuleDirection(StrEnum)`: `SRC = "src"`, `DST = "dst"`, `ANY = "any"`.
- `entities.py`: `FirewallRule.direction: RuleDirection = RuleDirection.ANY` — **last field, with the
  default**, so every existing construction (`grep -rln "FirewallRule(" src tests` → 10 files today)
  keeps compiling and meaning the same thing.
- `commands.py`: `CreateRulesCommand.direction: RuleDirection = RuleDirection.ANY`, last field, with the
  default. **Invariant (type precision):** a non-IP create cannot carry a direction other than `ANY` —
  `__post_init__` raises (a bug, not an expected failure: conversion never builds one) if `values` are not
  `IPv4Address` and `direction is not RuleDirection.ANY`. Mutation-proven.

### 4. Message contract — `src/adapters/inbound/rabbitmq/messages.py`

- `CreateIpRulesPayload` **only**: `direction: Literal["src", "dst", "any"] = "any"` (a `Literal`, like
  `type` — strict mode rejects a plain `str` for an enum field). The docstring mirrors
  `CommandPublisherPort.ts` and says Node starts sending it in spec 32.
- `CreateDomainRulesPayload`, `CreatePortRulesPayload`, delete and status payloads: **unchanged** — still
  `extra="forbid"`, so a `direction` on any of them is `INVALID_MESSAGE`.

### 5. Wiring

- `conversion.py` (`_convert_create`): IP → `RuleDirection(payload.direction)`; domain / port →
  `RuleDirection.ANY` (never read from the payload — they do not have the field).
- `application/use_cases/add_rules_use_case.py`: `execute(…, direction: RuleDirection =
  RuleDirection.ANY)`; every `FirewallRule` it builds carries it. `ApplyCreateRulesCommandUseCase` passes
  `command.direction`.
- `postgres_rule_repository.py`: `save_many`'s values dict includes `direction` (the enum's `.value`);
  `_to_domain` reads it back into `RuleDirection`. `find_duplicate` unchanged (ruling 6).

### 6. Contracts — invalid cases only (ruling 8)

Add, in the existing invalid-file shape (`{"message": …, "rejected_by": "contract", "expected_code":
"INVALID_MESSAGE"}`):

- `contracts/commands/invalid/ip_direction_up.json` — an IP create with `"direction": "up"`.
- `contracts/commands/invalid/port_with_direction.json` — a port create with `"direction": "src"`.

**No `valid/` file in this spec.** `PublishWriteUseCases.test.ts:250-259` pins the exact `valid/` list
and deep-equals each against Node's output; a valid direction file lands in spec 32 with the Node change.
Node reads only `*_too_many*` from `invalid/`, so these two files touch no Node test — prove it (criterion 10).

### 7. Outcome table — named new rows (PROMPT.md permitted list, spec 31)

`tests/unit/test_handler_outcome_table.py` enumerates every contract file, so it needs **two new rows**:
both `REJECTED` / `INVALID_MESSAGE` / `nack(requeue=False)`. Generate them from the **pre-spec** code
(`git archive <start> src` into the scratchpad) — both files are rejected there too (unknown key / extra
field) — and paste that run. **No existing row changes**: `git diff <start>..HEAD` of the file shows
additions only.

### 8. Tests (new tests only)

- Unit — messages: IP payload without `direction` → `"any"`; `"src"`, `"dst"` accepted; `"up"`, `"SRC"`,
  `null`, `1` → `INVALID_MESSAGE`; `direction` on domain / port / delete / status → `INVALID_MESSAGE`.
- Unit — conversion: IP `src` → `CreateRulesCommand.direction is RuleDirection.SRC`; IP without →
  `ANY`; domain and port → `ANY`.
- Unit — the command invariant: a domain/port `CreateRulesCommand(…, direction=RuleDirection.SRC)` raises.
- Unit — the use case: every saved `FirewallRule` carries the command's direction (fake repository).
- Integration (real Postgres, this phase's fixture values — PROMPT.md): `save_many` of an IP rule with
  `src` → the row's `direction` is `src`, `_to_domain` returns `SRC`; a raw `INSERT` without the column (what
  0002-era code did) → `any`; the same IP created again with `dst` → `ON CONFLICT DO NOTHING`, the row
  stays `src` (ruling 6); clean up only your rows.
- End to end through `handle_message` with the real DB session factory: an IP create with `"direction":
  "dst"` → `APPLIED`, row `dst`.

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 30 Reviewed (paste the line).
2. ☐ **Migration round trip on a probe database** (spec 29 §3 pattern — create `closeout_direction_probe`
   yourself, never the dev db; rebuild first — `docker compose --env-file .env.dev -f docker-compose.dev.yml build migrate` —
   the image copies `migrations/`; every alembic command runs as `… run --rm -e POSTGRES_DB_DEV=closeout_direction_probe migrate python -m alembic <cmd>`):
   `migrate` run → `… -> 0001`, `0001 -> 0002`, `0002 -> 0003_rule_direction`; `alembic current` →
   `0003_rule_direction (head)`; `alembic downgrade -1` → `0002_processed_operations`;
   `psql … -tAc "SELECT count(*) FROM pg_type WHERE typname='rules_direction'"` → `0` after downgrade;
   `upgrade head` again → `0003_rule_direction (head)`; drop the probe → count `0`. Every line pasted.
3. ☐ **Dev db upgraded forward only:** `docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm migrate`
   → `0002 -> 0003`; `python -m alembic current` (host, env sourced) → `0003_rule_direction (head)`;
   `SELECT direction, count(*) FROM rules GROUP BY direction` → every existing row `any`. **No downgrade
   against the dev db.**
4. ☐ `python -m pytest tests/unit -q -rw` and `python -m pytest -q -rw` green, counts measured
   (`--collect-only -q | tail -1`), arithmetic: before + new = after; `python -m mypy src` → `Success`.
5. ☐ The outcome table: two new rows generated from the pre-spec code (paste); `git diff <start>..HEAD -- tests/unit/test_handler_outcome_table.py | grep -c "^-[^-]"`
   → `0`.
6. ☐ **Old producers still work** — every existing `contracts/commands/valid/*.json` → `APPLIED` with
   direction `any` (the outcome table's existing rows unchanged prove the outcome; one new test asserts the
   stored direction for `create_ip.json`).
7. ☐ **Frozen: Node.** `git diff <start>..HEAD --stat -- node-service` → empty. Node's `GET /rules` against
   the migrated dev db returns the same JSON as before the migration: run the backend, `curl -s
   http://localhost:3000/api/firewall/rules -H "X-User-Id: 1"` before criterion 3 and after, `diff` the two
   files → empty (Drizzle selects only the columns `schema.ts` declares). `npm test` green.
8. ☐ **Mutations** (red → revert → green, `git diff --stat` clean): (a) payload default `"any"` →
   `"src"` → red; (b) conversion always `ANY` for IP → red; (c) `save_many` drops `direction` → the
   integration test red; (d) add `direction` to `CreatePortRulesPayload` → the `port_with_direction` row red;
   (e) remove the `__post_init__` invariant → red; (f) `downgrade()` drops the column but not the enum →
   criterion 2's re-upgrade fails (`type "rules_direction" already exists`) — paste it.
9. ☐ Importers of every changed type listed (`grep -rn "FirewallRule\|CreateRulesCommand\|CreateIpRulesPayload\|AddRulesUseCase" src`),
   each "changes on purpose (ruling 4/17)" or "frozen", frozen ones proven by running (outcome table).
10. ☐ Node unaffected by the new invalid files: `npx jest tests/integration/adapters/in/http/writeRoutes.test.ts tests/unit/application/use-cases/PublishWriteUseCases.test.ts`
    → green; `grep -n "readdirSync(INVALID_DIR)" -A2 node-service/tests/integration/adapters/in/http/writeRoutes.test.ts`
    shows the `_too_many` filter (paste).
11. ☐ Docs: README "Python service" section and `docs/project9-migration-analysis.md`-style notes are
    **not** rewritten here; only `AGENT.md` / `docs/TESTING.md` counts and a one-line README note that
    the column exists (Node half: spec 32). Stale-count grep pasted.
12. ☐ Full gates G3, audits vs the phase baseline (no new dependency); G1–G10; G6 Injection row shows the
    migration uses no string-built SQL (`grep -n "execute(" migrations/versions/0003_rule_direction.py` →
    0, or each hit is a constant DDL string — paste).

## Out of scope

Node (spec 32): `schema.ts`, Zod, `CommandPublisherPort.ts`, `GET` output, the `valid/` contract file.
Any change to the unique key. The kernel agent's handling of `direction` (kernel repo).

## If blocked

`ALTER TYPE`/`CREATE TYPE` permission errors on the dev db, or the probe database cannot be created →
Blocked. Never run `alembic downgrade` against the dev database.
