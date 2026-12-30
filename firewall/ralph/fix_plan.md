# fix_plan.md — the work queue (stages 13–20)

Take the **first item whose "Implemented" box is unchecked**, if the item before it is **Reviewed**. The implementer ticks **Implemented**, the reviewer
ticks **Reviewed**, the user approves.

Plan: `docs/plans/stages13-20-ralph-plan.md`. Requirements and tasks: `docs/plans/project-review-stages-13-20.md`. The close-out's queue is
`ralph/archive/closeout-fix_plan.md`; specs 06–37a are in `ralph/archive/specs/`.

```text
# implement: new terminal in firewall/, Claude Code with Sonnet
/ralph-loop:ralph-loop "Read ralph/PROMPT.md and follow it exactly." --completion-promise "<PHRASE>" --max-iterations <N>

# review: new VS Code chat with Opus
Review spec NN per ralph/REVIEW.md.
```

---

## Stage 13 — branch `feature/stage-13-front-end`

- **38** — Environment, baseline, audit script → `ralph/specs/38-baseline-and-audit-script.md`
Promise: `<promise>BASELINE-COMPLETE</promise>` · max iterations 10
  - [x] Approved (user, 2026-12-22)
  - [x] Implemented
  - [x] Reviewed (2026-12-23, pass; C1-C4 carried, see Q2 and Q4)
- **39** — API input fixes and success tests (R28) → `ralph/specs/39-api-input-fixes.md`
Promise: `<promise>API-INPUT-COMPLETE</promise>` · max iterations 15
  - [x] Approved (user, 2026-12-22) — includes ruling 18, which makes `1.2.3.4` an invalid domain
  - [x] Implemented
  - [x] Reviewed (2026-12-24, pass in the fourth review; findings 1-6 closed; C1 carried to spec 45, see Notes)
  - **Review findings** (evidence in the log, "SPEC 39 REVIEW: sent back" and "SPEC 39 RE-REVIEW: sent back" and "SPEC 39 RE-REVIEW 2: sent back"). **All closed.**
    1. *Closed, the rest is finding 5.* **`POST /ports` has no whitelist success test** (Medium). Part E.3 asks to vary "both modes"; all four counted tests send `blacklist`.
       With `PortController` always passing `'blacklist'`, the six HTTP test files stay green (200 passed); the same change for IPs or
       domains is red. *Done when:* an HTTP test sends a port with `mode: "whitelist"` and checks the published payload, that mutation turns
       it red (output pasted), the R28 table has the row, and every document with a test count is measured and updated.
    2. *Closed.* **`README.md:402` still says "it is 585 now"** (Low). G8 asks for a grep of every changed number. *Done when:* it has the measured
       number, and a grep for `585`, `613`, `653` and `1238` over `git ls-files '*.md' 'scripts/*'` shows only dated records.
    3. *Closed.* **R13 in the review file is no longer true** (Low): it says port 70000 returns `VALIDATION_ERROR`. *Done when:* R13 names only what is
       open (`X-User-Id: 1.5` answers 500 on reads); its status stays "Needs Improvement".
    4. *Closed.* **Criteria 7, 8, 9 and 14 have results but no commands** (Low). The log speaks of "a driver script" that nobody else has; PROMPT.md asks for
       commands "exactly as you ran them, in full". *Done when:* the next entry has the commands or scripts for these four.
    5. *Closed.* **`README.md:794` says "Integration/E2E API tests: 254 tests"** (Low). Measured with `jest --json`: 255. The rows of that list add up to
       632, the headline above them says 633. *Done when:* the row has the measured number, the rows add up to the headline (sum pasted), and a
       grep for `254`, `632` and `1301` over `git ls-files '*.md' 'scripts/*'`, without `ralph/` and the AI log, gives no current count.
    6. *Closed.* **`docs/ARCHITECTURE.md` still describes the old port check** (Low; the earlier reviews missed it). Line 226 says Zod checks "port outside
       1..65535 — **checked first**". Since part A the `Port` value object does that, after the `X-User-Id` check: `{"values":[70000]}` without
       the header now answers "User ID is required" (before: "Too big: …"). Line 228 lists the value-object errors without `INVALID_PORT`.
       Lines 121 and 226 cite the schemas at `:24-65` and `:22-65`; they are now at `:31-76` and `:22-76`. *Done when:* row 226 no longer has the
       port range, row 228 names ports and `INVALID_PORT`, a `direction` on a domain or port rule is in the format row, the cited lines match
       `schemas.ts` (`sed -n` output pasted), and `git grep -n -E '65535|schemas\.ts:' -- docs/ARCHITECTURE.md` is pasted with no old statement
       left. No code or test changes.
- **38a** — Close the gaps in the audit script (from Q2 and Q4) → `ralph/specs/38a-audit-script-gaps.md`
Promise: `<promise>AUDIT-GAPS-COMPLETE</promise>` · max iterations 10 · before the stage branch is pushed
  - [x] Approved (user, 2026-12-23)
  - [x] Implemented
  - [x] Reviewed (2026-12-24, pass in the second review; findings 1-3 closed; C1 and C2 carried to spec 45, see Notes)
  - **Review findings** (evidence in the log, "SPEC 38a REVIEW: sent back"). Criteria 1-11 all reproduced; these are gaps beside them. **All closed.**
    1. *Closed.* **A leaked secret can still end in `RESULT: OK`** (Medium; part B.3). `env_value` takes everything after `=`. Compose and `source` drop a comment
       and spaces after the value; the script searches for them too. `POSTGRES_PASSWORD=x # local`, `x` with spaces after it, and `"x" # local`, each with `x`
       committed: exit 0, "none … was found". The real env files have no such line today (counts 0). The row of
       `CLOUDAMQP_URL` misses it too, but its password row still catches the leak. *Done when:* these three cases exit 1 for `POSTGRES_PASSWORD`, and the
       `CLOUDAMQP_URL` row itself no longer says 0 for them (find the value, or refuse the line); a `#` with no space before it stays part of the value (case pasted); a mutation of the new guard makes one case wrongly exit 0; the 29 cases of the log still give the wanted result.
    2. *Closed.* **An npm audit that did not run can look clean** (Low; C2). With npm's `offline=true` (here `npm_config_offline=true`), `npm audit` contacts nobody,
       prints "found 0 vulnerabilities" and exits 0; 19 are known. *Done when:* with that setting the script reports the real number or exits 1
       (output pasted).
    3. *Closed.* **The header claims more than the samples do** (Low). `audit-g6.sh:16`: "The control proves that one alternative of the pattern works, the samples
       prove the others." 26 of the 66 top-level alternatives can be removed and no sample notices, for example `os\.system`, `sql\.raw`, `document\.write`,
       `jwt`. *Done when:* each alternative has a sample (removing each in turn is red, output pasted), or the comment says which ones are not proved.
- **40** — Front-end project → `ralph/specs/40-frontend-project.md`
Promise: `<promise>FRONTEND-PROJECT-COMPLETE</promise>` · max iterations 20
  - [x] Approved (user, 2026-12-22) — includes the packages in ruling 16
  - [x] Implemented
  - [x] Reviewed (2026-12-24, pass in the second review; findings 1-2 closed; C1 and C2 carried to spec 44, see Notes)
  - **Review findings** (evidence in the log, "SPEC 40 REVIEW: sent back"). All 14 criteria reproduced; these are gaps beside them. **All closed.**
    1. *Closed.* **No test notices when the front end listens on every network interface** (Low). `scripts/launchNext.mjs` passes `-H 127.0.0.1` because there is no login
       yet (ruling 12). Without it all 100 tests pass and the server listens on `0.0.0.0:3001` and `[::]:3001`. PROMPT.md asks for a mutation run for
       every new guard. *Done when:* a test covers both `dev` and `start`; removing `'-H', '127.0.0.1'` turns it red (output pasted), restored it is green;
       every document with a test count is measured and updated.
    2. *Closed.* **AGENT.md:72 promises a check that does not happen** (Low). It says the type check covers `scripts/`. `npx tsc --noEmit --listFilesOnly` lists no file of
       `scripts/`, and `src/config/wholeNumber.mjs` is loaded without checking its types. A wrong type in both files and an undefined name in `launchNext.mjs`
       leave `npm run typecheck` and `npm run lint` at exit 0. *Done when:* `npm run typecheck` exits non-zero for a wrong type in `scripts/launchNext.mjs` and in
       `src/config/wholeNumber.mjs`, and for an undefined name in `launchNext.mjs` (three outputs pasted, files restored), and AGENT.md:72 is true.
- **41** — Image and compose → `ralph/specs/41-frontend-docker.md`
Promise: `<promise>FRONTEND-DOCKER-COMPLETE</promise>` · max iterations 15 · needs H3, H4
  - [x] Approved (user, 2026-12-22)
  - [x] Implemented
  - [x] Manual M8 observed (user, 2026-12-25, all four steps)
  - [x] Reviewed (2026-12-25, pass in the first review; no findings)
- **42** — Layout → `ralph/specs/42-layout.md`
Promise: `<promise>LAYOUT-COMPLETE</promise>` · max iterations 15
  - [x] Approved (user, 2026-12-22; item 2 changed by the user 2026-12-25, Q14)
  - [x] Implemented (pass 2, 2026-12-25: findings 1-4; pass 3, 2026-12-25: finding 5)
  - [x] Manual M9 observed (user, 2026-12-25, all five steps; the changed parts again in the re-review; step 1, the skip link, 2026-12-27)
  - [x] Reviewed (2026-12-27, pass in the third review; findings 1-5 closed; C1 carried to spec 45, see Notes)
  - **Review findings** (evidence in the log, "SPEC 42 REVIEW: sent back" and "SPEC 42 RE-REVIEW: sent back"). **All closed.** All 8 criteria reproduced; 1 and 2 are gaps beside them, 3 and 4 are the user's new wishes.
    1. *Closed.* **No test notices when the home page loses its tabs bar** (Low). Without `<TabsBar />` in `src/app/page.tsx` all 51 layout tests pass. The same without `tabIndex={-1}` in
       `PageMain.tsx`, which its comment calls the way the skip link moves the focus. *Done when:* a test of the home page finds the "Tabs" navigation, a test pins that the
       skip link's target can take the focus, and each of the two mutations turns red (output pasted), restored green.
    2. *Closed, the look is finding 5.* **"Skip to content" has no visible focus outline** (Low; item 7). The link is as wide as the window: three sides of the outline are off-screen, the Navbar covers the
       fourth. The user missed the link at first in M9. *Done when:* all four sides of the outline are inside the window and not covered, the link is easy to notice, and
       the log says how that was achieved (seen by the user in the re-review).
    3. *Closed.* **`/` opens Overview** (user, Q14). *Done when:* `/`, and so the logo and the home icon, shows Overview and marks it in all three navigations; `/rules` still leads to
       `/?tab=rules`; the live script shows it on dev and production; every document and comment that calls the rules the default is changed.
    4. *Closed.* **A wrong `?tab=` answers 404** (user, Q14): empty, unknown or repeated, with the not-found page, Navbar and Footer. `notFound()` inside `Suspense` is too late, the status
       stays 200 (Next.js docs: `file-conventions/loading.md`, "Status codes"); they name a check in `proxy.ts` before the page starts. *Done when:* the new criterion 3 passes
       on dev, `npm start` and the standalone server; every tab, `/profile` and `/settings` still answer 200; a mutation of the check turns a test red; one rule decides
       what a valid tab is; every document with a test count is measured and updated.
    5. *Closed.* **The focused "Skip to content" link looks bad and covers the logo** (Low; user, M9: "it looks ugly", "not cover the logo"). The user chose: a slim row above the Navbar,
       there only while the link has the focus, so it pushes the page down; in it a white rounded button with dark text on the Navbar's dark blue, with a thin white outline
       and a small gap around it. *Done when:* on focus the row covers nothing and all four sides of the outline are visible, at full width and at 360 px, without sideways
       scroll; without focus it takes no space; the link is still the first thing the Tab key reaches and Enter still moves the focus to `main`; the comment in `layout.tsx`
       describes the new look; the log has the measured positions (link, row, Navbar), or says plainly that they were not measured in a browser.
       Permitted test replacement: in the order test of `pages.test.tsx`, the first element of `body` may become the row, if the test still checks that the link in it comes first.
    Permitted test replacements for findings 3 and 4 only: the cases in `pages.test.tsx` and `navigation.test.ts` that expect the rules tab for a missing or wrong value. Inputs unchanged.
- **43** — API client and read-only tabs → `ralph/specs/43-api-client-and-read-tabs.md`
Promise: `<promise>READ-TABS-COMPLETE</promise>` · max iterations 20
  - [x] Approved (user, 2026-12-22)
  - [x] Implemented (pass 2, 2026-12-27: findings 1-4)
  - [x] Reviewed (2026-12-27, pass in the second review; findings 1-4 closed; C1 and C2 carried, see Notes)
  - **Review findings** (evidence in the log, "SPEC 43 REVIEW: sent back"). **All closed.** All 12 criteria reproduced; these are gaps beside them.
    1. *Closed.* **The tabs can lose what the spec asks for and no test notices** (Medium). `RuleList` and `RuleSummary` are tested alone, and the layout and page tests replace them with nothing. With `{null}`
       instead of `<RuleList />` in `FirewallRulesTab.tsx`, or instead of `<RuleSummary />` in `OverviewTab.tsx`, all tests of `components/`, `app/` and the client pass (68). So they do when the API
       table has no rows, when the Rules tab says that domains and whitelists are "enforced too", without "This page cannot see whether the module is loaded", and without "No log source is
       connected yet" or with a wrong command in the Logs tab. *Done when:* tests of the five tabs turn red for each of these seven mutations (output pasted), restored green.
       The mocks of `RuleList` and `RuleSummary` that this spec added may show a marker instead of `null`; no other line of an existing test changes.
    2. *Closed.* **No test notices a wrong direction in the list** (Low). With the labels of `dst` and `any` swapped in `src/config/ui.ts` all 68 tests pass: only `src` is tested. *Done when:* the list is tested
       with all three directions; the swap turns it red (output pasted), restored green.
    3. *Closed.* **"Never cached" has no test** (Low; part A). Without `cache: 'no-store'` all 68 tests pass. Today the page is read fresh anyway, because it uses `searchParams`; the line is what keeps it so
       on a static page. *Done when:* a test pins it for `getRules()` and `getHealth()`; removing the line turns it red (output pasted), restored green.
    4. *Closed.* **On a phone the API table is hard to read** (Low). At 360 px the Example column is 80 px wide and `break-all` cuts the JSON inside words ("bl/acklis/t"): the `POST /ips` row is 284 px high, the table
       1090 px. *Done when:* at 360 px no example is cut inside a word and the page itself does not scroll sideways (the table may, inside its box); the log says how it was measured, or plainly that
       it was not measured in a browser.
    For all four: every document with a test count is measured and updated.
- **44** — Add, switch and delete rules → `ralph/specs/44-write-rules.md`
Promise: `<promise>WRITE-RULES-COMPLETE</promise>` · max iterations 20 · needs H3, H4
  - [x] Approved (user, 2026-12-22; part E and criteria 13-16, unknown hosts and foreign frames, 2026-12-27)
  - [x] Implemented (pass 2, 2026-12-27: findings 1-5; pass 3, 2026-12-27: findings 6 and 7; pass 4, 2026-12-27: finding 8; pass 5, 2026-12-28: findings 9-12)
  - [x] Manual M10 observed (user, 2026-12-28, all six steps, step 6 in the VM)
  - [x] Reviewed (2026-12-28, pass in the fifth review; findings 1-12 closed; C1, C2 and C3 carried, see Notes)
  - **Review findings** (evidence in the log, the four entries "SPEC 44 REVIEW: sent back"). **All closed.**
    1. *Closed.* **The list's controls can go missing or act on the wrong rule and no test notices** (Medium; part C). `RuleControls` is tested alone, and the list's tests read only the text of the cells. All 460 tests pass
       with `null` instead of `<RuleControls />` in `RuleList.tsx`, with `active={!rule.active}`, with `id={rule.id + 1}`, and without `<RuleWrites>` in `FirewallRulesTab.tsx`, where every button then does
       nothing. *Done when:* tests turn red for each of these four mutations (output pasted), restored green: from the list as the tab shows it, the switch and the delete button of one rule among
       several send that rule's own ID and state. No existing test is weakened.
    2. *Closed.* **The result of the write before stays on the page while the next one runs, and a second "Applied." is not announced** (Medium; part D, ruling 14). `RuleWrites.tsx` clears the message inside the
       transition of the caller, so React shows the cleared state only when the write has ended. Seen in Chrome: "Applied." while a delete was still running, and no change in the
       `role="status"` region for a second equal result. A failure text comes the same way. *Done when:* once a write starts, neither the old result nor the old failure is shown; two equal results in a row
       each change the status region; a double click still sends one request; tests pin all three, and removing the clearing turns one red (output pasted). The log says how it was
       checked in a browser, or plainly that it was not.
    3. *Closed.* **The keyboard focus is lost after every action** (Low). After add, switch, Cancel and delete `document.activeElement` is `body`. *Done when:* after a switch the focus is on that switch, after Cancel on that
       rule's delete button, after an add in the form, after a delete on something that still exists and makes sense; it does not take the focus from a user who has moved on meanwhile; tests pin
       it, and a double click still sends one request.
    4. *Closed.* **An API error 500 is shown as "The firewall API refused the request. Nothing was changed."** (Low). `writeFailed` treats every error answer but the broker's 503 as a refusal; for a 500 the page cannot know that.
       *Done when:* a 5xx other than the broker's 503 gets a text that claims neither, with a test; the texts for 400 and 429 stay.
    5. *Closed.* **The text for the broker's 503 changes** (user, Q20; spec 44, part A, is updated). *Done when:* it is "The message broker is not reachable. Check the list before you try again.", and the test of the
       503 expects it. That one expected text in `tests/unit/server/actions/rules.test.ts` may be replaced; its input stays.
    6. *Closed.* **A double click on a rule's switch can also switch the next rule** (Medium; criterion 8). Caused by the fix of finding 2: when a result is shown, the first click removes it at once, the table moves up
       24 px, and the second click lands on the switch of the row below. Chrome, 120 ms between the clicks, 3 of 3 tries: two requests, for two rules; before pass 2 (`2adde1b`) one request, 0 px. The page then says
       only "Applied.". jsdom has no layout, so no test sees it. *Done when:* the position of the list's rows does not depend on the result and failure messages, neither when one goes nor when one appears, also for
       a message of several lines and at 360 px; findings 2 and 3 stay closed; a double click on a switch while a message is shown sends one request; a test pins what jsdom can see of the solution, and a mutation turns
       it red (output pasted). The log says how it was measured in a browser, or plainly that it was not. **Live tests:** use own rules only, and keep rule 195 (the user's) from being clicked.
    7. *Closed.* **The messages name the rule** (user, Q22; spec 44, part D, is updated). *Done when:* the outcome of a write, "Applied.", "Accepted, but not applied yet" or a failure, says which rule it is about, for example
       "Rule 59210: applied."; an add of several values says how many instead of listing them. With two overlapping writes each message names its own rule, with a test; a mutation that drops the name turns a test red
       (output pasted). Only the expected message texts in `writes.test.tsx` and `ruleListControls.test.tsx` may be replaced; their inputs stay.
    8. *Closed.* **A double click on "Delete" or "Cancel" in the delete question can switch a rule** (Medium; criterion 8). The first click closes the question, the row changes its layout, and the second click lands where a
       switch is now. Chrome, 120 ms between the clicks: at 1280 px a double click on Cancel of an IP rule switched that rule off in 8 of 10 tries; at 900 px a double click on Delete of a domain rule also switched
       ANOTHER rule off in 6 of 10. Not caused by pass 3. jsdom has no layout, so no test sees it. *Done when:* a double click on the trash button, on Delete and on Cancel never changes the state of a rule and
       never deletes without the question having been answered: Delete sends one request, the other two none. Measured in a browser at 1920, 1280, 1024, 900, 768, 640 and 360 px, with a list of ports, one of IPs, one
       of domains and a mixed one, in the first, a middle and the last row, at several places of each button (script and output in the log); findings 3 and 6 stay closed; the keyboard still works (Enter on the trash,
       Tab, Enter, Cancel); a test pins what jsdom can see of the solution, and a mutation turns it red (output pasted). **Live tests:** use a stand-in API or own rules only, never rule 195.
    9. *Closed.* **A double click on "Add" sends two requests when the API refuses at once** (Low; criterion 8). Chrome, 120 ms between the clicks: 2 requests in 5 of 5 tries for a 503, a 429 and a 400, 1 when the API accepts. The first
       request has ended before the second click. The second one repeats the same values, so no rule is harmed. *Done when:* a double click on Add sends one request for a 503, a 429, a 400 and an accepted add, measured in a
       browser (script and output in the log); a later single click after a failure still sends again, and Enter on the button still works; a test pins what jsdom can see, and a mutation turns it red (output pasted). If the
       check of `RuleControls.tsx` is used, it exists once, not twice.
    10. *Closed.* **The test "leave the list where it is" is unreliable** (Low). It compares the page as soon as the message shows; the row's buttons can still be disabled then. It failed once in the gates and in 1 of 4 runs with 14 busy
       processes. *Done when:* it waits until the row's controls are enabled again, for both of its cases; nothing is taken out of it and its assertions stay; at least 10 runs under load without this failure (how the load was
       made and the output in the log); mutations 6a-6d still turn it red.
    11. *Closed.* **One rule is written twice, and one text stands where an enum exists** (Low). `src/server/actions/rules.ts` repeats the trim and lower case of a domain that `normalizeRuleValue` already does, and compares
       `failure.kind` with `'rejected'` instead of `ApiFailureKind.Rejected`. *Done when:* the stored form of a domain is made in one place, the enum is used, and no existing test changes.
    12. *Closed.* **Two guards have no test** (Low). All 491 tests pass with `detail === 2` instead of `detail > 1` (a third click), and without `disabled={isPending}` on Delete in the delete question (part C: that rule's controls are
       disabled while its request runs). The code is right today. *Done when:* a test for each; both mutations turn red (output pasted), restored green.
    For all: every document with a test count is measured and updated.
- **45** — Stage close-out → `ralph/specs/45-stage-13-closeout.md`
Promise: `<promise>STAGE-13-COMPLETE</promise>` · max iterations 10
  - [x] Approved (user, 2026-12-22; part 9, the audit script fixes, added on the user's request 2026-12-24; part 10, the timing test, 2026-12-25; part 11, the skip link test, and part 12, three checks of the tabs, 2026-12-27)
  - [x] Implemented (pass 1, 2026-12-28; pass 2, 2026-12-29: findings 1-4)
  - [x] Manual M11 observed (user, 2026-12-29, the newcomer's start and all eight steps of the full stage run, step 5 in the VM)
  - [x] Reviewed (2026-12-29, pass in the second review; findings 1-4 closed; C1 and C2 carried, see Notes)
  - **Review findings** (evidence in the log, "SPEC 45 REVIEW: sent back"). All 18 criteria reproduced; these are gaps beside them. Documents and evidence only, no code. **All closed.**
    1. *Closed.* **The README's way to run the website alone leaves out the rule service** (Medium; part 2). `README.md:171` says that `up -d backend` starts "the API, with the database and the rule service". `backend` does not depend on
       `python-rule-service`: a dry run starts `db`, `migrate`, `seed` and `backend` only. From a stopped stack every add, switch and delete then ends as "accepted, but not applied yet". *Done when:* the documented command starts the rule
       service too and its comment is true; the output of the same command with `-p probe45 … up --dry-run --no-build` names `python-rule-service` (pasted). The compose files do not change.
    2. *Closed.* **Three places still call the folder of the compose files "repo root"** (Low; criterion 3). The start section now says the `firewall/` folder; the root of the repo has no compose file. `README.md:373` and `:430`,
       `docs/QUICK_START.md:5`, `:7` and `:139`. *Done when:* each names the `firewall/` folder, and `git grep -n -i "repo root" -- README.md docs/QUICK_START.md` is pasted with no wrong use left.
    3. *Closed.* **`links.py` (criterion 6) is not in the log** (Low; G2). Only the command that runs it is; nobody else has the file. *Done when:* the next entry has the script and its output for the documents this spec and this pass changed.
    4. *Closed.* **README step 5 trips a Windows user** (Low; seen by the user in M11). In Windows PowerShell 5.1 plain `curl` stops with a security question; `curl.exe` is named only once, above step 1. And `logs backend` buries the line to wait for
       under a health check every 10 seconds. *Done when:* step 5 has commands that work as they are in Windows PowerShell and in Git Bash, or one for each, both run and pasted, and the command for the log shows the line
       "Firewall API listening on port 3000" without the health checks.

## Security, before stage 14 — branch `feature/security-checks`, cut from `main` at `815af47` after the merge of stage 13

- **46** — GitHub Actions and Dependabot (rows S1, S3, S4) → `ralph/specs/46-github-actions.md`
Promise: `<promise>GITHUB-ACTIONS-COMPLETE</promise>` · max iterations 10
  - [x] The user has chosen the jobs (table "What goes into the workflow"): 1 to 6, and job 4 also weekly (2026-12-29)
  - [x] Approved (user, 2026-12-29)
  - [x] Implemented (2026-12-29)
  - [x] Reviewed (2026-12-29, pass)
  - [x] Manual M12 observed (2026-12-29)
- **47** — Checks for XSS and slow regular expressions (rows S5–S8, S20) → `ralph/specs/47-xss-and-redos-checks.md`
Promise: `<promise>SECURITY-CHECKS-COMPLETE</promise>` · max iterations 10
  - [x] Approved (user, 2026-12-29)
  - [x] Implemented (pass 1, 2026-12-30; pass 2, 2026-12-30: findings 1 and 2; pass 3, 2026-12-30: finding 3)
  - [x] Reviewed (2026-12-30, pass; third review)
  - [x] Manual M13 observed (2026-12-30; the merge follows)
  - **Review findings** (evidence in the log, "SPEC 47 REVIEW: sent back" and "SPEC 47 RE-REVIEW: sent back"). **All closed.**
    1. *Closed, the rest is finding 3.* **The ReDoS test misses a catastrophic pattern that keeps the 63-character limit** (Medium; part D, row S8). With `LABEL = /^(?=.{1,63}$)(?:[a-zA-Z0-9]+-?)+$/` all five cases pass (highest ratio 2.13), although
       28 letters and a `!` take 2.7 s and each further letter about doubles that. The whole suite fails 8 tests, all for the hyphen rules, none for time. No input has a long label that is refused and still
       fits into 63 characters. The comment of the test and `docs/TESTING.md` promise more than that. The product is not affected: today's pattern needs 0.06 ms.
       *Done when:* a case checks that `'a' × 62 + '!.com'` is refused, through the 2 s limit (no ratio: such a label cannot be doubled); this mutation turns that case red and Jest ends by itself
       (output pasted), restored it is green; the comment and `docs/TESTING.md` say what the test covers; every document with a test count is measured and updated. `Domain.ts` does not change.
    2. *Closed.* **The lint lets four forms of raw HTML through** (Low; part C, row S7): ``el[`innerHTML`] = v``, `Object.assign(el, { innerHTML: v })`, `window['document'].write(v)` and `el.ownerDocument.write(v)`. None is in `src/` today.
       The user wants the first two closed. *Done when:* each of the four, added by hand to a file in `src/`, makes `npm run lint` red (output pasted); the forms of criterion 5 still do; the plain text `'innerHTML'` and
       `process.stdout.write` do not; probe removed: lint 0. No new package. Reading `innerHTML` may stay refused.
    3. *Closed.* **One test count in the README was missed, and the plan's table is behind** (Low; G8, the last point of finding 1). `README.md:884` says "Domain layer: 150 tests"; measured with `jest --json`: 151. The rows of that list add up to 652,
       the heading above them says 653, although the log gives 653 as the sum. In `docs/plans/stages13-20-ralph-plan.md`, "How the loop actually went", spec 47 still has 1 pass, "not yet" reviewed and no findings.
       *Done when:* the row has the measured number and the README's own rows add up to the heading (the command that adds them up and its output pasted); the plan's row has the passes, reviews and findings so far.
       No code or test changes.

Stages 14–20 have no specs yet. Opus writes them at the end of the stage before (outline in the plan), and reads
`docs/plans/security-improvements.md` first (ruling 26).

## Human prerequisites

| # | Step | Status |
|---|---|---|
| H1 | Stage branch exists, planning files committed | ✅ 2026-12-22, `feature/stage-13-front-end` from `dev/feature` |
| H2 | Approve each spec (tick "Approved") **and confirm ruling 20: tutor mode is suspended for this loop** | ✅ ruling 20 confirmed by the user 2026-12-22 ("tutor mode off") · specs 38-45 all approved 2026-12-22; 38a approved 2026-12-23; 46 and 47 approved 2026-12-29 |
| H3 | Docker Desktop is running | ⏳ each session |
| H4 | Before specs 41 and 44: the queue in the CloudAMQP console is empty and has its bindings | ✅ 2026-12-25 for 41 · ✅ 2026-12-27 for 44 (0 messages, 1 consumer, 3 bindings) |
| H5 | Manual checks M8–M13 | ✅ M8, M9 2026-12-25 · M10 2026-12-28 · M11, M12 2026-12-29 · M13 2026-12-30 |
| H6 | Answer Q1 before spec 45 | ✅ 2026-12-22: A, stage 19 |

## Baseline

Measured in spec 38 on 2026-12-23, on the product code of `46e8f12` (Windows host, dev database in Docker).

| Measure | Value |
|---|---|
| `node --version` / `python --version` (venv) | v22.21.0 / 3.14.10 |
| Node `tsc --noEmit`, `tsc -p tsconfig.scripts.json` | both exit 0 |
| Node `npm run lint` | 0 errors, 10 warnings (`no-console`, in `scripts/`) |
| Node `npm test` | 41 suites, 585 tests passed |
| Node `jest --coverage` | statements 100, branches 94.97, functions 99.42, lines 100 |
| Python `mypy src` | no issues, 45 source files |
| Python `pytest tests/unit` / full `pytest` | 613 passed / 653 passed (40 integration), no warnings summary |
| `alembic current` | `0003_rule_direction` (head) |
| `npm audit` (node-service) | 19 moderate, all in dev dependencies (advisories in `glob` and `minimatch`) |
| `npm audit --omit=dev` | 0 vulnerabilities |
| `pip-audit -r requirements.txt` | no known vulnerabilities |
| frontend | does not exist yet |

## Blocked

*(empty)*

## Questions

- **Q1 — answered by the user 2026-12-22: A.** "build the filter logs in stage 19". Until then the "Logs & Testing" tab says that no log source is connected.
- **Q2 — answered by the user 2026-12-23: yes** ("yes to Q2, Q3, Q4"). An audit that did not run, and a missing `.env.dev`, must fail `audit-g6.sh`. Spec 38a.
- **Q3 — answered by the user 2026-12-23: yes,** all three interpretations stand. (a) The category rows read the diff of the whole combined repo,
  `kernel/` included. (b) The three exclusions apply to the category rows only; the secret count reads the whole diff. (c) The XSS pattern
  counts every response write, `res.json` included.
- **Q4 — answered by the user 2026-12-23: yes,** extend `audit-g6.sh` to close C1, C3 and C4. Spec 38a, after spec 39 and before spec 40.

- **Q5 (spec 39) — answered by the user 2026-12-23: replace the test with the reversed one.** The old test added a domain `1.2.3.4` next to
  an IP rule, which ruling 18 now refuses. My first note ("the case can no longer happen", remove the test) was wrong for the other
  direction: a domain `1.2.3.4` stored earlier stays, and the same IP must still be added. The new test pins that:
  `test_a_stored_domain_that_looks_like_an_ipv4_does_not_block_the_same_ip`. An extra permitted replacement for spec 39 only.
- **Q6 (spec 39) — answered by the user 2026-12-24: yes,** the interpretation stands. "Moves to `invalid/`, content unchanged": files there are `{message, rejected_by, expected_code}` and
  the contract tests read those keys, so the command message is unchanged and now sits inside that wrapper.
- **Q7 (spec 38a) — answered by the user 2026-12-24: yes** ("yes to Q7"), all three interpretations stand: (a) a value whose line is missing from an existing `.env.prod` fails like an empty one;
  (b) a value that is still the `.env.example` placeholder is named in the last line as `NOT CHECKED`, exit 0 (today: `.env.prod POSTGRES_PASSWORD`);
  (c) AGENT.md's before-push example uses `main` as the branch to merge into. It covers `dev/feature` too, whose merge base is later.
- **Q8 (spec 38a, findings) — answered by the user 2026-12-24: yes** ("yes to Q8"), all three interpretations stand: (a) An env line that Compose and `source` could read differently is refused (exit 1), not guessed.
  (b) Finding 2 names only `offline`; `NODE_ENV=production` and `omit=dev` gave the same false "found 0", so the script overrules them too.
  (c) "Each alternative" is read as the 66 top-level ones the finding counts. `dangerouslySetInnerHTML` was removed as an alternative, because `innerHTML`
  matches it already; its sample stays.
- **Q9 (spec 40) — answered by the user 2026-12-24: yes** ("yes to Q9"), all four interpretations stand:
  (a) Next.js opens the port before our start-up code runs. With `PORT=70000`, `next dev` hangs and `next start` ends with exit code 0. So `npm run dev`
  **and** `npm start` go through `scripts/launchNext.mjs`, which checks `PORT` first. That adds `scripts/start.mjs` and a `process.env` read outside `src/`, which the
  PROMPT table does not list. Both use the rule in `src/config/wholeNumber.mjs`, so there is one version of it.
  (b) Criterion 8: the Jest test calls `onRequestError` with the error of a server component; the way through a real Next.js server was checked live with a temporary page.
  (c) The generated Google fonts and dark-mode CSS were removed as demo content: the fonts were not used and are downloaded during a build, and dark mode is
  outside the scope fence.
  (d) `npm start` also binds `127.0.0.1` (ruling 12) and loads no env file: its settings come from the environment.
- **Q10 (spec 41) — answered by the user 2026-12-25: yes** ("yes to Q10, add the port check"), all five; (c) is fixed with `src/config/checkPort.mjs`. (a) `allowedDevOrigins: ['127.0.0.1']` is not in the spec; without it the browser does not update in the dev container. Keep it?
  (b) `output: 'standalone'` makes Next.js warn at `npm start` on the host that this "does not work". It does work (200, 127.0.0.1 only). Accept the warning?
  (c) The production image with `PORT=0`, a text or no `PORT` starts on 3000 instead of stopping: Next.js replaces the value before `env.ts` sees it. The spec fixes the
  start command (`node server.js`) and the image's content, so I did not add a check. `PORT=70000` does exit 1. Accept, or add a small start script to the image?
  (d) The spec gives only the health check's interval. Chosen: timeout 5 s, 5 retries, `start_period` 60 s in dev (ts-node) and 30 s in prod.
  (e) `test_the_domain_pattern_is_fast_on_hostile_input` failed twice (0.062 s against 0.05) and passed in the next six runs of the suite. No Python code changed. It also
  fails with the new container stopped. May a later spec give it a limit that does not depend on the machine's load?
- **Q11 (spec 42) — answered by the user 2026-12-25: yes,** replace two tests of `frontend/tests/unit/app/pages.test.tsx` that contradict the spec: "shows the product
  name as the main heading" (the placeholder page) and "sets the language and shows the page inside the body" (a body without Navbar and Footer). An
  extra permitted replacement for spec 42 only. The third test of the file is unchanged.
- **Q12 (spec 42) — answered by the user 2026-12-25: yes, after research.** Criterion 3 ("the value does not appear in the HTML") is read as: it appears nowhere except
  in Next.js's own encoded copy of the address, and no attack text appears raw. Next.js 16 puts the address into its data script on every page; an internal rewrite does
  not remove it, and a redirect breaks the status 200 and cleans only `tab`.
- **Q13 (spec 42) — answered by the user 2026-12-27: yes** ("yes to Q13 and Q15"), all five stand, except that Q14 replaced the start page in (b). My interpretations: (a) the website map is a third navigation, so it has a label and marks the current page too. (b) The logo and the home
  icon lead to `/`, which shows the rules tab, but are never marked: the Firewall Rules link is. (c) `/rules` answers 307, not 308, so that a browser does not
  remember it for ever; other parameters are kept, a `tab` in it is ignored. (d) The browser title names the selected tab. (e) The repository address contains the
  owner's GitHub name; the spec asks for that link.
- **Q14 (spec 42) — answered by the user 2026-12-25 in M9 step 5:** "yes change it to overview. I think that missing or wrong ?tab= should give error 404 like any webpage no? and yes
  /rules should still open firewallrules". Read as: no `tab` at all opens Overview, because `/` itself has none; a wrong value (empty, unknown, repeated) answers 404. This replaces
  Q13 b (the start page) and "never an error" in item 2. Spec 42 is updated.
- **Q15 (spec 42, findings) — answered by the user 2026-12-27: yes** ("yes to Q13 and Q15"), (a) to (c) stand; finding 5 replaced (d). My interpretations: (a) Only `/` has tabs, so only there a wrong `tab` is a 404; `/profile?tab=nope` still answers 200, and
  `/rules?tab=nope` still leads to `/?tab=rules`. (b) `/?tab` without `=` is an empty value, so 404. (c) On such a 404 page no link is marked as the current one. (d) The focused
  skip link is a yellow box over the Navbar, with an outline in the same yellow instead of the text colour the rest of the page uses.
- **Q16 (spec 42, finding 5) — answered by the user 2026-12-27: yes** ("yes it is ok, we just need to write it in the readme"; the README has it, under "Decisions and deviations"). (a) The row pushes the page down only while the link has the focus. If someone reaches it with Tab and then clicks something with the
  mouse, the row goes away on mouse down and the page moves up about 48 px (calculated), so that one click can miss its target; a second click works. It follows from the chosen design.
  Keep it? (b) "Thin" outline is read as the 2 px the rest of the page uses, 2 px away from the button. (c) The button starts 16 px from the left, in line with the logo below it.

- **Q17 (spec 43) — answered by the user 2026-12-27: yes** ("yes to Q17"), all four stand. My interpretations: (a) `direction` is required for IP rules only: the kernel agent's fixture, which criterion 2 names, leaves it out on domain and port rules, and the page never shows it there.
  (b) For a refused request the page shows one fixed text; the API's `code` is in the log only. (c) "Try again" is a full page load of the Rules tab. (d) The Overview has no link to try again; reloading does it.
- **Q18 (spec 43, finding 4) — answered by the user 2026-12-27: "keep one line".** (b) was done in the review. (a) Each example of the API Interface tab now stays on one line, so on a narrow screen the table scrolls sideways inside its box.
  The other way is to add spaces to the JSON so that it wraps between words, with taller rows. Keep one line? (b) Not measured in a browser. *Measured in the review of 2026-12-27, headless Chrome at 360 px: every example on one line, the page does not
  scroll sideways, the table does inside its box, also with the keyboard.*

- **Q19 (spec 44).** My interpretations, do they stand? (a) The add action sends only the values that do not exist yet, and nothing when all exist. When the rules cannot be read
  before sending, nothing is sent. (b) The switch and the delete button are in the "State" column: an existing test pins the columns. "Add rules" is a legend, not a heading, for
  the same reason. (c) A request without a `Host` header is judged by the host of its address (no browser sends one; the existing proxy tests do). (d) Carried C2 of the review of
  spec 40: Next.js logs the value of a malformed `Next-Action` header. Accepted, as one JSON line with no credential in it. (e) `npm test` matches `tests/unit/` only, and Jest
  maps `next/cache` to `tests/helpers/nextCache.ts`.
  **User, 2026-12-27: "yes, fix the missing Host check and the buttons column".** (b) and (c) are changed: the controls are in an "Actions" column, "Add rules" is a
  heading, and a request without `Host` is refused (`d65e798`). (a), (d) and (e) are not answered yet.
  **User, 2026-12-27, on (a), (d) and (e): "leave them as they are, but remember to check them in the future to see if they are still good".** All three stand
  for now. **Check again at the close-out of each later stage:** (a) sooner if the API can report skipped values or the add routes change (stage 19); (d) sooner when
  there is a login and the front end is reachable beyond this computer (stage 15); (e) sooner if a browser test tool is allowed (stage 20).
  *Checked at the close-out of stage 13 (2026-12-28):* none of the three events has happened, so all three still hold as written.

- **Q20 (spec 44, from its review) — answered by the user 2026-12-27: yes** ("yes to Q20"); it is finding 5 now. Part A wanted "nothing was changed" for a 503. The API also answers 503 when its connection to the broker breaks while it waits for the confirmation; the command may then
  be queued and applied later. Rare. May the text become "The message broker is not reachable. Check the list before you try again."?

- **Q21 (spec 44, findings) — answered by the user 2026-12-27: yes** ("yes to Q21"), all four stand, (c) as the page really behaves (last lines). My interpretations: (a) After an add the focus goes to the values box, also when the Add button sent it. (b) After a delete whose row is
  gone it goes to the result message, not to the next rule. (c) "Moved on" means the focus is on another element; a click on plain text does not count, so the focus still returns.
  (d) Finding 4: a 5xx whose body is not the API's error shape keeps the text "does not understand. Check the list", which claims neither.
  *Seen in Chrome in the second review:* (c) is not what happens inside the page's content. `main` can take the focus (`tabIndex={-1}`, for the skip link), so a click on plain text there focuses `main` and the focus does
  not return. Accepted like that: a click counts as moving on. No code change.

- **Q22 (spec 44, from its second review) — answered by the user 2026-12-27: yes** ("Q22 yes"); it is finding 7 now. "Applied." does not name the rule. If someone switches two rules shortly after each other, the "Applied." of the first shows while the second still runs. May the
  messages name what they are about, for example "Rule 59210: applied."?

- **Q23 (spec 44, findings 6 and 7) — answered by the user 2026-12-27: yes** ("yes to Q23, and improve (c) in stage 14"), all four stand; (c) is improved in stage 14, see Notes. My interpretations: (a) The messages have a box of fixed height above the form: 80 px, 128 px on a narrow screen, empty most of the time. A longer message scrolls
  inside it. The other way is a message that floats over the page; it needs no space but can cover the switches. (b) An add of several values says "3 values: applied.", and counts only the values that were sent; a
  failure counts all that were entered. (c) Not changed: on a phone, or far down a long list, the box is out of sight when a switch is pressed (it was so before). Only the row shows the change then.
  (d) Not changed: the line "2 duplicates are counted once." in the form goes when the add is accepted, so the list moves up 24 px plus the form's gap at that moment; the new rows move it anyway.
- **Q24 (spec 44, finding 8) — answered by the user 2026-12-28: yes** ("yes to Q24, and improve (b) in stage 14"), all stand; (b) is improved in stage 14, see Notes. My interpretations: (a) The row's four controls ignore the second click of a double click (`event.detail > 1`); the layout of
  the row is unchanged. So two real clicks on the same spot within the system's double-click time count as one. (b) The second press of a double click still moves the focus, as
  any click does: after a double click on Cancel the focus was still on a delete button in 82 of 420 tries. Read as "a click counts as moving on" (Q21 c). (c) Touch was not
  measured: a double tap should be counted the same way, but only mouse clicks were tried. *Measured in the fourth review, 2026-12-28, Chrome with touch emulation: a double tap counts the same way, 252 tries, 0 wrong.*
- **Q25 (spec 44, findings 9-12) — answered by the user 2026-12-28: yes** ("yes to Q25"), all three stand. My interpretations: (a) Add treats a second click like the row's controls do (Q24 a): two real clicks within the system's double-click time send once.
  (b) The machine was short of memory, so each mutation of pass 5 ran only the test files that import the mutated file (`--findRelatedTests`), not the whole suite; every one turned tests red.
  (c) Finding 10 names one test. Under 14 busy processes it failed in none of 10 runs; one of those runs had older tests over Jest's 5 s limit and a locked temporary folder in `launcher.test.ts`. Not changed.

- **Q26 (spec 45) — answered by the user 2026-12-29: yes** ("yes to Q26"), (a) to (h) stand. My interpretations: (a) A name defined twice: neither value is searched for, and the last line says so. (b) The shell characters count only inside
  the value, not in a comment after it. (c) `"a" * 64 + ".com"` stays in `_HOSTILE` and is only checked for its result. (d) The tab checks of part 12 quote the page's real words
  ("the complete set of active blacklist rules"), not the spec's shorter ones. (e) Both `package-lock.json` files got the version 6.0.0 too. (f) Beyond the list of part 2, for a
  newcomer: a clone step and "the `firewall/` folder" in place of "repo root", the repository link (it named the course repository), `npm ci` and `requirements-dev.txt` for the tests.
  (g) The two `scripts/test-all.*` files changed in a comment only (the test count). (h) **The timing test (part 10) is not the plain comparison.** With "fastest of 9 runs of each" it failed
  7 of 10 times with every core busy (ratio up to 9.44, on linear code; this CPU has fast and slow cores). Now one timed run parses the short input twice, so both runs last about
  as long, and sampling goes on, from 9 up to 60 runs, until the ratio is within 3. The limit is still 3. Under load: 10 of 10 pass, at most 2.68; a quadratic check: 3.97 to 4.14.

- **Q27 (spec 45, findings) — answered by the user 2026-12-29: yes** ("yes to Q27"), both stand. My interpretations: (a) Finding 2 named five places. I changed every "repo root" that meant the folder of the compose files, also in the
  troubleshooting and configuration parts of the README, AGENT.md and TESTING.md. "Root `.env.dev`", "(project root)" in QUICK_START, the CHANGELOG and old plans are unchanged.
  (b) Finding 4: one command block per shell, not one that works in both, because `curl.exe` does not exist on Linux and PowerShell has no `grep`.

- **Q28 (specs 46 and 47) — answered by the user 2026-12-29: yes** ("yes to all the specs and Q"), all four stand: (a) Six checks must be green before a merge into `main`: `node-service`, `frontend`, `python-rule-service`, `secrets`,
  `kernel-agent` and `CodeQL`. **`dependencies` is shown but does not block:** it can turn red without any change of ours, and would then stop every pull request.
  (b) The errors for a wrong IP, domain or port keep naming the wrong value: a request can hold many, and the caller must know which one. The log keeps the value too, or nobody could find the error; spec 47, part E, makes it safe instead. (c) Two free GitHub settings are off and should be on: secret scanning with
  push protection (stops a known kind of password **before** it is public; `gitleaks` sees it only afterwards) and Dependabot alerts. (d) The branch ends with the full stage run, as ruling 25
  says for every stage; the user may shorten it, because only one error text changes in the product.

- **Q29 (spec 46) — answered by the user 2026-12-29: yes** ("yes to Q29"), (a) to (f) stand. My interpretations: (a) Criterion 6 wants as many scanned commits as the clone holds. `gitleaks` scanned 576 of 585: exactly
  the commits that add text. The rest are 6 merges and 3 commits that add nothing. Read as "the whole history". One gap follows: a secret typed only while
  resolving a merge conflict is not seen (GitHub's secret scanning, Q28 c, would add a second net). (b) The containers of criterion 2 got 4 CPUs
  (`--cpuset-cpus 0-3`) like a GitHub runner, after a first `node-service` run failed on time limits and killed workers beside other load on all 12; the
  workflow itself sets no limit. (c) Dependabot's entries also set the commit prefix `chore`, so its commits follow Conventional Commits. (d) The three audits
  are one step that remembers a failure. (e) User 1 is added with a few lines of Python, not `psql`, so the step also runs in a plain container. (f) The old
  example workflow in `docs/TESTING.md` is replaced by a pointer to the real one.

- **Q30 (spec 47) — answered by the user 2026-12-30: yes** ("yes to a,c,e", then "yes to both" for (f) and (g)), all five stand; (b) and (d) are replaced by review findings 1 and 2. My interpretations, do they stand? (a) Criterion 8 expects the old tests to stay green or to hang with mutation (a). They did neither: the first stayed green, the second turned red,
  but because the mutated pattern lost the limit of 63 characters per label, not because of speed. The old tests still say nothing about backtracking. (b) Criterion 6c: my first quadratic check
  (`indexOf` from every 10th position) stayed **green**, highest ratio 2.75, because it is too cheap beside the linear work. A plain double loop turns all five shapes red (3.97 to 4.29). So the test
  notices quadratic work only when it is a real part of the time at 50,000 to 200,000 characters. (c) Criterion 6a says "red within 30 s": the test file took 27 s, with Jest's start 30 s. (d) The lint
  also refuses **reading** `innerHTML`, not only writing it. It does not see `el[`innerHTML`]` with backticks or `Object.assign(el, { innerHTML })`; neither is asked for. (e) The HTML tests of part B are in `inputRules.test.ts`.
  Added in pass 2: (f) finding 2: the lint refuses the keys `innerHTML`, `outerHTML` and `insertAdjacentHTML` in **any** object in `src/`, not only inside
  `Object.assign`, because a syntax rule cannot tell where an object goes. (g) Still allowed, because no finding asks for them: a name built at run time,
  `const d = document; d.write(v)` and `frame.contentDocument.write(v)`. Seen in the second review, the same kind: `document!.write(v)`, `(document as Document).write(v)` and
  `const { write } = document`. Accepted with a second layer in stage 15: Trusted Types, see Notes.
- **Q31 (spec 47, finding 3) — answered by the user 2026-12-30: yes** ("yes to Q31"). My interpretation: "the passes, reviews and findings so far" counts pass 3 itself, so the plan's row says 3 passes,
  2 reviews (both sent back), 3 findings. The next review adds to it.

## Notes for the next iteration

Sorted in spec 45 (2026-12-28).

### Stage 14

- With its planning commit: add the third review of spec 47 to its row in "How the loop actually went" (`docs/plans/stages13-20-ralph-plan.md`), which says 2 reviews (Q31).
- With its planning commit: tick S3 of `security-improvements.md` once Dependabot shows a last check for all four entries (M12).
- Spec 47 (Low): `test_the_domain_pattern_is_fast_on_hostile_input` (Python) has no hard end either: a catastrophic pattern would hang the `python-rule-service` job instead of turning it red. The job's own time limit is the
  only stop. A limit per call needs a way to interrupt Python's `re`, for example a child process.
- Review of spec 47 (Low): `_HOSTILE` in `test_value_objects.py` has no long refused label within 63 characters either, so the Python test probably misses the pattern of finding 1 too (not run). Add the case together with the hard end above.
- Second review of spec 47 (Low): the ReDoS test of `node-service` misses a pattern that is slow only on many hyphens within 63 characters, for example `/^(?=.{1,63}$)[a-zA-Z0-9]+(?:-?[a-z0-9]?-?)*[a-zA-Z0-9]$|^[a-zA-Z0-9]$/`
  (24 hyphens: 24 s). Its comment says that other shapes pass, and today's pattern is fast there. One more case, `'a' + '-' × 61 + '!.com'`, would close it; add it together with the Python case above.
- Third review of spec 47 (Low): `growth` in `Domain.ReDoS.test.ts` stops at the first ratio within the limit, so a quadratic check can slip through on one shape by luck (one of five, in one of four runs; the test
  was red each time). Its comment "stays near 4 however often it is timed" is a little too strong. Look at it together with the cases above.
- Review of spec 47 (Low): the production log of `node-service` leaves U+2028 and U+2029 as they are inside its JSON. A viewer that breaks lines there could show one entry as two.
- Writing spec 47 (Low): the website's dev log also prints a line break in a message as it is. It prints error stacks over several lines on purpose, so the fix of spec 47 does not fit there as it is.

- **For the specs of stage 14 (user, 2026-12-28, Q24 b):** after Cancel in the delete question the focus must return to that rule's trash button, also after a double click with the mouse. Proposal: the confirmation dialog of shadcn/ui
  instead of the question in the row, so that the row no longer changes its shape. Keep the check for the second click: it can land on the row when the dialog closes. Measure both in a browser.
- **For the specs of stage 14 (user, 2026-12-27, Q23 c):** the result and failure messages of the Firewall Rules tab must be visible wherever the user has scrolled. Today a failed switch far down the list, or on a phone,
  can go unnoticed: the row does not change and the message is out of sight. They may not cover the switches or move the list (spec 44, finding 6).
  Seen by the user twice in M10 (2026-12-28), after a switch and after "already exists", where the list does not change at all: "it is easy to miss so we need a better way to show the message in the future".
  Also consider: the text is "Rule 8.8.4.4: applied." after an add, a switch and a delete alike; it could say what was done.
- Review of spec 43, for stage 14 (filter bar): the list has no paging. 10000 rules give a page of 11.7 MB that takes 6 s.
- Spec 47, pass 3 (Low): unmutated and without busy loops, the ReDoS test's highest ratio was 2.92 once (right after a 76 s mutation run) and 2.82 in a
  4-CPU container; the limit is 3. Criterion 7 under load gave at most 2.31. If it turns red without a code change, look here first; do not raise the limit
  without asking.

### Stage 15

- **For the specs of stage 15 (user, 2026-12-29):** rows S9–S18 of `docs/plans/security-improvements.md`, with the rate limiter fix (S10).
- **For the specs of stage 15 (review of spec 44, C3, Low now):** `next dev` prints the arguments of every server action (`deleteRule({"id":3287})`). A login form would put passwords in the dev log. Switch it off before the login is built:
  look for the setting in the `logging` page of `frontend/node_modules/next/dist/docs/`, and check the log with a real login. The production log does not have it.
- **For the specs of stage 15 (user, 2026-12-30, Q30 g):** with the Content-Security-Policy (S16), try Trusted Types (`require-trusted-types-for 'script'`), first in report-only mode. The browser then refuses plain text in
  `innerHTML` or `document.write` however the code is written, which the lint of spec 47 cannot do. Check first that Next.js, in dev and in production, works with it, and which browsers enforce it.
- Spec 41: the kernel agent and all clients on the host share one read limit, because the API sees the Docker gateway's address for both. Not new.
- Spec 39: T9 is done; the `X-User-Id: 1.5` half of R13 stays open until stage 15.
- Spec 40, for spec 43: `onRequestError` logs the error's message, so messages must not contain user input. In dev, Next.js prints each request line with its query string.
- Review of spec 40, C2 (Low), for spec 44: for a malformed `Next-Action` header Next.js itself logs a warning with the value it received and a stack, through our logger.
  Not a credential, but it is raw visitor input in the log. Decide there whether to accept it; test the server actions with a malformed ID.
- Review of spec 43, for stage 15: `fetch` in `firewallApi.ts` follows a redirect and sends its headers along (seen on the same host). Refuse redirects once the header is a token.
- Spec 45, with T27: `docs/SECURITY_AUDIT.md` still shows the domain regex that spec 39 removed, with its "<50ms" line.

### Stage 19

- Q17 a, for stage 19: when ports get a real direction, `direction` becomes required for port rules in `firewallApi.ts` too, and the fixed text "destination port" has to go.

### Close-out

- The repo is public. Nothing under `ralph/` or in the AI log may contain an env value, a private address beyond the documented `192.168.56.1`, or personal data.
- Spec 38: `npm test` passes but prints "A worker process has failed to exit gracefully". Present on the untouched code; not fixed here.
- Spec 39: domains have no 253-character total limit (out of scope there).
- Spec 39: the `INVALID_DOMAIN` message still says only "Must not include protocol, path, or port", also for `1.2.3.4`.
- Spec 40: the full `npm audit` of `frontend/` has 22 findings, all in the Jest tree: 18 moderate (`glob`, `minimatch`) and 4 high (`parse5`, through jsdom). The plan expected
  moderate only. `--omit=dev` is 0. npm's fix is a downgrade of Jest; look again in spec 45 for a new Jest release.
- Spec 40: `.cursor/rules/FIREWALL_RULES.md` still says it governs two services and names `npm audit` only for `node-service/`. The loop may not edit it.
- Review of spec 40: after a page is deleted or renamed, `npm run typecheck` (and so `test-all`) fails on the old `.next/types/validator.ts` until the next `npm run build`.
- Spec 43: the kernel agent does not read `expiresAt`, so an active rule past its expiry is still enforced. Nothing sets an expiry through the API today. For the stage that adds it.
- Review of spec 43, C1 (Low): no test notices when the loading text, or the `Suspense` inside a tab, goes away. The layout still arrives at once, and the live script of criterion 7 shows the text.
- Review of spec 44, C2 (Low): no test notices when "already exists" in `addRules` ignores the rule type. It matters only for a domain stored before spec 39 that looks like an IP. The code is right today.
- Review of spec 44, C1 (Low): no test notices when a refused input is written to the log. The code logs the action's name only.
- Review of spec 45, C1 (Low): `audit-g6.sh` does not count a definition with a no-break space (U+00A0) before the name; Compose accepts it. Normal typing does not produce one, and the real files define each name once (2026-12-29).
- Third review of spec 47 (user, 2026-12-30: "yes add them"), Low: no test reaches the case in `RabbitMqCommandPublisher.releaseConnection` (line 233) where the lost connection is no longer the current one.
  It is real reconnect behaviour: the newer connection must stay. A test should turn red when the check is removed.
- Third review of spec 47 (user, 2026-12-30: "yes add them"), Low: the coverage of `python-rule-service` is not measured. It needs a package that no ruling lists (`pytest-cov`), so a ruling first; then measure, and decide on a limit.
- Review of spec 46, C1 (Low): if git itself fails, `gitleaks` scans 0 commits and still ends with 0, so the `secrets` job would be green without having looked. Unlikely after a successful
  checkout; the first real run scanned 580 commits. A fix would make the job fail when the number of scanned commits is 0.

### Dropped

- Spec 42: in the production build `/profile` and `/settings` are static, so their `aria-current` is set by the browser, not in the HTML. The tabs' mark is in the HTML.
  **Dropped, because** it only describes how the build behaves.
- *Now in spec 45, part 11 and criterion 17 (user, 2026-12-27).* Review of spec 42, C1 (Low): the order test in `pages.test.tsx` stays green with `hidden` on the skip link's row or `tabIndex={-1}` on the link, so it does not notice a link the Tab key
  cannot reach. Fix: press Tab with `user-event` and check that the link has the focus; both mutations must turn red.
  **Dropped, because** done in spec 45 (part 11).
- Spec 42, for spec 43: a slow tab shows an empty `main` until it is ready (the `Suspense` fallback in `src/app/page.tsx`); put the loading text there.
  **Dropped, because** done in spec 43.
- *Now in spec 45, part 10 and criteria 15-16 (user, 2026-12-25).* Q10 e: the domain timing test. Until then, run it alone before calling it red.
  **Dropped, because** done in spec 45 (part 10).
- Spec 41: the production image runs `node --import ./start/checkPort.mjs server.js` (Q10 c), not plain `node server.js` as the spec says.
  **Dropped, because** AGENT.md says it.
- H4 checked by the user on 2026-12-25 in the CloudAMQP console: dev queue empty, one consumer, bound to `.rule.create`, `.rule.delete` and `.rule.status`. Before spec 44 only the message count has to be looked at again.
  **Dropped, because** spec 44 is done.
- Spec 41: the backend logs `GET /health` every 10 seconds now.
  **Dropped, because** it is the expected health check.
- Spec 38: `.claude/ralph-loop.local.md` at the repo root is excluded in the local `.git/info/exclude` (the root `.gitignore` does not cover it), so `git status` stays clean during a loop.
  **Dropped, because** the local setup is done.
- Spec 38: `mypy` comes from `requirements-dev.txt`, so the venv needs both requirement files.
  **Dropped, because** AGENT.md and the README say it.
- Spec 38: the dev `db`, `backend` and `python-rule-service` containers were already running and were left running.
  **Dropped, because** it was true for that session only.
- Review of spec 38: `test_the_domain_pattern_is_fast_on_hostile_input` (limit 50 ms) fails while Jest runs beside it and passes alone. Run the Python suites again alone before calling it red.
  **Dropped, because** fixed in spec 45 (part 10).
- Spec 39: branch coverage is now 94.83 (baseline 94.97); statements stay 100.
  **Dropped, because** a measurement of that day.
- Spec 39: the dev `backend` and `python-rule-service` containers were not restarted; restart them before a manual check of the new rules.
  **Dropped, because** the full stage run starts the stack with --build.
- Review of spec 39: the new per-label domain check is linear but about 1.25 times slower in Python (the 50 ms test measures 23 ms alone, 18 ms before), so that test fails a little sooner on a busy machine. Run it alone before calling it red.
  **Dropped, because** the timing test no longer measures milliseconds (spec 45).
- Review of spec 39, for spec 44: the API's `INVALID_DOMAIN` text ("Must not include protocol, path, or port") does not explain why `1.2.3.4` is refused. The form needs its own text (M10 step 2). API error messages repeat the sent domain, so the page must show them as text, never as HTML.
  **Dropped, because** done in spec 44.
- Review of spec 39, C1 (Low), for spec 45: `docs/TESTING.md` section 2 is headed "44 tests", its rows add up to 43; `CreateRulesPayload.types.test.ts` (1) has no row. Sections 3 and 4 still list only the files of Project 9 spec 22, as the note above them says.
  **Dropped, because** the missing row is added in spec 45; the note above sections 3 and 4 says what they list.
- Spec 38a: the script for criteria 1-7 is in the log. With the cases for the findings (pass 2) it takes about 25 minutes (50 clones, real audits), longer than a 10-minute foreground limit: run it in the background.
  **Dropped, because** it only says how long the script takes.
- *Now in spec 45, part 9 and criteria 8-13.* Review of spec 38a, C1 (Low), before the push: if an env file defines a name twice and the last line is not a plain `NAME=` (`export NAME=`, spaces before it, `NAME =`, `NAME:`), Compose uses the last one, but `audit-g6.sh` searches for the plain one and can say OK. The real files define each name once (2026-12-24). Fix: refuse a name with more than one definition in any form, with a case and a mutation.
  **Dropped, because** done in spec 45 (part 9).
- *Now in spec 45, part 9 and criteria 8-13.* Review of spec 38a, C2 (Low): the comment of `env_value` and AGENT.md say that a line Compose and `source` read differently is refused. An unquoted `&`, `;`, `(` or a value `~` is not refused; the script searches for what Compose reads. Decided: refuse those lines too.
  **Dropped, because** done in spec 45 (part 9).
- Spec 40, for spec 41: `next start` and `next dev` were tested with `PORT=70000`, the standalone `node server.js` was not. It does not use `launchNext.mjs`: test it (criterion 3 there). `next dev`
  in the container needs another `-H` than the `127.0.0.1` the launcher sets; passing a later `-H` after it was not tested. There is no `public/` folder yet.
  **Dropped, because** done in spec 41.
- Spec 40: `CONSTANTS` in `frontend/src/server/env.ts` is not used before spec 43; a test compares its paths with the routes of `node-service`.
  **Dropped, because** used since spec 43.
- *Now in spec 44, part E and criteria 13-16 (user, 2026-12-27).* Review of spec 40, C1 (Low now), for spec 44: the front end answers 200 to `Host: evil.test` and sends neither `X-Frame-Options` nor a `Content-Security-Policy`. Once
  it can write rules without a login, a foreign page could frame it (clickjacking) or reach it through DNS rebinding. Spec 44 should refuse unknown hosts and framing.
  **Dropped, because** done in spec 44 (part E).
- Review of spec 40: the domain timing test failed once inside `test-all.sh` (0.062 s against 0.05) and passed on the repeat. Known, see the notes above.
  **Dropped, because** fixed in spec 45 (part 10).
- Spec 40, pass 2, for spec 41: `launcher.test.ts` pins that `npm run dev` and `npm start` listen on `127.0.0.1`. The container needs another address: give it there, not by
  changing the launcher's default.
  **Dropped, because** done in spec 41.
- Spec 43, for spec 44: `RuleList` is an async server component with its own `Suspense`; layout and page tests mock it. Its `key` per row is the rule ID.
  **Dropped, because** AGENT.md says it.
- *Now in spec 45, part 12 and criterion 18 (user, 2026-12-27).* Review of spec 43, C2 (Low): no test notices when the scroll box around the API table goes away, when the Kernel Modules tab says the rules travel "over HTTP" instead of Generic Netlink, or when the
  API Interface tab says that a 202 means "applied". The page is right today.
  **Dropped, because** done in spec 45 (part 12).
- *Checked in headless Chrome in the second review, 2026-12-27: it works.* Spec 44 pass 2, for the re-review and M10: the return of the focus was tested in jsdom only, which does not drop the focus of a disabled button. Check it in a browser: switch, Cancel, add, delete.
  **Dropped, because** checked in the second review of spec 44.
- Spec 44, for M10: nothing was looked at in a browser. Check the list after "Applied" (the page is sent again by `refresh()`), the delete question, and the form on a narrow screen.
  **Dropped, because** M10 is observed.
- Spec 44: Next.js runs one server action at a time per browser, so a second switch waits until the first has finished its reads (up to about 5 s, more if the API is slow).
  **Dropped, because** it is how Next.js works; nothing to change.
