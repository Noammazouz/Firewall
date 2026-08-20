# Spec 06 — Task 0: broker settings in both validated configurations

**Completion promise:** emit literally `<promise>BROKER-CONFIG-COMPLETE</promise>` — the tags are
required, a bare phrase does not terminate the loop. · **Max iterations:** 20

**Depends on nothing.** This is the first spec of Project 7.

## Why this exists

The brief, Task 0: *"Add `CLOUDAMQP_URL`, `RABBITMQ_EXCHANGE`, `RABBITMQ_QUEUE` and
`RABBITMQ_ROUTING_PREFIX` to the validated configuration"* and *"Queue and routing configuration must
come from the validated configuration rather than scattered hardcoded strings."*

Nothing in this spec connects to RabbitMQ. It makes the settings **exist, validate, and be reachable
from both services** so specs 07 and 09 can consume them. You do not need a live broker, and you must
not require one.

## What goes where — and why the root env file

All four settings go in the **root** `.env.dev` / `.env.prod` / `.env.example`, alongside
`POSTGRES_*`. Not in `node-service/.env.*`, not in `python-rule-service/.env.*`.

The credential argument is the obvious one. The stronger one is agreement: **the exchange, queue and
routing prefix must be byte-identical in both services.** A producer publishing to `firewall.commands`
with key `noammazouz.rule.create` and a consumer bound to anything else is a silent black hole — the
publish succeeds, the broker confirms, and nobody ever receives it. Two copies in two service env
files is two chances to drift into that state with no error anywhere.

Both compose files already load the root file into both services via `env_file:`, so no compose
plumbing is needed for the values themselves — **but verify it rather than assuming**, and check the
`environment:` blocks do not shadow them.

## Values

| Setting | Value | Notes |
|---|---|---|
| `CLOUDAMQP_URL` | `amqps://user:pass@host/vhost` | **Secret.** Placeholder only in `.env.example`. |
| `RABBITMQ_EXCHANGE` | `firewall.commands` | direct, durable — shared by the class |
| `RABBITMQ_QUEUE` | `noammazouz.rules` | durable, this student only |
| `RABBITMQ_ROUTING_PREFIX` | `noammazouz` | routing key is `<prefix>.rule.create` |

The routing key is **derived** from the prefix in code, not stored as a fifth env var. One source of
truth; the brief names the prefix as the configured thing.

## Node — `node-service/src/main/env.ts`

Follow the pattern already in this file, do not invent a new one.

**The trap, and it will turn all 166 tests red if you miss it:** `env.ts` parses at import time, and
every test imports it transitively through `server.ts`. That is exactly why `POSTGRES_USER`,
`DB_HOST` and the rest are `.optional()` at parse time and narrowed later by `requireDatabaseParts`
(see the comment at `env.ts:72-76`). `CLOUDAMQP_URL` gets the same treatment.

- `CLOUDAMQP_URL`: `z.string().min(1).optional()` — never a `.url()` check that would reject a valid
  `amqps://` form, and never required at parse time.
- The other three: give them the documented defaults above via `.default(...)`, so a developer who
  has not configured anything still gets a coherent, non-empty exchange/queue/prefix.
- Add a `requireBrokerSettings(parsed)` narrowing function beside `requireDatabaseParts`, throwing —
  **not** `process.exit` — with a message naming what is missing. The reasoning at `env.ts:142-152`
  applies unchanged: exiting from inside a getter makes reading a field able to kill the process.
- Expose on `AppConfig`: `RABBITMQ_EXCHANGE`, `RABBITMQ_QUEUE`, `RABBITMQ_ROUTING_PREFIX`,
  `RABBITMQ_ROUTING_KEY` (derived), a `CLOUDAMQP_URL` getter, and **`CLOUDAMQP_URL_REDACTED`**.
- `CLOUDAMQP_URL_REDACTED` must be built by **masking the userinfo segment of the parsed URL**, not
  by a regex over the whole string. Same principle as `buildRedactedDatabaseUrl` at `env.ts:213-217`:
  the password is never placed into the output, so no pattern can fail to match and leak it. Node's
  `URL` class parses `amqps://` fine — set `.password = ''` or rebuild from parts.

## Python — `python-rule-service/src/main/settings.py`

- `CLOUDAMQP_URL: SecretStr` — `SecretStr`, matching `POSTGRES_PASSWORD` at `settings.py:41`, so its
  repr is `**********` and it cannot leak through a logged settings object, a traceback frame, or
  `model_dump()`.
- `RABBITMQ_EXCHANGE`, `RABBITMQ_QUEUE`, `RABBITMQ_ROUTING_PREFIX`: `str = Field(min_length=1)` with
  the documented defaults.
- A `RABBITMQ_ROUTING_KEY` plain property returning `f"{self.RABBITMQ_ROUTING_PREFIX}.rule.create"`.
- A `CLOUDAMQP_URL_REDACTED` plain property. **Plain `@property`, not `computed_field`** — the
  comment at `settings.py:85-87` explains why: a `computed_field` is serialized by `model_dump()`,
  which is exactly where a secret must not reappear.

`Settings` is `frozen=True` and the unit tests construct it with kwargs. Adding required fields with
no default will break the existing `tests/unit/test_settings.py` constructions — **update those
constructions, do not give the secret a default value to dodge the failure.**

## Constraints

- **No secret in git.** `.gitignore` already covers `.env.*` with `!.env.example`. Verify, do not
  assume. `.env.example` gets `CLOUDAMQP_URL=amqps://user:password@host/vhost` as a placeholder.
- **No connection code.** No `amqplib`, no `aio-pika`, no dependency installed in this spec. Specs 07
  and 09 own that.
- **No hardcoded queue/exchange strings anywhere outside the config modules.**
- Update both `.env.dev` files' *documentation* — the header comments in `.env.example` explain the
  root-vs-service split; extend them to say why the broker settings are shared rather than
  per-service.

## Acceptance criteria — commands

> **How to report these.** Reproduce this checklist **filled in** inside your
> `docs/AI convestion.txt` entry, with the **actual command output pasted** under each item. A tick
> on its own is a claim, not evidence. Never tick an item you did not run *this pass*.
>
> Leave the boxes below unticked; this file is the contract and stays clean for re-runs.

- [ ] **1.** From `node-service/`: `npx tsc --noEmit` is clean and `npm test` still passes **with no
      `CLOUDAMQP_URL` set in the environment at all**. Paste the pass count. This is the criterion
      that proves the optional-at-parse decision was actually implemented. Verify the variable really
      is absent — e.g. `env | grep -c CLOUDAMQP` returns 0 — rather than trusting that it is.
- [ ] **2.** From `node-service/`: a one-off script or `node -e` that imports the built config and
      prints `RABBITMQ_EXCHANGE`, `RABBITMQ_QUEUE`, `RABBITMQ_ROUTING_PREFIX` and
      `RABBITMQ_ROUTING_KEY` shows the four documented values, with the routing key **derived**
      (`noammazouz.rule.create`), not read from a fifth variable.
- [ ] **3.** From `node-service/`: with a fake `CLOUDAMQP_URL=amqps://u:p@h/v` set, printing
      `config.CLOUDAMQP_URL_REDACTED` shows the host and vhost and **does not contain the string
      `p`** as the password. Paste the output. Then confirm reading `CLOUDAMQP_URL_REDACTED` with the
      variable **unset** throws a named error rather than exiting the process.
- [ ] **4.** From `python-rule-service/` with env sourced: `python -m pytest tests/unit -v` exits 0
      with **no database and no broker running**. Paste the count and confirm it is ≥ 43.
- [ ] **5.** `python -c` printing `load_settings().RABBITMQ_ROUTING_KEY` outputs
      `noammazouz.rule.create`.
- [ ] **6.** `python -c` printing `repr(load_settings())` (or `model_dump()`) shows the CloudAMQP URL
      as `**********` / `SecretStr('**********')` and **never** the password. Paste the output.
      Then print `CLOUDAMQP_URL_REDACTED` and confirm the same.
- [ ] **7.** `grep -rn "CLOUDAMQP_URL" .env.example` shows a **placeholder**, and
      `git status --short` shows **no `.env.dev` or `.env.prod` staged or untracked-and-addable**.
      Additionally `git check-ignore -v .env.dev` confirms it is ignored.
- [ ] **8.** `grep -rn "firewall.commands\|noammazouz.rules\|rule.create" node-service/src python-rule-service/src`
      returns matches **only** in `node-service/src/main/env.ts` and
      `python-rule-service/src/main/settings.py`. No scattered literals — this is Task 0's explicit
      wording.
- [ ] **9.** `grep -rn "amqplib\|aio_pika\|aio-pika" node-service/src python-rule-service/src python-rule-service/requirements.txt`
      returns **no matches** — this spec adds configuration only, and a client library appearing in
      either service's source means scope leaked in from spec 07 or 09.
      **Note:** `node-service/package.json` already carries an `amqplib` entry, added manually
      outside the loop on 2026-08-20. That is expected and is **not** a failure of this criterion —
      which is why `package.json` is deliberately excluded from the grep above. Leave the entry
      alone; spec 07 owns pinning it and adding `@types/amqplib`.
- [ ] **10.** Both compose files pass the four settings into **both** services. Verify by running
      `docker compose --env-file .env.dev -f docker-compose.dev.yml config` and grepping the rendered
      output for `RABBITMQ_QUEUE` under both `backend` and `python-rule-service`, **and** confirm no
      `environment:` block shadows them.
- [ ] **11.** `python-rule-service/tests/unit/test_settings.py` still passes and was **updated, not
      weakened** — `git diff` on it shows constructions gaining the new fields, with no deleted
      assertions, no new `skip`/`xfail`, and no assertion narrowed.
- [ ] **12.** A test asserts the redaction property on **each** side — Node's `env.test.ts` and
      Python's `test_settings.py` each gain at least one test that the redacted form omits the
      password. Paste both test names and their results. Redaction that nothing tests is redaction
      that silently stops working.
- [ ] **13.** `docs/AI convestion.txt` explains what was added, why the settings live in the root env
      file rather than per-service (the drift argument, not just the secret argument), and why
      `CLOUDAMQP_URL` is optional-at-parse in Node.
- [ ] **14.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item.

## If blocked

You do not need broker credentials for any criterion here — criterion 3 uses a deliberately fake URL.
If you find yourself wanting a real one, you have drifted into spec 07. If `docker compose config`
cannot run because Docker is down, start it; if Docker genuinely cannot start, record criterion 10 as
Blocked with the exact error and complete the other thirteen — that is a partial outcome to be
written into `ralph/fix_plan.md`, not a reason to emit the promise.
