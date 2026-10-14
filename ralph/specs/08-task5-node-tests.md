# Spec 08 — Task 5, Node half: the publisher test suite

**Completion promise:** emit literally `<promise>NODE-TESTS-COMPLETE</promise>` — the tags are
required, a bare phrase does not terminate the loop. · **Max iterations:** 20

**Depends on spec 07.** The producer must exist. Do not start until item 07 is checked off.

## Why this exists

The brief's Task 5 lists six bullets. Five are Node's:

1. *Malformed IP request returns 400 and **no RabbitMQ message is published**.*
2. *Unsupported mode returns 400 and **no RabbitMQ message is published**.*
3. *A successful publish returns 202 with `operation_id`.*
4. *Node.js HTTP/application tests can replace the `CommandPublisher` port with a test double and do
   not require a live CloudAMQP connection.*
5. *A RabbitMQ publishing failure returns 503.*

Spec 07 already proved several of these in passing. **This spec makes them a deliberate, complete,
named suite rather than a side effect** — and hardens the part that is easiest to fake.

## The part that is easy to fake, and how to not fake it

"No RabbitMQ message is published" is an assertion about **absence**. A test double that does nothing
passes it trivially, whether or not the production code is correct — including if the publisher was
never wired in at all.

So `FakeCommandPublisher` must be a **recording** double, and the tests must assert on the record:

- `tests/fixtures/FakeCommandPublisher.ts`, implementing `CommandPublisherPort` structurally.
- Records every command it receives, in order, exactly as received.
- Configurable failure: a mode where `publish` rejects with `ServiceUnavailableError`, for bullet 5.
- Exposes the recorded commands for assertion.

This mirrors the pattern Project 6 landed on in Python — `FakeRuleRepository.received_batches`, which
records every `save_many()` call as received. Same idea, same reason: assert what the code
*constructed*, not just what came back.

**The positive control that makes the negative assertions mean something:** at least one test must
assert the recorder observes **exactly one** command with the exact expected shape on the happy path.
Without it, "zero commands recorded" is consistent with a broken wiring, and every negative test in
this suite would pass against a service that publishes nothing ever.

## Coverage required

Beyond the five bullets, all with the recording double and **never** a live connection:

| Case | Expected |
|---|---|
| Valid single IPv4 (the brief's `1.1.1.1`) | 202, `operation_id` is a UUID, **exactly one** command recorded |
| Recorded command shape | `command_type: 'create_rules'`, `payload.type: 'ip'`, `payload.mode`, `payload.values`, `payload.user_id` — and **no extra fields** |
| `operation_id` in response == `operation_id` in the recorded command | they must be the same value, not merely both present |
| Malformed IPv4 (`999.1.1.1`, `01.2.3.4`, `1.2.3`, `''`) | 400 `INVALID_IPV4`, **zero** recorded |
| Malformed IPv4 in a **later array position** | 400, **zero** recorded — proves all-or-nothing |
| `mode: 'greylist'` / missing / wrong type | 400, **zero** recorded |
| `values: []` | 400, **zero** recorded |
| Missing `X-User-Id` header | 400 `VALIDATION_ERROR`, **zero** recorded |
| Publisher rejects | 503 `MESSAGE_BROKER_UNAVAILABLE`, body leaks no broker detail |

Leading-zero octets (`01.2.3.4`) are already covered by `IPv4Address`'s own unit tests — include one
here anyway, because this suite is about the *endpoint's* behavior, and the point is that the domain
rule reaches the HTTP boundary intact.

## Constraints

- **No live CloudAMQP.** That is bullet 4, and it is a requirement about the tests themselves. A test
  that opens a real connection fails this spec even if it passes.
- Do not modify production code to make a test easier. If a test is hard to write, that is
  information about the design — record it in `ralph/fix_plan.md` under "Notes".
- Do not delete or weaken anything from spec 07. If spec 07 left an inline fake in `api.test.ts`,
  replacing it with the shared `FakeCommandPublisher` fixture is expected — the assertions stay.
- Test file basenames stay unique across the suite.

## Acceptance criteria — commands

> **How to report these.** Reproduce this checklist **filled in** inside your
> `docs/AI convestion.txt` entry, with the **actual command output pasted** under each item. A tick
> on its own is a claim, not evidence. Never tick an item you did not run *this pass*.
>
> Leave the boxes below unticked; this file is the contract and stays clean for re-runs.

- [ ] **1.** `npx tsc --noEmit` clean; `npm test` exits 0. Paste the count and the delta from spec
      07's ending count.
- [ ] **2.** Bullet 1 — malformed IP → 400 **and zero recorded commands**. Paste the test name,
      the asserted status, and the asserted recorded-count assertion line.
- [ ] **3.** Bullet 2 — unsupported mode → 400 **and zero recorded commands**. Same evidence.
- [ ] **4.** Bullet 3 — success → 202 with a UUID `operation_id`. Same evidence.
- [ ] **5.** Bullet 5 — publisher failure → 503. Paste the response body and confirm it contains no
      URL, no `amqp`, no host name and no stack frame.
- [ ] **6.** Bullet 4 — **no test opens a real connection.**
      `grep -rn "amqplib\|CLOUDAMQP" tests/fixtures/FakeCommandPublisher.ts tests/integration tests/unit/application`
      returns no match, and `npm test` passes with `CLOUDAMQP_URL` **unset** (verify absence with
      `env | grep -c CLOUDAMQP` = 0). Both halves. The grep is scoped to the HTTP and application
      side on purpose: spec 06's config tests (`tests/unit/main/env.test.ts`, `tests/fixtures/env.ts`)
      legitimately feed fake `CLOUDAMQP_URL` values, and spec 07's adapter test replaces `amqplib`
      with `jest.mock` — neither opens a connection, and neither may be weakened to satisfy a grep.
- [ ] **7.** The **positive control** exists: a test asserts exactly **one** command recorded on the
      happy path, with its full expected shape. Paste it. Without this, criteria 2 and 3 prove
      nothing.
- [ ] **8.** A test asserts the `operation_id` in the 202 body is the **same value** as the
      `operation_id` in the recorded command.
- [ ] **9.** A test asserts the recorded command has **no fields beyond** the contract — the brief
      says "keep the contract intentionally small", and an extra field is a contract change that
      would break the Python consumer's strict Pydantic model in spec 09.
- [ ] **10.** A malformed value in a **non-first array position** yields 400 and zero recorded. Paste
      the input array used.
- [ ] **11.** Missing `X-User-Id` yields 400 and zero recorded.
- [ ] **12.** **Mutation test — prove the suite can fail.** Temporarily reorder
      `PublishIpRulesUseCase` so it publishes *before* validating, re-run, and confirm the
      "no message published" tests go **red**. Paste the failure output, then `git checkout` the
      file and confirm green again. A suite that cannot fail proves nothing — this is the single
      most important criterion in the spec.
      That mutation cannot reach the unsupported-mode and request-shape tests: Zod rejects those
      in the controller before the use case runs. So also weaken `addIpSchema` in
      `src/adapters/in/http/validation/schemas.ts` (loosen `mode`, then separately make it
      `.optional()`, then loosen `values`), confirm those tests go red, and `git checkout` it.
- [ ] **13.** `npm run lint` exits 0.
- [ ] **14.** `docs/AI convestion.txt` maps each of the brief's five Node bullets to the test that
      covers it, by name, and records the mutation-test result.
- [ ] **15.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item.

## If blocked

Nothing here needs a broker, a database or credentials. If a case is genuinely untestable through
supertest, test it one layer down at the use case with the same recording double, and say so in your
log entry — that is a complete outcome, not a blocked one.
