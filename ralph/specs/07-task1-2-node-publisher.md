# Spec 07 — Tasks 1 + 2: the Node producer

**Completion promise:** emit literally `<promise>PUBLISHER-COMPLETE</promise>` — the tags are
required, a bare phrase does not terminate the loop. · **Max iterations:** 30

**Depends on spec 06.** The four broker settings must already be in the validated config. Do not
start until item 06 is checked off.

## Why this exists

Brief, Task 2: *"Refactor the selected Add IP endpoint so Node.js no longer writes the new rule
directly to PostgreSQL. Node.js remains responsible for the HTTP boundary and request-format
validation; after validation it publishes a command through a RabbitMQ outbound adapter."*

This is the biggest single change in Project 7 and it **breaks the Add IP write contract on purpose**.

## The message contract

Fixed by ruling 2 in `docs/plans/project7-ralph-plan.md`. Build exactly this:

```json
{
  "operation_id": "<uuid v4>",
  "command_type": "create_rules",
  "payload": {
    "type": "ip",
    "mode": "blacklist",
    "values": ["1.1.1.1"],
    "user_id": 1
  }
}
```

`user_id` is a **deliberate, documented deviation** from the brief's printed contract, because
`rules.user_id` is a `NOT NULL` foreign key and Node already holds the value from the `X-User-Id`
header. Do not "correct" it back to the PDF shape. Do not add anything else — no idempotency key, no
correlation ID, no version, no timestamp.

`operation_id` comes from `crypto.randomUUID()` in Node's standard library. **Do not add a `uuid`
dependency** (`FIREWALL_RULES.md`: prefer the standard library).

## What to build

### 1. The out-port — `src/application/ports/out/CommandPublisherPort.ts`

Export both the port and its payload type; the command **is** the port's contract, so a separate file
for it would only add indirection.

```ts
export interface CreateRulesCommand { /* the shape above, typed precisely */ }
export interface CommandPublisherPort {
  publish(command: CreateRulesCommand): Promise<void>;
}
```

Type precision is graded here (`FIREWALL_RULES.md` → "Make Illegal States Unrepresentable"):
`command_type` is a literal type, not `string`; `type` is a literal `'ip'` for this phase; `mode` is
`RuleMode`, not `string`; `values` is a non-empty tuple type `[string, ...string[]]`, not `string[]`.
The repo already prescribes that `NonEmptyList` shape.

### 2. The in-port and use case

- `src/application/ports/in/PublishIpRulesPort.ts` —
  `execute(values: string[], mode: RuleMode, userId: number): Promise<string>`, returning the
  `operation_id`.
- `src/application/use-cases/PublishIpRulesUseCase.ts` — implements it, takes a `CommandPublisherPort`
  in its constructor.

The use case is where **`new IPv4Address(value)` is called for every value, before anything is
published** (ruling 3). It also generates the `operation_id`. It must not import `amqplib`, express,
or anything else infrastructural.

**Order matters and is directly graded by spec 08:** validate every value first, then generate the
id, then publish. A malformed IP in position 3 of a 5-element array must leave the publisher
untouched — not publish and then throw.

### 3. The adapter — `src/adapters/out/messaging/RabbitMqCommandPublisher.ts`

The only file in the Node service permitted to import `amqplib`.

- **`amqplib@2.0.1` is already installed** — added manually outside the loop on 2026-08-20 and
  verified present with `npm ls amqplib`. **No further install is needed, and you must not install
  `@types/amqplib`**: v2 ships its own declarations (`"types": "./index.d.ts"` in its
  `package.json`), while the DefinitelyTyped package describes the 0.10.x API and would collide
  with them. Verify the bundled types rather than trusting this line —
  `node -e "console.log(require('amqplib/package.json').types)"` from `node-service/`.
  Note 2.x is a modern rewrite whose default export is the promise-based `channel_api`, with the
  old callback API moved to the `amqplib/callback_api` subpath. **Do not follow 0.x tutorials** —
  and note the `amqplib` docs the brief links to may still describe 0.10.x. Read the installed
  `node_modules/amqplib/index.d.ts` for the real signatures of `createConfirmChannel`,
  `publish` and `waitForConfirms` before writing against them.
- One connection, one **confirm channel** (`createConfirmChannel`), created once at startup and
  reused. The brief: *"Do not open a new RabbitMQ connection for every HTTP request."*
- Assert the exchange as `direct`, `durable: true` — cheap, idempotent, and it fails loudly if the
  broker's exchange disagrees with the config.
- Publish with `persistent: true` (delivery mode 2) and `contentType: 'application/json'`. A durable
  queue does not preserve a non-persistent message across a broker restart; both are needed or the
  durability is decorative.
- **Await the broker confirmation** before returning. `channel.publish` returns a boolean about local
  flow control, not delivery — the confirm callback (or `waitForConfirms`) is what Task 2's *"wait
  for broker confirmation before reporting acceptance"* means.
- `connect()` and `close()` methods for lifecycle. `close()` closes the channel then the connection,
  in that order, and must be safe to call when never connected.
- On any publish failure — unreachable broker, closed channel, negative confirm — throw
  `ServiceUnavailableError`. **Never let `amqplib`'s own error text escape**: it can embed the
  connection URL, credentials included.

### 4. The 503 path — `src/domain/errors/ServiceUnavailableError.ts`

There is no 503 in `errorHandler.ts` today. Add the error class beside the three existing ones, and a
branch in `errorHandler` mapping it to 503 with the standard body shape
(`{ status, code, message }`). Code: `MESSAGE_BROKER_UNAVAILABLE`.

**Trade-off to note in your log entry, not to solve:** broker unavailability is infrastructural, not
domain, so `domain/errors/` is an imperfect home. It goes there anyway because that is where every
other error class in this service lives and where `errorHandler` already imports from — inventing an
`application/errors/` directory for one class would be a worse inconsistency. Say so; do not
restructure.

### 5. Controller and wiring

- `IpController` takes `PublishIpRulesPort` instead of `AddRulesPort`, and on success responds
  **202** with a body carrying `operation_id`. It does **not** call `sendAddRulesResponse` any more
  (that helper stays, unchanged, for domains and ports).
- `main/index.ts`: construct the publisher, `await publisher.connect()` during startup **before**
  `app.listen`, inject it into the use case, and inject the use case into the controller. Nothing
  outside the adapter imports `amqplib` — that is what "inject the publisher through main/dependency
  wiring" means.
- **Graceful shutdown, which does not exist in this service at all today.** Add `SIGTERM` and
  `SIGINT` handlers that close the HTTP server, then `await publisher.close()`, then exit. The brief
  requires it: *"Close the RabbitMQ channel and connection gracefully during application shutdown."*
  Note the existing `uncaughtException`/`unhandledRejection` handlers at `index.ts:49-50` are a
  different thing and stay as they are.

### 6. Deletions (ruling 4)

`src/application/use-cases/AddIpRulesUseCase.ts` and
`tests/unit/application/use-cases/AddIpRulesUseCase.test.ts` are deleted. Its only callers were
`IpController` and `index.ts`, both changed above; duplicate detection and persistence for IP now
live in Python's own tested `AddIpRulesUseCase`.

**This is the only permitted test deletion in Project 7**, and only because the code under test
ceases to exist. `AddRulesPort`, `AddDomainRulesUseCase`, `AddPortRulesUseCase` and
`PostgresRuleRepository` all stay — everything except Add IP remains synchronous.

## The breaking change that will bite silently

`tests/integration/adapters/in/http/api.test.ts` uses `POST /api/firewall/ips` as **setup** for four
tests that are not about IPs at all:

| Line | Test |
|---|---|
| 159 | `GET /rules` — "should return all rules" |
| 182 | `GET /rules` — "should filter by type" |
| 199 | `DELETE /rules` — "should delete rules by ID" |
| 231 | `PATCH /rules/status` — "should update rule status" |

Once `/ips` publishes instead of persisting, that setup stores nothing and these fail with confusing
assertions about empty arrays.

**The permitted fix, and the only one:** the suite already holds the repository instance
(`api.test.ts:19-22`), so seed those four tests with `repository.saveMany([...])` directly.
**Every assertion in them stays exactly as it is.** Changing `toHaveLength(1)` to `toHaveLength(0)`,
deleting a test, or dropping the IP half of an assertion is weakening coverage to fit a refactor and
is forbidden.

The three tests in `describe('POST /api/firewall/ips')` and the two in `describe('Error Handling')`
that post to `/ips` **do** change, correctly — they are about the endpoint whose contract changed.
`api.test.ts:72` asserting `INVALID_IPV4` must keep passing (that is ruling 3 working).

Those tests also need a publisher. Use a simple in-file fake for now; spec 08 builds the proper
reusable `FakeCommandPublisher` fixture.

## Constraints

- `npx tsc --noEmit` clean; no `any`; explicit return types on every function.
- **No test may require a live broker.** Every test in this spec uses a test double.
- Domain and application layers import nothing from `amqplib`.
- Error codes callers depend on must not change: `INVALID_IPV4`, `VALIDATION_ERROR`.
- Do not touch the domain, port, GET, DELETE or PATCH flows beyond the seeding repair above.

## Acceptance criteria — commands

> **How to report these.** Reproduce this checklist **filled in** inside your
> `docs/AI convestion.txt` entry, with the **actual command output pasted** under each item. A tick
> on its own is a claim, not evidence. Never tick an item you did not run *this pass*.
>
> Leave the boxes below unticked; this file is the contract and stays clean for re-runs.

- [ ] **1.** From `node-service/`: `npx tsc --noEmit` produces no output and exits 0.
- [ ] **2.** From `node-service/`: `npm test` exits 0. **Paste the arithmetic**: 166 before, −11
      (deleted `AddIpRulesUseCase.test.ts`), +N new, = the number now. A bare "tests pass" does not
      satisfy this.
- [ ] **3.** `grep -rn "amqplib" src/` returns matches **only** under
      `src/adapters/out/messaging/`. Not in `application/`, not in `domain/`, not in `main/index.ts`
      beyond importing the adapter class.
- [ ] **4.** `grep -rn "AddIpRulesUseCase" src/ tests/` returns **no matches** — the file, its test
      and every import of it are gone.
- [ ] **5.** A supertest test proves a valid request returns **202** and a body containing an
      `operation_id` that parses as a UUID. Paste the test name and result.
- [ ] **6.** A supertest test proves a **malformed IPv4** returns **400** with code `INVALID_IPV4`
      **and** that the fake publisher recorded **zero** publish calls. Both halves, or the criterion
      is unmet.
- [ ] **7.** A supertest test proves a publisher that throws produces **503** with code
      `MESSAGE_BROKER_UNAVAILABLE`, and that the response body **does not contain** the broker URL,
      the word `amqp`, or any stack frame. Paste the actual body.
- [ ] **8.** `git diff` on `tests/integration/adapters/in/http/api.test.ts` shows the four seeding
      tests (lines ~159/182/199/231) changed **only in their setup**, with every original assertion
      intact — no deleted assertion, no `skip`/`xfail`, no loosened expectation, no narrowed input.
      Paste the diff for at least one of them.
- [ ] **9.** The publisher opens **one** connection and **one** confirm channel for many requests. A
      unit test against a mocked `amqplib` asserts `connect` was called once across N publishes
      (N ≥ 3). Paste the assertion and result.
- [ ] **10.** Publication uses a **confirm** channel and awaits confirmation:
      `grep -n "createConfirmChannel\|waitForConfirms" src/adapters/out/messaging/` returns matches,
      and a test proves a **negative/failed confirm** produces 503 rather than 202. A publish that
      reports success without waiting is the exact failure Task 2 is guarding against.
- [ ] **11.** Messages are persistent: `grep -n "persistent" src/adapters/out/messaging/` shows
      `persistent: true` on the publish call.
- [ ] **12.** `close()` is wired to both `SIGTERM` and `SIGINT` in `src/main/index.ts`
      (`grep -n "SIGTERM\|SIGINT" src/main/index.ts`), and a unit test proves `close()` is safe to
      call when `connect()` never succeeded.
- [ ] **13.** `npm run lint` exits 0 and `npm audit` runs — paste the full output including the
      `amqplib` result. Note any new finding; do not silently accept one.
- [ ] **14.** `grep -rn "randomUUID" src/` shows the id comes from `node:crypto`, and
      `grep -n '"uuid"' package.json` returns **no match**. Also `grep -n '@types/amqplib'
      package.json` returns **no match** — `amqplib` v2 bundles its own types, so this spec adds
      **zero** new Node dependencies.
- [ ] **15.** Validation strictly precedes publication: a test sends an array whose **third** element
      is malformed, and asserts 400 **and** zero publish calls. First-element rejection would pass by
      accident; this one cannot.
- [ ] **16.** `docs/AI convestion.txt` explains the 201→202 contract change, why `user_id` is in the
      payload, how the four seeding tests were repaired, and the `domain/errors/` placement
      trade-off for `ServiceUnavailableError`.
- [ ] **17.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item.

## If blocked

You need **no live broker** for any criterion here — every test uses a double or a mock. If
`amqplib`'s types fight the confirm-channel API, prefer `waitForConfirms()` on the channel over the
per-publish callback form; both satisfy criterion 10.

If the four seeding tests turn out to need more than a `saveMany` call, **do not weaken them** —
record what you found in `ralph/fix_plan.md` under "Notes" and solve it in the setup, not the
assertions. Only use "Blocked" if criteria 1–17 cannot be met at all.
