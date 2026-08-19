# Spec 05 — close-out: security audit, docs, plan updates

**Completion promise:** emit literally `<promise>CLOSEOUT-COMPLETE</promise>` — the tags are
required, a bare phrase does not terminate the loop. · **Max iterations:** 15

**Depends on specs 01–04.** This is the gate that decides whether Project 6 can be called done.

## 1. Security audit — its own explicit step

`FIREWALL_RULES.md` makes this mandatory before marking any feature complete. `CLAUDE.local.md`
records **why** it is called out so forcefully: a previous session declared an entire body of
Docker/compose work done with the audit skipped, and when it was finally run — only because the user
asked — it immediately found a real, previously unnoticed bug, plaintext passwords in query logs.

Run it properly, as a separate step from the functional criteria table. Not a summary of it. The
actual commands:

```bash
cd python-rule-service && pip-audit -r requirements.txt
cd ../node-service && npm audit
```

Then walk the full category checklist from `FIREWALL_RULES.md` — Input Validation, ReDoS, Error
Leakage, Injection, Path Traversal, XSS, Sensitive Data, Rate Limiting, CORS, Dependencies,
Authentication, Logging — and report a status per row with evidence, not assertions.

**Points that deserve real attention in this phase, not a rubber stamp:**

- **`requirements.txt` has zero version pins.** Five bare package names. No audit result is
  reproducible, and a fresh `pip install` can pull a different tree than the one you audited. Rule
  on this explicitly: pin, or document why not. Do not silently leave it unexamined.
- **Sensitive data in logs.** Spec 01 added engine and startup logging. Confirm by reading the code
  and by inspecting real output that `DATABASE_URI` is never logged, only `DATABASE_URI_REDACTED`.
  This is exactly the class of bug the last audit caught.
- **Error leakage.** `_translate_error` in `postgres_rule_repository.py` maps driver exceptions to
  `ApplicationError` with generic messages. Confirm no raw database text or stack trace escapes.
- **ReDoS.** `_IPV4_PATTERN` and `_SAFE_HOST_PATTERN` are anchored with no nested quantifiers.
  Confirm rather than assume.
- New test files must not contain real credentials.

Record findings in `docs/AI convestion.txt` with severity. Fix critical and high immediately; log
medium and low.

## 2. Criteria self-check

A table covering **Project 6 Tasks 0 through 6**, using `FIREWALL_RULES.md`'s vocabulary — ✅ Met,
⚠️ Partial, ❌ Missing — with a note per row. Verify each against the code and a test run, not
memory. Anything ⚠️ or ❌ needs a stated follow-up.

## 3. Documentation

- `docs/AI convestion.txt` — a session summary covering the whole Project 6 arc.
- `CHANGELOG.md` — a version entry, following the existing format in that file.
- `docs/plans/pdf-compliance-plan.md` — update the Project 6 table and the "Remaining work"
  section: mark 6a, 6b, 6c and 8a resolved. Items 2b, 2c and 7 are already marked closed; leave
  them.
- `docs/plans/project6-ralph-plan.md` — mark the specs done and record how the loop actually went,
  including anything that needed several iterations or a different approach than specified. That is
  the useful part for the next loop.
- `README.md` — check whether anything is now stale. Note that `README.md:105` claims every service
  owns a Dockerfile, which is still not true for `python-rule-service`. Either correct the sentence
  or record it as known-and-deferred; do not leave it silently wrong.

## 4. Confirm nothing else broke

The Node service was untouched by this work. Prove it rather than assuming it.

## Acceptance criteria — commands

> **How to report these.** Reproduce this checklist **filled in** inside your
> `docs/AI convestion.txt` entry, with the **actual command output pasted** under each item. For this
> spec in particular, pasted output *is* the deliverable — an audit you describe rather than show is
> exactly the failure this spec exists to prevent. Never tick an item you did not run *this pass*.
>
> Leave the boxes below unticked; this file is the contract and stays clean for re-runs.

- [ ] **1.** `pip-audit -r requirements.txt` has been run and its **verbatim output** is pasted into
      `docs/AI convestion.txt`. Not summarised — pasted.
- [ ] **2.** `npm audit` likewise, from `node-service/`, verbatim.
- [ ] **3.** The full FIREWALL_RULES.md security category checklist appears with a per-row status and
      the **evidence** for each row, not a bare ✅.
- [ ] **4.** The `requirements.txt` pinning question has an explicit written ruling — pin, or a
      stated reason not to.
- [ ] **5.** **Credentials are absent from logs**, confirmed by running something that logs and
      grepping the captured output for the real value of `$POSTGRES_PASSWORD`. Reading the code is
      not sufficient; this is the exact class of bug the last audit caught by looking at output.
- [ ] **6.** `cd node-service && npx tsc --noEmit && npm test` → clean, **159/159 across 14 suites**.
      If the count differs, investigate and explain. **Do not simply update the number** — a changed
      count on a service this work never touched means something else moved.
- [ ] **7.** `cd python-rule-service && python -m pytest -v` exits 0 with the db up, and
      `python -m pytest tests/unit -v` exits 0 with the db **actually down**.
- [ ] **8.** A Project 6 Tasks 0–6 self-check table exists, using ✅ Met / ⚠️ Partial / ❌ Missing,
      with a follow-up stated for anything not ✅.
- [ ] **9.** **Every "Notes for the next iteration" item in `ralph/fix_plan.md` has been resolved or
      explicitly carried forward.** Specs 01–04 were told to record traps there; this is where they
      get read. An unread note is the same as no note.
- [ ] **10.** Every deferred item is ruled on — ✅ done, or ⚠️ deferred **with a stated reason**.
      Not left silent:
      - `updated_at` has `server_default` but no `onupdate`, so it will not refresh on UPDATE
        (spec 01). No update path exists yet.
      - `scripts/verify_task4.py`'s `sys.path.insert` — reconciled in spec 02 by keeping it with a
        justifying comment. Confirm that reasoning still holds.
      - **`domain/entities.py:15` is still `value: str | int`.** Spec 04's Problem 2 named this as
        half of item 6c — the type cannot distinguish a port from an IP, which is exactly the
        "Make Illegal States Unrepresentable" case the brief's page-4 table is about. Spec 04
        fixed the `id` sentinel and left this untouched; **no criterion covered it and nothing
        recorded it**, so it fell through silently. Rule on it here: fix it, or defer it with a
        reason. `_to_domain` already casts to `int` for ports, so the runtime behaviour is right —
        the gap is type-level only.
- [ ] **11.** **Every documentation target in section 3 above is actually updated**, each verified by
      showing the diff — not by asserting it was considered:
      - `docs/AI convestion.txt` — session summary for the whole Project 6 arc
      - `CHANGELOG.md` — a version entry in the file's existing format
      - `docs/plans/pdf-compliance-plan.md` — 6a, 6b, 6c and 8a marked resolved
      - `docs/plans/project6-ralph-plan.md` — specs marked done, plus how the loop actually went
      - `README.md` — **specifically `README.md:105`**, which claims every service owns its own
        Dockerfile. That is still false for `python-rule-service`, which has none and appears in
        neither compose file. Either correct the sentence or mark it explicitly as known-and-
        deferred to Phase 7. Do not leave it silently wrong, and do not add a Dockerfile — that is
        out of scope.
- [ ] **12.** `git status --short` is clean — everything committed.
- [ ] **13.** `git log --oneline` shows Conventional Commits messages for the whole run.
- [ ] **14.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item. A requirement that lives only in prose is one
      that gets skipped — which is precisely why item 11 exists as a box rather than a paragraph.

## The one rule that matters here

**Do not emit `CLOSEOUT-COMPLETE` while any criterion is unverified.** This spec exists specifically
because "declared done without running the audit" has already happened once in this repo. If the
audit surfaces something you cannot fix, that is a finding to record and report — not a reason to
skip the step, and not a reason to claim completion.

## If blocked

Record in `ralph/fix_plan.md` under "Blocked" with the failing criteria and stop without the promise.
