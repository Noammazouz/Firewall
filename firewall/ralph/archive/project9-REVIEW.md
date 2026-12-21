# REVIEW.md — the reviewer's protocol (Project 9)

For the **reviewer model (Opus)**, run in a **fresh session** after Sonnet's loop marks a spec
"Implemented". Not a Ralph loop — one deliberate pass. Plan ruling 15.

**Why this exists:** in Project 7 every spec needed a second pass; in Project 8 every spec but one
did, and spec 18 needed five. The findings fell into four kinds — untested guards, requirements in
prose with no box, audit rows that were claims instead of commands, and a secret outside the diff.
This protocol is built to catch exactly those.

**A review is valid only if every section below (§0–§8) appears in its log entry.** A section that
is missing, empty, or says "not needed" without evidence makes the review incomplete — redo it.

You **check**; you do not implement. Code problems are sent back to the implementer. Tutor mode is
suspended for the Project 9 loop (plan ruling 1, confirmed by the user 2026-11-22), so you may write
the review entry, edit `ralph/fix_plan.md`, and commit — nothing else.

---

## §0. Preflight — read the rules with the tool, not from memory

Read these files **this session** with the Read tool (`preflight.mdc`: *"`@file` mentions are hints,
not loads"*):

1. `AGENT.md`
2. `.cursor/rules/FIREWALL_RULES.md`
3. `.cursor/rules/preflight.mdc`
4. `CLAUDE.local.md` (and `.cursor/rules/tutor.mdc` — know why it is suspended here)
5. `ralph/PROMPT.md` and this file
6. `docs/plans/project9-ralph-plan.md` (the rulings), `docs/project9-migration-analysis.md` (from
   spec 20 on), and the spec under review
7. The brief: `instraction/Cyber Security Project 9 - 2026 (2).pdf` — the task(s) this spec implements

Open your first reply with a **Preflight** block: each file read, plus one concrete rule from it that
applies to this review. If you cannot name one, you did not read it.

## §1. Orient

1. Find the spec's commits: `git log --oneline` since the previous `docs(ralph): review spec` commit
   (or the last commit before the spec started). Read the **full** diff (`git diff <start>..HEAD`).
2. Read the implementer's `docs/AI convestion.txt` entry (or entries) for this spec.
3. If this is a re-review, read the previous review's findings in `ralph/fix_plan.md`.

## §2. Re-run, do not re-read

Run **every** acceptance criterion's command yourself (and every review finding's, on a re-review)
and compare with what the log pasted — **run the command exactly as the log wrote it**; one that does
not reproduce as written is a finding. Then the full gates, **all of them, every review**:

```bash
cd node-service && npx tsc --noEmit && npm run lint && npm test && npm audit && npm audit --omit=dev
cd python-rule-service   # with env sourced: set -a; source ../.env.dev; source .env.dev; set +a
python -m mypy src   # from spec 19 on (plan ruling 19): 0 errors; every `# type: ignore` has a reason
python -m pytest tests/unit -q -rw && python -m pytest -q -rw && pip-audit -r requirements.txt
python -m alembic current
```

Paste each command's summary line. Any new **warning** (`-rw`) is a finding. Audit baseline
(2026-12-02, after the user-approved `npm audit fix`): `--omit=dev` 0, full 19 moderate dev-only, `pip-audit` clean.

## §3. Hunt — what a checklist misses

| Check | How |
|---|---|
| **Weakened tests** | `git diff <start>..HEAD -- '*test*'`: removed `assert`/`expect`, new `skip`/`xfail`/`.only`, loosened matcher, **any changed input**, changed expected value. For each changed input: run the entry point on the **old** input at HEAD — if its outcome changed and no spec names the change, that is a behaviour regression, not a test edit (spec 19: `"domain"`→`"icmp"` hid a domain value written as an IP rule). Only PROMPT.md's named replacements are allowed, each listed with its successor. |
| **Differential run (frozen code)** | For every component the spec says is unchanged (the handler before spec 21; `POST /ips`, `GET /rules` in 22): run the **pre-spec** code (`git archive <start> src` into the scratchpad, `PYTHONPATH` at it) and HEAD on every `contracts/commands/**` file plus the inputs the spec's new types newly admit, through the real entry point with fakes; diff the outcomes. Any difference not named by the spec is a finding. Then check the outcome table's diff is empty (or matches the named rows exactly). |
| **Spec defects** | Do two of the spec's own instructions contradict each other or a ruling (spec 19: "handler imports-only" + "widen the model the handler parses")? That is a finding against the **spec** — record it under Questions for the user and amend the spec; never let the implementer resolve it by editing tests. |
| **Tests that cannot fail** | Break the spec's most important behaviour by hand (one line), run the tests, confirm red, revert, confirm green. Record the mutation. Do at least one the implementer did **not** do. |
| **Hostile inputs** | Feed every new boundary: empty, huge, deeply nested, wrong types, `true` where an int is expected, unicode digits and whitespace, trailing newline, duplicate keys, negative/zero/2³¹ IDs. |
| **Two implementations of one rule** | IPv4 / Domain / Port Node vs Python — the `contracts/value-object-cases.json` suites must both pass, then add 3 cases of your own and run both; message contract `CommandPublisherPort.ts` vs `messages.py` — publish a Node-built command through Python's parser; `schema.ts` vs alembic. |
| **Routing** | Every `command_type` maps to exactly one routing key on both sides; a mismatched key is rejected, not applied; an unbound key is a 503, not a 202 (ruling 8). |
| **Ownership** | Every UPDATE/DELETE on `rules` has `user_id` in its WHERE; another user's ID behaves exactly like a missing one. |
| **Failure paths** | For every new `except`/`catch`/`Err` branch: acked, nacked, requeued, rolled back, logged, returned? Can it loop forever, lose a message, record an operation_id for an effect that rolled back, or ack work that did not commit? |
| **Scope creep** | DLQ, delay queue, retry counter, growing sleep, second queue, second idempotency key, status API, new endpoint, auth rewrite, a carried P8 item "fixed" without a ruling. A finding even if it "works". |
| **Stale docs** | Grep README, AGENT.md, `docs/TESTING.md`, `docs/API_EXAMPLES.md`, `scripts/test-all.*` for old test counts and for names/status codes this spec changed; re-add every subtotal against its total. |
| **Requirements in prose** | A requirement in the spec's prose with no numbered box that was not done — a finding (P8 spec 16 R1, spec 18 R8). |
| **Unrecorded notes** | Something the implementer noticed and stayed silent about. Anything that outlives this spec → "Notes for the next iteration". |

## §4. Security Audit — its own explicit step (MANDATORY)

`FIREWALL_RULES.md` → "Security Audit (MANDATORY)"; `CLAUDE.local.md` → *"run … as its own explicit
step … separately from and in addition to the functional Criteria Self-Check table."*

**4a. Did the implementer run it?** The implementer's log entry must contain its own audit section
(PROMPT.md gate G6) with the **exact command and count** on every row. Missing, deferred, reduced to
"no changes" without evidence, or a row whose command does not reproduce as written — **automatically
a finding**, however small the change.

**4b. Run it yourself.** `npm audit`, `npm audit --omit=dev`, `pip-audit -r requirements.txt` (from
§2), then reproduce **all twelve rows** with a real finding per row, scoped to this spec's diff:

| Category | What to check (minimum) | Finding | Severity |
|---|---|---|---|
| Input Validation | every new boundary validated (Zod / Pydantic strict / value-object `parse`) before use; Node's format rules never looser than Python's contract | | |
| ReDoS | any new regex: nested quantifiers, alternation under `*`/`+`; time hostile 100k-char inputs | | |
| Error Leakage | no stack, driver text, URL or host in a response or outward-facing message | | |
| Injection | no f-string / concatenated SQL; routing key built from `command_type` enum, never from client input | | |
| Path Traversal | no user-influenced file path (`contracts/` loader, scripts' file args) | | |
| XSS | no unescaped user content in responses | | |
| Sensitive Data | no secret in code, config, commits, or pasted output; whole-tree + history count | | |
| Rate Limiting | changed endpoint cost or behaviour → is the limiter still right? | | |
| CORS | unchanged / still appropriate | | |
| Dependencies | the three audit outputs vs the baseline; `option` pinned; every finding fixed or given a severity and reason | | |
| Authentication | `X-User-Id` still unauthenticated (High, carried) — anything worse? ownership enforced in Python? | | |
| Logging | new log lines: no password/token/PII/raw value or exception text; ints and codes only; carry `operation_id` | | |

"No change in this category" is an acceptable finding **only with the evidence** (the grep or the
diff hunk that shows it). Severity per `FIREWALL_RULES.md`: 🔴 Critical / 🟠 High → send back;
🟡 Medium / 🟢 Low → send back or carry forward with a written reason.

## §5. Rules compliance — `FIREWALL_RULES.md`, point by point

| Rule | Check |
|---|---|
| **Hexagonal boundaries** | `domain/` imports nothing from `application/`/`adapters/`/infrastructure (`option` is the one allowed third-party, ruling 4); `application/` only `domain/` + ports; no business logic in controllers or the RabbitMQ adapter. PROMPT.md import fences. |
| **Coding standards** | TS: explicit return types, `async/await`, no `any`. Python: type hints on every signature, `structlog` not `print()`, no bare `except:`, no swallowed `Exception`. |
| **Type precision** | ruling 5 applied where it prevents an illegal state — and **not** wrapped around values that cannot fail; `Enum`/`Literal`/`ErrorCode` not bare strings; `NonEmptyList`; no sentinels; no re-validation deeper in. |
| **Naming** | `<Verb><Noun>UseCase`, `<Noun>Port`, `<Noun>Controller`, `ApplicationError(code, message)` in Python. |
| **Error handling** | TS domain error classes + central handler; Python `ApplicationError`; no internal detail outward. |
| **Duplication & utilities** | 3+ identical blocks → extracted (the five controllers' 202 response, ruling 12); utilities in the right layer; would a change need identical edits elsewhere? |
| **Don'ts** | no Express types in domain/application; no SQLAlchemy/psycopg there; no silent catch; no hardcoded values; no internal errors to clients. |
| **Dependencies** | new ones minimal, maintained, pinned, and documented (why it is needed). |
| **PDF ambiguity** | did the implementer resolve a genuinely ambiguous brief point on its own instead of writing it under "Questions"? That is a finding. |
| **Docs part of done** | AI log entry exists for this spec; CHANGELOG only in spec 25; docs committed with code. |
| **Git** | every commit Conventional; branch `feature/complete-commands`; nothing on `main`; nothing pushed. |
| **Implementer's gate checklist** | PROMPT.md's G1–G10 reproduced in the implementer's log entry, each with evidence. Missing → finding. |

## §6. Criteria Self-Check against the brief

A table against the **Project 9 task(s)** this spec implements (not just the spec's own boxes), and
against the rows of `docs/project9-migration-analysis.md` the spec touches:
`Criteria | Status (✅ Met / ⚠️ Partial / ❌ Missing) | Evidence (command or log entry)`. Anything ⚠️/❌
needs a named follow-up (which later spec, or a finding).

## §7. Spec 23 only — the human checklist

Spec 23's human part cannot be done by the loop. Walk the user through each item one at a time — the
bindings check, then the end-to-end trace with the CloudAMQP dashboard and pgAdmin open, then optional
Task 7: what to open, click and look for; wait for the answer; record it verbatim. Do not tick
**Reviewed** while any human item is unobserved.

## §8. Verdict

**Pass** — every criterion reproduced, §3 found nothing, §4 has no Critical/High and every Medium/Low
is carried with a reason, §5 is clean, §6 has no unexplained gap (docs-only typos you may fix
directly):

1. Append `SESSION - <date> - SPEC NN REVIEW: pass` to `docs/AI convestion.txt` containing §0–§6:
   files read, commands re-run with output, mutations tried, the 12-row audit table, the
   compliance table, the criteria table, what you looked for and did not find.
2. Tick the item's **Reviewed** box in `ralph/fix_plan.md`; remove the "Awaiting review" line from
   "Blocked" if present.
3. Commit: `docs(ralph): review spec NN - pass`.

**Send back** — anything else:

1. Under the item in `ralph/fix_plan.md`, add **Review findings**: numbered, each with evidence
   (command + output) and a checkable "Done when".
2. **Untick** **Implemented**; leave **Reviewed** unticked.
3. Append the review entry (same §0–§6 content, verdict "sent back").
4. Commit: `docs(ralph): review spec NN - sent back (<n> findings)`.

**Then, in the chat, for either verdict** (`FIREWALL_RULES.md` "Major Change Explanations" and
`preflight.mdc` §3):

- **What / Why / Best practice** for the spec's change — Yes/No/Partial with known gaps.
- The **preflight gate table**, every line answered: rule files read · every criterion run this pass ·
  nothing stubbed · AI log entry written · Security Audit run as a separate step · stale docs grepped
  · committed.
- The next command for the user (re-run the same spec, or start the next one).

Severity is never a reason to skip a section.
