# Project 9 — migration analysis of the five write paths

Written by spec 19 (Task 0, with Task 3's analysis step — plan ruling 11) **before any code**, from the
code as it stood at commit `6381553`. Specs 20–22 implement against this file; the reviewer checks them
against it. `file:line` references are to that commit and were re-checked with `sed -n`.

**Close-out (spec 25, 2026-12-03):** every row of the change and equivalence tables below now carries an
**Implemented by** column naming the spec that made it true (and the live scenario of spec 23 that observed
it, where there is one). "Unchanged" rows are behaviour that was already right before Project 9. The final
architecture is in [`docs/ARCHITECTURE.md`](ARCHITECTURE.md).

Boundary in one line (plan rulings 2, 6, 7, 9, 12, 18): **Node** keeps the `X-User-Id` header read, the
Zod shape check, the format check, the `operation_id`, the publish (confirmed, and — from spec 22 —
`mandatory`) and the `202`. **Python** takes everything semantic: duplicates, ownership, the mutation, the
transaction, the ledger. Node keeps its database **reads** (ruling 18).

Common to all four paths that move (the fifth, `POST /ips`, already publishes):

- Old HTTP statuses a path can return today: `400` (Zod `VALIDATION_ERROR`, or a value object's
  `INVALID_*`), `404` (`RULES_NOT_FOUND`, `USER_NOT_FOUND`), `409` (`ConflictError` on a unique violation
  race — `PostgresRuleRepository.ts` `translateError`), `200`/`201`/`207`, `429` (rate limiter), `500`.
- New: `400` (format, unchanged in kind), `202 {status:"accepted", operation_id}`, `503` (broker down,
  unconfirmed, or — ruling 8 — unroutable), `429`, `500`. Nothing semantic is reported over HTTP any more.

---

## 1. `POST /ips`

### 1.1 Current responsibility split
| Layer | What it does today |
|---|---|
| Controller `IpController.addIps` (`IpController.ts:11-34`) | Zod parse → `VALIDATION_ERROR` 400; `extractUserId`; calls `PublishIpRulesUseCase`; replies `202 {status:"accepted", operation_id}` (`:27-30`) |
| Zod `addIpSchema` (`schemas.ts:3-6`) | `values: string[]` min 1; `mode` enum |
| Use case `PublishIpRulesUseCase` (`:11-39`) | `new IPv4Address(value)` for **every** value first (`:14-16`) → `INVALID_IPV4` 400 and nothing published; generates `randomUUID` (`:23`); builds `create_rules`; `publisher.publish` |
| Value object | `IPv4Address` — format only |
| Repository | not touched by Node. Python: `ApplyCreateRulesCommandUseCase` → ledger insert-first → `AddIpRulesUseCase` → `save_many` (`ON CONFLICT DO NOTHING`) |

Statuses today: `202`, `400` (`VALIDATION_ERROR`, `INVALID_IPV4`), `503` (broker), `429`, `500`.

### 1.2 Proposed boundary
Unchanged in Node except the command type moves into the shared union (spec 22). Python keeps its
current behaviour; its message class is renamed `CreateRulesMessage` and the `type` is discriminated.

### 1.3 Behaviour that changes on purpose
| Change | Authority | Implemented by |
|---|---|---|
| Unroutable publish → `503` instead of a lost `202` | ruling 8 | spec 22 (`mandatory` + return, Node) |
| `user_id` range stays `> 0` | spec 19 §3 (unchanged) | spec 19 (contract `user_id > 0`), unchanged |
| More than 100 `values` / `ids` in one request: accepted today (up to Express's body limit) → `400` in Node (spec 22) and `INVALID_MESSAGE` in Python (counted as sent, before de-duplication) | user ruling 2026-12-01 (spec 21 review finding 1): a statement over 65 535 bind parameters would be requeued as "temporary" forever | spec 21 (Python contract) + spec 22 (Node Zod) |

### 1.4 Equivalence checklist
| Input | Old HTTP | New HTTP | New Python outcome | Implemented by |
|---|---|---|---|---|
| valid `["203.0.113.61"]` | 202 | 202 | APPLIED, 1 rule | P8 path, re-wired through dispatch in spec 21; live spec 23 L1 |
| empty `[]` | 400 | 400 | never reaches Python | unchanged (Node Zod) |
| one invalid among valid | 400 `INVALID_IPV4`, nothing published | same | — | unchanged (Node `IPv4Address`) |
| in-batch duplicate | 202 | 202 | one row (`ON CONFLICT DO NOTHING`) | spec 21 (`ON CONFLICT`, from P8) |
| already stored | 202 | 202 | APPLIED, 0 saved | spec 21 |
| user does not exist | 202 | 202 | `USER_NOT_FOUND`, rejected, logged | spec 21 |

### 1.5 Command
```json
{"operation_id":"<uuid>","command_type":"create_rules","payload":{"type":"ip","mode":"blacklist","values":["203.0.113.61"],"user_id":1}}
```
Routing key `<prefix>.rule.create`.

---

## 2. `POST /domains`

### 2.1 Current responsibility split
| Layer | What it does today |
|---|---|
| Controller `DomainController.addDomains` (`DomainController.ts:12-32`) | Zod parse (`:14-21`); `extractUserId`; `addDomainRules.execute`; `sendAddRulesResponse` |
| Zod `addDomainSchema` (`schemas.ts:8-13`) | each value `.trim().min(1)`; `values` min 1; `mode` enum |
| Use case `AddDomainRulesUseCase` (`:11-49`) | per value `new Domain(value)` (`:16`, throws `INVALID_DOMAIN` 400 **mid-loop**); skips an in-batch duplicate (`:20-22`) and an already-stored one via `findDuplicate` (`:25-32`); builds rules `active: true`, `expiresAt: null`; `saveMany` (`:48`) |
| Value object `Domain` (`Domain.ts:6-30`) | `trim()`; reject empty, `://`, `/`, `:`; regex `^(?!-)[a-zA-Z0-9-]{1,63}(?<!-)(\.[a-zA-Z0-9-]{1,63})+$`; stores `toLowerCase()`. No total-length cap (kept equal in Python — ruling 10) |
| Repository `PostgresRuleRepository` | `findDuplicate` (`:83-100`); `saveMany` (`:34-56`) plain `INSERT … RETURNING` — a unique violation raises `ConflictError` 409 (race) |
| Response `sendAddRulesResponse` (`responseHelpers.ts:10-43`) | `200` all duplicates; `201 partial_success`; `201 success` |

Statuses today: `200`, `201`, `400` (`VALIDATION_ERROR`, `INVALID_DOMAIN`), `404` `USER_NOT_FOUND`, `409`, `429`, `500`.

### 2.2 Proposed boundary
Node: Zod (unchanged), the `Domain` format check **before** publishing (so a bad domain stays a `400`, as
`PublishIpRulesUseCase` does for IPs), `operation_id`, publish, `202`. Python (spec 20 value object,
spec 21 use case): re-parse the same format rule (`Domain.parse_trimmed` → `Result`: surrounding whitespace on the
queue is rejected, then `Domain.parse`'s Node rule — user ruling A 2026-11-23), lowercase, in-batch and
stored duplicates, insert `ON CONFLICT DO NOTHING`, user FK, ledger, transaction.

### 2.3 Behaviour that changes on purpose
| Change | Authority | Implemented by |
|---|---|---|
| `200`/`201`/`partial_success` bodies → `202` | rulings 2, 13 | spec 22 |
| `404 USER_NOT_FOUND` → async `USER_NOT_FOUND` rejection logged | ruling 2 | spec 21 (Python) + spec 22 (Node 202) |
| `409` race → no conflict possible (`ON CONFLICT DO NOTHING`) | ruling 9 | spec 21 (`ON CONFLICT DO NOTHING`) |
| Invalid domain mid-batch: Node still rejects the whole request before publishing | unchanged in effect | spec 22 (Node checks before publishing) |
| More than 100 `values` / `ids` in one request: accepted today (up to Express's body limit) → `400` in Node (spec 22) and `INVALID_MESSAGE` in Python (counted as sent, before de-duplication) | user ruling 2026-12-01 (spec 21 review finding 1): a statement over 65 535 bind parameters would be requeued as "temporary" forever | spec 21 (Python contract) + spec 22 (Node Zod) |

**Python side implemented in spec 21 (2026-12-01):** `ApplyCreateRulesCommandUseCase` → `AddRulesUseCase` stores a `domain` command's values as `domain` rules (lower-cased, one `find_duplicate` per value under its own type, `save_many`), with `to_trusted_command`'s `Domain.parse_trimmed`. Node half implemented in spec 22 (2026-12-02).

### 2.4 Equivalence checklist
| Input | Old HTTP | New HTTP | New Python outcome | Implemented by |
|---|---|---|---|---|
| valid `["a.example.test"]` | 201 success | 202 | APPLIED, 1 rule | spec 20 (`Domain`) + spec 21 + spec 22; live spec 23 L2 |
| empty `[]` | 400 | 400 | — | unchanged (Node Zod) |
| one invalid among valid | 400 `INVALID_DOMAIN`, **nothing written** | 400, nothing published | — (if it arrived anyway: `INVALID_DOMAIN`, nothing written) | spec 22 (Node) / spec 20 (Python `Domain`) |
| in-batch duplicate (`A.com`, `a.com`) | 201 partial_success | 202 | one row; counts logged | spec 21 |
| already stored | 200 "All values were duplicates" | 202 | APPLIED, 0 saved | spec 21 |
| foreign/missing user | 404 | 202 | `USER_NOT_FOUND` logged | spec 21 + spec 22 |
| trailing `\n` (`"a.com\n"`) | JS `trim()` strips it → valid | valid (Node trims and publishes `a.com`) | if it arrived **on the queue** with the whitespace: `INVALID_DOMAIN` (`Domain.parse_trimmed`, user ruling A 2026-11-23); `Domain.parse` itself trims exactly as JS `trim()` (proven by `contracts/value-object-cases.json`) | spec 20 (`parse_trimmed`, user ruling A) + spec 22 (published normalised); live spec 23 L2 |

### 2.5 Command
```json
{"operation_id":"<uuid>","command_type":"create_rules","payload":{"type":"domain","mode":"whitelist","values":["p9-example.example.test"],"user_id":1}}
```
Routing key `<prefix>.rule.create`.

---

## 3. `POST /ports`

### 3.1 Current responsibility split
| Layer | What it does today |
|---|---|
| Controller `PortController.addPorts` (`PortController.ts:12-31`) | same shape as domains |
| Zod `addPortSchema` (`schemas.ts:15-20`) | `values: z.number().int().min(1).max(65535)[]`, min 1; so `0`, `65536`, `80.5`, `"80"`, `true` are **already** a `400 VALIDATION_ERROR` before the value object |
| Use case `AddPortRulesUseCase` (`:11-44`) | `new Port(value)` (`:16`); in-batch dedupe (`:19-21`); `findDuplicate(PORT, value)` (`:24`); `saveMany` (`:43`) |
| Value object `Port` (`Port.ts:6-30`) | `Number.isInteger` and 1–65535 (`INVALID_PORT`) |
| Repository | `value` stored as `text` (`String(rule.value)`, `PostgresRuleRepository.ts:44`); read back with `int(...)` for ports |

Statuses today: as domains, `400 INVALID_PORT` only reachable if Zod is bypassed.

### 3.2 Proposed boundary
Node: Zod (range kept — a `400` for `0`/`65536`), publish `values: number[]`. Python: strict `int` in the
message (`true`/`"80"`/`80.0` rejected by Python's strict `int`; Node never publishes `80.0` - see §3.4), `Port.parse` re-checks 1–65535 (`INVALID_PORT`), duplicates,
insert, ledger.

### 3.3 Behaviour that changes on purpose
Same table as §2.3, implemented by the same specs (21 for Python, 22 for Node).

**Python side implemented in spec 21 (2026-12-01):** a `port` command's values are stored as `port` rules (decimal text, `Port` value objects, duplicate lookup under type `port`). Node half implemented in spec 22 (2026-12-02).

### 3.4 Equivalence checklist
| Input | Old HTTP | New HTTP | New Python outcome | Implemented by |
|---|---|---|---|---|
| valid `[59001]` | 201 | 202 | APPLIED, 1 rule | spec 20 (`Port`) + spec 21 + spec 22; live spec 23 L2 |
| empty | 400 | 400 | — | unchanged (Node Zod) |
| one invalid among valid (`[59001, 0]`) | 400, nothing written | 400, nothing published | `INVALID_PORT` if it arrived | spec 22 (Node Zod) / spec 20 (Python `Port`) |
| in-batch duplicate `[59001, 59001]` | 201 partial_success | 202 | one row | spec 21 |
| already stored | 200 | 202 | APPLIED, 0 saved | spec 21 |
| `true`, `"80"` | 400 | 400 | contract rejection `INVALID_MESSAGE` | spec 19 (strict contract) + spec 20 (`Port` rejects `bool`) |
| `80.0` (raw JSON body) | 202 | 202, published as `80` | APPLIED - `JSON.parse` reads `80.0` as the number 80, so Zod `.int()` accepts it and Node publishes the integer `80` (measured 2026-12-02 at spec 22 re-run; spec 20 Question 2 recorded the same fact) | spec 22 (measured) |

### 3.5 Command
```json
{"operation_id":"<uuid>","command_type":"create_rules","payload":{"type":"port","mode":"blacklist","values":[59001],"user_id":1}}
```
Routing key `<prefix>.rule.create`.

---

## 4. `DELETE /rules`

### 4.1 Current responsibility split
| Layer | What it does today |
|---|---|
| Controller `RulesController.deleteRules` (`RulesController.ts:19-45`) | Zod parse (`:21-28`); `removeRules.execute(ids, userId)`; **`removed.length === 0` → `NotFoundError RULES_NOT_FOUND` 404** (`:34-39`); `sendBatchOperationResponse(…, 'removed')` |
| Zod `deleteRulesSchema` (`schemas.ts:22-24`) | `ids: z.number().int()[]` min 1 — **no range**: `0`, `-1`, `2147483648` pass |
| Use case `RemoveRulesUseCase` (`:8-10`) | one line: `repository.deleteMany` |
| Repository `deleteMany` (`PostgresRuleRepository.ts:110-116`) | `DELETE … WHERE id IN (ids) AND user_id = $user RETURNING *` — ownership by the WHERE clause; foreign IDs are indistinguishable from missing |
| Response (`responseHelpers.ts:50-72`) | `200 success`; if `results.length < requestedIds.length` → `207 partial_success` with `notFound` |

Statuses today: `200`, `207`, `400`, `404`, `429`, `500`.

### 4.2 Proposed boundary
Node: Zod with the new range `1 ≤ id ≤ 2_147_483_647` (ruling 6) → `400` for `0`/negative/huge;
`operation_id`; publish; `202`. Python: `RuleId.parse`, ledger insert-first, scoped delete, then
`RULES_NOT_FOUND` if **zero** deleted (rolled back, nack, logged — ruling 2); missing/foreign IDs listed as
ints in the structured result log.

### 4.3 Behaviour that changes on purpose
| Change | Authority | Implemented by |
|---|---|---|
| `404 RULES_NOT_FOUND` → async `RULES_NOT_FOUND` (rolled back, nacked, logged with `operation_id`) | ruling 2 | spec 21 (Python) + spec 22 (Node 202) |
| `207 partial_success` → logged partial apply (counts + ID lists) | ruling 2 | spec 21 |
| IDs `≤ 0` or `> 2_147_483_647`: accepted by Zod today → `400` | ruling 6 | spec 22 (Node Zod) + spec 20 (`RuleId`) |
| `200` body listing removed rules → `202` | ruling 13 | spec 22 |
| Duplicate ids in one request (`[5, 5]`): `207` with empty `notFound` today → de-duplicated (order kept) before the statement, one row deleted, no error | spec 21 §1 "Duplicate ids in one command" (user-approved 2026-11-22) | spec 21 |
| More than 100 `ids` in one request: accepted today (up to Express's body limit) → `400` in Node (spec 22) and `INVALID_MESSAGE` in Python (counted as sent, before de-duplication) | user ruling 2026-12-01 (spec 21 review finding 1): a statement over 65 535 bind parameters would be requeued as "temporary" forever | spec 21 (Python contract) + spec 22 (Node Zod) |

**Python side implemented in spec 21 (2026-12-01):** every "New Python outcome" in §4.4 is now what `ApplyDeleteRulesCommandUseCase` does (ledger row first; one `DELETE … AND user_id`; `Err(RULES_NOT_FOUND)` raised inside the transaction when nothing matched; partial apply logs `not_found_ids`, at most 50). Node half implemented in spec 22 (2026-12-02): the 202 and the 400s.

### 4.4 Equivalence checklist
| Input | Old HTTP | New HTTP | New Python outcome | Implemented by |
|---|---|---|---|---|
| valid, owned `[5]` | 200 | 202 | APPLIED, 1 deleted | spec 21 + spec 22; live spec 23 L4 |
| empty `[]` | 400 | 400 | — | unchanged (Node Zod) |
| one invalid among valid (`[5, 0]`) | 200/207 (`0` is simply "not found") | **400** | — (`INVALID_RULE_ID` if it arrived) | spec 22 (Node Zod) + spec 20 (`RuleId`) |
| in-batch duplicate `[5, 5]` | **207** with `notFound: []` (one row deleted, 1 < 2) | 202 | one row deleted; set semantics, no error | spec 21 |
| already-stored duplicate | n/a | n/a | n/a | — |
| foreign or missing `[999]` | 404 | 202 | `RULES_NOT_FOUND`, rolled back, nack, logged | spec 21; live spec 23 L6, L9 |
| mixed owned + missing `[5, 999]` | 207 | 202 | APPLIED, 1 deleted, `not_found_ids=[999]` logged | spec 21 |
| same `operation_id` again | n/a | n/a | DUPLICATE → ack, no effect | spec 21; live spec 23 L5; spec 24 test |

### 4.5 Command
```json
{"operation_id":"<uuid>","command_type":"delete_rules","payload":{"ids":[5,6],"user_id":1}}
```
Routing key `<prefix>.rule.delete`.

---

## 5. `PATCH /rules/status`

### 5.1 Current responsibility split
| Layer | What it does today |
|---|---|
| Controller `RulesController.updateStatus` (`RulesController.ts:70-96`) | Zod parse; `updateRuleStatus.execute(ids, active, userId)`; empty → `404 RULES_NOT_FOUND` (`:85-90`); `sendBatchOperationResponse(…, 'updated')` |
| Zod `updateStatusSchema` (`schemas.ts:26-29`) | `ids` as above (no range); `active: z.boolean()` |
| Use case `UpdateRuleStatusUseCase` (`:8-10`) | one line: `repository.updateManyStatuses` |
| Repository `updateManyStatuses` (`PostgresRuleRepository.ts:127-137`) | `UPDATE … SET active WHERE id IN (ids) AND user_id = $user RETURNING *` |
| Response | `200` / `207` as §4.1 |

Statuses today: `200`, `207`, `400`, `404`, `429`, `500`.

### 5.2 – 5.3 Proposed boundary and intentional changes
Identical to §4.2 and §4.3, with `set_rule_status` — including the `[5, 5]` row (de-duplicated before the
statement; authority: spec 21 §1 "Duplicate ids in one command", user-approved 2026-11-22). Setting a rule to the state it already has counts as
**matched** (the `UPDATE … RETURNING` returns it today), so it is not a `RULES_NOT_FOUND`.

**Python side implemented in spec 21 (2026-12-01):** `ApplySetRuleStatusCommandUseCase` and `PostgresRuleRepository.set_status_owned` - every "New Python outcome" in §5.4. Node half implemented in spec 22 (2026-12-02).

### 5.4 Equivalence checklist
| Input | Old HTTP | New HTTP | New Python outcome | Implemented by |
|---|---|---|---|---|
| valid owned `[5]`, `active:false` | 200 | 202 | APPLIED, 1 updated | spec 21 + spec 22; live spec 23 L3 |
| empty `[]` | 400 | 400 | — | unchanged (Node Zod) |
| one invalid among valid | 200/207 | **400** | `INVALID_RULE_ID` if it arrived | spec 22 (Node Zod) + spec 20 (`RuleId`) |
| `[5, 5]` | 207, `notFound: []` | 202 | one row updated | spec 21 |
| foreign/missing | 404 | 202 | `RULES_NOT_FOUND`, rolled back, nack, logged | spec 21 |
| mixed owned + missing | 207 | 202 | APPLIED, `not_found_ids` logged | spec 21 |
| already in that state | 200 | 202 | APPLIED (counted as matched) | spec 21 |
| `active:"true"`, `active:1` | 400 | 400 | contract rejection | spec 19 (strict contract) + unchanged Node Zod |

### 5.5 Command
```json
{"operation_id":"<uuid>","command_type":"set_rule_status","payload":{"ids":[5,6],"active":false,"user_id":1}}
```
Routing key `<prefix>.rule.status`.

---

## Open points found while writing this (also in `ralph/fix_plan.md` → Questions)

1. **`[5, 5]` today answers `207` with an empty `notFound`** — an artefact of comparing `results.length`
   with `requestedIds.length`. Not reproduced: the new path treats IDs as a set. **Resolved in spec 21** (`deduplicated()`).
2. **Zod `deleteRulesSchema`/`updateStatusSchema` accept any integer today**, so `0`, `-1` and `2147483648`
   currently reach the database as "not found" (`200/207/404`). Ruling 6 makes them `400` — a deliberate
   tightening, listed in §4.3. **Resolved in spec 22** (Zod `ruleIdSchema`) and spec 20 (`RuleId`).
3. **Python `str.strip()` vs JavaScript `trim()` strip different characters** (e.g. `\x1c`–`\x1f`, `\x85`,
   U+FEFF). Spec 20 must diff them on hostile input before declaring equivalence for domains. **Resolved in spec 20**
(`Domain.parse` trims exactly as JS `trim()`, proven by `contracts/value-object-cases.json`; queue values go through
`Domain.parse_trimmed`, user ruling A 2026-11-23).
