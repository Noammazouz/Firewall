# Project 7 — plan of action, executed as a Ralph loop

**First Queued Firewall Rule** — connect the existing Node.js service to the Python service through
RabbitMQ (CloudAMQP), so one validated rule travels HTTP → queue → Python → PostgreSQL.

Companion to [`pdf-compliance-plan.md`](./pdf-compliance-plan.md) (whole-repo compliance) and
successor to [`project6-ralph-plan.md`](./project6-ralph-plan.md), whose loop closed on 2026-08-19.

**Created: 2026-08-20.** Brief: `instraction/Cyber Security Project 7 - 2026.pdf`.

---

## The one thing this phase delivers

> *"The objective is one complete and observable vertical slice: send one firewall rule through an
> HTTP request, validate it in Node.js, publish it to RabbitMQ, consume it in Python, and persist it
> in PostgreSQL. Do not expand the scope until this single path is working."* — brief, page 1

Everything below is subordinate to that sentence. No second command type, no domains or ports over
the queue, no retry/DLQ policy (that is Phase 8's "acknowledgements and redelivery"), no idempotency
key, no correlation ID, no config version.

---

## Where the code stands today (verified 2026-08-20, not recalled)

| Concern | Current state | File |
|---|---|---|
| Add IP HTTP entry | `POST /api/firewall/ips` → Zod shape check → `extractUserId` from `X-User-Id` header | `node-service/src/adapters/in/http/controllers/IpController.ts:12-32` |
| IPv4 validation | **Not in Zod** — `addIpSchema` accepts `z.array(z.string())`. The grammar check is `new IPv4Address(value)` inside the use case | `.../validation/schemas.ts:3-6`, `AddIpRulesUseCase.ts:16` |
| Add IP write | Synchronous — `AddIpRulesUseCase` → `PostgresRuleRepository.saveMany` → 201 with DB ids | `AddIpRulesUseCase.ts:11-44` |
| Node error → status | `ValidationError`→400, `NotFoundError`→404, `ConflictError`→409, else 500. **No 503 path exists.** | `middleware/errorHandler.ts:9-46` |
| Node shutdown | **None.** No SIGTERM/SIGINT handler; `app.listen` and exit | `main/index.ts:89-96` |
| Node config | Zod schema, DB parts optional-at-parse and narrowed by `requireDatabaseParts`, `DATABASE_URI_REDACTED` for logs | `main/env.ts:64-107,154-188` |
| Python entry | `python -m main` → bootstrap → `wait_for_database` → **idles on a `threading.Event`** until "the Phase 7 queue consumer" | `main/__main__.py:86-108` |
| Python use case | `AddIpRulesUseCase.execute(values: list[IPv4Address], mode, user_id)` — already takes trusted domain objects, already rejects an empty batch | `application/use_cases/add_ip_rules_use_case.py:12-44` |
| Python boundary | `parse_ip_values(raw) -> list[IPv4Address]` — the documented conversion point for raw external input | `main/boundary.py:4-15` |
| Python adapters | `adapters/outbound/` only. **No `adapters/inbound/` exists.** | — |
| Tests | Node 166 (15 suites), Python 49 (43 unit + 6 integration) | `AGENT.md` |

**No RabbitMQ *code* exists yet**: no messaging adapter on either side, no `aio-pika`, none of
`RABBITMQ_EXCHANGE` / `RABBITMQ_QUEUE` / `RABBITMQ_ROUTING_PREFIX` in any config.

Two things *do* already exist, both added by hand outside the loop on 2026-08-20 (commit `c64d99c`),
and both were wrongly described as absent in the first draft of this section:

- **`amqplib@2.0.1`** is in `node-service/package.json` and installed. So spec 07 installs nothing.
  It also **ships its own TypeScript declarations**, which retires the earlier instruction to add
  `@types/amqplib` — that DefinitelyTyped package targets the 0.10.x API and would collide with the
  bundled `index.d.ts`. v2 is a rewrite: the default export is the promise-based `channel_api`, and
  the callback API moved to the `amqplib/callback_api` subpath. Write against the installed
  `index.d.ts`, not against 0.x tutorials or the possibly-stale docs the brief links to.
- **`CLOUDAMQP_URL`** is in the root `.env.dev` and `.env.prod`, gitignored. Spec 06 verifies it
  rather than adding it.

---

## Rulings taken (2026-08-20) — decided here so the loop never has to guess

### 1. Tutor mode is SUSPENDED for all of Project 7

Confirmed by the user on 2026-08-20, same as the Project 6 ruling (`project6-ralph-plan.md`, ruling
1), which was itself precedented by `[2.13.0]`–`[2.17.0]`. An unattended Sonnet loop cannot ask for
per-turn permission, so this is a precondition for the loop existing at all.

### 2. The message contract carries `user_id` inside `payload`

The brief's printed contract has no user field. It cannot be used as printed: `rules.user_id` is a
`NOT NULL` foreign key to `users`, and Node already extracts the user from the `X-User-Id` header at
`requestHelpers.ts:4-10`. Python has no other way to learn it.

**Decided contract** — the brief's shape, plus one field:

```json
{
  "operation_id": "<uuid>",
  "command_type": "create_rules",
  "payload": {
    "type": "ip",
    "mode": "blacklist",
    "values": ["1.1.1.1"],
    "user_id": 1
  }
}
```

**Why this deviation is defensible:** the brief's "do not add" list names an idempotency key, a
configuration version, a correlation ID, a binary format and kernel-specific fields — all
*cross-cutting envelope metadata*. `user_id` is none of those; it is domain data that the rule row
cannot exist without. The alternative considered and rejected was a configured `RULE_OWNER_USER_ID`
in Python settings: it keeps the contract byte-identical to the PDF but makes every queued rule
belong to one hardcoded owner, discarding information Node already holds. **This deviation must be
stated explicitly in the Task 6 architecture write-up** — it is exactly the kind of thing the brief's
own "significant deviation" language expects to be reported.

### 3. Node keeps IPv4 validation in the domain value object, not in Zod

Task 2 requires *"Every value must be a valid IPv4 address for this first flow"* to produce 400.
Today that check is `new IPv4Address(value)` inside `AddIpRulesUseCase` — which is being removed from
this path. It does **not** move into `addIpSchema`.

- Zod keeps owning **request shape**: `values` is a non-empty array of strings, `mode` is
  `blacklist | whitelist`.
- `IPv4Address` keeps owning **the IPv4 grammar**, invoked from the new publishing use case before
  anything is published.

Both raise `ValidationError` and reach 400 through the existing `errorHandler`. Duplicating the IPv4
grammar into a Zod regex would mean two definitions of "valid IPv4" drifting apart, and would break
`api.test.ts:72`, which asserts the error code is `INVALID_IPV4`.

### 4. Node's `AddIpRulesUseCase` is deleted, not left dangling

After the refactor it has exactly one caller left: nothing. `IpController` and `main/index.ts` both
stop constructing it, and duplicate detection plus persistence for IP now live in Python's own
`AddIpRulesUseCase`, which already has unit and integration coverage.

Deleting it removes its 11 unit tests. **This is the one permitted test deletion in this plan**, and
only because the code under test ceases to exist. The rule "never weaken a test to make it pass"
still holds for everything else. Spec 07 must report exact before/after counts with the arithmetic
shown, rather than a blanket "the count went up".

`AddRulesPort`, `AddDomainRulesUseCase`, `AddPortRulesUseCase` and `PostgresRuleRepository` all stay —
domains, ports, GET, DELETE and PATCH remain synchronous. Only Add IP goes through the queue.

### 5. `randomUUID` from `node:crypto` — no new UUID dependency

`FIREWALL_RULES.md` → *"Keep dependencies minimal… Prefer standard library when possible."*
Node ships `crypto.randomUUID()`. Two new dependencies total for this phase: `amqplib` (Node),
`aio-pika` (Python), each installed only in the service that uses it, exactly as the brief says.

### 6. Broker settings live in the **root** env files, not per-service

`CLOUDAMQP_URL`, `RABBITMQ_EXCHANGE`, `RABBITMQ_QUEUE`, `RABBITMQ_ROUTING_PREFIX` all go in the root
`.env.dev` / `.env.prod`, alongside `POSTGRES_*`.

The reason is not just that the URL is a credential. **The exchange, queue and routing prefix must be
byte-identical in both services** — a producer publishing to `firewall.commands` with key
`noammazouz.rule.create` and a consumer bound to anything else produces a silent black hole, not an
error. Two copies in two service env files is two chances to drift. One source of truth, injected
into both containers by the `env_file:` blocks that already read the root file.

`.gitignore` already covers this: `.env.*` with `!.env.example`. Verified — no `.env.dev` is tracked.

### 7. Naming — the vhost is private, which changes the reasoning

**Corrected 2026-08-20 after reading the real `CLOUDAMQP_URL`.** The initial assumption that this is
a shared class instance was wrong in the way that matters.

The URL has the form `amqps://<user>@gerbil.rmq.cloudamqp.com/<vhost>` where **user and vhost are the
same 8-character string**. That is CloudAMQP's standard per-instance convention: the *host* is shared
infrastructure with other customers, but the **vhost is yours alone**. AMQP isolates completely at
the vhost boundary — another student on `gerbil` cannot see your exchanges, bind to your queues, or
receive your messages, and you cannot reach theirs.

So the brief's conditional — *"When a CloudAMQP instance is shared, use a student-specific routing
prefix"* — does not apply here. The **unconditional** half still does: *"Each student must use one
queue whose name is unique to the student/project."*

| Setting | Value |
|---|---|
| `RABBITMQ_EXCHANGE` | `firewall.commands` (direct, durable) |
| `RABBITMQ_QUEUE` | `noammazouz.rules` (durable) |
| `RABBITMQ_ROUTING_PREFIX` | `noammazouz` |
| Routing key | `noammazouz.rule.create` (= `<prefix>.rule.create`) |

Names unchanged — they satisfy the brief's unique-queue requirement and cost nothing. What changes is
the risk: a prefix collision with another student is **not possible**, so no cross-checking is needed
before creating the binding. The real collision risk is the one below.

### 13. Dev and production must not share a queue

The root `.env.dev` and `.env.prod` currently carry an **identical** `CLOUDAMQP_URL` — same
credentials, same vhost. That is not a mistake to undo: the plan provides one instance with one
vhost, so both environments genuinely do share a broker.

But it means the environment separation has to come from the **queue and routing key**, and right now
it does not exist at all. With a direct exchange, two queues bound with the *same* routing key each
receive their own copy of every message — so a production deploy would publish into a queue a dev
consumer is also draining, and vice versa.

This repo already treats that class of accident as safety-critical. `POSTGRES_DB_DEV` /
`POSTGRES_DB_PROD` are deliberately separate, and **both services carry a test asserting dev and
production resolve to different database names** — Project 6's plan quotes the brief: *"Development
must never accidentally connect to production resources."* The broker deserves the identical
treatment:

| | dev | production |
|---|---|---|
| `RABBITMQ_QUEUE` | `noammazouz.rules` | `noammazouz.rules.prod` |
| `RABBITMQ_ROUTING_PREFIX` | `noammazouz` | `noammazouz-prod` |
| routing key | `noammazouz.rule.create` | `noammazouz-prod.rule.create` |

The prefix must differ, not just the queue name. Two queues bound with the same key both get a copy —
differentiating only the queue name would make production traffic *also* land in dev.

Production is not deployed today (`.env.prod`'s `POSTGRES_PASSWORD` is still `changeme`), so this is
cheap to get right now and expensive to discover later. Spec 06 owns it, with a test on each side
mirroring the existing database-split tests.

> **Deviation, decided by the user 2026-10-14.** A test mirroring the database split cannot protect
> the broker names: `POSTGRES_DB_DEV` / `POSTGRES_DB_PROD` are both inputs to one config, but there is
> one `RABBITMQ_QUEUE` per env file, so the code never sees both values and the real `.env.prod` is
> gitignored. Restructuring into `_DEV` / `_PROD` variables was rejected (four renamed variables across
> every env file, compose file and doc, and its test would still only check made-up names). Instead,
> `requireEnvironmentBrokerNames` (Node `env.ts`) and `_require_environment_broker_names` (Python
> `settings.py`) check the values actually loaded: with `ENV=production` the queue must end in
> `.prod` and the prefix in `-prod`, with `ENV=dev` neither may. Trade-off: it enforces a naming
> convention, so a production name outside it is refused even if it would be safe.

⚠️ **The prod queue does not exist on the broker** — the UI shows exactly one queue as of
2026-08-20. So spec 06 writes `.env.prod` values pointing at topology that has never been created.
That is acceptable while production is undeployed, and deliberately so: creating an idle second queue
would just start its own 28-day expiry clock for no benefit. But it means **a production deploy needs
`noammazouz.rules.prod` created and bound to `noammazouz-prod.rule.create` first**, or it publishes
into a routing key with no binding and loses every message silently. Spec 06 must record this in
`docs/AI convestion.txt` rather than leave it as folklore.

### 8. Node publishes persistently, through a reused confirm channel

A durable queue does not survive a broker restart on its own — the *message* must be marked
persistent too (`persistent: true`, delivery mode 2). Both, or the durability is decorative.

One connection and one confirm channel, created during startup and reused; the brief forbids a
connection per HTTP request, and a TCP+TLS+AMQP handshake per request against a hosted broker would
be the dominant cost of the endpoint. Acceptance is reported **only after the broker confirms**.

### 9. Python bridges async→sync with `asyncio.to_thread`, not async SQLAlchemy

`aio-pika` is asynchronous; the entire persistence layer (`sessionmaker[Session]`,
`PostgresRuleRepository`, `AddIpRulesUseCase`) is synchronous, tested, and Project 6 signed off on it.
Rewriting it onto `AsyncSession` is a large, untested change the brief never asks for.

The consumer awaits `asyncio.to_thread(...)` around the session-plus-use-case call, so the event loop
keeps serving heartbeats while Postgres works. Blocking the loop directly would eventually make the
broker drop the connection for a missed heartbeat — a failure that looks like a network fault.

### 10. Acknowledge after commit; `nack(requeue=False)` on failure, provisionally

The brief: *"Acknowledge the message only after the database operation succeeds."* So: no
`no_ack=True`, and no `message.process()` auto-ack wrapper that acks on scope exit regardless.
Explicit `ack()` after the `to_thread` call returns.

On failure, `nack(requeue=False)` plus a structured error log — deliberately provisional, because
requeueing a message that fails deterministically produces an infinite redelivery loop, and the brief
says *"the detailed behavior of acknowledgements and redelivery is explored in the next phase."*
Record it as a Phase 8 follow-up rather than designing a DLQ now.

### 11. Ralph layout continues in place

Project 6's queue moves to `ralph/archive/project6-fix_plan.md` as the execution record; `PROMPT.md`
is rewritten for Project 7; spec numbering continues at **06** so `git log` and the archive stay
readable together.

### 12. Model split, unchanged: Opus plans, Sonnet implements

| Work | Model |
|---|---|
| This plan; `PROMPT.md`; all six specs; reviewing each spec's diff before the next loop starts | **Opus 5** |
| Executing each spec — code, tests, docs | **Sonnet 5**, one fresh `/ralph-loop` session per spec |

The spec files are the handoff boundary: every judgment call is made here and written down, so the
Sonnet loop executes a defined contract instead of making architectural decisions unattended.

**How the split is actually operated.** The `ralph-loop` plugin has no model flag — it is a stop hook
that re-feeds `PROMPT.md` into the *current* session. So the split is manual: open a fresh session,
`/model sonnet`, then `/ralph-loop` with that spec's promise and `--max-iterations`. One spec per
session, so no spec inherits another's context. Return to an Opus session to review the diff before
launching the next.

### 14. The loop's branch is `feature/cloudAMQP-task`

Corrected 2026-08-20. `PROMPT.md` and spec 11's criterion 20 both previously named
`featuer/python-task`, carried over from Project 6 — which would have had the loop commit Project 7
work onto Project 6's branch and then fail its own final check. Project 7 runs on
`feature/cloudAMQP-task`, the branch already checked out and already carrying `c64d99c`.

---

## The breaking changes this phase forces

Both were found by reading the code, and both will bite silently if the loop is not warned.

### A. The Add IP write contract changes: 201 → 202

The brief states this outright: *"This refactor intentionally changes the Add IP write contract…
A successful publication therefore returns 202 Accepted together with `operation_id`."* Node cannot
know the database-generated ids any more, because it is no longer the writer.

| Status | Meaning |
|---|---|
| **400** | Request validation failed — bad shape, bad mode, or a malformed IPv4. **Nothing is published.** |
| **202** | Validated *and* confirmed by the broker. Body carries `operation_id`. Does **not** mean Python has committed anything. |
| **503** | RabbitMQ unreachable, or the publication could not be confirmed. |
| **500** | Anything else unexpected. |

`sendAddRulesResponse` (the 200/201/partial_success helper) no longer applies to IP. It stays for
domains and ports.

### B. Four existing integration tests seed their data by POSTing to `/ips`

`api.test.ts` lines 159, 182, 199 and 231 create rules through `POST /api/firewall/ips` and then
assert on GET / DELETE / PATCH results. Once that endpoint publishes instead of persisting, those
tests break **structurally** — the setup silently stores nothing, and the failure surfaces as an
unrelated assertion about `ips.blacklist` being empty.

The fix is available and clean: the suite already holds the repository instance
(`api.test.ts:19-22`), so those tests seed via `repository.saveMany([...])` directly. They must keep
asserting exactly what they assert today — this is a change of *setup*, not of coverage.

---

## Human prerequisites — the loop cannot do these

| # | Step | Status | Why not the agent |
|---|---|---|---|
| 1 | Create/confirm the **direct, durable** exchange `firewall.commands` in the CloudAMQP management UI | ✅ **done 2026-08-20** | Needs your broker credentials |
| 2 | Create the **durable** queue `noammazouz.rules` | ✅ **done 2026-08-20** | Same |
| 3 | Bind it to the exchange with routing key `noammazouz.rule.create` | ✅ **done 2026-08-20** | Same |
| 4 | Put the real `CLOUDAMQP_URL` into the root `.env.dev` | ✅ **done 2026-08-20** | The agent must never hold or commit the credential |
| 5 | Task 4's visual confirmations — CloudAMQP dashboard, pgAdmin | ⏳ spec 10 | The brief asks *you* to observe them |

### Broker state as observed in the management UI, 2026-08-20

Verified from screenshots, not assumed. **Every string below must match the configuration byte for
byte** — a one-character difference is the silent black hole, not an error.

| | Observed |
|---|---|
| vhost | `zmwpncyb` — contains **1 queue and 8 exchanges**, 7 of which are the stock `amq.*` set. Confirms ruling 7: this vhost is yours alone. |
| exchange | `firewall.commands`, type `direct`, `durable: true` |
| queue | `noammazouz.rules`, type `classic`, `durable: true`, consumers `0` |
| bindings | **2** — `firewall.commands` → `noammazouz.rule.create`, plus the automatic default-exchange binding keyed on the queue's own name |
| RabbitMQ | 4.2.7 / Erlang 28.4.2 |

Three consequences the specs have to account for:

**a. A stray test message is already queued.** A hand-published `{"test": 1}` sits at
`Ready 1 / Total 1` with nothing consuming it. It will therefore be the **first message the Python
consumer ever receives** — ahead of the real one. It fails Pydantic (`extra="forbid"`, no
`command_type`, no `operation_id`, no `payload`), so ruling 10 drops it with
`nack(requeue=False)`. That is correct behaviour, but it emits an error log line on the very first
end-to-end run, where it reads as a failure. Spec 10 owns the decision; see its criterion 8a.

**b. The queue expires after 28 days idle.** CloudAMQP applies an operator policy
`zmwpncyb-max-length` with `expires: 2419200000` ms (28 days), `max-length: 10000`,
`max-length-bytes: 1073741824`. **Nothing in this codebase declares the queue or the binding** —
spec 07's publisher asserts only the *exchange*. So if the project sits unused past 28 days, the
queue and its binding vanish, publishes keep succeeding and confirming, and nothing is ever
delivered. Re-create both in the UI if the end-to-end flow stops working after a break.

**c. The default-exchange binding is a second way in.** Every queue is automatically bound to the
default exchange under its own name, which is how the UI's "Publish message" panel reaches it. Not a
problem — but a publish to the *default* exchange with routing key `noammazouz.rules` bypasses
`firewall.commands` entirely and still lands in the queue.

Specs 06–09 are written so that **all code and all automated tests can be built and verified against
a test double before any of this exists.** Only spec 10 needs a live broker.

---

## The specs

Six, ordered by dependency and by the brief's own task numbering.

| # | Spec | Brief task | Needs live CloudAMQP? |
|---|---|---|---|
| 06 | `06-task0-broker-config.md` | Task 0 | No — schema and wiring only |
| 07 | `07-task1-2-node-publisher.md` | Tasks 1 + 2 | No — test double |
| 08 | `08-task5-node-tests.md` | Task 5, Node half | No — explicitly forbidden |
| 09 | `09-task3-python-consumer.md` | Task 3 | No — test double |
| 10 | `10-task4-happy-flow.md` | Tasks 4 + 5, Python half | **Yes** |
| 11 | `11-task6-closeout.md` | Task 6 + mandatory gates | No |

### Spec 06 — Task 0: broker configuration in both services

Four settings into both validated configs, following each service's existing pattern exactly: Zod
optional-at-parse plus a `requireBrokerSettings` narrowing in `env.ts` (so `npm test` still runs on a
machine with no broker credentials, the same reason the DB parts are optional there), and
`SecretStr` plus a redacted property in `settings.py` (mirroring `DATABASE_URI_REDACTED`).
Both `.env.example` files, both compose files, no secret in git.

**The trap:** `env.ts` is imported transitively by every Node test through `server.ts`. Making
`CLOUDAMQP_URL` required at parse time turns all 166 tests red on any machine without it.

### Spec 07 — Tasks 1 + 2: the Node producer

The largest spec. New `CommandPublisherPort` (out), `RabbitMqCommandPublisher` adapter over
`amqplib`, a publishing use case behind a new in-port, `ServiceUnavailableError` → 503 in the error
handler, connection and confirm channel opened at startup and closed on SIGTERM/SIGINT, injected
through `main/index.ts` so nothing outside the adapter imports `amqplib`.
Deletes `AddIpRulesUseCase` (ruling 4) and repairs the four seeding tests (breaking change B).
Ends with `npm test` green.

### Spec 08 — Task 5, Node half

The brief's five Node bullets, each as its own test, with a `FakeCommandPublisher` test double:
malformed IP → 400 **and nothing published**; bad mode → 400 **and nothing published**; success →
202 with `operation_id`; publish failure → 503. "Nothing published" is the assertion that actually
proves validation happens before publication, and it is the one most easily faked — the double must
record calls, and the test must assert the recorded count is zero.

### Spec 09 — Task 3: the Python consumer

`adapters/inbound/rabbitmq/` — the service's first inbound adapter. Pydantic message models
(`Literal` for `command_type` and `type`, the domain `RuleMode` enum for mode, `conlist(min_length=1)`
for values), `aio-pika` connection and consumer, `main/__main__.py` converted to `asyncio.run`,
reusing `parse_ip_values` from `main/boundary.py` and the existing `AddIpRulesUseCase` untouched.

**The trap:** `loop.add_signal_handler` raises `NotImplementedError` on Windows, which is the dev
host. The existing `signal.signal` handler works there and must not be casually replaced.

### Spec 10 — Task 4 + Task 5's Python bullet

The integration test — a valid message through the consumer's handler creates the expected row, run
against the real dev database, cleaning up after itself in `try/finally` like every other integration
test in this repo. Then the observable end-to-end run: 202 + `operation_id`, the CloudAMQP dashboard,
`operation_id` in Python's structured logs, the row in pgAdmin.

**`operation_id` must appear in the Python logs** — that is what makes the trace followable across
the queue, and it is a Task 4 acceptance step, not a nicety.

### Spec 11 — Task 6 + the mandatory gates

The architecture trace, answering the brief's specific question — *why Node validates the request but
Python remains the single writer of firewall configuration changes* — plus the ruling-2 deviation,
stated plainly. Then `npm audit` / `pip-audit` and the full `FIREWALL_RULES.md` category checklist as
its own explicit step, `docs/AI convestion.txt`, `CHANGELOG.md`, `README.md`, `AGENT.md` command
updates, and `pdf-compliance-plan.md`.

---

## Security surface this phase opens

To be worked through properly in spec 11, flagged here so no spec treats it as someone else's job:

| Risk | Where it bites |
|---|---|
| **Broker credential in logs** | `CLOUDAMQP_URL` carries `user:password@host`. Never log it raw — redacted form only, same discipline as `DATABASE_URI_REDACTED`. A connection *error* from `amqplib`/`aio-pika` can embed the URL in its message; forwarding that to a client or a log is the leak. |
| **Credential in git** | `.gitignore` covers `.env.*`. `.env.example` gets a placeholder, never the real URL. |
| **Untrusted queue input** | The brief is explicit: *"RabbitMQ is still an external system boundary… must not deserialize arbitrary JSON and pass it directly into the domain."* Pydantic at the adapter, then trusted domain objects inward. |
| **Error leakage on 503** | The 503 body must say the service is unavailable — not what the broker said, which can name the host. |
| **Two new dependencies** | `npm audit` and `pip-audit` after adding `amqplib` and `aio-pika`, with `requirements.txt` pinned (it already is). |
| **Unbounded consumption** | A `prefetch_count` on the consumer channel, so one Python process cannot be handed the entire queue at once. |

Standing finding carried in from Project 6: `npm audit` reports a pre-existing moderate `esbuild` via
`drizzle-kit` (dev tooling). Spec 11 owns the ruling on it — Project 7 does touch `node-service`, so
"out of scope, we never touch Node" no longer applies.

---

## Verification, end to end

```bash
# Node
cd node-service && npm install && npx tsc --noEmit && npm test && npm audit

# Python — unit tests must pass with NO database and NO broker
cd python-rule-service
set -a; source ../.env.dev; source .env.dev; set +a
python -m pytest tests/unit -v
docker compose --env-file .env.dev -f docker-compose.dev.yml up -d db
python -m pytest -v
pip-audit -r requirements.txt

# Everything
./scripts/test-all.sh
```

Then the happy flow, with the consumer running:

```bash
curl -i -X POST http://localhost:3000/api/firewall/ips \
  -H 'Content-Type: application/json' -H 'X-User-Id: 1' \
  -d '{"values":["1.1.1.1"],"mode":"blacklist"}'
# expect: 202, body carries operation_id
```

---

## Risks of running this unattended

- **A silent black hole.** A routing-key or exchange mismatch publishes successfully, confirms
  successfully, and delivers to nobody. The publish path cannot detect it — only the consumer's
  absence of messages can. Spec 10's end-to-end run is the only real check.
- **Ralph "fixes" a broker failure by mocking it away.** Same shape as Project 6's database risk.
  `PROMPT.md` forbids it explicitly.
- **The four seeding tests get repaired by weakening assertions** instead of by changing setup. Spec
  07 names the file, the line numbers and the permitted fix.
- **The security audit gets skipped.** The documented past failure in this repo. Encoded as a
  completion condition, not a reminder.
- **`--max-iterations` is the real stop.** The completion promise cannot express "blocked".

---

## How the loop actually went (closed 2026-10-14)

Written at the close of spec 11, from the `docs/AI convestion.txt` review entries and the commit
history, in the style of the Project 6 plan's closing section. **Every one of specs 06-10 needed a
second pass after the loop said it was done.** The loop's own checklists were a floor; the
independent review after each spec is what found the rest. That is the headline, and it is the
opposite of "the loop ran clean".

| Spec | Passes | What the second pass found |
|---|---|---|
| 06 broker config | loop + security fix (`20d569c`) | **`CLOUDAMQP_URL_REDACTED` echoed the password** for a one-character typo (`amqps:/user:pw@host`) - both parsers only see userinfo after `//`, so it landed in `.path` and was reassembled verbatim. Criterion 12 fed only a well-formed URL and passed while the leak was live |
| 07 Node publisher | loop + review (`e191f00`, `c74b50a`) | `npm run lint` exited 1 with 584 problems **for reasons no spec had diagnosed**: `core.autocrlf=true` + no `.gitattributes` + prettier `endOfLine: "lf"` cannot all hold, so criterion 13 was unpassable by construction and the loop had learned to explain it away, twice. Also `close()` propagated amqplib's raw error (safe only because its one caller discarded it) |
| 08 Node tests | loop + review (`51d06ad`, `336065c`) | The mutation test (publish-before-validate) never reached the unsupported-mode tests, so criterion 12 was ticked without proof; the fixture's 503 message was a *copy* of the adapter's literal and could drift; stale counts in three docs. And `npm audit --omit=dev` had grown **3 production advisories, 1 critical, with no code change** - the advisory database moved |
| 09 Python consumer | loop + review (`dbe4639`) | **A ~400 KB deeply nested body escaped `handle_message` un-nacked** (`json.loads` -> `RecursionError` before the `try`), holding a prefetch slot; ten would stall the consumer. The first pass also stubbed the database wait because Docker was down - a `PROMPT.md` violation, redone against the real thing - and the container run **consumed and dropped a real message** from the queue |
| 10 happy flow | loop + review | Criterion 3 ("passes with `CLOUDAMQP_URL` unset") could not be true of *any* integration test because the setting is required by design. The loop stopped and asked instead of weakening spec 06; the user ruled Reading A. The human boundaries (CloudAMQP UI, database) were then observed by the user, not asserted |
| 11 close-out | one pass, but the audit found a real bug | See below |

### What was missed, and why

1. **The IPv4 trailing-newline bypass survived specs 06-10 and was found by spec 11's audit.** Python's
   pattern ends in `$`, and `re.match` lets `$` match *before* a trailing newline, so
   `"9.9.9.9\n"` was a valid address in Python while Node's regex rejected it. Behind Node it was
   unreachable; behind the queue - an explicit external boundary in the brief - it let a caller store a
   value that differs from `"9.9.9.9"` and slips past the unique constraint. **Why it was missed:** the
   Python file's own comment said "Same rule as the Node service's IPv4Address", and nobody tested
   that sentence. The spec 06 review had already written the lesson down - *when both services
   implement the same thing, diff their behaviour on the same inputs* - but applied it to URL
   redaction only. Fixed with `fullmatch` and a regression test that was red first (`483cc7a`).
2. **Ruling 13's "a test on each side asserting dev and production resolve to different queues" was
   never built as written.** What shipped instead is "no defaults, and a missing value fails loudly"
   (tested on both sides). That is a different, weaker guarantee: dev and production differ only
   because the gitignored `.env.dev` / `.env.prod` say so, and no test can see them. Verified true on
   2026-10-14 (queue `noammazouz.rules` vs `.prod`, prefix `noammazouz` vs `noammazouz-prod`), but it
   is a fact about two files, not a property the suite protects.
   **Closed 2026-10-14** with a start-up naming rule instead of the literal test (see the deviation
   note under ruling 13): `ENV=production` requires `.prod` / `-prod`, `ENV=dev` forbids them, on both
   sides, 9 tests each. The production queue and its binding were created on the broker the same day.
3. **Documentation rotted faster than the code.** `docs/TESTING.md` still documented the deleted Node
   `AddIpRulesUseCase`; two `scripts/test-all.*` comments still said "Node: 159 tests"; the README
   described a 201 response. Each spec's checklist said "update the counts" and none had a box for
   "grep every doc for the old one".
4. **The spec's own criterion 6 was dangerous as written.** `git log -p ... | head -50` would print a
   real credential into the log if one had ever been committed. It was run in a count-only form
   instead (see the spec 11 log entry).

### What worked, and should be kept

- **Output pasted under each criterion, boxes left unticked in the spec.** It is why the review passes
  could re-run rather than re-read, and why a stale baseline (spec 07's "166 before") was caught by the
  loop doing the arithmetic from the measured figure.
- **"If it has no box it will not happen."** Spec 11 stated every documentation target as a criterion.
- **Stop-and-ask instead of weakening.** Spec 10 criterion 3 was handed to a human, not bent to green.
- **Real dependencies for the claims that needed them.** The end-to-end 202 -> consumer -> row run, the
  restart-survival run, and the sentinel-password probes against the real `amqplib` / `aio-pika` were
  all executed, not mocked.

### What to do differently next loop

- Add a **differential test** wherever two services claim to implement the same rule (IPv4 grammar,
  URL redaction): feed both the same hostile inputs - newlines, whitespace, unicode digits - and
  compare.
- Give every spec a "grep every doc for the old count" criterion, not just "update the docs".
- Never write a verification command that prints the thing being searched for (a credential grep).
- Diagnose a failing gate that "always fails" before the loop starts; a gate that cannot pass is
  worse than no gate.