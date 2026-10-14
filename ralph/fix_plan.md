# fix_plan.md — the work queue (Project 7)

Ordered. Take the **first unchecked item only**, do it fully, check it off, commit.

Plan of record: `docs/plans/project7-ralph-plan.md`. Project 6's completed queue is kept as an
execution record at `ralph/archive/project6-fix_plan.md`.

Order follows the Project 7 brief's own task numbering (0 → 1+2 → 5 → 3 → 4 → 6), with Task 5 split
across two specs because its bullets fall on two different services, and the Node half runs
immediately after the Node producer so the new behavior is protected before Python is touched.

Promises must be emitted **wrapped in tags** — `<promise>PHRASE</promise>`. A bare phrase does not
terminate the loop.

- [x] **06** — Task 0: broker settings in both validated configs → `ralph/specs/06-task0-broker-config.md`
      Promise: `<promise>BROKER-CONFIG-COMPLETE</promise>` — done 2026-08-23, all 16 criteria
      verified by command (see `docs/AI convestion.txt`, "RALPH SPEC 06" entry).
- [x] **07** — Tasks 1+2: the Node producer → `ralph/specs/07-task1-2-node-publisher.md`
      Promise: `<promise>PUBLISHER-COMPLETE</promise>` — done 2026-08-23, all 17 criteria
      verified by command (see `docs/AI convestion.txt`, "RALPH SPEC 07" entry).
- [x] **08** — Task 5, Node half: publisher tests → `ralph/specs/08-task5-node-tests.md`
      Promise: `<promise>NODE-TESTS-COMPLETE</promise>` — done 2026-10-14, all 15 criteria
      verified by command (see `docs/AI convestion.txt`, "RALPH SPEC 08" entry).
- [x] **09** — Task 3: the Python consumer → `ralph/specs/09-task3-python-consumer.md`
      Promise: `<promise>CONSUMER-COMPLETE</promise>` — done 2026-10-14, all 18 criteria met by
      command (see `docs/AI convestion.txt`, "RALPH SPEC 09" entry and its follow-up addendum).
- [x] **10** — Tasks 4+5: happy flow and the Python integration test → `ralph/specs/10-task4-happy-flow.md`
      Promise: `<promise>HAPPY-FLOW-COMPLETE</promise>` — done 2026-10-14. Criterion 3 ruled by the
      user (Reading A, see Questions); all 16 re-verified by command, and criterion 12's human half
      observed by the user in the CloudAMQP UI and psql. See `docs/AI convestion.txt`, "RALPH SPEC 10"
      entry and "SPEC 10 REVIEW" entry.
- [x] **11** — Task 6 + close-out: architecture, security audit, docs → `ralph/specs/11-task6-closeout.md`
      Promise: `<promise>PROJECT7-COMPLETE</promise>` — done 2026-10-14. 22 criteria checked by
      command (see `docs/AI convestion.txt`, "RALPH SPEC 11" entry). The audit found and fixed one
      real bug (IPv4 trailing newline accepted by Python). Criterion 20 is met for every commit the
      loop made, not literally for the branch: human commit `c64d99c` is not Conventional.

---

## Human prerequisites

Spec 10 **cannot run** until these are done by a person. Specs 06–09 are written to be fully
verifiable without them.

**All four are done as of 2026-08-20**, verified in the management UI:

- [x] Direct, durable exchange `firewall.commands` exists in CloudAMQP — `direct`, `durable: true`
- [x] Durable queue `noammazouz.rules` exists — `classic`, `durable: true`
- [x] Queue bound to the exchange with routing key `noammazouz.rule.create`
- [x] Real `CLOUDAMQP_URL` present in the **root** `.env.dev` — verified present and correctly
      gitignored. Never copy it into `.env.example`.
- [x] **Production** queue `noammazouz.rules.prod` (`classic`, `durable: true`, no arguments beyond
      `x-queue-type`) bound to `firewall.commands` with key `noammazouz-prod.rule.create` — created
      by the user 2026-10-14; the exchange's bindings list shows both queues. The 28-day expiry below
      applies to it too, and nothing has consumed from it yet.

⚠️ **A stray `{"test": 1}` message is already sitting in the queue** (`Ready 1`), hand-published
during setup. It will reach the consumer *before* any real command and will fail validation. Expected
and correct — see spec 10, criterion 8a. Do not treat it as a bug in the consumer.

⚠️ **The queue expires after 28 days idle** (CloudAMQP operator policy `zmwpncyb-max-length`,
`expires: 2419200000`). Nothing in the code declares the queue or the binding, so if they vanish,
publishing still succeeds and confirms while nothing is delivered. Re-create both in the UI.

**The vhost is private** (plan ruling 7): the URL's user and vhost are the same string, CloudAMQP's
per-instance convention, so `gerbil.rmq.cloudamqp.com` is shared *infrastructure* but the vhost is
yours alone. No other student can see or bind into it, so there is no prefix collision to check for.

Still: never delete, purge or unbind topology you did not create. A queue or binding in there was set
up by hand through a management UI the loop cannot reach.

## Blocked

Nothing yet. Append here when an item cannot proceed: what you tried, the exact error, and what you
believe is needed. Then stop **without** emitting a completion promise.

## Questions

Append here when a brief is genuinely ambiguous and the reading changes the structure of
the work. Continue with the rest of the spec rather than guessing.

- **RESOLVED 2026-10-14 - the user chose Reading A.** "Unset" means "needs no broker": the test
  passes against an unreachable placeholder URL. Reading B was rejected because every way to do it
  (optional URL, insecure default, validation-skip flag) weakens spec 06's fail-fast rule, and the
  last two are security holes. Spec 10's criterion 3 now states the placeholder-URL check.
- **Spec 10, criterion 3 (2026-10-14) - needs a human ruling before item 10 can be checked off.**
  The criterion says the new integration test "passes with `CLOUDAMQP_URL` unset". That cannot
  be true of ANY integration test: `CLOUDAMQP_URL` is a required `SecretStr` with no default
  (spec 06, deliberately), and `db_session` -> `bootstrap()` -> `load_settings()` halts without
  it. Verified: with it removed, all 7 integration tests error at setup with
  `CLOUDAMQP_URL: Field required`, the 6 old ones included. What I proved instead is the
  intent - the test needs no *broker*: it passes against an unreachable
  `amqps://nobody:placeholder@127.0.0.1:1/none`, and `tests/integration/` contains no
  `aio_pika` / `connect_robust`. Everything else in the spec (1-2, 4-16) was met by command.
  Reading A: the criterion means "no broker" -> check item 10 off and emit
  `HAPPY-FLOW-COMPLETE`. Reading B: it literally means unset -> the settings would need an
  integration-only escape hatch, which re-opens ruling-level config decisions. Recommend A.
  The promise was NOT emitted and the box is left unchecked pending your answer.

## Notes for the next iteration

Use this for findings that outlive one pass — a surprising API, a command that needed different flags
on Windows, a fixture that had to be shaped a particular way.

### From the dev/prod separation work (2026-10-14)

- **`scripts/test-all.ps1` leaves `.env.dev` in the calling terminal.** `Import-EnvFile` uses
  `Set-Item Env:...` and never restores, so after `.\scripts\test-all.ps1` the terminal holds
  `ENV=dev`, `POSTGRES_*`, `CLOUDAMQP_URL`, `RABBITMQ_*`. Real env vars beat both dotenv and
  pydantic-settings' env files, so a service started next **in the same terminal with the
  `.env.prod` files** runs as dev, consistently, and no start-up check fires (every value is a dev
  value). Observed: a real-file check printed `prod -> dev firewall_dev` until the vars were cleared.
  **Fixed the same day:** `Import-EnvFile` records each variable's previous value (or "unset") on
  first touch, and a `finally` around `Invoke-AllSuites` restores them and the caller's directory.
  No `exit` runs before the restore - the suites return early and the script exits last.
  `test-all.sh` never had the problem: `./scripts/test-all.sh` runs in a child shell.

### From the spec 06 review (2026-08-23) — read before specs 07 and 09

- **`CLOUDAMQP_URL_REDACTED` is safe to log again; it was not.** Spec 06's first
  implementation reassembled the *parse result* (Node `toString()`, Python `urlunsplit`).
  Both parsers only see a userinfo section after a `//` authority, so a one-character typo
  — `amqps:/user:pw@host/vhost` — left the credential in `.path` and the "redacted" value
  printed the password verbatim. Now rebuilt from **individually named components** on both
  sides, returning the fixed placeholder `<unparseable CLOUDAMQP_URL>` when no host is
  parsed. **Use `CLOUDAMQP_URL_REDACTED` for every log line; never construct your own.**
- **The related risk is still open and is spec 11's to close.** `amqplib` and `aio-pika`
  connection errors can embed the raw URL in their message text. The fix above does *not*
  cover that path. Specs 07 and 09 must not forward raw client exception text into a log
  line or an HTTP response — log the redacted value plus your own message instead.
- **A redaction test that only feeds a well-formed URL proves almost nothing.** Spec 06's
  criterion 12 asked exactly that and passed while the leak was live. Assert the output
  **equals** the expected string, not merely that it lacks the password — a weaker
  assertion passes on a partial echo. Both suites now cover the malformed shapes.
- **When both services implement the same thing, diff their behaviour on the same inputs.**
  Node and Python disagreed on a passwordless URL (Node invented `:****`) and nothing
  caught it, because each suite only tested its own side. They are byte-identical now.

### From spec 10 (2026-10-14) — read before spec 11

- **Python is now 114 tests: 107 unit + 7 integration; total 332** (218 Node). Measure, do not copy.
- **The end-to-end run worked on the first try.** 202 -> consumer -> row, same `operation_id`
  (`877ceaea-...`) in the HTTP body and the Python logs. Restart survival proven too: a request
  published with no consumer running (202, 0 rows) was delivered on reconnect (`82b4941b-...`).
- **Boundary 2 (CloudAMQP UI) and the database view were observed by the user on 2026-10-14**
  (`b9e51019-...`: Ready=1 with no consumer, payload read with "Nack requeue true", then consumed,
  row 233 seen in psql and deleted). See the "SPEC 10 REVIEW" log entry.
- **Still open for spec 11:** the Node log carries no `operation_id` (see below).
- **Spec 11 docs sweep: `docs/TESTING.md` "Test Categories" is pre-Project-7 rot.** It still
  documents the deleted `AddIpRulesUseCase`, says `POST /ips` "adds IPs" (it now returns 202 and
  publishes), and its per-file counts are wrong (measured 2026-10-14: IPv4Address 20, Domain 21,
  Port 11, RemoveRulesUseCase 4; PublishIpRulesUseCase 5 is missing). Re-measure every group
  with `jest --json` before rewriting it.
- **`python -m main` on the host needs `PYTHONPATH=src`** (the Dockerfile sets it; pytest gets it
  from `pyproject.toml`). Spec 10's command block omits it. AGENT.md's "src/ must be on sys.path"
  covers it in prose; spec 11 may want a runnable line in the README.
- **The Node log has no `operation_id`.** The request log line is `{method, path, ip}`; the id
  exists only in the 202 body and, from Python onward, in the consumer logs. Not a spec 07
  requirement and not a bug, but a reader following one request through *logs alone* cannot
  join Node to Python. Spec 11 / Phase 8 decision (a logger call in `IpController`).
- **The original stray `{"test": 1}` is gone** - the spec 09 container run consumed it. For
  criterion 8a it was re-published through the real exchange; the consumer rejected it
  (`INVALID_MESSAGE`, `requeue=False`) and carried on. Faithful, but not the same message.
- **The Windows `bash` on PATH is the WSL stub**, which fails ("WSL 1 is not supported") and has
  no docker. `test-all.sh` runs with `C:\Program Files\Git\bin\bash.exe`; or use `test-all.ps1`.
- **The integration test refuses to run against a pre-existing row** (asserts absence first) so
  its cleanup can never delete data it did not create. Keep that pattern for any new
  integration test whose handler path inserts by a natural key.
- **`pip-audit`: no known vulnerabilities. `npm audit --omit=dev`: 0.** Dev-only 27 (24 moderate,
  3 high) unchanged - spec 11's ruling.

### From the spec 09 review (2026-10-14) — read before specs 10–11

- **Python is now 113 tests: 107 unit + 6 integration** (spec 09's 111 plus 2 regression tests).
- **Fixed: a deeply nested body escaped `handle_message` un-nacked.** `extract_operation_id` runs
  before the handler's `try`, and `json.loads` raises `RecursionError` on ~200k nested brackets
  (~400 KB, far under RabbitMQ's limit). The message was neither acked nor nacked, so it held a
  prefetch slot; ten would stall the consumer. Node cannot produce such a body — the threat is
  anyone else with broker access. Pydantic's parser was checked and already rejects it cleanly
  (`INVALID_MESSAGE`). Rule for spec 10/11: **anything `handle_message` calls before its `try`
  must never raise.**
- **Still open (spec 11):** no cap on message body size or `len(values)`. A size check before
  parsing would make oversized bodies cheap to reject, but it is a contract decision, not a fix.

### From spec 09 (2026-10-14) — read before specs 10–11

- **Python is now 111 tests: 105 unit** (57 + 48 in `test_rabbitmq_{messages,handler,consumer}.py`)
  **+ 6 integration**, all run together against the real dev database. Measure, do not copy.
- **Phase 8 follow-up: `requeue=False` is provisional.** `handle_message` nacks every failure
  without requeue, so a *transient* failure (database briefly down → `OperationalError`) drops
  the message instead of retrying it. Phase 8 must split transient (retry with a bound) from
  deterministic (`INVALID_IPV4`, `INVALID_MESSAGE`, `USER_NOT_FOUND` → dead-letter exchange).
- **⚠️ Running the Python container consumes REAL messages.** `.env.dev` carries real CloudAMQP
  credentials, so `docker compose ... up python-rule-service` connected, passed the passive
  queue check, and consumed one message already sitting in `noammazouz.rules`. It failed
  validation (`INVALID_MESSAGE`, `operation_id=None` — not our publisher's shape, probably a
  hand-published test message) and was **nacked with `requeue=False`, i.e. dropped**. It cannot be
  recovered (no DLQ). Check the queue in the management UI before starting the container again.
  The log now carries the failing field *paths* (`detail=`) so a rejected message is diagnosable.
- **Real-broker evidence now exists**: against CloudAMQP the container logged
  `consumer.started broker=amqps://<user>:****@... prefetch=10 queue=noammazouz.rules`, and
  `docker compose stop` exited 0 in ~2 s with `service.stopped`. Binding / routing-key agreement
  with Node's publisher is still spec 10's to prove end to end.
- **`aio_pika.connect_robust()` is not cancellation-safe at start-up.** It returns the connection
  only once connected, so an attempt abandoned mid-way orphans a reconnect task that swallows
  cancellation and retries every 5 s forever — the process printed `service.stopped` and never
  exited. `consumer.py` builds `aio_pika.RobustConnection` directly and stores it *before*
  `connect()` so `stop()` can close it. Do not "simplify" back to `connect_robust`;
  `test_shutdown_during_a_hanging_connect_...` guards it (it hangs, rather than fails cleanly,
  if reverted).
- **aio-pika and aiormq log the broker URL through stdlib `logging`** (user, host and vhost
  visible, password masked) and interpolate raw exception text into warnings. `consumer.py`
  silences both loggers and logs its own redacted lifecycle events. **Spec 11's Sensitive Data
  row should confirm nothing re-enables them** (e.g. a future `logging.basicConfig(level=DEBUG)`).
- **Ctrl+C evidence is real now**: `python -m main` through the real `wait_for_database` (dev
  Postgres up) with a silent-socket broker exited 0 after a real `CTRL_C_EVENT`; the Linux
  container path exited 0 on `docker compose stop`. (The first pass had stubbed the DB wait
  because Docker was down — that was a PROMPT.md violation and has been redone.)
- **New medium/low findings:** no upper bound on `len(values)` or value length (Node bounds
  neither) — medium, a policy decision for spec 11; `consumer.connection_lost` also fires once on a
  failed *first* connect (harmless noise).
- **Tests drive async code with `asyncio.run`**, not an async pytest plugin — none is installed
  and none was added. Keep it that way unless a spec adds one deliberately.
- **A real Ctrl+C harness broadcasts to the whole console** and killed the shell's own command
  chain on the first run; run such a harness as the *last* command in a call, alone.
- **`CHANGELOG.md` is spec 11's** (criterion 13, with the 201→202 breaking change) — specs 06–09
  deliberately add nothing to it.

### From spec 08 (2026-10-14) — read before specs 09–11

- **Node is now 218 tests across 17 suites** (186 + 32 in `ipPublishing.test.ts`); **Python is
  63** (57 unit + 6 integration). `README.md`, `AGENT.md`, `docs/TESTING.md` and both
  `scripts/test-all.*` were corrected to these in the spec 08 review (2026-10-14). Measure with
  `npm test` / `pytest`, do not copy a number from a doc.
- **`FakeCommandPublisher` is a shared fixture now** (`node-service/tests/fixtures/`). It records
  a command even when it then fails, so a 503 test can prove a publish was *attempted*. Specs
  09–10 are Python and do not need it.
- **⚠️ `npm audit` is no longer "4 moderate, all esbuild".** It reports **15 (8 moderate, 5 high,
  2 critical)**, with **3 that ship to production**: `proxy-addr` (critical, IP spoofing via
  express), `qs` (via express/body-parser) and `ip-address` (via `express-rate-limit`).
  No spec touched a dependency, so this is the advisory database moving. **Resolved in the spec 08
  review (2026-10-14), at the user's request:** `npm audit fix` (no `--force`, lockfile only,
  `package.json` untouched) took `npm audit --omit=dev` to **0**. What remains is dev-only
  (27: 24 moderate, 3 high, 0 critical — jest's transform chain, `braces`, `esbuild`,
  `sprintf-js`) and needs `--force` major bumps; spec 11 rules on those. The app sets no
  `trust proxy`, so the `proxy-addr` advisory was not reachable as configured anyway.
- **The literal criterion-6 grep (`grep -rn "amqplib\|CLOUDAMQP" tests/`) can never be empty.**
  Spec 06's config tests (`env.test.ts`, `fixtures/env.ts`) use `CLOUDAMQP_URL` with fake values,
  and spec 07's adapter test mocks `amqplib` on line 1. What the criterion really means is "no test
  opens a real connection" — scope the grep to the HTTP/application side, as the spec 08 log does.
  Spec 08's criterion 6 now states the scoped grep. Anyone writing spec 10/11's equivalent check
  should scope it the same way.
- **A mutation test is only informative about the tests it can reach.** Publish-before-validate
  turned 11 tests red, but the unsupported-mode and request-shape tests stayed green — correctly,
  because Zod rejects those in the controller before the use case runs. The spec 08 review then
  mutated `addIpSchema` too, and every unsupported-mode test went red (see the log). Spec 08's
  criterion 12 now requires both mutations.
- **Under Zod 4, `z.any()` still rejects a MISSING key.** Loosening a field to `z.any()` does not
  make it optional; use `.optional()` when a mutation needs to let an absent field through.
- **`waitForConfirms()` per-request precision is still open** (carried from spec 07). A test
  double cannot exercise it — it needs a real shared channel — so it is not covered. Phase 8.

### From the spec 07 review (2026-08-24)

- **`npm run lint` exits 0 again — keep it that way.** It had been failing for two specs
  (584 problems) because `core.autocrlf=true` + no `.gitattributes` + prettier's
  `endOfLine: "lf"` are mutually incompatible on Windows. Fixed in `e191f00` with a
  committed `.gitattributes` (`* text=auto eol=lf`) plus a one-time format pass.
  **Criterion 13 is now a real signal, not noise** — if lint fails in specs 08–11,
  something actually broke. 5 warnings remain and do not fail the build.
- **`RabbitMqCommandPublisher.close()` now converts its own errors** to
  `ServiceUnavailableError`, like `connect()` and `publish()` already did. Before, it
  propagated amqplib's raw error and the only thing preventing a credential leak was
  that its single caller discarded it. Do not "simplify" that `catch` away.
- **⚠️ Residual leak path for spec 11: `reportFatal` in `main/index.ts` writes a full
  stack to stderr** for any `uncaughtException` / `unhandledRejection`. If a raw amqplib
  error ever reaches it, whatever that error's text contains goes to the log. Not
  introduced by spec 07 and not reachable through any handled path today — but it is the
  one place raw error text still escapes, so spec 11's Sensitive Data row should check
  it deliberately rather than assume the adapter's conversions cover everything.
- **⚠️ The adapter never listens for connection-level `error` / `close` events.** If
  CloudAMQP drops the connection mid-life, `this.connection` and `this.channel` stay
  non-null, later publishes fail in a confusing place, and an unhandled `error` event
  can take the process down through the path above. Reconnection behaviour is Phase 8's
  subject; flagging it here so it is a known gap rather than a surprise.
- **`waitForConfirms()` waits for every outstanding confirm on the shared channel**, not
  just the caller's message. Under concurrent requests one nacked message can reject an
  unrelated in-flight publish, turning it into a 503 whose own message was fine. It fails
  safe (never a false 202) and spec 07 explicitly permitted this form, so it was left
  alone — but if spec 08 wants per-request precision, the per-publish callback form of
  `channel.publish` is the fix.

### Carried in from the Project 6 loop (2026-08-19)

- **The prose-vs-checkbox failure mode happened three times** before being named as a rule: *if a
  spec states a requirement, it needs a numbered box; if it has no box, assume it will not happen.*
  Now stated directly in `PROMPT.md` rather than left to each spec author to remember.
- **`node-service`'s `npm audit` carries a pre-existing moderate finding** (`esbuild` via
  `drizzle-kit`, dev tooling only). Project 6 correctly left it alone because it never touched Node.
  **Project 7 does touch Node**, so that exemption no longer applies — spec 11 owns the ruling.
- **`main/boundary.py` is the Python service's conversion point** for raw external input into trusted
  domain objects (`parse_ip_values` for IPs). The queue consumer is exactly the "future consumer"
  that note anticipated: reuse `parse_ip_values`, do not reimplement the conversion in the adapter.
- **The non-empty check for `values` lives inside `AddIpRulesUseCase.execute`**, not in
  `main/boundary.py` — `parse_ip_values([])` returns `[]` without raising. A caller that builds
  `IPv4Address` objects itself is still protected against an empty batch by the use case.
- **Integration tests do not load environment variables themselves.** The process running pytest must
  already have `ENV`, `POSTGRES_*`, `DB_HOST`, `DB_PORT` set, or every integration test fails on
  settings validation rather than on a connection error.
- **Test-file basenames must stay globally unique** under `tests/` — there is no `__init__.py`
  anywhere, so pytest derives module names from the basename alone and two files sharing one fail
  collection. Likewise keep `tests/` subdirectory names disjoint from top-level names under `src/`.
- **Integration test fixture data is hardcoded and must stay unique** under
  `UniqueConstraint("user_id", "type", "value")`. Already taken: IPs `203.0.113.21`–`.25`, port
  `58080`, and `NONEXISTENT_USER_ID = 999_999_001`. Pick fresh values for any new integration test.
- **Every integration test cleans up via `try/finally`**, deleting by the id `save_many` returned.
  There is no session-level teardown; each test owns its own rows. Keep that pattern.
- **`updated_at` has `server_default` but no `onupdate`** — it will not refresh on UPDATE. Still
  harmless: nothing in either service updates a rule. Revisit when an update path exists.
- **`Base.metadata.create_all()` is a silent trap.** It now succeeds and builds a `users` table with
  only an `id` column, unlike the real one. Never call it — tests run against the real dev schema.

### From spec 11 (2026-10-14) - carried into Phase 8 / later

- **Phase 8 owns the failure path.** Today `handler.py` does `nack(requeue=False)` for every
  failure (provisional): no retry, no dead-letter queue. Poison messages are dropped, not parked.
- **Single writer holds for Add IP only.** Node still writes domains, ports, DELETE and PATCH
  synchronously; moving them behind the queue is future work.
- **`X-User-Id` is a trusted, unauthenticated header (High, out of scope).** Anyone who can reach
  Node can publish rules for any user. Needs real authentication before this is exposed.
- **Queue max-length overflow behaviour is unconfirmed.** Check in the CloudAMQP UI what
  `noammazouz.rules` does when full (drop-head vs reject-publish) before relying on confirms.
- **Unbounded sizes:** `values` has no maximum length and the key / value length is unbounded in a
  log field. Add a cap with the Phase 8 work.
- **Rate limiter runs after `express.json()`** (`server.ts:47` vs `:49`): bodies are parsed before a
  request is counted. Low; and `trust proxy` is not set, so behind a proxy every caller shares one IP.
- **`docs/TESTING.md` "Adding New Tests" still uses pre-restructure `FireWall/__tests__` paths.**
  Not touched by this project; fix when next editing that file.
- **Python `re`: `$` matches before a trailing newline.** Use `fullmatch` for every validator
  (fixed in `IPv4Address.is_valid`, commit `483cc7a`). When two services validate the same input,
  diff them on the same adversarial inputs - JS and Python regexes are not interchangeable.
- **Dev-only `npm audit` (27: 24 moderate, 3 high) is deferred by ruling**, not forgotten: roots are
  `drizzle-kit`, `nodemon`, `ts-jest`/`jest`; all are devDependencies and `npm audit --omit=dev` is 0.