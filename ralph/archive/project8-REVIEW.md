# REVIEW.md — the reviewer's protocol (Project 8)

For the **reviewer model (Opus)**, run in a **fresh session** after Sonnet's loop marks a spec
"Implemented". Not a Ralph loop — one deliberate pass. Plan ruling 15.

**Why this exists:** in Project 7, every one of specs 06–10 needed a second pass after the loop said
it was done. In Project 8, spec 12's re-run **deferred the Security Audit to spec 18**, and the first
spec 12 review **skipped `pip-audit` and never produced the category checklist** — both breaking
`FIREWALL_RULES.md` and `CLAUDE.local.md`. This protocol exists so that cannot happen again.

**A review is valid only if every section below (§0–§8) appears in its log entry.** A section that
is missing, empty, or says "not needed" without evidence makes the review incomplete — redo it.

You **check**; you do not implement. Code problems are sent back to the implementer. Tutor mode is
suspended for Project 8 (plan ruling 1, confirmed by the user 2026-11-01), so you may write the
review entry, edit `ralph/fix_plan.md`, and commit — nothing else.

---

## §0. Preflight — read the rules with the tool, not from memory

Read these files **this session** with the Read tool (`preflight.mdc`: *"`@file` mentions are hints,
not loads"*):

1. `AGENT.md`
2. `.cursor/rules/FIREWALL_RULES.md`
3. `.cursor/rules/preflight.mdc`
4. `CLAUDE.local.md` (and `.cursor/rules/tutor.mdc` — know why it is suspended here)
5. `ralph/PROMPT.md` and this file
6. `docs/plans/project8-ralph-plan.md` (the rulings) and the spec under review
7. The brief: `instraction/chapter 8.pdf` — the task(s) this spec implements

Open your first reply with a **Preflight** block: each file read, plus one concrete rule from it that
applies to this review. If you cannot name one, you did not read it.

## §1. Orient

1. Find the spec's commits: `git log --oneline` since the previous `docs(ralph): review spec` commit
   (or the last commit before the spec started). Read the **full** diff (`git diff <start>..HEAD`).
2. Read the implementer's `docs/AI convestion.txt` entry (or entries) for this spec.
3. If this is a re-review, read the previous review's findings in `ralph/fix_plan.md`.

## §2. Re-run, do not re-read

Run **every** acceptance criterion's command yourself (and every review finding's, on a re-review)
and compare with what the log pasted. A criterion the log claims but you cannot reproduce is a
finding. Then the full gates, **all of them, every review**:

```bash
cd node-service && npx tsc --noEmit && npm run lint && npm test && npm audit && npm audit --omit=dev
cd python-rule-service   # with env sourced: set -a; source ../.env.dev; source .env.dev; set +a
python -m pytest tests/unit -q -rw && python -m pytest -q -rw && pip-audit -r requirements.txt
python -m alembic current
```

Paste each command's summary line. Any new **warning** (`-rw`) is a finding.

## §3. Hunt — what a checklist misses

| Check | How |
|---|---|
| **Weakened tests** | `git diff <start>..HEAD -- '*test*'`: removed `assert`/`expect`, new `skip`/`xfail`/`.only`, loosened matcher, narrowed input, changed expected value. Only `PROMPT.md`'s one named replacement is allowed. |
| **Tests that cannot fail** | Break the spec's most important behaviour by hand (one line), run the tests, confirm red, `git checkout` the file, confirm green. Record the mutation. |
| **Hostile inputs** | Feed every new boundary: empty, huge, deeply nested, wrong types, unicode digits, trailing newline, duplicate keys. |
| **Two implementations of one rule** | `schema.ts` vs alembic; IPv4 Node vs Python; redaction Node vs Python — diff behaviour on the same inputs. |
| **Failure paths** | For every new `except`/`catch`: acked, nacked, requeued, logged, returned? Can it loop forever, lose a message, or ack work that did not commit? |
| **Scope creep** | DLQ, delay queue, retry counter, growing sleep, second queue, second idempotency key, Node DB removal. A finding even if it "works". |
| **Stale docs** | Grep README, AGENT.md, `docs/TESTING.md`, `scripts/test-all.*` for old test counts and for names/behaviour this spec changed. |
| **Unrecorded notes** | Something the implementer noticed and stayed silent about. Anything that outlives this spec → "Notes for the next iteration". |

## §4. Security Audit — its own explicit step (MANDATORY)

`FIREWALL_RULES.md` → "Security Audit (MANDATORY)"; `CLAUDE.local.md` → *"run … as its own explicit
step … separately from and in addition to the functional Criteria Self-Check table."*

**4a. Did the implementer run it?** The implementer's log entry must contain its own audit section
(PROMPT.md gate G6). If it is missing, deferred ("left to spec 18"), or reduced to "no changes" with
no evidence, that is **automatically a finding** — regardless of how small the change was.

**4b. Run it yourself.** `npm audit`, `npm audit --omit=dev`, `pip-audit -r requirements.txt` (from
§2), then reproduce **all twelve rows** with a real finding per row, scoped to this spec's diff:

| Category | What to check (minimum) | Finding | Severity |
|---|---|---|---|
| Input Validation | every new boundary validated (Zod / Pydantic / value objects) before use | | |
| ReDoS | any new regex: nested quantifiers, alternation under `*`/`+` | | |
| Error Leakage | no stack, driver text, URL or host in a response or outward-facing message | | |
| Injection | no f-string / concatenated SQL, shell or AMQP routing input; raw migration SQL is static | | |
| Path Traversal | no user-influenced file path (alembic paths, scripts' file args) | | |
| XSS | no unescaped user content in responses | | |
| Sensitive Data | no secret in code, config (`alembic.ini`), commits, or pasted output | | |
| Rate Limiting | changed endpoint cost or behaviour → is the limiter still right? | | |
| CORS | unchanged / still appropriate | | |
| Dependencies | the three audit outputs; every finding fixed or given a severity and reason | | |
| Authentication | `X-User-Id` still unauthenticated (High, carried) — anything worse? | | |
| Logging | new log lines: no password/token/PII/raw exception text; carry `operation_id` where relevant | | |

"No change in this category" is an acceptable finding **only with the evidence** (the grep or the
diff hunk that shows it). Severity per `FIREWALL_RULES.md`: 🔴 Critical / 🟠 High → send back;
🟡 Medium / 🟢 Low → send back or carry forward with a written reason.

## §5. Rules compliance — `FIREWALL_RULES.md`, point by point

| Rule | Check |
|---|---|
| **Hexagonal boundaries** | `domain/` imports nothing from `application/`/`adapters/`/infrastructure; `application/` only `domain/` + ports; no business logic in controllers/adapters. PROMPT.md import fences (amqplib, aio_pika, alembic, sqlalchemy/psycopg). |
| **Coding standards** | TS: explicit return types, `async/await`, no `any`. Python: type hints on every signature, `structlog` not `print()`, no bare `except:`, no swallowed `Exception`. |
| **Type precision** | `Enum`/`Literal` not bare strings; non-empty lists typed; `Optional` not sentinels; no re-validation deeper in. |
| **Naming** | `<Verb><Noun>UseCase`, `<Noun>Port`, `<Noun>Controller`, `ApplicationError(code, message)` in Python. |
| **Error handling** | TS domain error classes + central handler; Python `ApplicationError`; no internal detail outward. |
| **Duplication & utilities** | 3+ identical blocks → extracted; utilities in the right layer; would a change need identical edits elsewhere? |
| **Don'ts** | no Express types in domain/application; no SQLAlchemy/psycopg there; no silent catch; no hardcoded values (constants/enums); no internal errors to clients. |
| **Dependencies** | new ones minimal, maintained, pinned, and documented (why it is needed). |
| **PDF ambiguity** | did the implementer resolve a genuinely ambiguous brief point on its own instead of writing it under "Questions"? That is a finding. |
| **Docs part of done** | AI log entry exists for this spec; CHANGELOG updated if release-worthy (or explicitly deferred to spec 18 by the plan); docs committed with code. |
| **Git** | every commit Conventional; branch `feature/reliable-processing`; nothing on `main`; nothing pushed. |
| **Implementer's gate checklist** | PROMPT.md's G1–G10 reproduced in the implementer's log entry, each with evidence. Missing → finding. |

## §6. Criteria Self-Check against the brief

A table against the **chapter 8 task(s)** this spec implements (not just the spec's own boxes):
`Criteria | Status (✅ Met / ⚠️ Partial / ❌ Missing) | Evidence (command or log entry)`. Anything ⚠️/❌
needs a named follow-up (which later spec, or a finding).

## §7. Spec 17 only — the human checklist

Spec 17's Part B cannot be done by the loop. Walk the user through each item one at a time: what to
open, click and look for in the CloudAMQP UI / psql; wait for the answer; record it verbatim. Do not
tick **Reviewed** while any Part B item is unobserved.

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
