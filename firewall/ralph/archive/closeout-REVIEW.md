# REVIEW.md — the reviewer's protocol (Stage 1-12 close-out)

For the **reviewer model (Opus)**, run in a **fresh session** after Sonnet's loop marks a spec
"Implemented". Not a Ralph loop — one deliberate pass. Plan ruling 24. Project 9's protocol is archived at
`ralph/archive/project9-REVIEW.md`.

**Why this exists:** in Projects 7, 8 and 9 almost every spec needed a second pass. The findings fell into
five kinds — untested guards, requirements in prose with no box, audit rows that were claims instead of
commands (or commands that did not reproduce as written), stale subtotals, and a secret outside the diff.
This protocol is built to catch exactly those. This phase adds a sixth: **checks only a human or the VM can
make** — §7.

**A review is valid only if every section below (§0–§8) appears in its log entry.** A section that
is missing, empty, or says "not needed" without evidence makes the review incomplete — redo it.

You **check**; you do not implement. Code problems are sent back to the implementer. Tutor mode is
suspended for this loop only once the user has confirmed plan ruling 23 (H2 in `fix_plan.md`); then you
may write the review entry, edit `ralph/fix_plan.md`, and commit — nothing else.

---

## §0. Preflight — read the rules with the tool, not from memory

Read these files **this session** with the Read tool (`preflight.mdc`: *"`@file` mentions are hints,
not loads"*):

1. `AGENT.md`
2. `.cursor/rules/FIREWALL_RULES.md`
3. `.cursor/rules/preflight.mdc`
4. `CLAUDE.local.md` (and `.cursor/rules/tutor.mdc` — know why it is suspended here, and that it is only
   suspended if H2 confirms ruling 23)
5. `ralph/PROMPT.md` and this file
6. `docs/plans/closeout-ralph-plan.md` (the rulings), `docs/plans/firewall-repo-todo-stages-1-12.md` (the
   item this spec implements), and the spec under review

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
npx jest --coverage 2>&1 | grep "All files"     # from spec 34 on: must read 100 in % Stmts
cd python-rule-service   # with env sourced: set -a; source ../.env.dev; source .env.dev; set +a
python -m mypy src   # 0 errors; every `# type: ignore` has a reason
python -m pytest tests/unit -q -rw && python -m pytest -q -rw && pip-audit -r requirements.txt
python -m alembic current     # 0003_rule_direction (head) from spec 31 on
```

Paste each command's summary line. Any new **warning** (`-rw`, lint) is a finding. Compare the audits with
the **phase baseline** spec 26 measured (criterion 0).

## §3. Hunt — what a checklist misses

| Check | How |
|---|---|
| **Weakened tests** | `git diff <start>..HEAD -- '*test*'`: removed `assert`/`expect`, new `skip`/`xfail`/`.only`, loosened matcher, **any changed input**, changed expected value. Only PROMPT.md's named replacements (specs 26, 31, 32, 33) are allowed, each listed with its before/after. For each other changed input: run the entry point on the **old** input at HEAD — a changed outcome no spec names is a regression. |
| **Differential run (frozen code)** | For every component the spec says is unchanged, run the **pre-spec** code and HEAD on the same inputs through the real entry point and diff: the Express app on every route (specs 26, 27, 30: only the named statuses may differ); `handle_message` on every `contracts/commands/**` file (specs 31, 32: only the named rows are new, no existing row differs); `GET /rules` JSON before/after the migration (spec 31: identical). |
| **Spec defects** | Do two of the spec's instructions contradict each other or a ruling? Does a plan "Done when" line need the VM or a human but sit in the loop's criteria? That is a finding against the **spec** — record it under Questions for the user and amend the spec; never let the implementer resolve it by editing tests. |
| **Tests that cannot fail** | Break the spec's most important behaviour by hand (one line), run the tests, confirm red, revert, confirm green. Record the mutation. Do at least one the implementer did **not** do. In spec 34, sample at least three newly covered files. |
| **Hostile inputs** | Every new boundary: malformed / oversized / deeply nested JSON (26); paths with `<script>`, `%00`, `..`, a 10 KB path (27); burst traffic per method incl. `HEAD`, `OPTIONS`, unknown methods (30); `direction` as `"SRC"`, `" src"`, `null`, `1`, `[]`, on domain/port/delete/status (31, 32). |
| **Two implementations of one rule** | `direction` Node (Zod enum) vs Python (`Literal`) — never looser in Node; a Node-built command through Python's parser; `schema.ts` vs alembic `0003` (enum name, values, default, NOT NULL). |
| **Echo and logging** | Every new error path: does the **response** or a **log line** contain client input (body-parser's `err.message`, the request path, a `direction` value)? Fixed text and codes only. |
| **Compose and secrets** | Spec 29: was `docker compose config` output printed anywhere (log, fix_plan, commit)? Run the secret counts on the diff and the AI log. |
| **Scope creep** | DLQ, retry, a second queue, status API, an endpoint other than the catch-all, auth rewrite, body-parser reorder, unique-key change, a new dependency, a carried row "fixed" without a ruling. A finding even if it "works". |
| **Stale docs** | Grep README, `AGENT.md`, `docs/TESTING.md`, `docs/API_EXAMPLES.md`, `docs/QUICK_START.md`, `docs/ARCHITECTURE.md`, `scripts/test-all.*` for old test counts and for names/status codes this spec changed; re-add every subtotal against its total. |
| **Requirements in prose** | A requirement in the spec's prose with no numbered box that was not done — a finding. |
| **Unrecorded notes** | Something the implementer noticed and stayed silent about. Anything that outlives this spec → "Notes for the next iteration". |

## §4. Security Audit — its own explicit step (MANDATORY)

`FIREWALL_RULES.md` → "Security Audit (MANDATORY)"; `CLAUDE.local.md` → *"run … as its own explicit
step … separately from and in addition to the functional Criteria Self-Check table."*

**4a. Did the implementer run it?** The implementer's log entry must contain its own audit section
(PROMPT.md gate G6) with the **exact command and count** on every row and a same-pattern control per
grep. Missing, deferred, reduced to "no changes" without evidence, or a row whose command does not
reproduce as written — **automatically a finding**, however small the change.

**4b. Run it yourself.** `npm audit`, `npm audit --omit=dev`, `pip-audit -r requirements.txt` (from
§2), then reproduce **all twelve rows** with a real finding per row, scoped to this spec's diff:

| Category | What to check (minimum) | Finding | Severity |
|---|---|---|---|
| Input Validation | every new boundary validated before use; `direction` checked at Zod **and** Pydantic; Node never looser than Python | | |
| ReDoS | any new regex; time hostile 100k-char inputs | | |
| Error Leakage | no stack, driver text, body-parser message, path or host in a response | | |
| Injection | no string-built SQL (incl. the alembic migration's DDL); routing key from the enum | | |
| Path Traversal | no user-influenced file path (contract loaders, the Postman structure test, scripts) | | |
| XSS | no unescaped client content in responses (the 400 and 404 bodies especially) | | |
| Sensitive Data | no secret in code, config, compose output, commits, Postman files or pasted output; whole-tree + history count | | |
| Rate Limiting | the read/write split (spec 30) with exact numbers; carried body-parser order still stated | | |
| CORS | unchanged / still appropriate (spec 34 may surface the foreign-Origin 500) | | |
| Dependencies | the three audit outputs vs the phase baseline; base image (Node 24 from spec 28); no new package | | |
| Authentication | `X-User-Id` still unauthenticated and identity-before-format still open (🚫 carried) — anything worse? | | |
| Logging | new log lines: warn not error for client mistakes; codes only, no raw value, no stack | | |

"No change in this category" is an acceptable finding **only with the evidence** (the grep or the
diff hunk that shows it). Severity per `FIREWALL_RULES.md`: 🔴 Critical / 🟠 High → send back;
🟡 Medium / 🟢 Low → send back or carry forward with a written reason.

## §5. Rules compliance — `FIREWALL_RULES.md`, point by point

| Rule | Check |
|---|---|
| **Hexagonal boundaries** | Express concerns (body-parser errors, catch-all, limiters) in `adapters/in/http/`; `RuleDirection` in each domain; `application/` imports only `domain/` + ports; PROMPT.md import fences (`express-rate-limit` new row). |
| **Coding standards** | TS: explicit return types, `async/await`, no `any` (spec 32 removes one). Python: type hints, `structlog`, no bare `except:`, no swallowed `Exception`. |
| **Type precision** | `RuleDirection` enum + `Literal`/`z.enum` at the boundaries; the non-IP-direction invariant; no sentinel strings. |
| **Naming** | `<Verb><Noun>UseCase`, `<Noun>Port`, `<Noun>Controller`, error codes as constants. |
| **Error handling** | TS domain error classes + central handler; every response `{status, code, message}`. |
| **Duplication & utilities** | the two limiters share one body constant and one `isReadRequest`; utilities in the right layer. |
| **Don'ts** | no Express types in domain/application; no silent catch; no hardcoded values (limits, deadlines, codes are constants). |
| **Dependencies** | none new (ruling 28). |
| **PDF / plan ambiguity** | did the implementer resolve an ambiguous point on its own instead of writing it under "Questions"? |
| **Docs part of done** | AI log entry exists for this spec; CHANGELOG only in spec 37; docs committed with code. |
| **Git** | every commit Conventional; branch `feature/closeout-stages-1-12`; nothing on `main`; nothing pushed. |
| **Implementer's gate checklist** | PROMPT.md's G1–G10 reproduced in the implementer's log entry, each with evidence. Missing → finding. |

## §6. Criteria Self-Check against the plan of record

A table against the **"Done when"** lines of the item in `docs/plans/firewall-repo-todo-stages-1-12.md`
this spec implements (not just the spec's own boxes):
`Criteria | Status (✅ Met / ⚠️ Partial / ❌ Missing) | Evidence (command or log entry)`. A "Done when"
line that is a manual check is ✅ only once its §7 item is observed. Anything ⚠️/❌ needs a named follow-up.

## §7. Manual checklist — the checks the loop cannot make (plan ruling 27)

> **This is a stop, not a step.** If the spec has a manual item, end your turn here: give the user step 1
> and wait. Write nothing for §8 — no log entry, no `fix_plan.md` edit, no commit — until every step is
> answered, or the user explicitly defers it (quote their words in the entry). Added 2026-12-09 after the
> spec 29 review committed with M1 "not yet observed" and offered the walk-through only afterwards.

These need the VM, the destruction of the dev volume, a GUI or a human. **The loop never performs them.**
Walk the user through each one, one step at a time: what to run or open, what to look for; wait for the
answer; record it **verbatim** in the review entry and tick its line in `fix_plan.md`. **Do not tick
Reviewed while the spec's manual item is unobserved.**

### M1 — spec 29: from zero, no manual step (plan item 4 "Done when")

1. On the host: `docker compose --env-file .env.dev -f docker-compose.dev.yml down -v` (**destroys the dev
   volume** — the user runs it, after confirming nothing in it is needed).
2. `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build`.
3. `docker compose --env-file .env.dev -f docker-compose.dev.yml ps -a` → `migrate` **exited (0)**,
   everything else running; `docker compose … logs migrate` shows `Running upgrade  -> 0001…` and
   `0001 -> 0002…` (and `-> 0003` once spec 31 exists).
4. Seed the users row (`npm run db:seed` from `node-service/`, or the path after spec 33) and run
   `python -m pytest -q` — green. Record **exactly** which steps were needed: spec 37's README uses this.

### M2 — spec 30: the agent is not throttled (plan item 5 "Done when")

1. Dev stack up on the host; on the VM, set the agent's `POLL_INTERVAL_SECONDS=5` and restart it
   (`sudo systemctl restart firewall-agent`).
2. Leave it **20 minutes**; meanwhile make a few manual `curl`s to `GET /api/firewall/rules` from the VM.
3. `journalctl -u firewall-agent --since "20 min ago" | grep -c 429` → `0`; and one rule created on the host
   during the window reaches the kernel (the companion repo's check for "applied").
4. Restore the agent's normal poll interval.

### M3 — spec 32: the agent survives `direction` (kernel repo ships its part separately)

1. Stack at spec 32's HEAD; agent running on the VM.
2. Create a blacklist IP rule **without** `direction` (stored `any`) for an address the VM can ping.
3. From the VM, `ping -c 3 <that IP>` → blocked (as before this phase).
4. `journalctl -u firewall-agent --since "5 min ago"` → no parse / validation error about `direction`.
5. Delete the rule; the ping works again. (Whether `src`/`dst` are honoured is the kernel repo's item, not
   this check.)

### M6 — spec 33: from zero, the seed runs itself (Q10)

1. On the host: `docker compose --env-file .env.dev -f docker-compose.dev.yml down -v` (**destroys the dev
   volume** — the user runs it).
2. `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build`.
3. `… ps -a` → `migrate` **and** `seed` exited (0), `backend` and `python-rule-service` running; `… logs seed`
   shows the user created with id 1.
4. `python -m pytest -q` from `python-rule-service/` (env sourced) → green, with **no** manual seed step.
5. `… up -d` again → `logs seed` shows "already present"; `SELECT count(*) FROM users` (via `exec db psql`) → `1`.

### M7 — spec 33a: the seed recreates a deleted user 1 (Q17)

Give the user Git Bash commands for `psql` one-liners (PowerShell 5.1 strips the inner quotes; spec 33 review N5). Check the queue
first (`queue_status.py`): a full `up` starts the consumer.

1. On the host: `docker compose --env-file .env.dev -f docker-compose.dev.yml down -v` (**destroys the dev volume** — the user runs it).
2. `… up -d --build` → `… ps -a`: `migrate` and `seed` exited (0); `… logs seed` shows `Created user` with id 1.
3. `… exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "DELETE FROM users WHERE id = 1"'` → `DELETE 1` (no rules
   reference it on a fresh volume).
4. `… up -d` → `seed` exited (0), `logs seed` shows a second `Created user` with id 1; `SELECT count(*), min(id) FROM users` → `1|1`.
5. `python -m pytest -q` from `python-rule-service/` (env sourced) → green, with no manual seed step.

### M4 — spec 36: Postman Collection Runner

1. Stack up (spec 29 flow). Postman → Import `docs/postman/firewall.postman_collection.json` and
   `docs/postman/dev.postman_environment.json`; select the `dev` environment.
2. Collection Runner → whole collection, folder order → **every test green** (screenshot or the summary
   counts, verbatim).
3. `GET /api/firewall/rules` afterwards → no rule left with the collection's values.

### M5 — spec 37: a newcomer follows only the README

1. A fresh clone in a new folder (or another machine), and a fresh volume (M1's `down -v` if on the same
   machine) — the user, or someone they ask, follows **only** the README from the top.
2. Record every point where they had to guess, ask, or deviate. Zero = pass; anything else → a finding
   against spec 37's README (sent back).

## §8. Verdict

**Precondition, before any write below:** the spec's manual item (if any) is observed with the user's
answer recorded verbatim, **or** the user has deferred it in writing (quoted). Otherwise go back to §7.

**Pass** — every criterion reproduced, §3 found nothing, §4 has no Critical/High and every Medium/Low
is carried with a reason, §5 is clean, §6 has no unexplained gap, the spec's §7 item (if any) is observed
(docs-only typos you may fix directly):

1. Append `SESSION - <date> - SPEC NN REVIEW: pass` to `docs/AI convestion.txt` containing §0–§7:
   files read, commands re-run with output, mutations tried, the 12-row audit table, the
   compliance table, the criteria table, the manual check's answer verbatim, what you looked for and did
   not find.
2. Tick the item's **Reviewed** box (and its "Manual Mn observed" box) in `ralph/fix_plan.md`; remove the
   "Awaiting review" line from "Blocked" if present.
3. Commit: `docs(ralph): review spec NN - pass`.

**Send back** — anything else:

1. Under the item in `ralph/fix_plan.md`, add **Review findings**: numbered, each with evidence
   (command + output) and a checkable "Done when".
2. **Untick** **Implemented**; leave **Reviewed** unticked.
3. Append the review entry (same §0–§7 content, verdict "sent back").
4. Commit: `docs(ralph): review spec NN - sent back (<n> findings)`.

**Then, in the chat, for either verdict** (`FIREWALL_RULES.md` "Major Change Explanations" and
`preflight.mdc` §3):

- **What / Why / Best practice** for the spec's change — Yes/No/Partial with known gaps.
- The **preflight gate table**, every line answered: rule files read · every criterion run this pass ·
  nothing stubbed · AI log entry written · Security Audit run as a separate step · stale docs grepped
  · manual check observed, or the user's deferral quoted ("No" = the review is invalid) · committed.
- The next command for the user (re-run the same spec, or start the next one).

Severity is never a reason to skip a section.
