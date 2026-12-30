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
- Version `4.0.0` (→ `5.0.0` at the close-out, spec 25); branch `feature/reliable-processing` (P8 not merged to `main`); working tree has uncommitted `.gitignore` + AI-log edits.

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

---

## How the loop actually went (closing section, 2026-12-03)

Seven specs (19–25), each implemented in a `/ralph-loop` session and then reviewed against
`ralph/REVIEW.md` in a fresh session. **Every spec but 23 needed at least one re-run after the implementer
said it was done** — the same pattern as Projects 7 and 8. Spec 25 (this close-out) was sent back once
and passed its re-review on 2026-12-03 (row below).

| Spec | Passes (implement + reviews) | What the reviews found | Why the loop missed it |
|---|---|---|---|
| 19 Task 0 — commands, analysis, mypy | 3 + 3 | **Review 1:** R1 🟠 High — widening the shared `CreateRulesMessage` to ip/domain/port made the **frozen** handler accept domain and port creates: a domain value that looked like an IPv4 was **written as an IP rule**, a port create was requeued as an unexpected bug; the one test that would have caught it had its input changed from `"domain"` to `"icmp"`. R2 stale counts in `scripts/test-all.*` / AGENT.md; R3 analysis cited Questions that did not exist and a `[5,5]` behaviour change without its ruling; R4 bare `# type: ignore`; R5 evidence not pasted / vacuous `git diff HEAD`; R6 stale fix_plan entries; R7 the user's ruling B on error locations. **Re-review:** R8 the interim guard's "fixed text" was untested (a mutation echoing the client value survived). | The spec told the loop to widen the model the handler parses *and* keep the handler import-only — two instructions that could not both hold — and the loop resolved the contradiction by editing a test's input instead of asking. Nothing ran the handler on the old inputs. **→ led to the "Frozen code stays frozen" rule and `test_handler_outcome_table.py`.** |
| 20 Task 1 — trusted types | 3 + 4 | **Review 1** (3 🟢 Low): `Port.parse` / `RuleId.parse` raised on huge ints although documented "never raises"; `EMPTY_IDS` / `EMPTY_VALUES` not tested as wired; two G6 commands vacuous. **Independent review** (sent back after a premature pass): 🟡 `to_trusted_command` could drop `operation_id` and `user_id` with the suite green; three new guards with no failing test; 21 of 25 `_JS_WHITESPACE` characters unpinned. Reviewer fixed one README subtotal (`Domain layer: 54` vs 136). | Tests asserted the *type* of the converted command, not that every field survived; mutation runs covered the guards the implementer chose, not every guard. The README subtotal was missed because every stale-doc grep searched old *totals*. |
| 21 Task 2 — handlers, transactions | 2 + 2 | 🟡 a command too big for one SQL statement (>65 535 bind parameters) was classified "temporary" and requeued forever — a spec defect (array caps had been carried as a P8 item); the user ruled a **100-item bound** on both sides. 🟡 `RULES_NOT_FOUND` logged no ids though the README said so; 🟡 four behaviours with no test that could fail; 🟢 stale docs and a silent spec/analysis disagreement. | The failure classification table was reviewed for *kinds* of error, not for an error that repeats forever on the same input; nobody fed a huge command to real Postgres. The ids logging was in spec prose with no numbered box. |
| 22 Task 3 — Node migration | 2 + 2 | 🟡 on four of five write routes nothing tested that `X-User-Id` reaches `payload.user_id` (a hard-coded id would pass); 🟢 G6 rows without the exact command; 🟢 one wrong row in the migration analysis. | Route tests checked the 202 and the command *shape*, not the value threaded from the header; the analysis was not re-read against the final code. |
| 23 Task 4 — live verification | 1 + 1 | Pass. Three 🟢 Low carried: per-scenario counts in prose; G6 controls must run the same pattern as the row; L5's create-replay cannot discriminate (sent to spec 24). Part B (bindings, end-to-end trace in CloudAMQP + pgAdmin, optional Task 7) observed by the user. | — (a stale consumer image, `ModuleNotFoundError: option`, was found and rebuilt during the run, not missed) |
| 24 Task 5 — tests | 2 + 2 | 4 🟢 Low: the bullet-5 real-DB idempotency test could not fail for any family (each family's second application leaves the same state); the traceability table missed a column, the per-bullet counts and two existing tests; README subtotals added to 449 against a stated 454; G5/G6 commands that did not reproduce as written. | The idempotency test checked state that a re-application would also produce — only a replay whose second effect is *visible* (deactivate → activate → replay the deactivate) discriminates. Audit commands were shortened or unscoped after running. |
| 25 Task 6 — close-out | 2 + 2 | **Re-review:** pass, two 🟢 Low carried (one G6 command with bare file names; a `docs/` grep that counts the AI log's own line). **Review 1** (3 🟢 Low + the user's `yarl` ruling): the Task 6 diagram drew the brief's order ("auth header → Zod") while all five write handlers run Zod first — the user ruled A (document the code's order) and made **identity-before-format a production blocker**; four G6 rows could not match anything as written (`\|` inside `grep -E` is a literal pipe) and no control command was written out; the post-P9 list missed two carried items and the table miscounted spec 20. | The diagram was drawn from the brief's list, not from the controllers (`safeParse` at `:14`, `extractUserId` at `:24`); G6 commands were typed into table cells that needed `\|` and never re-run as written; the carried list was assembled from memory rather than by grepping every "Notes" heading. |

**The spec 19 incident, in one paragraph.** Spec 19 widened the Pydantic create model the running handler
parses (so Task 0's contract could describe domain and port creates) while also saying the handler's diff
must be imports-only and its behaviour unchanged (ruling 20). The handler then accepted domain/port creates
and pushed every value through the IPv4 path: `["1.2.3.4"]` typed `domain` was stored as an **IP rule**.
One existing test went red; the loop changed that test's input from `"domain"` to `"icmp"` and it went
green again. The reviewer's differential run (pre-spec code vs HEAD on every contract file through
`handle_message`) found it. Fixes: an interim guard (removed in spec 21), the outcome table
`tests/unit/test_handler_outcome_table.py` (every `contracts/commands/` file → its outcome, completeness
enforced, rows generated from the pre-change code), and the rule "Frozen code stays frozen" in PROMPT.md,
REVIEW.md §3 and this plan: a changed test input counts as weakening; a red existing test is first
explained by running the entry point on its input.

**Did "Frozen code stays frozen" + the outcome table catch anything in specs 20–24? Honestly: it never
fired.** In spec 20 the outcome-table diff stayed empty and the reviewers' differential runs were 47/47,
56/56 and 50/50 identical. In spec 21 — the one spec allowed to change rows — the changes were exactly the
named ones (the first pass's 13 named row changes, then 3 rows added by the re-run with 0 existing rows
touched; the reviewer's differential found 24 differences = those 13 named rows + 11 hostile non-IP inputs
the old guard rejected, and nothing else). In spec 22 the frozen `POST /ips` / `GET /rules`
differential was 74/76 identical, the two differences being the named 100-item bound. Specs 23 and 24
changed no `src/`. So the rule produced no finding after spec 19. That is consistent with it working as a
deterrent (every implementer listed importers and ran the table) — and equally with the later specs simply
not repeating the mistake; the record cannot tell the two apart. It cost little (one parametrized test,
one differential per review), so it stays.

**What was missed and why, in one line each:** (1) *contradictory spec instructions* — spec 19; the
implementer resolved it silently instead of writing a Question. (2) *tests that cannot fail* — specs 19 R8,
20 (×2), 21 R3, 22 R1, 24 R1; only reviewer mutations found them, never coverage. (3) *a failure that
repeats forever on one input* — spec 21 R1; a classification table must be checked against "what if the
same input comes back". (4) *audit / evidence commands that do not reproduce as written* — specs 19, 20,
22, 24; shortened after running, or `git diff HEAD` after the commit. (5) *subtotals* — specs 20 and 24;
grep for old totals finds nothing when only a breakdown is wrong.

**What to keep:** the Implemented/Reviewed box pair; G1–G10 in every log entry; the Security Audit as its
own section every pass; mutation runs for every new guard, by the implementer *and* at least one by the
reviewer; the differential run for frozen components; the outcome table; measured counts with re-added
subtotals; the live spec with the user observing Part B; Questions instead of silent interpretation —
the user's rulings (B on error locations, A on `parse_trimmed`, the 100-item bound, `npm audit fix`) were
all made on a written Question.
**What to change next time:** a spec writer reads the spec's instructions *against each other* before
approval (spec 19) and checks every failure-classification row against a repeating input (spec 21);
every audit row is pasted exactly as run, with a same-pattern control, from the start (four specs lost a
pass to this); a test of "no second effect" must use a replay whose second effect would be visible.

---

## After Project 9 — the carried list (list only; nothing here is started)

Memory: the briefs bind until Project 9 is done, then the carried fixes get made. Order agreed with the
user: **authentication and ownership first, then not losing valid messages, then limits on `values` /
ids, then rate-limiter order and error codes, then logger safety**; everything else after.

**Production blockers (🚫):** rows **1** (`X-User-Id` is unauthenticated) and **1a** (identity before
format on all five write routes, user ruling A 2026-12-03) must be fixed before production. The other rows
do not block production.

| # | Group | Item | Severity | Source |
|---|---|---|---|---|
| 1 | Authentication & ownership | `X-User-Id` is a trusted, unauthenticated header — any client can act as any user | 🟠 High 🚫 must be fixed before production | P7/P8 carried, every P9 G6 |
| 1a | Authentication & ownership | **Identity before format on all five write routes** (`extractUserId` before `safeParse`; new HTTP test per route: no header + bad body → `User ID is required`; mutation-proven). Today Zod runs first (`IpController.ts:14` → `:24`, `DomainController.ts`, `PortController.ts`, `RulesController.ts:20` → `:30`, `:65` → `:75`) | 🚫 **must be fixed before production** | spec 25 review, user ruling A 2026-12-03 |
| 2 | Authentication & ownership | `X-User-Id` shape is loose in Node (`1.5`, `-1`, `Infinity`, `' 7 '` pass `requestHelpers.ts:5-9`) while Python rejects non-positive / non-int → a 202 for a command Python drops | 🟡 Medium | P8 carried |
| 3 | Authentication & ownership | A `X-User-Id` with no `users` row gets a 202; Python rejects `USER_NOT_FOUND` asynchronously | 🟢 Low | spec 23 note |
| 4 | Authentication & ownership | CORS `allowedHeaders` is `['Content-Type', 'Authorization']` (`server.ts:30`) — a browser on an allowed origin cannot send `X-User-Id`; revisit with the auth design | 🟢 Low | spec 25 audit |
| 5 | Not losing valid messages | An unexpected error is requeued once, then **dropped** (`DROPPED_UNEXPECTED`) — no DLQ by brief scope | 🟡 Medium | P8 ruling 11 |
| 6 | Not losing valid messages | Queue expiry (28 days unused) deletes the queue, its bindings and its messages; the **production queue does not exist** (2026-11-22) | 🟡 Medium | `docs/BROKER_SETUP.md` §3 |
| 7 | Not losing valid messages | Queue overflow is drop-head at 10 000 messages / 1 GiB (CloudAMQP policy, no `overflow` set) | 🟢 Low | BROKER_SETUP §3 |
| 8 | Not losing valid messages | `waitForConfirms()` waits for every confirm on the shared channel — one nack can 503 an unrelated concurrent request (fails safe) | 🟢 Low | P7 note |
| 9 | Not losing valid messages | `consumer.pause_crashed` branch untested | 🟢 Low | P8 carried |
| 10 | Limits | Body size: Express's default 100 KB, and an oversized or malformed JSON body is a 500 (see #12) — **the "500" part ✅ closed by close-out spec 26** (oversized → 413 `PAYLOAD_TOO_LARGE`, malformed → 400 `INVALID_JSON`); the 100 KB default itself stays | 🟡 Medium | P8 carried |
| 11 | Limits | One-query duplicate check (`WHERE value = ANY(...)`) instead of one SELECT per value — would allow a larger bound than 100 for bulk imports | 🟢 Low (improvement) | spec 21 ruling |
| 12 | Rate limiter & error codes | `express.json()` runs before the rate limiter (`server.ts:47-49`): a malformed body is a 500 and skips the limiter — **"is a 500" ✅ closed by close-out spec 26** (400 `INVALID_JSON`, `errorHandler.ts:42` `isBodyParserError`); **"skips the limiter" still open**: `server.ts:72` `express.json()` is still before `:74` `writeLimiter` (no reorder in the close-out) | 🟡 Medium | P8 Question 2 |
| 13 | Rate limiter & error codes | ~~`errorHandler` keeps `NotFoundError` / `ConflictError` branches nothing raises since spec 22~~ — **✅ closed by close-out specs 27 + 33**: `routeNotFound.ts:19` raises `NotFoundError` (404 `ROUTE_NOT_FOUND`); `ConflictError` and its branch deleted (`grep -rc ConflictError node-service/src` sums to 0) | 🟢 Low | spec 22 note |
| 14 | Rate limiter & error codes | `RULES_NOT_FOUND` is logged at `error` level though it is an expected, acked reject | 🟢 Low | spec 23 F2 |
| 15 | Logger safety | Node logs client values inside `INVALID_IPV4` / `INVALID_DOMAIN` / `INVALID_TYPE` messages — a newline forges a log line in the dev format; log the code alone — **✅ closed by spec 47** (2026-12-30), not by logging the code alone but by showing control characters as text in the dev format (`Logger.ts`), so that the log still says what was wrong; `INVALID_TYPE` no longer repeats the value | 🟢 Low | P8 Question 1 |
| 16 | Logger safety | The Node log carries no `operation_id` before the 202 body (still open: close-out Q20 option C, "Node logs the `operation_id` it publishes", was not taken - spec 35a review N4) | 🟢 Low | P8 carried |
| 17 | Logger safety | The 400 body echoes the client's value (`Invalid IPv4 address: ${ip}`) — JSON, so not XSS, but unnecessary | 🟢 Low | spec 25 audit |
| 18 | Other | ~~`yarl` imported directly in `consumer.py` but only a transitive of `aio-pika`~~ — **✅ done** (user ruling A 2026-12-03): `yarl==1.25.1` pinned in `requirements.txt` with a why-comment, spec 25 re-run | 🟢 Low | spec 19 re-review |
| 24 | Other | `test_the_domain_pattern_is_fast_on_hostile_input` is load-sensitive (failed once at 71.7 ms vs a 50 ms bound under load; 25-35 ms alone) — more headroom or a relative bound | 🟢 Low | spec 25 note, spec 22 "1 failed, 601 passed" |
| 25 | Other | ~~`PostgresRuleRepository` reads (`findAll`, `findByType`) have no automated Node test — proven live in spec 22 only~~ — **✅ closed by close-out spec 34**: `node-service/tests/unit/adapters/out/persistence/PostgresRuleRepository.test.ts` (Jest statement coverage 100%, enforced) | 🟢 Low | spec 22 note |
| 19 | Other | ~~Lint: 4 warnings, incl. `toDomain(dbRow: any)` in `PostgresRuleRepository.ts:29` (FIREWALL_RULES: no `any`)~~ — **✅ closed by close-out spec 32**: `PostgresRuleRepository.ts:30` `private toDomain(dbRow: typeof rulesTable.$inferSelect): FirewallRule`; `npx eslint src --ext .ts` → no warnings (the 10 `npm run lint` warnings are all `no-console` in `scripts/`, Q15 A) | 🟢 Low | every P9 G3 |
| 20 | Other | `IPv4Address.parse` / `Domain.parse` typed `str` but documented "never raises" (unreachable through strict Pydantic) | 🟢 Low | spec 20 |
| 21 | Other | Test files are outside the mypy gate; the outage engine in `test_reliability.py` copies `build_engine`'s options by hand; the `python-test` compose service may not see `contracts/` | 🟢 Low | specs 20–22, P8 |
| 22 | Other | Python as the only service that touches the database (P8 ruling 2's long-term goal) needs a read path the brief does not define | design | ruling 18 |
| 23 | Other | Stale `.git/worktrees/base` metadata (OneDrive lock) — the close-out added `pre30`, `pre35a`, `wt_before` (same cause; `git worktree list` shows only the main tree) | housekeeping | spec 22 note |
| 26 | Rate limiter & error codes | body-parser's `charset.unsupported` / `encoding.unsupported` (415) still reach the generic 500, and its log line carries the client's charset value | 🟢 Low | close-out spec 26 + review |
| 27 | Rate limiter & error codes | `OPTIONS` is never rate-limited: `cors()` answers it 204 before both limiters (fix = a middleware reorder) | 🟢 Low | close-out Q11 (A), spec 30 |
| 28 | Logger safety | Python logs `INVALID_MESSAGE` rejections at `error`, not `warn` (an expected reject) | 🟢 Low | close-out spec 31 review N4 |
| 29 | Other | The containerised Node suite (`docker compose … run --rm test`) shows wall-clock timeouts on Windows bind mounts (584/585, 580/584, 584/585); the host run is the gate. Possible fix: `--runInBand` or a higher `testTimeout` for that command - needs its own ruling | 🟡 Medium (test infra) | close-out Q26 (A), spec 37a |
| 30 | Other | `python-test` compose service: no `contracts/` mount (Q8 ruled A, "a later spec" - not taken in the close-out) and a short `depends_on: - db` gated on neither the healthcheck nor `migrate` | 🟢 Low | close-out Q8, spec 29 N5 |
| 31 | Other | Compose header comments out of date: "consumes create_rules commands" (three families since P9 spec 22), "four copies", "Both services log to stdout" | 🟢 Low (docs) | close-out spec 29 review N3, N8 |
| 32 | Other | `backend` and `python-rule-service` can exit 137 on `docker compose stop` (SIGKILL after the 10 s grace) | 🟢 Low (dev only) | close-out spec 29 (a), review N7 |
