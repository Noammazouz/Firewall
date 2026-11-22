# Spec 22 — Task 3: migrate the remaining Node.js write endpoints

**Completion promise:** emit literally `<promise>NODE-MIGRATION-COMPLETE</promise>` — the tags are
required. · **Max iterations:** 30

**Depends on spec 21, Reviewed.** Python must already apply all three command families before Node
starts publishing them. Contract sources: `contracts/commands/`, `contracts/value-object-cases.json`,
`docs/project9-migration-analysis.md`.

## Why this exists

Brief, Task 3: *"Refactor the remaining Node.js write endpoints so they validate request formatting and
publish commands instead of mutating the firewall rules table directly. Reuse the CommandPublisher port
and RabbitMQ adapter introduced in Phase 7; do not add amqplib calls directly to the remaining routes.
Node.js may keep the existing read endpoints … For each write request: 1. Authenticate/authorize
according to the existing API rules. 2. Validate the complete HTTP request format. 3. Create
operation_id and the corresponding command. 4. Publish through the direct exchange and wait for broker
confirmation. 5. Return 202 Accepted only when publication is confirmed. Formatting failures remain
synchronous HTTP errors. Semantic failures discovered later by Python are asynchronous processing
outcomes."*

Plan rulings this spec executes: **6, 7, 8, 12, 13, 18**.

## What to build

### 1. The command union — `application/ports/out/CommandPublisherPort.ts`

Mirror spec 19's Python models exactly (`messages.py` names this file as its mirror; keep the
docstrings pointing at each other):

```ts
type CreateRulesPayload =
  | { type: 'ip';     mode: RuleMode; values: NonEmptyList<string>; user_id: number }
  | { type: 'domain'; mode: RuleMode; values: NonEmptyList<string>; user_id: number }
  | { type: 'port';   mode: RuleMode; values: NonEmptyList<number>; user_id: number };
CreateRulesCommand   { operation_id; command_type: 'create_rules';    payload: CreateRulesPayload }
DeleteRulesCommand   { operation_id; command_type: 'delete_rules';    payload: { ids: NonEmptyList<number>; user_id } }
SetRuleStatusCommand { operation_id; command_type: 'set_rule_status'; payload: { ids: NonEmptyList<number>; active: boolean; user_id } }
RuleCommand = CreateRulesCommand | DeleteRulesCommand | SetRuleStatusCommand
publish(command: RuleCommand): Promise<void>
```

All fields `readonly`. `command_type` values are a TS enum or `as const` union shared with the routing
table below — never repeated string literals.

### 2. Routing — one key per family (ruling 7)

- `main/env.ts`: replace the `RABBITMQ_ROUTING_KEY` getter with `routingKeyFor(commandType)` built from
  `RABBITMQ_ROUTING_PREFIX` and **one** suffix table `{create_rules: 'rule.create', delete_rules:
  'rule.delete', set_rule_status: 'rule.status'}` — the same three suffixes as Python's
  `routing_key_for`.
- **Make the two tables provably equal:** add `contracts/routing-keys.json`
  (`{"create_rules": "rule.create", …}`); a Node test and a new small Python test
  (`tests/unit/test_routing_key_contract.py`) each assert their table equals the file.
- `RabbitMqCommandPublisher` takes the routing function instead of one key and picks the key from
  `command.command_type`. The routing key is built from the enum — **never** from request input.

### 3. Unroutable = 503 (ruling 8)

- Publish with `mandatory: true` and `messageId: command.operation_id`.
- Listen for the channel's `return` event (once per channel, attached where the channel is created);
  record returned `messageId`s. RabbitMQ sends `basic.return` **before** the `basic.ack` for an
  unroutable mandatory message — cite the RabbitMQ publisher-confirms documentation in a comment.
- After `waitForConfirms()`, if this publish's `operation_id` was returned → log a redacted warning
  (`Command was not routed to any queue`, with `operationId`, `commandType`, the routing key — built
  from the enum, not a secret — and the redacted broker URL) and throw `ServiceUnavailableError` with a
  **fixed** message (new constant in `brokerErrorMessages.ts`). Correlate by `messageId`, never by
  "the last publish" — `waitForConfirms()` covers every outstanding confirm on the shared channel
  (carried P7 note). Clear the entry so the set cannot grow.
- The P8 behaviours stay: single-flight reconnect, degraded start, close/error listeners, no URL in
  errors.

### 4. Use cases — format checks + command + publish

- `PublishIpRulesUseCase` (existing) keeps its behaviour, now typed against the union.
- New `PublishDomainRulesUseCase`, `PublishPortRulesUseCase`, `PublishDeleteRulesUseCase`,
  `PublishSetRuleStatusUseCase` — each: validate every value with the Node value object
  (`Domain`, `Port`; ids already range-checked by Zod) **before** generating an id; build the command;
  `await publisher.publish(command)`; return the `operation_id`. Domain values are published in the
  value object's **normalized** form (trimmed, lower-cased) — the same form Python stores and
  `contracts/value-object-cases.json` lists.
- Per-type use cases stay separate (FIREWALL_RULES "Acceptable — separate use cases"). If the
  id-generate-build-publish block is identical in 3+ of them, extract it to
  `application/utils/` (no Express, no amqplib) — G7 duplication line.
- Ports `in/`: one `Publish…Port` per use case, or reuse a generic shape — name them `<Noun>Port`.

### 5. Controllers and HTTP contract (ruling 13)

- `DomainController`, `PortController`, `RulesController.deleteRules` / `.updateStatus` → Zod parse →
  `extractUserId` (unchanged, "existing API rules") → use case → `202 {status: "accepted",
  operation_id}` via **one** new `sendAcceptedResponse(res, operationId)` in
  `adapters/in/http/utils/responseHelpers.ts`; `IpController` uses it too.
- `schemas.ts`: `ids` → `z.array(z.number().int().min(1).max(2147483647)).min(1, …)` (ruling 6).
  Everything else unchanged. Zod errors stay synchronous 400s.
- `sendAddRulesResponse` / `sendBatchOperationResponse` deleted if unused (grep).
- `NotFoundError('RULES_NOT_FOUND')` is no longer raised by any write route (it is Python's async
  outcome now — migration analysis §3).

### 6. Node stops writing firewall configuration (ruling 12)

- `RuleRepositoryPort` keeps **reads only** — whatever `GetRulesUseCase` and anything else still uses
  (grep and list them); `save`, `saveMany`, `findDuplicate`, `deleteById`, `deleteMany`,
  `updateStatus`, `updateManyStatuses`, `getNextId` removed from the port and from
  `PostgresRuleRepository` and `InMemoryRuleRepository`.
- `AddDomainRulesUseCase`, `AddPortRulesUseCase`, `RemoveRulesUseCase`, `UpdateRuleStatusUseCase` and
  their ports deleted; `main/index.ts` wiring updated.
- **Guard test** `tests/unit/architecture/noRuleWrites.test.ts`: reads every `.ts` file under `src/`
  and fails on `.insert(`, `.update(`, `.delete(` against `rulesTable` (and on any import of a write
  helper) — `seed.ts`'s `usersTable` insert is the one allowed write, matched explicitly, not by
  excluding the file. Plus a type-level check (`// @ts-expect-error` on calling `saveMany` through
  `RuleRepositoryPort`) so the port cannot quietly regain a write method.
- `Database.init` and the read path stay (ruling 18).

### 7. Tests (named replacements — PROMPT.md)

- Replace the tests that pin the **old** contract of the four routes (200/201/207/404 bodies) in
  `api.test.ts` and the unit tests of the four deleted use cases. List each by name with the new test
  that covers its intent; arithmetic before/−N/+M/after.
- New/extended, with `FakeCommandPublisher` (now typed `RuleCommand[]`):
  - every write route: malformed bodies (missing field, wrong type, empty array, `ids: [0]`,
    `ids: [2147483648]`, port `0`/`65536`/`"80"`, invalid domain, invalid IP, `active: "true"`) → 400
    **and `publisher.calls.length === 0`**; plus a positive control per route with exactly one call;
  - every write route: success → 202, body `{status:'accepted', operation_id}` (UUID), the published
    command's `operation_id` equals the body's, `command_type` and routing key correct;
  - publisher fails → 503, no 202 (existing pattern, now per route);
  - **contract:** each command a use case builds, with `operation_id` replaced, deep-equals the
    matching file in `contracts/commands/valid/` (same values in);
  - adapter: `mandatory`/`messageId` set; a `return` for this `messageId` → 503 with the fixed message;
    a `return` for a *different* `messageId` does not fail this publish; the returned-id set is empty
    afterwards;
  - `GET /rules` still reads from Postgres and works (integration, unchanged).

### 8. Docs

`README.md` endpoint table (all five writes → 202; GET unchanged), `docs/API_EXAMPLES.md` (curl +
responses), `AGENT.md`, `docs/TESTING.md`. Grep the docs for `207`, `201`, `RULES_NOT_FOUND`,
`RemoveRulesUseCase`, `AddDomainRulesUseCase`, `sendBatchOperationResponse`, `RABBITMQ_ROUTING_KEY` —
paste the before/after counts. `CHANGELOG.md` is spec 25's.

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 21 Reviewed (paste the line).
2. ☐ `RuleCommand` union mirrors `messages.py` (side-by-side in the log); `contracts/routing-keys.json`
   equality tests green in **both** services.
3. ☐ `amqplib` imported only in `src/adapters/out/messaging/` (`grep -rln "amqplib" src/`); no route or
   controller touches the publisher except through a use case.
4. ☐ `mandatory` + `messageId` + `return` handling with the RabbitMQ doc cited; the three adapter
   tests above green.
5. ☐ Five write routes return 202 + `operation_id` on success and 400 + zero publishes on each
   malformed case (table pasted from the test output).
6. ☐ Domain values published normalized; contract deep-equal test green for every `valid/` file.
7. ☐ `RuleRepositoryPort` has reads only (paste the file); the four use cases and their tests deleted
   and replacements listed with arithmetic.
8. ☐ `noRuleWrites.test.ts` green; **mutation:** add `saveMany` back to `PostgresRuleRepository` with a
   `rulesTable` insert → red; restore.
9. ☐ **Mutations** (paste red/green, revert): (a) remove `mandatory: true` → a test red; (b) ignore the
   `return` → red; (c) route `delete_rules` to `rule.status` → red (Node test **and** the
   routing-keys contract); (d) loosen `ids` to `.int()` → red; (e) publish before validating domains → red.
10. ☐ `GET /rules` integration green against the real database.
10b. ☐ **Frozen routes stay frozen** (added 2026-11-22 after the spec 19 review): `POST /ips` and
    `GET /rules` change no behaviour even though the types under them (`CommandPublisherPort` union,
    `RuleRepositoryPort`, the publisher) do. Evidence: (a) every importer of a changed type listed
    (`grep -rln "CommandPublisherPort\|RuleRepositoryPort\|RabbitMqCommandPublisher" src/`), each marked
    "behaviour changes on purpose (ruling N)" or "frozen"; (b) for the frozen ones, their existing
    tests pass with **no input or assertion changed** — `git diff <start>..HEAD` of those test blocks
    pasted (call-shape edits only, each explained); (c) the IP command built for
    `contracts/commands/valid/create_ip.json`'s values deep-equals that file (as before this spec);
    (d) the Python outcome table (spec 19 §6) is untouched: `git diff <start>..HEAD --
    python-rule-service/tests/unit/test_handler_outcome_table.py` → empty.
11. ☐ ESLint: no new warnings (5 pre-existing → measured count pasted); `tsc` clean; explicit return
    types on every new function (`npm run lint` output).
12. ☐ Docs grep table before/after; README endpoint table and API examples show 202 for all writes.
13. ☐ G6 Logging row states explicitly that the carried "Node logs the client's value"
    (`INVALID_DOMAIN`) decision is **not made worse** — grep `errorHandler.ts` and the new code paths.
14. ☐ Full gates G3 green (Node + Python incl. mypy, since a Python test was added), no new warnings;
    audits vs baseline; G1–G10 in the log.

## Out of scope

Live broker runs (spec 23); auth changes (`X-User-Id` stays as is — carried High); rate limiter or
body-parser order (carried decision); caps on array sizes (carried); `CHANGELOG`/version (spec 25).

## If blocked

Spec 21 not Reviewed; amqplib lacks the `return` event or `messageId` option in the installed version
(cite `node_modules/amqplib`) → Blocked.
