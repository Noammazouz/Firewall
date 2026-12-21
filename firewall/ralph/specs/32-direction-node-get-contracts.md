# Spec 32 — Item 6, second half: `direction` in Node, `GET /rules` and the contracts

**Completion promise:** emit literally `<promise>DIRECTION-NODE-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 30

**Depends on spec 31, Reviewed** (ruling 7: Python accepts the field before Node sends it). Needs Docker
Desktop (H3), the dev db at `0003_rule_direction (head)`, and the queue checked empty (H4) — criterion 9
publishes and consumes for real.

## Why this exists

Plan of record, item 6, "Node" block and "Done when": `POST /api/firewall/ips
{"values":["1.1.1.1"],"mode":"blacklist","direction":"src"}` → 202, then GET shows `"direction":"src"`; a
POST without `direction` stores `any`; `"direction":"up"` → 400 before anything is published.

Plan rulings this spec executes: **4, 5, 6, 8, 17**, 29.

## What to build

### 1. Domain and schema mirror

- `RuleDirection` enum in the Node domain, **next to `RuleMode` / `RuleType`** (grep where they live):
  `SRC = 'src'`, `DST = 'dst'`, `ANY = 'any'`. The single source of the three strings in Node.
- `domain/entities/FirewallRule.ts`: `direction: RuleDirection` (readonly, like its siblings).
- `adapters/database/schema.ts` (read side): `rulesDirection = pgEnum('rules_direction', [...])` built from
  the enum's values; `rulesTable.direction: rulesDirection('direction').notNull().default('any')`. **Do not
  generate or run a Drizzle migration** — Python owns the schema (P8 ruling 2); a comment says so.

### 2. HTTP boundary — `adapters/in/http/validation/schemas.ts`

- `addIpSchema` gets `direction: z.enum([...]).default(RuleDirection.ANY)` — the enum built from
  `RuleDirection`'s values, never three repeated literals (plan: `z.enum(['src','dst','any']).default('any')`).
- **Domain and port schemas unchanged.** Whatever Zod does today with an unknown key on them (strip or
  reject — run it and paste) stays; a test pins that a `direction` sent to `POST /ports` or `/domains`
  **never reaches the published payload** (Python would reject it — ruling 4).

### 3. Command and use case

- `application/ports/out/CommandPublisherPort.ts`: the IP variant of `CreateRulesPayload` gets **required**
  `readonly direction: RuleDirection`; domain and port variants **do not** have the field (a domain command
  with a direction must not type-check — add a `// @ts-expect-error` line in a type test). Docstring points
  at `messages.py`'s `CreateIpRulesPayload` and vice versa.
- `PublishIpRulesUseCase.execute(values, mode, userId, direction)`; `IpController` passes
  `parsed.data.direction`. Node **always** sends the field (the Zod default fills it).
- `RabbitMqCommandPublisher` unchanged (it serialises the command as given).

### 4. Read path — `PostgresRuleRepository.toDomain`

Returns `direction`. While changing this function, type its parameter with Drizzle's
`typeof rulesTable.$inferSelect` instead of `any` (FIREWALL_RULES: no `any`; it is one of the 4 lint
warnings — the count drops to 3, measured). Add a focused unit test of `toDomain`'s direction mapping
(`jest.mock` the `Database` module, as spec 34 will for the rest of the class). `GET /api/firewall/rules`
(with and without `?type=`) shows `direction` on every rule; domain and port rules show `any`.

### 5. Contracts (ruling 8)

- New `contracts/commands/valid/create_ip_with_direction.json`: an IP create with `"direction": "src"`.
- **`contracts/commands/valid/create_ip.json` gains `"direction": "any"`** — Node now always sends it,
  and the Node contract test deep-equals the Node command against this file. Python's outcome for it is
  unchanged (`APPLIED`); Python keeps spec 31's test that a payload **without** the field still means
  `any` (messages queued by an older Node during a deploy).
- Python's outcome table: one **new** row (`create_ip_with_direction` → `APPLIED`), no existing row's
  outcome changes.

### 6. Named replacements (PROMPT.md permitted list, spec 32)

Node now puts `direction` in every IP command, so tests that pin the **exact** IP payload change their
**expected** object by adding `direction: 'any'` (or the call shape by passing a direction) — **nothing
else**. Exactly these, each listed with before/after in the log:

| File | Line today | Change |
|---|---|---|
| `tests/integration/adapters/in/http/ipPublishing.test.ts` | `:65` | expected payload + `direction: 'any'` |
| `tests/unit/application/use-cases/PublishIpRulesUseCase.test.ts` | `:43` | expected payload + `direction: 'any'` |
| `tests/unit/adapters/out/messaging/RabbitMqCommandPublisher.test.ts` | `:27` | the command it builds + `direction: 'any'` (call shape; required by the type) |
| `tests/integration/adapters/in/http/writeRoutes.test.ts` | `:42` | `expectedPayload` + `direction: 'any'` |
| `tests/unit/application/use-cases/PublishWriteUseCases.test.ts` | `:250-259` | "covers all seven valid contract files" → eight, `create_ip_with_direction.json` added to the list; the IP branch of `buildWithUseCase` passes `payload.direction` |

Any other red existing test → PROMPT.md "a red existing test is an alarm".

### 7. Tests (new)

- Every case through the real app with `FakeCommandPublisher`: `direction` `src` / `dst` / `any` → 202 and
  the published `payload.direction` equals it; absent → `any`; `"up"`, `"SRC"`, `null`, `1`, `""` → **400 and
  zero publishes**; `direction` on `POST /domains` and `/ports` → not in the published payload.
- **Cross-language:** every command Node builds for the `valid/` IP files passes Python's
  `parse_rule_command_message` + `to_trusted_command` (the reviewer's P9 technique — a small script in the
  scratchpad that runs Node's builder, writes JSON, and feeds Python; paste the run).
- `GET /rules` returns `direction` (the `toDomain` unit test + criterion 9 live).

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 31 Reviewed (paste the line); `python -m alembic current` → `0003_rule_direction (head)`.
2. ☐ `npx jest` → all pass; arithmetic before + new = after; the five named replacements' diff pasted
   (`git diff <start>..HEAD -- '*test*' | grep -E '^-[^-]'` → only the lines in §6).
3. ☐ `npx tsc --noEmit` → 0; the `@ts-expect-error` type test present (paste); `npm run lint` →
   0 errors, warnings **3** (was 4; `grep -n ": any" src/adapters/out/persistence/PostgresRuleRepository.ts` → 0).
4. ☐ Python: `pytest -q -rw` green with the new valid file; outcome table diff = one added row
   (`git diff <start>..HEAD -- python-rule-service/tests/unit/test_handler_outcome_table.py | grep -c "^-[^-]"` → `0`).
5. ☐ Both contract suites see the same files: Node's list test (eight files) and Python's
   `test_command_contract.py` green (paste both).
6. ☐ Cross-language run (§7) pasted: every Node-built IP command → Python `Ok`.
7. ☐ **Mutations** (red → revert → green, `git diff --stat` clean): (a) drop `.default(...)` → the
   "absent → any" test red; (b) `IpController` passes `RuleDirection.ANY` regardless → the `src` test red;
   (c) `toDomain` drops `direction` → its unit test red; (d) accept `direction` on `addPortSchema` and pass
   it through → the "not in the published payload" test red (and Python would reject — say so).
8. ☐ Frozen routes: `POST /domains`, `/ports`, `DELETE /rules`, `PATCH /rules/status` — their existing tests
   pass with no line changed (`git diff <start>..HEAD` of those test blocks → empty, paste).
9. ☐ **Live (dev stack, real broker, real Postgres — this spec may publish and consume):** with the stack
   up (`up -d --build`), using this phase's fixture IPs (PROMPT.md):
   `POST /api/firewall/ips {"values":["203.0.113.90"],"mode":"blacklist","direction":"src"}` → 202;
   poll `GET /api/firewall/rules?type=ip` until the rule appears → `"direction":"src"`;
   `POST` `203.0.113.91` without `direction` → appears with `"any"`; `"direction":"up"` → 400;
   then `DELETE` both by id → 202 → gone. Paste every request and response; the python-rule-service log
   lines for the two creates (`message.persisted`, `operation_id` only).
10. ☐ Docs: `docs/API_EXAMPLES.md` (POST /ips with `direction`; GET body), README endpoint table, `AGENT.md`;
    grep `direction` before/after counts pasted. The README decisions table is spec 37's.
11. ☐ Full gates G3 (Node + Python incl. mypy), audits vs the phase baseline; G1–G10; G6 Input Validation
    row: Node's `direction` rule is **not looser** than Python's (`Literal["src","dst","any"]` vs the Zod
    enum — side by side).

**Manual — not a loop criterion (REVIEW §7 M3):** on the VM, the kernel agent keeps applying rules now
that `GET /rules` carries `direction` (it ignores unknown keys): a blacklisted IP with `any` still blocks a
ping; `journalctl -u firewall-agent` shows no parse error.

## Out of scope

The kernel agent's use of `direction` (kernel repo); a `PATCH` to change a rule's direction (not in the
plan — a direction change is delete + create); port direction (ruling 5); the README decisions table
(spec 37).

## If blocked

Spec 31 not Reviewed or the dev db not at `0003` → Blocked. Broker unreachable in criterion 9 → Blocked
(never mocked).
