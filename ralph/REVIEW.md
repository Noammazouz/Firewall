# REVIEW.md — the reviewer's protocol (Project 8)

For the **reviewer model (Opus)**, run in a fresh session after Sonnet's loop marks a spec
"Implemented". Not a Ralph loop — one deliberate pass. Plan ruling 15.

**Why this exists:** in Project 7, every one of specs 06–10 needed a second pass after the loop said
it was done. The loop's checklist is a floor. This review is where the rest was found — a credential
echoed by a "redaction" function, a gate that could never pass, a poison message that escaped the
nack, a validator that accepted a trailing newline. Expect to find something.

You **check**; you do not implement. Code problems are sent back to the implementer.

## 1. Orient

1. Read `.cursor/rules/FIREWALL_RULES.md`, `ralph/PROMPT.md`, the plan's rulings, and the spec.
2. Find the spec's commits: `git log --oneline` since the previous "SPEC NN REVIEW" commit. Read
   the full diff (`git diff <start>..HEAD`), not just the summary.
3. Read the implementer's `docs/AI convestion.txt` entry.

## 2. Re-run, do not re-read

Run **every** acceptance criterion's command yourself and compare with what the log pasted. A
criterion the log claims but you cannot reproduce is a finding. Run the full gates regardless of the
spec:

```bash
cd node-service && npx tsc --noEmit && npm run lint && npm test && npm audit --omit=dev
cd python-rule-service && python -m pytest tests/unit -q && python -m pytest -q && pip-audit -r requirements.txt
```

## 3. Hunt — the things a checklist misses

| Check | How |
|---|---|
| **Weakened tests** | `git diff <start>..HEAD -- '*test*'`: any removed `assert`/`expect`, new `skip`/`xfail`/`.only`, loosened matcher, narrowed input, changed expected value. The only permitted replacement is the one named in `PROMPT.md`. |
| **Tests that cannot fail** | Pick the spec's most important behaviour, break it by hand (one line), run the tests, confirm red, `git checkout` the file. Record which mutation you tried. |
| **Hostile inputs** | Feed the new boundary what an attacker would: empty, huge, deeply nested, wrong types, unicode digits, trailing newline, duplicate keys. |
| **Two implementations of one rule** | If the spec touched something both services define (schema in `schema.ts` *and* alembic; IPv4; redaction), diff their behaviour on the same inputs. |
| **Failure-path behaviour** | For every new `except`/`catch`: what is acked, nacked, requeued, logged, returned? Could it loop forever? Could it lose a message? Could it ack work that did not commit? |
| **Secrets** | `git diff` for any URL, password or raw exception text reaching a log or response. Check new log lines carry `operation_id` and an error *type*, not `str(error)`. |
| **Architecture** | Import fences in `PROMPT.md`; business logic in an adapter; `domain/`/`application/` importing infrastructure. |
| **Scope creep** | DLQ, delay queue, retry counter, growing sleep, second queue, second idempotency key, Node DB removal. Any of these is a finding even if it "works". |
| **Stale docs** | Grep README, AGENT.md, `docs/TESTING.md`, `scripts/test-all.*` for the old test counts and for names this spec removed or renamed. |
| **Unrecorded notes** | Did the implementer notice something and stay silent? Anything you find that outlives this spec goes under "Notes for the next iteration". |

## 3a. Spec 17 only — the human checklist

Spec 17's Part B cannot be done by the loop. In the review session, walk the user through each item
one at a time: tell them exactly what to open, click and look for in the CloudAMQP UI / psql, wait for
their answer, and record what they observed (verbatim) in the review entry. Restart the consumer or
Node for them if a scenario needs re-running. Do not tick **Reviewed** while any Part B item is
unobserved — record it as outstanding instead.

## 4. Verdict

**Pass** — every criterion reproduced, nothing in §3 found (or only docs-only typos, which you may fix
directly):

1. Append a `SESSION - <date> - SPEC NN REVIEW: <one line>` entry to `docs/AI convestion.txt`: what
   you re-ran (with output), which mutations you tried, what you looked for and did not find.
2. Tick the item's **Reviewed** box in `ralph/fix_plan.md`.
3. Commit: `docs(ralph): review spec NN - pass`.

**Send back** — any code, test or behaviour problem:

1. Under the item in `ralph/fix_plan.md`, add a **Review findings** list: numbered, each with the
   evidence (command + output) and the expected outcome, phrased as a checkable criterion.
2. **Untick** the item's **Implemented** box. Leave **Reviewed** unticked.
3. Append the review entry to `docs/AI convestion.txt` (same format, verdict "sent back").
4. Commit: `docs(ralph): review spec NN - sent back (<n> findings)`.
5. Tell the user to re-run the same spec's Sonnet loop.

Severity is not a reason to pass. A Low finding is still sent back unless it is explicitly carried
forward as a note with a reason — in which case write that reason down.
