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

## Acceptance criteria

1. ☐ The Logs & Testing tab says that no log source is connected and shows the command; HTML pasted. R64 is still open, planned for stage 19.
2. ☐ Every command in the README's start section was run in this pass, in order, on the existing volume.
3. ☐ Stale-doc greps over `git ls-files '*.md' 'scripts/*'` in both halves of the repo: old test counts, "no front end", old service lists. Before and after.
4. ☐ The review file's summary table equals a count of its rows by a pasted command.
5. ☐ No code change apart from the tab's text and the version numbers (`git diff --stat`).
6. ☐ Every relative link in the changed documents points to an existing file; checked by a pasted command.
7. ☐ The README's folder table and flow diagram come before its first setup step (line numbers pasted), and every folder in the table exists.
8. ☐ G1–G10.

**Commit:** `docs: close stage 13`

**Manual — not a loop criterion:** M11, which includes the full stage run (plan ruling 25). It needs the VM.

## Out of scope

Specs for stage 14: Opus writes them after this review.
