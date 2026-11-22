# Project 9 — father plan, executed as a Ralph loop

**Complete Rule Command Processing.** Every firewall-configuration write (create IP/domain/port,
delete, activate/deactivate) goes HTTP → Node validates the format → RabbitMQ → Python → PostgreSQL.
**Python becomes the only writer**; Node stays the HTTP/auth/format boundary and keeps the reads.

Brief: `instraction/Cyber Security Project 9 - 2026 (2).pdf`. Successor to
`docs/plans/project8-ralph-plan.md` (closed 2026-11-04). Companion to
[`pdf-compliance-plan.md`](./pdf-compliance-plan.md).

**Created and approved by the user: 2026-11-22.** The micro plans (specs 19–25) are written **one at a
time, each approved by the user before the next is written**.

Research behind rulings 2–3 (2026-11-22): Google [AIP-235](https://google.aip.dev/235) /
[AIP-234](https://google.aip.dev/234) (async batch delete may be partial-success; sync must be atomic);
DELETE idempotency is about server state, not status code
([Evert Pot](https://evertpot.com/idempotence-in-http),
[MS](https://learn.microsoft.com/en-us/archive/blogs/cellfish/should-idempotency-be-extended-to-include-return-codes));
[`option` on PyPI](https://pypi.org/project/option/) — 2.1.0, released 2022-04-18, classifiers ≤ 3.10;
[`rustedpy/result`](https://github.com/rustedpy/result) archived 2026-06-25, unmaintained.

---

## Context — why, and where the code stands (verified 2026-11-22)

Project 8 made the single queued path (`POST /ips` → `create_rules`, IP only) safe: insert-first
`processed_operations` ledger, one transaction owned by `handler.persist_command`, ack after commit,
failure classification table. Four write endpoints still bypass it and mutate Postgres from Node:

| Endpoint | Today | File |
|---|---|---|
| `POST /ips` | ✅ publishes `create_rules` (type `ip`), 202 | `PublishIpRulesUseCase.ts` |
| `POST /domains` | ❌ direct DB write, 200/201 | `AddDomainRulesUseCase.ts` → `PostgresRuleRepository.saveMany` |
| `POST /ports` | ❌ direct DB write, 200/201 | `AddPortRulesUseCase.ts` |
| `DELETE /rules` | ❌ direct DB delete, 200/207/404 | `RemoveRulesUseCase.ts` → `deleteMany` |
| `PATCH /rules/status` | ❌ direct DB update, 200/207/404 | `UpdateRuleStatusUseCase.ts` → `updateManyStatuses` |

Other facts the rulings depend on:
- Only one routing key exists: `RABBITMQ_ROUTING_KEY = <prefix>.rule.create` (`node-service/src/main/env.ts:517`, `python-rule-service/src/main/settings.py:200`). Bindings were made by hand in CloudAMQP (P7); Python does a passive queue check only.
- `RabbitMqCommandPublisher.publish` sends **without `mandatory`** (`RabbitMqCommandPublisher.ts:52`): an unbound routing key is confirmed by the broker and then **silently dropped**.
- Python has only `IPv4Address`; `Domain`/`Port` rules exist only in Node (`domain/value-objects/Domain.ts`, `Port.ts`). `rules.value` is `text` (ports stored as strings).
- Python message model `CreateRulesCommand` accepts `type: Literal["ip"]` only (`adapters/inbound/rabbitmq/messages.py`); `ApplyCreateRulesCommandUseCase` wraps `AddIpRulesUseCase`; `CommandType` has only `CREATE_RULES`.
- Node already has `NonEmptyList<T>` (`CommandPublisherPort.ts`), enums `RuleMode`/`RuleType`.
- Version `4.0.0`; branch `feature/reliable-processing` (P8 not merged to `main`); working tree has uncommitted `.gitignore` + AI-log edits.

---

## Rulings (decided 2026-11-22 — the loop executes these, it does not revisit them)

1. **Tutor mode is suspended for the Project 9 loop** (implementer and reviewer), confirmed by you
   2026-11-22, as in P6–P8. It stays on in normal chats.

2. **Missing / foreign IDs (delete, status) — partial apply, none-match = rejected** (your choice, A).
   Rules the user owns are changed; missing or foreign IDs are listed in the structured result log
   (counts + IDs, ints only). If **zero** match → `ApplicationError("RULES_NOT_FOUND")` → transaction
   rolled back (nothing recorded in the ledger) → `nack(requeue=False)`, logged with `operation_id`,
   consumer keeps running. Matches today's Node 200/207/404 semantics (Task 3 behavioural equivalence);
   allowed for async batches by Google AIP-235; foreign IDs are indistinguishable from missing ones.

3. **`option` package — Python only, pinned `option==2.1.0`** (your choice). Its last release is
   Apr 2022 with classifiers up to 3.10; we run 3.14.2. Spec 20 must **prove** install, import, and
   type behaviour on 3.14 plus `pip-audit`; if it fails → Blocked and you decide (never a silent swap
   to another library). Maintenance risk recorded as 🟢 Low. Node keeps `NonEmptyList` + enums +
   error classes — no npm Result library.

4. **Rule amendment: `option` may be imported in `python-rule-service/src/domain/`** (your choice).
   It is the only third-party import allowed there (pure types, no I/O). Written into the import-fence
   table of `ralph/PROMPT.md` and as a dated note in `FIREWALL_RULES.md` "Don'ts".

5. **Where each precise type is used** (brief: "not to wrap every value"):
   - `Result[T, ApplicationError]` — value-object parsing (`IPv4Address`, `Domain`, `Port`), boundary
     conversion raw→trusted command, and every command use case's return.
   - `Option[T]` — only where absence is legitimate: `find_duplicate` returns `Option[FirewallRule]`
     (spec 21, user decision 2026-11-22 — the brief requires Option for expected absence). Nowhere else.
   - `NonEmptyList[T]` — small domain type in `domain/non_empty_list.py` (frozen, constructor returns
     `Result`), used for create `values` and delete/status `ids`.
   - Enums: `RuleType`, `RuleMode`, `CommandType` (+ `DELETE_RULES`, `SET_RULE_STATUS`).
   Exceptions remain for bugs and infrastructure faults (P8 classification table unchanged).

6. **Message contract** (Node `CommandPublisherPort.ts` ⇄ Python `messages.py`, change together):
   - `create_rules`: `payload: {type: "ip"|"domain", values: NonEmpty<str>, mode, user_id}` or
     `{type: "port", values: NonEmpty<int>, mode, user_id}` — Pydantic discriminated union on `type`.
   - `delete_rules`: `payload: {ids: NonEmpty<int>, user_id}`
   - `set_rule_status`: `payload: {ids: NonEmpty<int>, active: bool, user_id}`
   - Top level `{operation_id: UUID, command_type, payload}` on every command; strict, `extra="forbid"`,
     discriminated on `command_type`. IDs: `int`, `1 ≤ id ≤ 2_147_483_647` (Postgres `serial`) on
     **both** sides — Node's Zod tightens from `.int()` to the same range so Node never 202s a command
     Python will reject as malformed.

7. **Routing.** One direct exchange, one queue per environment (unchanged). Keys
   `<prefix>.rule.create | .rule.delete | .rule.status`, derived from the existing prefix in
   `env.ts` / `settings.py` (no new env vars). Node's adapter picks the key from `command_type`.
   Python dispatches on the **validated `command_type`**; a routing key that disagrees with it is
   `INVALID_MESSAGE` (rejected, not applied). Dispatch is a small table in the adapter mapping
   command type → application use case; **no rule behaviour in the RabbitMQ adapter**.

8. **Unroutable publish = 503, never a lost 202.** Node publishes with `mandatory: true` and treats a
   `basic.return` for that publish as `ServiceUnavailableError`. Brief step 5 — "202 only when
   publication is confirmed" — is read as "confirmed **and routed to the queue**". This protects you if
   a binding is missing or expires (CloudAMQP idle expiry).

9. **One use case per command family, one transaction per command.**
   `ApplyCreateRulesCommandUseCase` (extended to ip/domain/port), new
   `ApplyDeleteRulesCommandUseCase`, `ApplySetRuleStatusCommandUseCase`. Each calls
   `processed_operations.record_if_new(operation_id, command_type)` **first** (insert-first, P8 ruling 6),
   then the repository, inside the handler-owned `with session_factory() as session, session.begin():`.
   Repositories never commit. An `Err` result rolls the transaction back explicitly, then nack. Ack only
   after the block returns. Duplicate `operation_id` → ack, no effect, for all three families.
   All rule SQL scoped by `user_id`. Rule insert keeps `ON CONFLICT (user_id,type,value) DO NOTHING`.

10. **Behavioural equivalence is proven, not asserted.** Python `Domain` and `Port` are ported from
    Node (trim, reject `://` `/` `:`, same regex, lowercase; integer 1–65535, `bool` rejected). A
    cross-language table of hostile inputs is run through both and diffed (P8 did this for IPv4: 0 diffs
    on 18 inputs). Known gap carried: Node does not cap total domain length — kept equal, not "fixed".

11. **Brief's AI-assisted migration workflow (Task 3) is a deliverable.** Before code, spec 19 writes
    `docs/project9-migration-analysis.md`: per write path, the current responsibility split, the
    proposed boundary (what stays in Node, what moves to Python), and the equivalence checklist. The
    reviewer checks the implementation against it.

12. **Node loses every firewall-config write.** `RuleRepositoryPort` keeps reads only; `saveMany`,
    `deleteMany`, `updateStatus`, `updateManyStatuses`, `findDuplicate` (write-side) removed from the
    port and both adapters; `AddDomainRulesUseCase`, `AddPortRulesUseCase`, `RemoveRulesUseCase`,
    `UpdateRuleStatusUseCase` replaced by `Publish…` use cases on `CommandPublisherPort`. `seed.ts`
    (writes `users`, not rules) stays. A guard test fails if a write against `rules` reappears in
    `node-service/src`. Controllers share one `sendAcceptedResponse(res, operationId)` helper in
    `adapters/in/http/utils/`. No amqplib outside `adapters/out/messaging/` (brief).

13. **HTTP contract change → version `5.0.0`.** Four endpoints move from 200/201/207/404 with bodies to
    `202 {status:"accepted", operation_id}`. Breaking for clients; stated in `CHANGELOG.md`. No
    operation-status API (brief: out of scope).

14. **Scope fence.** No DLQ, no retry/backoff, no second queue, no second idempotency key, no status
    API, no async SQLAlchemy, no auth rewrite. Carried P8 items stay carried (memory: fixed after P9) —
    except where this phase's change touches them, which the spec says explicitly.

15. **Model split and review gate unchanged from P8 ruling 15.** Opus 5.5 writes plan/specs/PROMPT/
    REVIEW and reviews each spec in VS Code; Sonnet implements each spec in a fresh terminal
    `/ralph-loop:ralph-loop` session. `fix_plan.md` keeps the Implemented/Reviewed box pair;
    the implementer never ticks Reviewed; findings are sent back, not silently fixed.

16. **Branch `feature/complete-commands`**, cut from the tip of `feature/reliable-processing` (P8 is
    not on `main`). Never commit to `main`, never push from the loop.

17. **Ralph layout continues; numbering continues at 19.** P8's `PROMPT.md` / `fix_plan.md` archived
    to `ralph/archive/project8-*.md`; `PROMPT.md` and `REVIEW.md` rewritten for P9.

18. **Node keeps its database reads** (confirmed by the user 2026-11-22). The brief: *"Node.js … may
    continue to read firewall state from PostgreSQL."* After P9 Node still runs `GET /rules`
    (`PostgresRuleRepository` reads), `Database.init` at startup, and `seed.ts` (writes `users`, not
    rules). P8 ruling 2's longer-term goal — Python the only service that touches the database — needs
    a read path through Python that the brief does not define; it is **post-P9 work**, not this phase.

19. **mypy, dev-only, as a gate** (user decision 2026-11-22). Precise types only prevent illegal
    states if something checks them before run time. `mypy` pinned in `requirements-dev.txt` (never the
    production image), `[tool.mypy] strict = true` with the `pydantic.mypy` plugin in `pyproject.toml`,
    run on `src/`; set up in spec 19 and part of gate G3 from then on. If `option` ships no type
    information (`py.typed`), spec 20 stops under "Questions" rather than silencing it with
    `ignore_missing_imports` (that would turn every `Result` into `Any`).

20. **Contract and types before wiring (2026-11-22).** Specs 19 (Task 0) and 20 (Task 1) define the
    contract and the trusted types as pure, tested code; the handler is unchanged until spec 21
    (Task 2) wires dispatch, the per-family use cases and the transactions. Reason: if dispatch were
    wired earlier, a valid `delete_rules` message would reach a branch with no use case behind it.

21. **Specs follow the brief's task order** (user decision 2026-11-22): 19 = Task 0, 20 = Task 1,
    21 = Task 2, 22 = Task 3, 23 = Task 4 (live), 24 = Task 5 (tests), 25 = Task 6. The one placement
    that is not a task of its own: Task 3's *analysis* step runs in spec 19, because the brief orders it
    before translating behaviour into the Python layers (Tasks 1-2) and it is the definition Task 0
    asks for.

---

## Project rules every spec carries (from FIREWALL_RULES.md, CLAUDE.local.md, preflight.mdc, memory)

- **Gates G1–G10 on every pass, re-runs included** (PROMPT.md table): rule files read with the Read
  tool + Preflight block; every criterion run this pass with output; `tsc`, `lint`, `npm test`,
  `pytest tests/unit -q -rw`, `pytest -q -rw`, no new warnings; nothing mocked past a real failure; no
  weakened test; Conventional Commits on the branch; clean `git status`.
- **Security Audit as its own section, every pass, never deferred:** `npm audit`, `npm audit --omit=dev`,
  `pip-audit -r requirements.txt`, and all 12 categories with a grep/diff per row and a severity.
  **New this phase (P8 lesson):** the whole-tree + history secret count runs in **spec 19**, not last.
- **Hexagonal fences:** domain imports nothing (except `option`, ruling 4); application imports domain +
  ports; `amqplib` only in Node `adapters/out/messaging/`; `aio_pika` only in Python
  `adapters/inbound/rabbitmq/` + `scripts/`; `sqlalchemy`/`psycopg` never in domain/application.
- **Type precision:** Enum/Literal, NonEmptyList, Option/Result as ruling 5; explicit TS return types;
  Python type hints; no `any`, bare `except:`, swallowed `Exception`, `print()`.
- **Errors:** TS error classes + central handler; Python flat `ApplicationError(code, message)`;
  no internal detail outward; logs carry `operation_id`, error code/type, never raw values or exception text.
- **Docs part of done:** `docs/AI convestion.txt` entry with the filled checklist; stale-doc grep for
  every changed count/name; What/Why/Best-practice in chat; CHANGELOG only in spec 25.
- **Ambiguity → "Questions" in fix_plan, never decided silently** (PDF clarification rule).
- **Frozen code stays frozen (added 2026-11-22 after the spec 19 review).** Spec 19 told the loop to
  widen the Pydantic model the running handler parses *and* to keep the handler import-only; the result
  was a handler that wrote a domain-typed value as an IP rule, and a red test silenced by changing its
  input. From now on:
  - **Spec writer (Opus):** a spec that changes a type lists every consumer of it (grep the imports)
    and says, per consumer, "changes on purpose (ruling N)" or "frozen". "No behaviour change" is
    never proven by one example — it names the outcome table or a differential run over every
    contract input. Re-read the spec's instructions against each other before approval.
  - **Implementer (PROMPT.md):** a changed test input counts as weakening; a red existing test is first
    explained by running the entry point on its input.
  - **Reviewer (REVIEW.md §3):** differential run of pre-spec vs HEAD code on every contract input for
    each frozen component; "spec defects" row.
  - **Machine check:** `python-rule-service/tests/unit/test_handler_outcome_table.py` (spec 19 §6) —
    every `contracts/commands/` file → the handler's outcome, completeness enforced; diff empty except
    in spec 21's named replacement.
- **Verification by execution**; counts measured (`--collect-only`), never copied; **mutation run for
  every new guard**; every requirement in spec prose has a numbered box (P8 "change next time").
- **Never print a secret**; redacted URLs only; never destructive git/docker/broker actions.

---

## Human prerequisites

| # | Step | When |
|---|---|---|
| H1 | Commit or stash the current `.gitignore` / AI-log edits on `feature/reliable-processing`, then cut `feature/complete-commands` | before spec 19 |
| H2 | Approve each micro plan (spec 19 … 25) as it is written | before each spec |
| H3 | Docker Desktop running | each session |
| H4 | **Create the bindings** `noammazouz.rule.delete` and `noammazouz.rule.status` (and the `-prod` prefix pair) on the existing exchange → queue in the CloudAMQP UI — **I walk you through it click by click** | before spec 23 (Node 503s on those routes until then, by ruling 8) |
| H5 | Queue empty and bindings present (28-day expiry) checked in the UI | start of spec 23 |
| H6 | Spec 23's end-to-end trace with CloudAMQP + pgAdmin open (brief Task 4), and optional Task 7 | spec 23 |

---

## The specs (micro plans — each written and approved separately)

| # | Spec | Brief task | Live broker? | Max iter |
|---|---|---|---|---|
| 19 | `19-task0-define-commands.md` | **Task 0** (+ Task 3's analysis step, + mypy) | No | 30 |
| 20 | `20-task1-domain-application-types.md` | **Task 1** | No | 30 |
| 21 | `21-task2-command-handlers-transactions.md` | **Task 2** | No | 30 |
| 22 | `22-task3-node-write-migration.md` | **Task 3** | No | 30 |
| 23 | `23-task4-7-live-verification.md` | **Task 4** (+ optional Task 7) | **Yes** | 25 |
| 24 | `24-task5-tests.md` | **Task 5** | No | 20 |
| 25 | `25-task6-closeout.md` | **Task 6** + gates | No | 25 |

Order = the brief's task order (ruling 21).

**19 — Task 0: define the commands.** Migration analysis doc (ruling 11 — the definition of the write
operations Node already exposes); mypy set up as a gate (ruling 19); `CommandType` extended; strict
Pydantic models for the three families (discriminated); `routing_key_for` over three keys and a
routing-key check; shared `contracts/commands/` examples; whole-tree secret count; baseline counts.
Handler **behaviour** unchanged (ruling 20) — after the review: an interim guard keeps non-IP creates
rejected, and the outcome table proves it (amended 2026-11-22, pending your approval under H2).

**20 — Task 1: trusted types.** `option==2.1.0` pinned + 3.14 and `py.typed` proof; rule amendment;
`NonEmptyList`; `ErrorCode`; `Domain`, `Port`, `RuleId` value objects and `IPv4Address.parse`, all
returning `Result`; trusted frozen commands where a type/value mismatch cannot type-check; pure
conversion message → command; cross-language value-object equivalence. Handler unchanged.

**21 — Task 2: dispatch, handlers and transactions.** Handler switches to the new contract; dispatch
table → one use case per family; create extended to domain/port; delete and status use cases +
repository methods (user-scoped, no commit); insert-first ledger for every family; `Err` → rollback →
nack; `RULES_NOT_FOUND`; partial apply logged; semantic failures structured and logged with
`operation_id`, consumer survives; duplicate `operation_id` no-op for all three; integration tests
against the real DB.

**22 — Task 3: Node migration.** Command union on `CommandPublisherPort`; key per family; `mandatory`
+ return → 503; `Publish…` use cases; controllers → 202 via one helper; Zod ID range; write methods and
old use cases removed; guard test that Node no longer writes `rules`; docs/API examples updated.

**23 — Task 4: live verification.** After H4/H5: real API → each family once (IP, domain or port,
deactivate, delete), verified in PostgreSQL; repeated `operation_id` no-op; a semantic failure that
leaves the consumer running; an unbound key → 503; one command traced in CloudAMQP + pgAdmin with you;
optional Task 7.

**24 — Task 5: the test suite.** The brief's six bullets as a deliberate suite in both services, each
proven able to fail by mutation (each earlier spec already adds its own tests; this one makes the
brief's list complete and auditable).

**25 — Close-out.** Task 6 diagram (Mermaid) + responsibility-owner table, "why one writer" and "why
202 ≠ committed" quoting current file:line; full security audit; docs; `CHANGELOG` 5.0.0; closing section
of the plan; archive.

---

## Security surface this phase opens

| Risk | Control |
|---|---|
| Unrouted publish → 202 for a lost command | ruling 8 (`mandatory` + return → 503), tested in 22, live in 23 |
| Cross-user delete/status | every UPDATE/DELETE `WHERE user_id = :user_id`; foreign = missing (ruling 2); integration test |
| Routing key spoofing / mismatched family | ruling 7 consistency check → `INVALID_MESSAGE` |
| Domain regex ReDoS (new in Python) | ported regex reviewed; hostile-length inputs timed in 20 |
| `bool` as `int` (`True` as a port/ID) | strict Pydantic + value-object check, tested |
| Unmaintained dependency (`option`) | pinned, pip-audit, 🟢 Low recorded |
| Huge `ids`/`values` arrays | carried (memory: fixed after P9); noted per spec |
| Log injection via IDs/values | logs carry ints and codes only, never raw strings |

---

## Verification, end to end

```bash
cd node-service && npx tsc --noEmit && npm run lint && npm test && npm audit && npm audit --omit=dev
cd python-rule-service   # set -a; source ../.env.dev; source .env.dev; set +a
python -m mypy src       # ruling 19 - 0 errors
python -m pytest tests/unit -q -rw && python -m pytest -q -rw && pip-audit -r requirements.txt
python -m alembic current
"C:/Program Files/Git/bin/bash.exe" ./scripts/test-all.sh
```
Live (spec 23): `curl` each of the five write endpoints → 202 + `operation_id` → `psql`/pgAdmin shows
the effect → re-publish one `operation_id` (`scripts/publish_raw.py`) → no second effect.

---

## After approval — next steps (in this order)

1. Save this file as `docs/plans/project9-ralph-plan.md` and add an AI-log entry.
2. Write micro plan **spec 19** (+ the P9 `PROMPT.md` / `REVIEW.md` / `fix_plan.md`) and show it to you
   for approval. Then 20, 21, … one at a time.
