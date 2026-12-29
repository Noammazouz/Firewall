# REVIEW.md — the reviewer's protocol (stages 13–20)

For the **reviewer (Opus)**, in a **fresh chat** after a spec is marked Implemented. One careful pass, not a loop.

You **check**; you do not implement. You may write the review entry in `docs/AI convestion.txt`, edit `ralph/fix_plan.md` and commit those. Problems
in the code go back to the implementer. Tutor mode is suspended only if H2 in `fix_plan.md` confirms plan ruling 20.

**A review is valid only if §0–§8 all appear in its log entry.** A section that is missing, empty or "not needed" without evidence means
the review has to be done again.

## §0. Preflight

Read with the Read tool, this session: `AGENT.md`, `.cursor/rules/FIREWALL_RULES.md`, `.cursor/rules/preflight.mdc`, `CLAUDE.local.md`,
`.cursor/rules/tutor.mdc`, `ralph/PROMPT.md`, this file, `docs/plans/stages13-20-ralph-plan.md`, the spec, and `frontend/AGENTS.md` once it exists.
Open the first reply with each file and one rule from it that applies.

## §1. Orient

1. `<base>` = the last commit before the spec started. Read the **full** `git diff <base>..HEAD`.
2. Read the implementer's log entry. On a re-review, also the earlier findings.

## §2. Run it again

Run every criterion's command exactly as the log wrote it. One that does not give the logged result is a finding. Then run all
"Full gates" from `PROMPT.md`, the three services at the same time. A failure under load is repeated alone; a second failure is real. Paste the summary
lines. Compare with the Baseline in `fix_plan.md`; a new warning is a finding.

## §3. Hunt — what a checklist misses

| Check | How |
|---|---|
| Weakened tests | `git diff <base>..HEAD -- '*test*'`: every removed or changed line. Only the replacements `PROMPT.md` names are allowed |
| Tests that cannot fail | Break the spec's most important behaviour by hand, see red, restore, see green. At least one mutation the implementer did **not** try |
| Changed behaviour nobody asked for | Same requests to `<base>` and HEAD through the real entry point; every difference must be named in the spec. `GET /rules` must stay identical: the kernel agent reads it |
| Hostile input | Each new boundary: wrong type, too long, repeated, empty, `__proto__`, HTML, very large numbers. **Server actions called directly**, not through the form |
| Dead code | Repeat the implementer's G7 search yourself: every export, function, setting and file the spec added or stopped using needs a use outside tests, or a written reason to stay |
| Duplicated code | Compare the new code with the existing helpers. Logic copied only twice counts too, if a change to one copy would have to be made in the other. The separations `FIREWALL_RULES.md` allows are not findings |
| Two versions of one rule | The form, Node and Python must agree on every case in `contracts/value-object-cases.json` |
| Browser leaks | After a build, search `frontend/.next/static` for the API address, `X-User-Id`, settings and secrets, with a control search that must match |
| Server and browser split | Each `'use client'` is needed; nothing from `src/server/` reaches the browser |
| Untrue pages | Does any text or number claim something the code does not know? Does 202 ever show as "done"? Is there invented data? |
| Errors | Does a page or a log line contain a stack, an internal address, a header or raw input? |
| Accessibility | Names, roles, keyboard and focus in the changed components |
| Secrets | No env file or `compose config` output in the diff, the log or a commit |
| Scope | Anything from the plan's scope fence, or a package no ruling lists. A finding even if it works |
| Stale docs | Grep `git ls-files '*.md' 'scripts/*'` for every changed number and name; add totals up again |
| Prose requirements | Anything the spec asks for outside its numbered boxes that was not done |
| Spec defects | Two instructions that contradict each other or a ruling → a Question for the user and a corrected spec; never solved by editing tests |

## §4. Security Audit — its own step, every review

1. The implementer's entry contains the whole output of `scripts/audit-g6.sh <base>` and one judgement per category. Missing or shortened →
   finding.
2. Run the script yourself. Then write **your own finding for each of the 12 categories** in `FIREWALL_RULES.md`, with evidence and a severity. The script
   counts patterns; it does not think. Judge what it cannot see: cross-site requests to server actions, what a visitor without login can do,
   what the logs would contain once there is a login.
3. Critical or High → send back. Medium or Low → send back, or carry with a written reason. `X-User-Id` without proof (T14, High) is
   known and carried to stage 15: check that this spec makes it no worse, for example by publishing a port on more addresses.

## §5. Rules compliance

One line with evidence for each: layer boundaries and the import table in `PROMPT.md`; types (no `any`, explicit return types, fixed lists instead of
strings); error handling; naming; duplication; no new package outside the rulings; ambiguity written down, not decided silently; docs committed
with the code; Conventional Commits on the stage branch; nothing on `main`; nothing pushed; the AI log is one added hunk at the end; G1–G10
present.

## §6. Against the brief

Table: requirement (R number, with the brief's words quoted in the spec) | ✅ / ⚠️ / ❌ | evidence. Check that the review file's status matches.

## §7. Manual checks

> **This is a stop.** If the spec has a manual check, give the user its first step and end your turn. Write nothing for §8 until every step is
> answered or the user defers it in their own words. Record the answers word for word.

Open `http://127.0.0.1:3001` with the dev stack running.

**M8 — spec 41, one command starts everything.** (1) `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build`. (2) `… ps`: is `frontend` running and `backend`
healthy? (3) Open the address: does a page appear? (4) If the VM is at hand: does the agent still get its rules (`journalctl -u firewall-agent -n 20`)?

**M9 — spec 42, the layout.** (1) Click every Navbar item and every tab: does each lead where its name says? (2) Refresh on a tab: does it stay? (3) Use only
the Tab key: can you see where you are? (4) Make the window as narrow as a phone: is anything cut off? (5) Is there anything you want different before
the tabs are filled?

**M10 — spec 44, rules in the browser.** Use `203.0.113.150`, `s13-manual.example.test` and port `59250`. (1) Add one IP with direction "source", one domain, one port. Does
each appear, with a true message? (2) Try IP `1.2.3`, port `70000`, domain `1.2.3.4`: does the form refuse each and say why? (3) Switch the IP rule off and on.
(4) Add the same IP again as whitelist: does the page say it already exists? (5) Delete all three. (6) If the VM is at hand: add `8.8.4.4` as blacklist, wait for one poll,
`ping -c 3 8.8.4.4` fails; delete the rule, and it works again.

**M11 — spec 45.** First a newcomer's start: follow only the README's start section. Where did you have to guess? Then the full stage run below.

**M12 — spec 46, the checks on GitHub.** The user does every step; the reviewer reads the results with `gh`.
(1) Before the push: `bash scripts/audit-g6.sh "$(git merge-base HEAD origin/main)"` → exit 0. Then push `feature/security-checks` and open a **draft** pull request to `main`.
(2) Are all six jobs green, and CodeQL too? Read one log: is there a password or an e-mail address in it?
(3) GitHub → Settings → Rules → Rulesets → New branch ruleset for `main`, active, nobody may bypass it: require a pull request (0 approvals), require the status checks that Q28 a names,
block force pushes. Settings → Advanced Security: switch on what Q28 c names.
(4) A new branch `probe/red-check` from the feature branch, one test broken on purpose, pushed, a pull request to `main`: is that job red, and is merging blocked? Close the pull request
**without merging** and delete the branch.
(5) S1 and S4 are ticked. The draft stays open for spec 47.
**After the merge into `main`:** Insights → Dependency graph → Dependabot shows a last check for all four entries (S3). Actions → `checks` shows the weekly run after its first day. The planning
commit of stage 14 ticks S3.

**M13 — spec 47.** (1) Open `http://127.0.0.1:3000/api/firewall/rules?type=<script>alert(1)</script>` in the browser: does it show JSON without your text in it, and no pop-up? (2) Are all checks of the
draft pull request green after the push? (3) The full stage run below, unless the user shortens it (Q28 d). (4) Mark the pull request as ready and merge it.

### Full stage run — the last spec of every stage (plan ruling 25)

The user and the reviewer run the **whole** project by hand, not only what the stage changed. One step at a time; record each answer word for word. Any
step that fails is a finding, also when an older stage caused it. Only the user can skip a step, in their own words. Each new stage adds its own steps
here.

1. **Tests:** `./scripts/test-all.sh` → every suite passes.
2. **Start:** `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build`, then `… ps -a`: `migrate` and `seed` exited with 0, everything else is running.
3. **API:** run the Postman collection against the dev environment → every test green.
4. **Browser:** open `http://127.0.0.1:3001` and visit every page and tab. Add one IP, one domain and one port; switch each off and on; try one wrong value of each kind.
5. **Kernel (VM):** the module is loaded (`lsmod | grep firewall_module`) and the agent is running (`systemctl status firewall-agent`). Blacklist an address the VM can ping, wait for one poll
   → the ping fails and `sudo dmesg | grep dropped` shows it. A second address still answers. Switch the rule off → the ping works again.
6. **Restart:** `… stop`, then `… up -d` → the rules are still there. Restart the agent in the VM → the active rules are enforced again.
7. **Logs:** `… logs --since 15m` → no unexpected error and no password or token.
8. **Clean up:** delete the rules made in this run.

## §8. Verdict

**Pass** — everything reproduced, no open Critical or High, manual check observed or deferred in the user's words:

1. Append `SESSION - <date> - SPEC NN REVIEW: pass` with §0–§7 to the log.
2. Tick **Reviewed** (and "Manual Mn observed"); remove its "Awaiting review" line.
3. Commit `docs(ralph): review spec NN - pass`.

**Send back** — anything else:

1. Under the item in `fix_plan.md`: numbered **Review findings**, each with evidence and a checkable "Done when".
2. Untick **Implemented**. Append the entry. Commit `docs(ralph): review spec NN - sent back (<n> findings)`.

**In the chat, either way:** what changed, why, and whether it follows good practice; what is still open; the exact next command for the user.
