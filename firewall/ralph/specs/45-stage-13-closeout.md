# Spec 45 — Stage 13 close-out

**Completion promise:** `<promise>STAGE-13-COMPLETE</promise>` · **Max iterations:** 10

**Depends on:** spec 44 Reviewed. **Plan rulings:** 4, 24.

## Why

A newcomer must be able to start the whole product from the README, and the record must match the code. The Logs & Testing tab needs its
final state for this stage.

## What to do

1. The user decided to build the filter logs in stage 19 (Q1 in the plan). Keep the tab as spec 43 left it: no log source is connected yet, plus the
   command for the VM. Do not mention stage numbers on the page. R64 stays open in the review file, planned for stage 19.
2. README: what the front end is, how to start it (whole stack, or alone with `npm run dev`), its address, its settings, and the warning that there is
   no login until stage 15. Update the service list, the run order and the test commands. Update the root `README.md` table of the repo.
   **For an outsider, near the top of `README.md`** (user's request, 2026-12-22), before any setup step: a table of the folders and a small flow diagram.
   The service folders stay where they are; there is no `backend/` folder.

   | Folder | What it is |
   |---|---|
   | `frontend/` | The website (Next.js) |
   | `node-service/` | Backend: the API |
   | `python-rule-service/` | Backend: checks the rules and saves them |
   | `../kernel/` | The Linux part that blocks the packets |

   ```text
   Browser → frontend (3001) → node-service (3000) → RabbitMQ → python-rule-service → PostgreSQL
   ```

   One sentence under the diagram: `node-service` reads the rules directly from PostgreSQL, and the kernel agent gets them from `node-service`.
3. `docs/ARCHITECTURE.md`: the request path browser → Next.js server → API → broker → Python → database, for one read and one write, and why the page reads again.
4. `docs/TESTING.md`, `docs/QUICK_START.md`, `AGENT.md`: counts and commands.
5. CHANGELOG `[6.0.0]`: a front end, and the API answers from spec 39 that changed, listed one by one. Same version in `node-service/package.json` and
   `frontend/package.json`.
6. Review file: every R and T of this stage has its final status; the summary table is added up again.
7. Plan: "How the loop actually went" for stage 13: specs, passes, findings, what to change for stage 14.
8. `fix_plan.md`: every open Note sorted into "stage NN", "close-out" or "dropped, because …".
9. `scripts/audit-g6.sh`: close the two Low gaps from the review of spec 38a (user, 2026-12-24). Do this first, in its own commit. The rule: each
   secret is defined once, on a plain `NAME=value` line, quoted if it has special characters; the script refuses anything else.
   - **C1, a name defined twice.** Count the definitions of `CLOUDAMQP_URL` and `POSTGRES_PASSWORD` in every form Compose accepts: `NAME=`, `NAME =`, `NAME:`,
     each also with spaces or `export` before the name. A line that starts with `#` is not a definition. More than one in `.env.dev` or in an existing
     `.env.prod` → exit 1, also when the values are equal. The message names the file, the name and the number, never a value, and the last line
     lists it under `NOT CHECKED`. Do not work out which value wins.
   - **C2, shell characters without quotes.** An unquoted value with `&`, `;`, `|`, `<`, `>`, `(` or `)`, or with a `~` at its start or after a `:`, is "not
     readable" → exit 1: `source` reads it differently from Compose. The same value in single or double quotes is accepted and searched for.
   - The comment of `env_value`, the script's header and `AGENT.md` say exactly this, and advise single quotes for a value with special characters.
   - Not `docker compose config --environment` as the parser: it prints the secrets, needs Docker, and a variable set in the shell replaces the
     value of the file.
10. The timing test `test_the_domain_pattern_is_fast_on_hostile_input` in `python-rule-service/tests/unit/test_value_objects.py` must not depend on how busy the
    machine is (Q10 e; user, 2026-12-25). In its own commit. It compares each hostile input with one twice as long, instead of with 50 ms:
    - Keep every shape in `_HOSTILE`. Double the **repeated part** and keep the ending: `raw + raw` puts a bad ending in the middle, where the check stops early
      (measured: 1.03 instead of 2). `"a" * 64 + ".com"` is too short to time: check it only for its result.
    - Measure the two lengths alternately and take the fastest of several runs of each. The long one may take at most **3 times** as long.
    - Measured on 2026-12-25: at most 2.2 with every core busy; 3.3 to 4.4 with a quadratic check. If 3 does not hold, write a Question; do not raise it.
    - The product code `domain.py` does not change. The other timing tests are not part of this.
11. A new test in `frontend/tests/unit/app/pages.test.tsx` notices when the Tab key cannot reach the "Skip to content" link (C1 of the review of spec 42; user,
    2026-12-27). In its own commit. The order test there stays as it is; it stays green with `hidden` on the link's row or `tabIndex={-1}` on the link.
    - Put the body of the root layout, rendered with `renderOnServer`, into jsdom's document. Press Tab once with `@testing-library/user-event` (already installed).
      The focus must be on "Skip to content". Tried on 2026-12-27: green on the page as it is, red for both mutations.
    - `src/app/layout.tsx` does not change.
12. Three more checks in `frontend/tests/unit/components/tabs.test.tsx` (C2 of the review of spec 43; user, 2026-12-27). In their own commit. Add them to the existing tests of
    the two tabs; no existing line changes and the number of tests stays the same. Tried on 2026-12-27: green on the page as it is, red for each mutation of criterion 18.
    - API Interface: the table's parent has the class `overflow-x-auto`, so that on a phone the table scrolls inside its box.
    - API Interface: the text says that POST, PATCH and DELETE answer 202, "the request is accepted, not yet applied".
    - Kernel Modules: the text says that the agent hands the module the active blacklist rules for IP addresses and ports "over Generic Netlink".
    - The tabs themselves do not change. If spec 44 changed one of these texts, check the new text instead and say so in the log.

## Acceptance criteria

1. ☐ The Logs & Testing tab says that no log source is connected and shows the command; HTML pasted. R64 is still open, planned for stage 19.
2. ☐ Every command in the README's start section was run in this pass, in order, on the existing volume.
3. ☐ Stale-doc greps over `git ls-files '*.md' 'scripts/*'` in both halves of the repo: old test counts, "no front end", old service lists. Before and after.
4. ☐ The review file's summary table equals a count of its rows by a pasted command.
5. ☐ No code change apart from the tab's text, the version numbers, `scripts/audit-g6.sh`, the timing test of part 10, the
   skip link test of part 11 and the checks of part 12 (`git diff --stat`).
6. ☐ Every relative link in the changed documents points to an existing file; checked by a pasted command.
7. ☐ The README's folder table and flow diagram come before its first setup step (line numbers pasted), and every folder in the table exists.
8. ☐ C1, with invented credentials in clones outside the repo, deleted afterwards: `NAME=old` followed by the new value as `NAME=`, `export NAME=`, `  NAME=`,
   `NAME =` and `NAME:`, in turn, with the new value committed → exit 1 each, and the message gives the number. The same value twice → exit 1. One
   definition plus a `# NAME=…` comment line → exit 0.
9. ☐ C2, the same way: each listed character without quotes → exit 1 and "not readable". The same values in single quotes: committed → exit 1 with a count
   above 0; not committed → exit 0.
10. ☐ No output of 8 and 9 contains a value (`grep -cF` → 0).
11. ☐ Mutations: without the C1 rule, the `export NAME=` case wrongly exits 0; without the C2 rule, an unquoted `&` that is not committed wrongly exits 0.
12. ☐ The 50 cases in the log entry "SPEC 38a IMPLEMENTATION, pass 2" still give the wanted result (about 25 minutes, in the background).
13. ☐ In this repo, after the change: `bash scripts/audit-g6.sh "$(git merge-base HEAD main)"` exits 0. Output pasted whole.
14. ☐ G1–G10.
15. ☐ Part 10: the test passes 10 times in a row while other processes keep every core busy. The command and the highest ratio are pasted.
16. ☐ Part 10, mutation: a quadratic check in `domain.py` turns the test red; restored, it is green. The number of Python tests is unchanged.
17. ☐ Part 11, mutations: `hidden` on the skip link's row, then `tabIndex={-1}` on the link: the new test is red for each; restored, it is green. The front end has
    one test more than before, and part 4 uses the new count.
18. ☐ Part 12, mutations: the `overflow-x-auto` box of the API table replaced by a plain `<div>`; "over Generic Netlink" -> "over HTTP"; "accepted, not yet applied" -> "applied".
    Each turns a test red; restored, all green.

**Commits:** `fix: refuse ambiguous env lines in the security audit script`, `test(python): make the domain timing test independent of the load`,
`test(frontend): check that the Tab key reaches the skip link`, `test(frontend): pin the texts and the scroll box of two tabs`, then `docs: close stage 13`

**Manual — not a loop criterion:** M11, which includes the full stage run (plan ruling 25). It needs the VM.

## Out of scope

Specs for stage 14: Opus writes them after this review.
