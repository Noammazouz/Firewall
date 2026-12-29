# Architecture — the final command flow (Project 9, Task 6)

Brief, Task 6: *"Draw the final command flow and identify the owner of each responsibility:
HTTP/authentication, request-format validation, queue transport, command processing, configuration
mutation and database reads. Be able to explain why there is one configuration writer and why a 202
response does not mean that the database mutation has already completed."*

Every `file:line` below was re-checked with `sed -n` against the code on branch
`feature/closeout-stages-1-12` on 2026-12-16 (close-out spec 37; first checked 2026-12-03, spec 25). Line numbers drift; the quoted text is the
anchor — if a line number no longer matches, search for the quote. The `schemas.ts` lines were re-checked on 2026-12-24 (spec 39).

---

## 1. The diagram

```mermaid
flowchart LR
    Client(["HTTP client"])

    subgraph Node["node-service - gateway and reader"]
        direction TB
        MW["server.ts: CORS (foreign Origin 403), express.json (400 INVALID_JSON / 413), requestLogger, writeLimiter 100 + readLimiter 1000 per 15 min (429)"]
        NF["routeNotFound.ts: catch-all after the routes, 404 ROUTE_NOT_FOUND"]
        Zod["validation/schemas.ts: Zod format check, 400 on failure - runs FIRST"]
        Auth["requestHelpers.ts extractUserId: X-User-Id header, 400 if missing - runs SECOND"]
        UC["Publish...UseCase + commandHelpers.ts: operation_id = randomUUID"]
        Pub["RabbitMqCommandPublisher: publish mandatory + waitForConfirms"]
        Resp["responseHelpers.ts: 202 status accepted + operation_id"]
        Read["GetRulesUseCase -> PostgresRuleRepository: SELECT only"]
        MW --> Zod --> Auth --> UC --> Pub --> Resp
        MW -.->|"no route matched"| NF
    end

    subgraph Broker["CloudAMQP"]
        direction TB
        Ex{{"direct exchange firewall.commands"}}
        Q[("queue noammazouz.rules")]
        Ex -- "noammazouz.rule.create" --> Q
        Ex -- "noammazouz.rule.delete" --> Q
        Ex -- "noammazouz.rule.status" --> Q
    end

    subgraph Py["python-rule-service - the only writer"]
        direction TB
        Con["consumer.py: prefetch 10, manual ack, pause on DB outage"]
        H["handler.py handle_message"]
        Parse["messages.py: strict Pydantic, discriminated on command_type"]
        RK["routing.py check_routing_key: key must match command_type"]
        Conv["conversion.py to_trusted_command: value objects, NonEmptyList, Result"]
        Tx["handler.py persist_command: session.begin - ONE transaction"]
        D["dispatch.py: match on the trusted command"]
        C1["ApplyCreateRulesCommandUseCase"]
        C2["ApplyDeleteRulesCommandUseCase"]
        C3["ApplySetRuleStatusCommandUseCase"]
        Led["PostgresProcessedOperationRepository.record_if_new - FIRST"]
        Rep["PostgresRuleRepository: user-scoped INSERT / DELETE / UPDATE"]
        Con --> H --> Parse --> RK --> Conv --> Tx --> D
        D --> C1 & C2 & C3
        C1 & C2 & C3 --> Led
        C1 & C2 & C3 --> Rep
    end

    DB[("PostgreSQL: rules, processed_operations, users")]
    Mig[["compose one-shot: migrate - alembic upgrade head, before backend and python-rule-service start (spec 29)"]]
    Mig -- "schema" --> DB

    Client -- "POST /ips, /domains, /ports; DELETE /rules; PATCH /rules/status" --> MW
    Resp -- "202 or 400 / 503" --> Client
    Pub -- "AMQP publish, routing key from command_type" --> Ex
    Q -- "deliver" --> Con
    Led --> DB
    Rep --> DB
    H -- "ack only after commit" --> Q
    Client -- "GET /rules" --> Read
    Read -.->|"read path"| DB
```

**Against the brief's "System state after this phase" picture** (*"Node.js remains the gateway and
reader, while Python is the sole writer of firewall configuration"*): same shape — Client → Node →
one direct exchange → one queue → Python → PostgreSQL, with Node keeping a read arrow to PostgreSQL.
This diagram **adds detail** the brief's picture does not show: the three routing keys and their
bindings to the one queue (Task 0), the steps inside each service (Zod, auth header, `operation_id`,
confirmed + routed publish; strict parse, routing-key check, trusted conversion, dispatch, ledger),
the ack arrow back to the queue (sent only after the commit), and the transaction box around the
three use cases (Task 2). The dashed arrow to PostgreSQL is the only database access Node still has.

**Added by the Stage 1-12 close-out (specs 26-35a, 2026-12-08..16):** the `server.ts` box now names the
body-parser answers (400 `INVALID_JSON`, 413 `PAYLOAD_TOO_LARGE`), the foreign-`Origin` 403 and the two
independent rate limiters (writes 100, reads 1000 per 15 min per IP - `GET /rules` passes the read limiter
too); the dashed arrow to `routeNotFound.ts` is the catch-all 404 for any path no route matches; the
`migrate` box is the one-shot compose service that brings the schema to alembic head before `backend` and
`python-rule-service` start (dev also runs a one-shot `seed` for user 1 after it, not drawn). The `frontend` service, also not drawn, starts once `backend` is healthy.

**The order of Node's two checks (what the code does, and the brief's numbering).** The brief's
Task 3 lists *"1. Authenticate/authorize … 2. Validate the complete HTTP request format"*. The code
treats that list as the **steps every request passes, not a sequence**: all five write handlers
run the Zod format check **first** and read `X-User-Id` **second** (user ruling A, 2026-12-03):

| Route | Zod `safeParse` | `extractUserId` |
|---|---|---|
| `POST /ips` | `IpController.ts:15` | `IpController.ts:25` |
| `POST /domains` | `DomainController.ts:14` | `DomainController.ts:24` |
| `POST /ports` | `PortController.ts:14` | `PortController.ts:24` |
| `DELETE /rules` | `RulesController.ts:20` | `RulesController.ts:30` |
| `PATCH /rules/status` | `RulesController.ts:65` | `RulesController.ts:75` |

Observable effect: with a bad body **and** no header the client gets the format message, not
"User ID is required" (both are HTTP 400, nothing is published either way).

> **Production blocker:** identity must be checked before format on every write route (an
> unauthenticated caller should not receive schema feedback) — see the "After Project 9" list in
> `docs/plans/project9-ralph-plan.md`, row marked 🚫. This must be fixed before production.

---

## 2. Who owns what

| Responsibility (brief) | Owner | Where (file:line) | Deliberately does **not** |
|---|---|---|---|
| **HTTP / authentication** | Node | `node-service/src/adapters/in/http/server.ts:72-75` — `app.use(express.json());` / `app.use(requestLogger);` / `app.use(writeLimiter);` / `app.use(readLimiter);`; `node-service/src/adapters/in/http/utils/requestHelpers.ts:5` — `const userId = Number(req.headers['x-user-id']);`; routes `node-service/src/adapters/in/http/routes/firewallRoutes.ts:15-21` | Authenticate anyone. `X-User-Id` is a trusted header (the "existing API rules" of the brief; carried 🟠 High, post-P9 list); it is read **after** the Zod check (§1 table) — a production blocker, post-P9 list. It does not decide ownership — Python does, in SQL. |
| **Request-format validation** | Node | `node-service/src/adapters/in/http/validation/schemas.ts:22` — `const ruleIdSchema = z.number().int().min(1).max(MAX_RULE_ID);` and the five schemas at `:31-76` (`.min(1)`, `.max(MAX_ITEMS_PER_COMMAND, …)`); used e.g. at `node-service/src/adapters/in/http/controllers/IpController.ts:15` — `const parsed = addIpSchema.safeParse(req.body);`; the IPv4, domain and port values themselves are checked by the value objects in the `Publish…UseCase`s | Check that ids exist or belong to the user, or that a rule is a duplicate — those are semantic, answered later by Python. A format failure is a **400 before anything is published**. |
| **Queue transport** | Node (publish) + CloudAMQP (route, hold) + Python (consume, ack) | `node-service/src/adapters/out/messaging/RabbitMqCommandPublisher.ts:60` — `const routingKey = this.routingKeyFor(command.command_type);`, `:72` — `mandatory: true,`, `:78` — `await channel.waitForConfirms();`; `python-rule-service/src/adapters/inbound/rabbitmq/consumer.py:121` — `await channel.set_qos(prefetch_count=self._prefetch_count)`, `:125` — `self._queue = await channel.get_queue(self._queue_name, ensure=True)` | Build a routing key from client input (it comes from the `command_type` enum, `node-service/src/main/env.ts:383-386`); create the queue or bindings (a human does, `docs/BROKER_SETUP.md`); retry with backoff, dead-letter, or a second queue (brief scope). `amqplib` is imported only in `adapters/out/messaging/`. |
| **Command processing** | Python | `python-rule-service/src/adapters/inbound/rabbitmq/handler.py:209` — `command = to_command(message.body, message.routing_key, expected_routing_key)`; `:104` — `if routing_key is None or not check_routing_key(message, routing_key, expected_routing_key):`; `python-rule-service/src/adapters/inbound/rabbitmq/dispatch.py:44-50` — `match command:` → one use case per family | Put rule behaviour in the RabbitMQ adapter: the adapter validates, converts and dispatches; duplicates, ownership and not-found are decided in the three `Apply…CommandUseCase`s. |
| **Configuration mutation** | Python — the **only** writer of `rules` | `python-rule-service/src/adapters/inbound/rabbitmq/handler.py:165` — `with session_factory() as session, session.begin():`; `python-rule-service/src/adapters/outbound/persistence/postgres_rule_repository.py:52` — `.on_conflict_do_nothing(index_elements=["user_id", "type", "value"])`, `:67` and `:76` — `.where(RuleRow.id.in_([rule_id.value for rule_id in ids]), RuleRow.user_id == user_id)` | Commit inside a repository (the handler's `session.begin()` owns commit and rollback); touch a row another user owns (the `user_id` is in every WHERE). Python also owns the schema (alembic, `python-rule-service/migrations/`). |
| **Database reads** | Node (for `GET /rules`) | `node-service/src/adapters/out/persistence/PostgresRuleRepository.ts:13-27` — `findAll` / `findByType`, each `.where(eq(rulesTable.userId, userId))`; port `node-service/src/application/ports/out/RuleRepositoryPort.ts:12-15` (reads only) | Write `rules`. The port has no write method and `node-service/tests/unit/architecture/noRuleWrites.test.ts` fails if a `rulesTable` insert/update/delete reappears in `src/` or `scripts/`. (`node-service/scripts/seed.ts:32` inserts into `users`, not `rules`.) |

---

## 3. Why there is exactly one configuration writer

In this code the rules about *what may be written* live in one place:

- **Duplicates** — `ApplyCreateRulesCommandUseCase` → `AddRulesUseCase` checks `find_duplicate`, and the
  insert is backed by `ON CONFLICT (user_id, type, value) DO NOTHING`
  (`postgres_rule_repository.py:52`) on the unique index from
  `python-rule-service/migrations/versions/0001_baseline.py:37`.
- **Ownership** — every DELETE / UPDATE has `RuleRow.user_id == user_id` in its WHERE
  (`postgres_rule_repository.py:67`, `:76`); a foreign id behaves exactly like a missing one (plan ruling 2).
- **The ledger** — every use case calls `record_if_new` first
  (`apply_create_rules_command_use_case.py:41`, `apply_delete_rules_command_use_case.py:26`,
  `apply_set_rule_status_command_use_case.py:26`).
- **One transaction boundary** — `handler.py:165`, `with session_factory() as session, session.begin():`.
  The ledger row and the rule change commit together or roll back together; the ack (`handler.py:288`,
  `await message.ack()`) runs only after that block has returned.
- **The schema belongs to the writer** (P8 ruling 2): alembic in `python-rule-service/migrations/`, and
  Python refuses to start on an outdated schema (`python-rule-service/src/main/__main__.py:93`,
  `def check_schema_is_current(...)`).

**What a second writer would break.** A second writer — e.g. the old Node path, which wrote `rules`
directly — would have none of these: no `operation_id`, so no ledger and no idempotent retry; its own
copy of the duplicate and ownership rules, free to drift from Python's; its own transactions, so
there would be no single boundary to reason about. One concrete interleaving, two writers on the same
rule:

1. 10:00:00 — the client sends `PATCH /rules/status {ids:[7], active:false}`. Node publishes it, 202.
   The consumer is down (or busy), so the command waits in the queue.
2. 10:00:05 — the client changes its mind and sends `active:true`. If a second writer applied this
   **directly**, rule 7 is active at 10:00:05.
3. 10:00:30 — the consumer comes back and applies the queued `active:false`.

The rule ends **inactive**, although the client's last request said active: the two writers apply
effects on two different timelines, so "the order the client asked" and "the order the database saw"
diverge, and nothing records which one won. With one writer both requests are commands in the same
queue, applied through the same ledger-first transaction. (Honest limit: the consumer has a prefetch
of 10 and processes in-flight messages concurrently — `consumer.py:26`, `_PREFETCH_COUNT = 10` — so
two commands for the same rule that are *in flight at the same moment* are not strictly ordered
either; one writer removes the cross-service race, not every race. Ordering per rule is not a brief
requirement.)

A second writer racing a create on the same `(user_id, type, value)` would also turn "duplicate
rules must not be stored twice" into a property of the unique index alone: a writer that checks then
inserts without `ON CONFLICT` would get a constraint violation (a 500 for a rule that does exist).

---

## 4. Why 202 does not mean the database has changed

The 202 is sent after this line returns:

```text
node-service/src/adapters/out/messaging/RabbitMqCommandPublisher.ts:78    await channel.waitForConfirms();
node-service/src/adapters/out/messaging/RabbitMqCommandPublisher.ts:99    if (this.returnedMessageIds.delete(operationId)) {
node-service/src/adapters/in/http/utils/responseHelpers.ts:13              res.status(HTTP_ACCEPTED).json({
```

`waitForConfirms()` resolving means **the broker has the message** (persistent, confirmed), and the
`basic.return` check at `:99` means it was **routed to a queue** (plan ruling 8) — nothing more.
Python has not seen it yet.

**One request, every point between that line and the commit** (`DELETE /rules {ids:[42]}`, user 1):

| # | Where | What happens | Can fail here? |
|---|---|---|---|
| 1 | `RabbitMqCommandPublisher.ts:78` | broker confirms; Node answers 202 + `operation_id` | — (the client already has its 202) |
| 2 | CloudAMQP queue `noammazouz.rules` | message waits; with the consumer down it waits indefinitely (spec 23 L7: `messages=3 consumers=0`) | delayed, not lost (durable queue, persistent message) |
| 3 | `consumer.py:194` | delivered (prefetch 10); `handle_message` starts | — |
| 4 | `handler.py:209` → `parse_command` (strict Pydantic), `:104` routing-key check, `:106` `to_trusted_command` | shape, key and values validated again | `INVALID_MESSAGE` → `nack(requeue=False)` (`handler.py:226`) |
| 5 | `handler.py:212` → `persist_command` in a worker thread | `:165` opens the transaction | DB down → temporary → requeue + pause |
| 6 | `apply_delete_rules_command_use_case.py:26` | `record_if_new` inserts the ledger row (first) | already present → `DUPLICATE`, acked, no effect |
| 7 | `:31` `delete_owned(ids, user_id)` | user-scoped DELETE … RETURNING | no id matched → `Err(RULES_NOT_FOUND)` (`:33`), raised at `handler.py:168`, ledger row rolled back, `nack(requeue=False)` |
| 8 | end of the `with` block (`handler.py:165`) | **COMMIT** — ledger row + delete together | connection lost mid-commit → ambiguous (see §6) |
| 9 | `handler.py:288` | `await message.ack()` | crash between commit and ack → redelivery → `DUPLICATE` |

**What can still happen after the 202:**

- **Queue wait while the consumer is down** (spec 23 L7) — the change appears minutes or hours later.
- **Semantic rejection** (spec 23 L6) — e.g. `RULES_NOT_FOUND` for ids that do not exist or belong to
  another user: the 202 was correct (Node cannot know), and the outcome is a `message.rejected` line in
  the Python log with the `operation_id`, `code=RULES_NOT_FOUND` and the ids. Nothing changed.
- **Temporary database failure** — `nack(requeue=True)` (`handler.py:235`) and the consumer pauses
  (`consumer.py:197-198`) until `SELECT 1` succeeds; applied later.
- **Unexpected error** — requeued once (`handler.py:257`), dropped on the second failure
  (`handler.py:264`, `message.dropped_after_redelivery`). A command dropped this way never applies.

**There is no operation-status API** (brief: *"Exposing a separate operation-status API is outside the
scope of these phases"*). A client that needs certainty reads the authoritative state with
`GET /api/firewall/rules` and looks for the effect (the rule present / absent / `active` flipped); the
`operation_id` in the 202 is what an operator uses to find the outcome in the Python log.

---

## 5. Synchronous vs asynchronous failures

| Failure | Detected where | How the client learns of it |
|---|---|---|
| Malformed body, bad type, empty / >100-item array, id outside 1..2147483647, unknown `direction` on an IP rule, any `direction` on a domain or port rule — **checked first** | Node Zod `schemas.ts:22-76` (called at `IpController.ts:15` etc., §1 table) | **HTTP 400** `VALIDATION_ERROR` |
| Missing / non-numeric `X-User-Id` — **checked second**, so only a request that passed the format check reaches it (production blocker, §1) | Node `requestHelpers.ts:6-7` | **HTTP 400** `VALIDATION_ERROR` |
| Invalid IPv4 or domain value, port number that is not an integer in the valid range — **checked third**, after `X-User-Id` | Node value objects `IPv4Address`, `Domain` and `Port` in the `Publish…UseCase` | **HTTP 400** (`INVALID_IPV4` / `INVALID_DOMAIN` / `INVALID_PORT`) |
| Broker unreachable, negative confirm | Node `RabbitMqCommandPublisher.ts:85` | **HTTP 503** `Unable to publish command to the message broker` |
| No binding for the routing key (unroutable) | Node `RabbitMqCommandPublisher.ts:99-106` | **HTTP 503** `Command could not be routed to the message queue` |
| Body is not valid JSON (any method, spec 26) | Node `express.json()` → `errorHandler.ts` (`isBodyParserError`) | **HTTP 400** `INVALID_JSON` (fixed message, the body is never echoed) |
| Body over Express's 100 KB limit (spec 26) | Node `express.json()` → `errorHandler.ts` | **HTTP 413** `PAYLOAD_TOO_LARGE` |
| No route matches the path and method (spec 27) | Node `routeNotFound.ts`, mounted at `server.ts:84` after the routes | **HTTP 404** `ROUTE_NOT_FOUND` (the path is never echoed) |
| `Origin` header not an allowed origin (spec 35a) | Node `server.ts` `cors()` callback → `CorsOriginDeniedError` | **HTTP 403** `CORS_ORIGIN_DENIED` (no `Access-Control-Allow-Origin`) |
| Write rate limit exceeded - POST / PATCH / DELETE (and any other method but OPTIONS): 100 / 15 min / IP (spec 30) | Node `server.ts:74` `writeLimiter` | **HTTP 429** `RATE_LIMIT_EXCEEDED` |
| Read rate limit exceeded - GET / HEAD: 1000 / 15 min / IP, its own counter (spec 30) | Node `server.ts:75` `readLimiter` | **HTTP 429** `RATE_LIMIT_EXCEEDED` |
| Ids not found / not owned by the user | Python `apply_delete…:33`, `apply_set_rule_status…:32` | **log only** — `message.rejected code=RULES_NOT_FOUND` (after a 202) |
| Some ids not found (partial) | Python, same use cases | **log only** — `message.persisted` with `not_found_count` / `not_found_ids` |
| Rule already exists | Python `AddRulesUseCase` + `ON CONFLICT` | **log only** — `rules_saved` lower than `values_received` |
| Unknown `user_id` (foreign key) | Python `postgres_rule_repository.py:83-84` → `ApplicationError(USER_NOT_FOUND)` | **log only** — `message.rejected code=USER_NOT_FOUND` |
| `user_id` above `int4` | Python, `DataError` (not temporary, `outcomes.py:45-47`) | **log only** — `message.persistence_failed outcome=rejected` |
| Message fails Python's contract / routing key mismatch | Python `handler.py:86-91`, `:104-105` | **log only** — `INVALID_MESSAGE` (Node never sends one; another producer could) |
| Database temporarily down | Python `outcomes.py:45-47` | **neither** — requeued, applied after recovery |
| Duplicate `operation_id` (redelivery) | Python `record_if_new` | **neither** — `DUPLICATE`, acked |

---

## 6. The idempotency boundary — all three command families

```text
python-rule-service/src/application/use_cases/apply_create_rules_command_use_case.py:41        if not self._processed_operations.record_if_new(command.operation_id, command.command_type):
python-rule-service/src/application/use_cases/apply_delete_rules_command_use_case.py:26        if not self._processed_operations.record_if_new(command.operation_id, command.command_type):
python-rule-service/src/application/use_cases/apply_set_rule_status_command_use_case.py:26    if not self._processed_operations.record_if_new(command.operation_id, command.command_type):
python-rule-service/src/adapters/outbound/persistence/postgres_processed_operation_repository.py:21    .on_conflict_do_nothing(index_elements=["operation_id"])
python-rule-service/src/adapters/inbound/rabbitmq/handler.py:165    with session_factory() as session, session.begin():
python-rule-service/src/adapters/inbound/rabbitmq/handler.py:288    await message.ack()
```

Each family records the `operation_id` **first** (insert-first, P8 ruling 6), then changes `rules`,
inside the one handler-owned transaction; the message is acked only after the block commits.
`processed_operations.operation_id` is the primary key
(`python-rule-service/migrations/versions/0002_processed_operations.py:16`), so two concurrent
deliveries of the same id serialise on it and exactly one sees "new".

**The ambiguous commit (P8) still holds for delete and status.** The commit reaches Postgres and
succeeds, but the connection dies before the client side hears it: SQLAlchemy raises
`OperationalError` → temporary → `nack(requeue=True)`. The broker redelivers the same bytes. For a
create the second run would be harmless anyway (`ON CONFLICT DO NOTHING`), but for a **delete** the
rows are already gone — a second run would find nothing and, without the ledger, answer
`RULES_NOT_FOUND` for a delete that did happen; for a **status** change, a second run after a later
re-activation would flip the rule back. With the ledger, the redelivery's `record_if_new` finds the
committed row and returns False, so the use case returns `DUPLICATE` before touching `rules` — acked,
no effect, whatever the rows look like now. Tested against real Postgres in
`python-rule-service/tests/integration/test_command_handlers_integration.py:530`,
`test_a_replayed_deactivate_does_not_undo_a_later_activate` (spec 24: deactivate (A) → activate (B) →
redeliver A's same bytes → `DUPLICATE`, the rule stays active).

A rejected command (`RULES_NOT_FOUND`) rolls its ledger row back with it, so its `operation_id` is not
recorded: nothing happened, so nothing is remembered (plan ruling 2).

---

## 7. Front end

`frontend/` is a Next.js 16 server on port 3001, separate from the command flow above. It reads and changes rules
through the API.

| Folder in `frontend/src/` | What | Runs |
|---|---|---|
| `app/` | One folder per page, the root layout (skip link, Navbar, page, Footer) and the not-found page | Server |
| `components/layout/` | `Navbar`, `TabsBar`, `MainView`, `Footer` and their parts | Server, except `CurrentLinkList.tsx` |
| `components/tabs/` | One component per tab | Server |
| `components/rules/` | The rules list (server), the add form, the switch and delete buttons (client) | Both |
| `components/overview/` | The counts on the Overview tab | Server |
| `config/` | Tabs, links and texts. No secrets: the browser may import it | Both |
| `server/` | Settings, logger and the API client, marked `server-only`; `actions/` holds the server actions (`'use server'`) | Server |
| `proxy.ts` | Answers 403 for an unknown host name, and 404 for a wrong `?tab=` before the home page starts | Server |

- **Server by default.** The pages are mostly text and data. Rendering them on the server sends finished HTML, keeps the API address and
  the user ID out of the browser, and needs little JavaScript.
- **Few client components:** the rule form and controls, and `CurrentLinkList`. The last one marks the current page in the navigations. Navbar and Footer are in the root layout, and a
  layout gets no search parameters and does not render again on navigation. Only the browser knows the new tab there.
- **The tab is in the address** (`/?tab=rules`), so it can be linked and refreshed. `selectTab` in `config/navigation.ts` looks the value up in
  the fixed list, and is the only rule for what a valid tab is. `/` without a tab shows Overview. The page never prints the value. Next.js
  puts its own encoded copy of the address into its data script on every page.
- **A wrong tab is a 404** (empty, unknown or repeated). `proxy.ts` checks it, because the prepared part of the home page is sent first, with
  status 200; `notFound()` in the page itself would be too late to change that.
- **`Suspense` around what depends on the address:** the rest of the page is prepared at build time and sent at once.

### One read and one write

**A read** (opening the Firewall Rules tab) never touches the broker:

```text
Browser  GET /?tab=rules
  -> Next.js server: proxy.ts (known host, valid tab) -> RuleList, a server component
  -> firewallApi.getRules()  GET /api/firewall/rules, header X-User-Id, never cached
  -> API -> GetRulesUseCase -> PostgresRuleRepository  SELECT -> database
  <- the finished HTML
```

**A write** (adding a rule):

```text
Browser  submits the form -> server action addRules() on the Next.js server
  1. validates the input again (an action is a public endpoint)
  2. reads the rules: a value that exists already is reported and not sent
  3. POST /api/firewall/ips -> API: format, X-User-Id, value objects -> publish to the broker, wait for its confirm
     <- 202 {"status":"accepted","operation_id":"..."}
                broker -> python-rule-service -> one transaction: ledger row + rules row -> database
  4. reads the rules up to 5 times, one second apart, until the change shows
  <- "applied", or "accepted, but not applied yet" with the operation ID; the page is sent again with the list
```

Switching and deleting go the same way without step 2.

**Why the page reads again:** a 202 means that the command is in the queue, not that anything changed (section 4). There is
no endpoint that says what became of an operation, so the only proof is the rule itself. The page never shows a change that
the API has not confirmed, and a command that Python rejects ends as "accepted, but not applied yet".
