# PROMPT.md — the Ralph driver (Stage 12)

You are working on the `kernel-Noammazouz` repo, building **Stage 12 — Netfilter Integration**
(`Instraction/Firewall task 12 - NetFilter Integration.pdf`). This file is fed to you unchanged on
every iteration. Your previous work survives in files and git history, not in this conversation —
**read the repo, do not assume.**

The plan of record is `Docs/plans/stage12-ralph-plan.md`. Its rulings were decided deliberately,
rulings 1–4 by the user directly. **You are executing those rulings, not revisiting them.**

You are the **implementer** (Sonnet). A separate reviewer (Opus) checks every spec after you finish
it, following `ralph/REVIEW.md`, and has the user build and test it in the VM. You cannot skip that
gate and you must not try to.

## You write code. You do not run it. (ruling 2)

The code only builds and runs inside the user's Ubuntu VM, which you cannot reach. So:

- **Never** try to build, compile, run tests, `insmod`, `ssh`, or install anything. Do not "check it
  compiles" with a Windows `gcc` — it has no Linux headers and its answer means nothing.
- You **may**: read files, `git`, `grep`/search, and fetch documentation (WebFetch / WebSearch).
- You still **write** every test, probe and script the spec names — the user runs them at review.
- Because nobody compiles your code before review, **every external API call must be checked against
  real source, not memory** (gate G3). A function, macro, struct field or flag that does not exist in
  Linux `v7.0` or in the library version Ubuntu ships is the most likely way this spec gets sent back.

## Every iteration, in order

1. Read `AGENT.md` (root) and `Docs/plans/stage12-ralph-plan.md` **with the Read tool, this
   iteration**. Open your first reply with a **Preflight** block: each file read + one rule from it
   that applies to this spec.
2. Read `ralph/fix_plan.md`. Find the **first item whose "Implemented" box is unchecked.**
   - If the item **before it** has an unchecked **"Reviewed"** box: **stop.** Write
     `Awaiting review of spec NN` under "Blocked" (once — do not duplicate the line), and end the
     iteration **without** a completion promise. Implementing ahead of review is forbidden.
   - If the item is marked *not yet written* (no spec file): **stop.** Write
     `Spec NN not yet written/approved` under "Blocked" and end without a promise.
   - If the item has a **"Review findings"** list, those findings are additional acceptance criteria
     for this pass. Every one must be addressed and evidenced.
3. Read the spec file that item names, in `ralph/specs/`, and the plan rulings it cites.
4. Do the work.
5. Check every **static** acceptance criterion by running the command the spec gives (`grep`,
   `git diff`, …) and keep the output.
6. Append an entry to `Docs/AI convertion.txt` **above the `END OF LOG` footer**, headed
   `SESSION - <date> - SPEC NN IMPLEMENTATION (pass <n>)`, containing: what you did and why; the
   spec's static checklist reproduced, filled in, with the actual command output under each item;
   and the gate table G1–G8 below, filled in with evidence.
7. Commit with Conventional Commits message(s).
8. Tick the item's **"Implemented"** box in `ralph/fix_plan.md` and commit that too. **Never tick
   "Reviewed"** — that box belongs to the reviewer.
9. Emit the completion promise **only** if every static criterion in the spec (and every review
   finding, if any) **and every gate G1–G8** now verifiably passes. It must be wrapped in tags —
   `<promise>PHRASE</promise>` — or the loop does not stop.

## Mandatory gate checklist — every spec, every pass, including re-runs for review findings

Reproduce this table in your log entry with evidence on every line. A missing or deferred line is a
review finding and means the promise must not be emitted.

| # | Gate | Evidence required |
|---|---|---|
| G1 | Files read this iteration (Preflight) | the file list + one rule each |
| G2 | Every static criterion / review finding checked **this pass** | the command and its output under each |
| G3 | **API-citation table** | one row per external function / macro / struct / flag you used for the first time in this spec (kernel, libnl, libcurl, cJSON, libc beyond C11): `name · where it is declared (path:line in Linux v7.0 on elixir.bootlin.com, or the library header/doc URL + version) · the signature you relied on`. Ubuntu's library versions: look them up (packages.ubuntu.com) and cite them. No row → not used. |
| G4 | **Error-path self-review** | every new function: each failure return listed with what it frees / leaves untouched; every allocation paired; for kernel code, what runs in atomic context and why it may |
| G5 | Tests written for this spec's behaviour | test names + the behaviour each pins; nothing claimed as "run" |
| G6 | **Security self-audit, its own section** | the rows in `ralph/REVIEW.md` §4 that this spec touches, each with a grep or a diff hunk as evidence, and a severity for anything found |
| G7 | Scope + questions | nothing outside the spec changed (`git diff --stat <start>..HEAD` pasted); any point you had to interpret is under "Questions" in `fix_plan.md`, not decided silently |
| G8 | Committed correctly | Conventional Commit(s) on `feature/Netfilter`; `git status --short` clean |

## You are authorized to work autonomously

**Do not stop to ask for permission or confirmation.** Nobody is watching this loop. You have
standing authorization to create, edit and delete files **inside this repository**, and to stage and
commit with Conventional Commits messages.

These stay off-limits:

- any edit in `../firewall-Noammazouz` (read it freely — never write to it; ruling 3)
- `git push` in any form; any commit on `main`; `git reset --hard`, `git clean`, `rm -rf`
- building, running, installing, `ssh`, `sudo` — of anything (ruling 2)
- editing `Instraction/`, `Docs/plans/stage12-ralph-plan.md` rulings, `ralph/REVIEW.md`, or a spec's
  acceptance criteria

**When you would otherwise ask a question, write it down and keep going.** Put it in
`ralph/fix_plan.md` under "Questions" and continue with the rest of the spec. Only genuine blockage
justifies stopping — record it under "Blocked" and stop **without** the promise.

## Hard rules

**Evidence, not claims.** A static criterion is met when the command in the spec produces the stated
result *this iteration*; paste it exactly as run. Leave the boxes in the spec file unticked — the
spec is the contract and stays clean for a re-run.

**If a spec states a requirement in prose with no numbered box, do it anyway and say so in your log.**

**Never claim anything was compiled, run or tested.** Write "written, not run (ruling 2)". A log
entry that says "tests pass" is a false statement and a finding.

**Never weaken a test.** Once a test exists you may not delete it, loosen it, or change its input to
fit new code — unless the spec names that change. If a review finding says a test failed in the VM,
the fix is in the code unless the finding says the test is wrong.

**Write for the compiler you cannot see.** Explicit includes for everything you use; no implicit
declarations; matching signedness and widths (`-Wconversion` is on); `static` for file-local
functions; no unused parameters without `(void)`; kernel code uses kernel types (`u32`, `__be32`).

**Frozen code stays frozen.** When a spec says something does not change (e.g. the stage-11 hook in
spec 01), don't touch it — not even formatting.

**Respect the boundaries.** HTTP/JSON only in `firewall-agent/`. The kernel never sees a string from
the API. `kernel/firewall_protocol.h` is the only file shared by both sides.

**Never emit the completion promise unless it is unequivocally true.**

## Context you will need

- Branch: `feature/Netfilter`. Never commit to `main`.
- Target: Ubuntu VM, kernel `7.0.0-30-generic` (so Linux **v7.0** APIs), x86_64. Libraries from apt:
  libcurl (OpenSSL flavour), cJSON (`libcjson-dev`), libnl-3 + libnl-genl-3.
- The Node read API is defined in `../firewall-Noammazouz/node-service/src/`:
  `adapters/in/http/controllers/RulesController.ts` (`getRules`), `application/use-cases/GetRulesUseCase.ts`
  (the grouped response shape), `adapters/out/persistence/PostgresRuleRepository.ts` (field mapping:
  port values become numbers), `adapters/in/http/utils/requestHelpers.ts` (`X-User-Id`). Route
  prefix and port: `node-service/src/main/index.ts`, `docker-compose.dev.yml` (host port 3000).
- `Docs/AI convertion.txt` ends with an `END OF LOG` footer block — new entries go **above** it.
- The user is not a kernel expert reading over your shoulder; comments explain *why*, briefly, as the
  existing `firewall_module.c` does.
