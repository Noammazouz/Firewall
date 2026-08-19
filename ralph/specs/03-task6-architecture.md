# Spec 03 — Project 6 Task 6: architecture check

**Completion promise:** emit literally `<promise>TASK6-COMPLETE</promise>` — the tags are required,
a bare phrase does not terminate the loop. · **Max iterations:** 10

**Depends on specs 01 and 02.** The trace must describe code that actually runs and is tested.

This is a **writing** task. No production code changes. If you find yourself editing `src/`, stop —
that is spec 04's job.

## What the brief asks

> Pick the migrated Add IP rule insertion use case and trace it from the Python entry point to the
> database. Be able to explain which code belongs to domain, application, adapter and main, why
> SQLAlchemy does not belong inside the domain, and which responsibilities remain in Node.js until
> the queue is connected in Phase 7.

The brief says *"be able to explain"* — verbal. Writing it down is this project's interpretation,
and a reasonable one: `FIREWALL_RULES.md` makes `docs/AI convestion.txt` the required home for
explanations of major work. Note that interpretation explicitly in the entry rather than implying
the brief demanded a document.

## Deliverable

One section appended to `docs/AI convestion.txt`, covering all four required points.

### 1. The trace

Follow one Add IP call from entry point to committed row, naming real files and real functions as
they exist after spec 01 — `main/app.py`, `main/db.py`, `AddIpRulesUseCase.execute`,
`PostgresRuleRepository.save_many`, `RuleRow`, and the `rules` table. Do not describe an idealised
version; read the code and describe what is there.

### 2. Which layer owns what

For each of `domain/`, `application/`, `adapters/` and `main/`: which files, and what
responsibility. Explain what `RuleRepositoryPort` is for — the application layer declares the
capability it needs, and the adapter supplies it, so the dependency points inward even though
control flows outward. Name the dependency rule the brief states:
`HTTP / Database / Queue → Adapters → Application → Domain`.

### 3. Why SQLAlchemy does not belong inside the domain

Explicitly required by the brief. Make it an argument, not a slogan. Useful angles: business rules
outliving a persistence library; the domain being testable with no database, which spec 02 now
proves by running `tests/unit` with Postgres stopped; `IPv4Address`'s rule being true regardless of
storage. Say concretely what would break if `FirewallRule` were a SQLAlchemy model — and note that
`RuleRow` and `FirewallRule` being separate types, with `_to_domain` translating between them, is
this principle already in effect.

### 4. What stays in Node.js until Phase 7

Per the brief: HTTP routing, HTTP request-format validation, and authentication/authorization stay.
Rule-processing logic and configuration database writes move to Python. **Both services can
currently write rules** — the Node endpoint is unchanged and still serves the application, which the
brief explicitly intends until Phase 7 replaces its database write with a RabbitMQ publication. Say
that plainly, including that it is a deliberate transitional state.

## Also close open decision 2c

`docs/plans/pdf-compliance-plan.md` carries an unanswered question from Project 2 Task 3:

> *"How can one build a configuration that is flexible enough so that according to the ENV var the
> database is addressed? What if a table needs to be changed but still preserve the flexibility and
> selection privilege of the ENV?"*

Answer it in the same entry, adopting **reading 1**: changing a table means writing a migration, and
the flexibility requirement is that the migration must target whichever database `ENV` selected —
not a hardcoded one. `node-service/src/adapters/database/migrate.ts` already reads
`config.DATABASE_URI`, so the property holds today; the deliverable was always the explanation.

Say why the alternatives were rejected: putting **table names** in config would make
`drizzle-kit generate` emit environment-dependent migrations, and table names already live in
exactly one place (`schema.ts`) with consumers importing the Drizzle symbol rather than a string.
Per-environment schemas or prefixes are redundant once two separate databases exist.

Then mark 2c resolved in `docs/plans/pdf-compliance-plan.md`.

## Acceptance criteria

> **How to report these.** Reproduce this checklist **filled in** inside your
> `docs/AI convestion.txt` entry, with the **actual command output pasted** under each item. A tick
> on its own is a claim, not evidence. Never tick an item you did not run *this pass*.
>
> Leave the boxes below unticked; this file is the contract and stays clean for re-runs.

- [ ] **1.** `docs/AI convestion.txt` contains a new section covering all four required points, each
      identifiable as its own part.
- [ ] **2.** Every file, class and function named in the trace **exists**. Verify each with a real
      `grep`, and paste the results. This is the item most likely to drift, because prose about code
      is not checked by anything — a trace naming a function that was renamed in spec 01 reads
      perfectly and is simply wrong.
- [ ] **3.** The trace describes the code **as it is now**, including spec 01's `main/app.py`
      (`bootstrap()`, `App.add_ip_rules_use_case`) and `main/db.py` (`build_engine`,
      `build_session_factory`) — not the pre-spec-01 shape, and not an idealised one.
- [ ] **4.** The 2c answer is present, and `docs/plans/pdf-compliance-plan.md` reflects it as
      resolved.
- [ ] **5.** `git diff --stat` shows **no changes under `python-rule-service/src/`**. This spec
      touches documentation only.
- [ ] **6.** `python -m pytest -v` still exits 0 — writing prose must not have broken anything.
- [ ] **7.** **No trap left for the next spec.** Spec 04 refactors the very code this trace
      describes, so note in `ralph/fix_plan.md` that the trace will need updating after it.
- [ ] **8.** The `docs/AI convestion.txt` entry **contains this checklist, reproduced filled in**,
      with the command output pasted under each item. The preamble above says so, but a requirement
      that lives only in prose is one that gets skipped — which is exactly what happened on the
      first run of this spec.

## If blocked

After 8 iterations, record the blocker in `ralph/fix_plan.md` and stop without the promise.
