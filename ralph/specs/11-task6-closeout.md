# Spec 11 — Task 6: architecture check, security audit and close-out

**Completion promise:** emit literally `<promise>PROJECT7-COMPLETE</promise>` — the tags are
required, a bare phrase does not terminate the loop. · **Max iterations:** 25

**Depends on specs 06–10.** This is the last spec. Do not start until every earlier item is checked
off. If spec 10 recorded a "Blocked" outcome, note it here as outstanding — do **not** paper over it.

## Part A — Task 6: the architecture trace

Brief, Task 6: *"Trace one request from HTTP to PostgreSQL and explain the responsibility of Node.js,
RabbitMQ and Python. In particular, explain why Node.js validates the request but Python remains the
single writer of firewall configuration changes."*

Write it into `docs/AI convestion.txt`. The brief says *"explain"*, which is verbal — writing it down
is this project's interpretation, consistent with how Project 6's Task 6 was handled.

**Trace it against the code as it now stands**, quoting real file paths and line numbers. Project 6
learned this the expensive way: its Task 6 trace quoted `FirewallRule(id=0, ...)` as current code,
and a later spec deleted that line, leaving the document quietly wrong. Quote what is there today.

The trace must cover, each as its own numbered box below:

1. **The hop-by-hop path** — controller → Zod → `IPv4Address` → use case → `CommandPublisherPort` →
   `RabbitMqCommandPublisher` → exchange → binding → queue → `aio-pika` consumer → Pydantic →
   `parse_ip_values` → `AddIpRulesUseCase` → `PostgresRuleRepository` → row. Name the file for each.
2. **Which layer each piece belongs to** on both sides — domain / application / adapter / main —
   and where the two hexagons meet.
3. **The question the brief actually asks.** Node validates because it owns the HTTP boundary and can
   reject a malformed request cheaply, synchronously, with a status code the caller understands.
   Python is the single writer because *one writer is what makes the firewall configuration
   consistent*: a single place that owns duplicate detection, the unique constraint, ordering, and
   what "the rules" currently are. Two writers racing on the same table would each be correct alone
   and wrong together. Say it in your own words, grounded in this code — the queue is what decouples
   the fast validating boundary from the single serialized writer.
4. **Why 202, not 201** — Node cannot know the database-generated ids because it is no longer the
   writer. 202 means accepted for processing, not committed.
5. **The `user_id` deviation** (plan ruling 2), stated plainly: what the brief printed, what we send,
   why (`rules.user_id` is a `NOT NULL` FK and Node holds the value from `X-User-Id`), and what was
   rejected (a configured owner id in Python settings, which would discard who actually asked).
   `FIREWALL_RULES.md`'s "PDF Requirements Clarification" section expects deviations reported, not
   buried.
6. **What is deliberately *not* built** — no DLQ, no retry policy, no idempotency, no second command
   type; `requeue=False` is provisional pending Phase 8's redelivery work.

## Part B — the Security Audit (MANDATORY, its own explicit step)

`CLAUDE.local.md` and `FIREWALL_RULES.md` both make this non-negotiable, and this repo has already
had a session declare itself done with the audit skipped — the audit, once finally run, immediately
found plaintext passwords in query logs. **Run it before writing any final summary.**

Automated:

```bash
cd node-service && npm audit
cd ../python-rule-service && pip-audit -r requirements.txt
```

Then the full category checklist from `FIREWALL_RULES.md`, reproduced in your log entry with a real
finding per row. This phase opened new surface; these rows are not box-ticking:

| Category | What specifically to check this phase |
|---|---|
| Sensitive Data | `CLOUDAMQP_URL` carries `user:password@host`. Grep both services for any log or error path that could emit it raw. **Broker client errors can embed the URL** — confirm neither service forwards raw client exception text into a log or a response. |
| Logging | Same, plus: does any consumer log line carry the whole message body, and could a payload field be sensitive? |
| Input Validation | Queue input is an external boundary. Pydantic `extra="forbid"`, `Literal` types, `conlist(min_length=1)` — confirm each is actually in place. |
| Error Leakage | The 503 body must not name the broker, the host, or a stack frame. Re-verify against the real response, not the code. |
| Injection | Values reach SQL through SQLAlchemy parameter binding. Confirm no string interpolation crept into the new path. |
| Dependencies | Two new: `amqplib`, `aio-pika`. Both audited above. `requirements.txt` stays fully pinned. |
| Rate Limiting | The endpoint is now cheap for Node (publish and return) — cheaper endpoints are easier to flood, and each request now costs the *broker*. Is the existing 100/15min limit still the right call? Rule on it in writing. |
| Authentication | `X-User-Id` is still an unauthenticated, client-supplied header — anyone can claim any user id, and now that claim crosses a queue into the writer. Not in Project 7's scope to fix; **it must be recorded as a known finding with a severity**, not silently passed over. |

**The standing Node finding is now in scope.** Project 6 correctly left the moderate `esbuild` via
`drizzle-kit` alone because it never touched `node-service`. Project 7 does. Rule on it explicitly:
fix, or document with a severity and a reason for deferring.

## Part C — documentation targets

Every one of these is a numbered criterion below, because Project 6 proved three separate times that
a documentation requirement stated only in prose is one that gets skipped.

| File | What changes |
|---|---|
| `docs/AI convestion.txt` | The Task 6 trace, the audit, this checklist filled in |
| `CHANGELOG.md` | A release entry for the queued Add IP path — **including the 201→202 breaking change**, prominently |
| `README.md` | Architecture now includes RabbitMQ; the Add IP endpoint's documented response is 202 |
| `docs/API_EXAMPLES.md` | The Add IP example returns 202 with `operation_id`, not 201 with rule ids |
| `AGENT.md` | Updated test counts, the new `CLOUDAMQP_*` env requirement, how to run the consumer |
| `docs/plans/pdf-compliance-plan.md` | Project 7 tasks 0–6 marked; the `user_id` deviation recorded |
| `docs/plans/project7-ralph-plan.md` | Closing note: how the loop actually went |
| `.env.example` (root) | Placeholder broker settings — verify spec 06 did this and it is still accurate |

## Part D — Criteria self-check

`FIREWALL_RULES.md` requires a table against the brief's own criteria before claiming done. Build it
against **Project 7 Tasks 0–6**, with ✅ Met / ⚠️ Partial / ❌ Missing, and evidence per row — a
command that was run, not a memory. Anything ⚠️ or ❌ gets a named follow-up.

## Acceptance criteria — commands

> **How to report these.** Reproduce this checklist **filled in** inside your
> `docs/AI convestion.txt` entry, with the **actual command output pasted** under each item. A tick
> on its own is a claim, not evidence. Never tick an item you did not run *this pass*.
>
> Leave the boxes below unticked; this file is the contract and stays clean for re-runs.

- [ ] **1.** `./scripts/test-all.sh` exits 0. Paste the totals for both suites.
- [ ] **2.** `cd node-service && npx tsc --noEmit && npm run lint` exits 0.
- [ ] **3.** `npm audit` run and **full output pasted**. Every finding either fixed or given a
      severity and a written reason for deferring — **including the pre-existing `esbuild`/
      `drizzle-kit` one, which is now in scope**.
- [ ] **4.** `pip-audit -r requirements.txt` run and full output pasted.
- [ ] **5.** The **complete** `FIREWALL_RULES.md` security category checklist, reproduced with a real
      per-row finding — not a column of ✅ with no text.
- [ ] **6.** **No credential anywhere it should not be.**
      `git log -p --all -S 'amqps://' -- . | head -50` shows no real URL ever committed;
      `grep -rn "amqps://" --include='*.ts' --include='*.py' --include='*.md' --include='*.yml' .`
      shows only placeholders. Paste both.
- [ ] **7.** `git check-ignore -v .env.dev .env.prod` confirms both are ignored, and `git status
      --short` is clean of them.
- [ ] **8.** The `X-User-Id` trust gap is recorded as a **named finding with a severity**, with a
      sentence on why it is out of scope for Project 7.
- [ ] **9.** The Task 6 trace exists and names **real, current** file paths and line numbers. Spot-
      check three of them by `grep`/`sed` and paste the lines, proving the quotes are not stale.
- [ ] **10.** The trace answers the brief's specific question — *why Node validates but Python is the
      single writer* — in its own words. Quote the paragraph.
- [ ] **11.** The trace covers all six required points in Part A. List them 1–6 with where each is
      addressed.
- [ ] **12.** The `user_id` deviation is documented in the trace **and** in
      `docs/plans/pdf-compliance-plan.md`.
- [ ] **13.** `CHANGELOG.md` has an entry, and the **201→202 breaking change is called out as
      breaking**, not buried in a bullet. Paste the entry.
- [ ] **14.** `README.md` and `docs/API_EXAMPLES.md` show the Add IP response as **202 with
      `operation_id`**. `grep -rn "201" docs/API_EXAMPLES.md README.md` — confirm every remaining
      201 belongs to domains or ports, not IP. Paste the grep.
- [ ] **15.** `AGENT.md` carries the new test counts, the `CLOUDAMQP_*` requirement, and how to run
      the consumer. Verify a command you added actually runs by running it.
- [ ] **16.** `docs/plans/pdf-compliance-plan.md` marks Project 7 tasks 0–6.
- [ ] **17.** `docs/plans/project7-ralph-plan.md` gains a "how the loop actually went" section —
      which specs needed more than one iteration, what was missed and why, in the style of the
      Project 6 plan's closing section.
- [ ] **18.** The **Criteria Self-Check table** against Project 7 Tasks 0–6 is present, with evidence
      per row. Any ⚠️/❌ has a named follow-up.
- [ ] **19.** Every "Notes for the next iteration" entry in `ralph/fix_plan.md` has been **read and
      acted on or explicitly carried forward** — walk them one by one and account for each. Nothing
      may lapse silently.
- [ ] **20.** `git log --oneline` for this loop shows Conventional Commits throughout, on
      `feature/cloudAMQP-task`, **never on `main`**. Paste the log.
- [ ] **21.** `git status --short` is clean at the end — nothing uncommitted, no stray scratch files,
      no `__pycache__` or `.pyc` staged.
- [ ] **22.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item.

## If blocked

If spec 10 ended Blocked (no broker), everything here is still doable **except** claims that depend on
the end-to-end run. Do all of it, and state plainly in the Criteria Self-Check that Task 4 is
outstanding with the reason. **That is an honest complete outcome for this spec** — but do not emit
`PROJECT7-COMPLETE`, because Project 7 is not complete while its central vertical slice is unproven.
Record that decision in `ralph/fix_plan.md` under "Blocked" and stop.
