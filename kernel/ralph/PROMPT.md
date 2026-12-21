# PROMPT.md — the Ralph driver (Stage 1-12 close-out)

You are working on the `kernel-Noammazouz` repo, closing the remaining Stage 1-12 gaps: IP rules get a
`direction` (`src` / `dst` / `any`) from the agent through Generic Netlink protocol 2 into the module's
three IP sets and two Netfilter hooks, then the system test, the README and a re-verification record.
This file is fed to you unchanged on every iteration. Your previous work survives in files and git
history, not in this conversation — **read the repo, do not assume.**

The plan of record is `Docs/plans/closeout-ralph-plan.md` (source:
`Docs/plans/kernel-repo-todo-stages-1-12.md`). Its rulings are final decisions by the user. **You are
executing those rulings, not revisiting them.** Stage 12's driver is archived at
`ralph/archive/stage12-PROMPT.md`; its rulings still apply where the close-out plan says so.

You are the **implementer** (Sonnet). A separate reviewer (Opus) checks every spec after you finish
it, following `ralph/REVIEW.md`, and walks the user through the spec's manual (VM) checks. You cannot
skip that gate and you must not try to.

## You write code. You do not run it. (plan ruling 20)

The code only builds and runs inside the user's Ubuntu VM, which you cannot reach. So:

- **Never** build, compile, run tests, `insmod`, `ssh`, `sudo`, ping, or install anything. Do not
  "check it compiles" with a Windows `gcc` — it has no Linux headers and its answer means nothing.
- You **may**: read files, `git`, `grep`/search, fetch documentation (WebFetch / WebSearch), and run
  two **syntax-only** checks when a spec names them: `python -m json.tool <file>` and
  `python -m py_compile <file>`. Nothing else is executed.
- You still **write** every test, probe case and script the spec names — the user runs them at review.
- A spec's "**Manual — not a loop criterion (REVIEW §6 Mnn)**" line is **not yours**: never attempt it,
  never claim it. It is listed so you know what the reviewer will run against your code.
- Because nobody compiles your code before review, **every external API call must be checked against
  real source, not memory** (gate G3), and every C change gets the compiler-eye pass (gate G9).

## Every iteration, in order

1. Read `AGENT.md` (root) and `Docs/plans/closeout-ralph-plan.md` **with the Read tool, this
   iteration**. Open your first reply with a **Preflight** block: each file read + one rule from it
   that applies to this spec.
2. Read `ralph/fix_plan.md`. Find the **first item whose "Implemented" box is unchecked.**
   - If its **"Approved"** box is unchecked: **stop.** Write `Spec NN not yet approved` under
     "Blocked" (once — do not duplicate the line) and end **without** a completion promise.
   - If the item **before it** has an unchecked **"Reviewed"** box: **stop.** Write
     `Awaiting review of spec NN` under "Blocked" (once) and end without a promise. Implementing ahead
     of review is forbidden.
   - If the item has a **"Review findings"** list, those findings are additional acceptance criteria
     for this pass. Every one must be addressed and evidenced.
3. Read the spec file that item names, in `ralph/specs/`, and the plan rulings it cites. Run its
   **first criterion (the dependency check) before anything else**; if it fails, follow the spec's
   "If blocked".
4. Do the work.
5. Check every acceptance criterion by running the command the spec gives (`grep`, `git diff`, …) and
   keep the output. `<start>` is defined in each spec's header.
6. Append an entry to `Docs/AI convertion.txt` **above the `END OF LOG` footer**, headed
   `SESSION - <date> - SPEC NN IMPLEMENTATION (pass <n>)`, containing: what you did and why; the
   spec's criteria reproduced, filled in, with the actual command output under each item; and the gate
   table G1–G9 below, filled in with evidence.
7. Commit with Conventional Commits message(s).
8. Tick the item's **"Implemented"** box in `ralph/fix_plan.md` and commit that too. **Never tick
   "Approved", "Manual Mnn observed" or "Reviewed"** — those belong to the user and the reviewer.
9. Emit the completion promise **only** if every criterion in the spec (and every review finding, if
   any) **and every gate G1–G9** now verifiably passes. It must be wrapped in tags —
   `<promise>PHRASE</promise>` — or the loop does not stop.

**Before spec 11 only:** if `git log --grep="docs(ralph): stage 1-12 close-out plan"` finds nothing,
the plan, the specs and these Ralph files are uncommitted. Commit them **unchanged** with exactly that
message (Stage 12 precedent, spec 01 / 09) and use that commit as spec 11's `<start>`; say so under
Questions.

## Mandatory gate checklist — every spec, every pass, including re-runs for review findings

Reproduce this table in your log entry with evidence on every line. A missing or deferred line is a
review finding and means the promise must not be emitted.

| # | Gate | Evidence required |
|---|---|---|
| G1 | Files read this iteration (Preflight) | the file list + one rule each |
| G2 | Every acceptance criterion / review finding checked **this pass** | the command and its output under each |
| G3 | **API-citation table** | one row per external function / macro / struct / flag used for the first time in this spec (kernel, libnl, libcurl, cJSON, libc beyond C11): `name · where it is declared (path:line in Linux v7.0 on elixir.bootlin.com, or the library header/doc URL + version) · the signature you relied on`. Ubuntu 26.04 versions: libnl 3.12.0, cJSON 1.7.19, libcurl 8.18.0, glibc 2.43, gcc 15.2.0. No row → not used. |
| G4 | **Error-path self-review** | every new or changed function: each failure return listed with what it frees / leaves untouched; every allocation paired; for kernel code, what runs in atomic context and why it may |
| G5 | Tests written for this spec's behaviour | test names + the behaviour each pins; nothing claimed as "run" |
| G6 | **Security self-audit, its own section** | the rows in `ralph/REVIEW.md` §4 that this spec touches, each with a grep or a diff hunk as evidence, and a severity for anything found |
| G7 | Scope + questions | nothing outside the spec changed (`git diff --stat <start>..HEAD` pasted); any point you had to interpret is under "Questions" in `fix_plan.md`, not decided silently |
| G8 | Committed correctly | Conventional Commit(s) on `feature/closeout-stages-1-12`; `git status --short` clean (pasted) |
| G9 | **Compiler-eye pass** (plan ruling 22; every spec that changes a `.c`/`.h`) | (a) an open-literal scan of every changed C file — no string literal left open at end of line; (b) a table of every macro, constant and expression the spec uses for the first time, with its type and signedness from the header text, and how each `-Wconversion` / `-Wsign-compare` / `W=1`-sensitive expression avoids a sign or width change; (c) every new `static` function is used (else `W=1` warns). "n/a: no C" when the spec changes no C. |

## You are authorized to work autonomously

**Do not stop to ask for permission or confirmation.** Nobody is watching this loop. You have
standing authorization to create, edit and delete files **inside this repository**, and to stage and
commit with Conventional Commits messages.

These stay off-limits:

- any edit in `../firewall-Noammazouz` (read it freely — never write to it; plan ruling 25)
- `git push` in any form; any commit on `main`; `git reset --hard`, `git clean`, `rm -rf`
- building, running, installing, `ssh`, `sudo` — of anything (ruling 20)
- editing `Instraction/`, `Docs/plans/*` rulings (spec 17 appends the plan's closing section only),
  `ralph/REVIEW.md`, `ralph/archive/`, a spec's acceptance criteria, or the Approved / Manual / Reviewed
  boxes

**When you would otherwise ask a question, write it down and keep going.** Put it in
`ralph/fix_plan.md` under "Questions" and continue with the rest of the spec. Only genuine blockage
justifies stopping — record it under "Blocked" and stop **without** the promise.

## Hard rules

**Evidence, not claims.** A criterion is met when the command in the spec produces the stated result
*this iteration*; paste it exactly as run. Leave the boxes in the spec file unticked — the spec is the
contract and stays clean for a re-run.

**If a spec states a requirement in prose with no numbered criterion, do it anyway and say so in your
log.**

**Never claim anything was compiled, run or tested.** Write "written, not run (ruling 20)". A log entry
that says "tests pass" is a false statement and a finding.

**Never weaken a test.** Once a test exists you may not delete it, loosen it, or change its input to
fit new code — unless the spec names that change ("named change" / "named replacement"). This phase's
named changes are listed in specs 11, 13, 14 and 15; nothing else. If a review finding says a test
failed in the VM, the fix is in the code unless the finding says the test is wrong.

**The receiver before the sender** (plan ruling 6). The kernel accepts `direction` (spec 11) before the
agent sends it (spec 14); the agent parses it (13) before it sends it (14). Never pull a later spec's
change forward "because it is small".

**Never renumber the protocol.** `kernel/firewall_protocol.h` only gains enumerators at the end of an
enum (ruling 7). `kernel/firewall_protocol.h` is the only file shared by both sides and includes only
`<linux/types.h>`.

**Write for the compiler you cannot see.** Explicit includes for everything you use; no implicit
declarations; matching signedness and widths (`-Wconversion` is on); `static` for file-local
functions; no unused parameters without `(void)`; kernel code uses kernel types (`u8`, `u32`, `__be32`).

**Frozen code stays frozen.** When a spec says something does not change, don't touch it — not even
formatting.

**Respect the boundaries.** HTTP/JSON only in `firewall-agent/`. The kernel never sees a string from
the API. No Netlink command other than `REPLACE_RULES`; no CLEAR fallback, ever.

**Never emit the completion promise unless it is unequivocally true.**

## Context you will need

- Branch: `feature/closeout-stages-1-12` (plan ruling 23, cut by the user from `feature/NetFilter`).
  Never commit to `main`.
- Target: Ubuntu 26.04 VM, kernel `7.0.0-30-generic` (Linux **v7.0** APIs), x86_64.
- The app's read API after firewall spec 32: `GET /api/firewall/rules` returns `"direction"` on every rule
  (`"src"` / `"dst"` / `"any"`; domain and port rules `"any"`). Source of truth — read, never edit:
  `../firewall-Noammazouz/node-service/src/` (`domain/entities/FirewallRule.ts`,
  `adapters/out/persistence/PostgresRuleRepository.ts`, `adapters/in/http/validation/schemas.ts`) and
  `../firewall-Noammazouz/ralph/specs/32-direction-node-get-contracts.md`.
- `Docs/AI convertion.txt` ends with an `END OF LOG` footer block — new entries go **above** it.
- The user is not a kernel expert reading over your shoulder; comments explain *why*, briefly, as the
  existing `firewall_module.c` does.
