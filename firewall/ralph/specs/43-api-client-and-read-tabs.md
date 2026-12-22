# Spec 43 — API client, rules list and the read-only tabs

**Completion promise:** `<promise>READ-TABS-COMPLETE</promise>` · **Max iterations:** 20

**Depends on:** spec 42 Reviewed. **Plan rulings:** 4, 8, 9. **Closes:** the list half of R63.

## Why

The brief: the existing-rules component shows the rules in a list, each with its full information, active and inactive. The other tabs
"should contain specific information". Reading comes first, so that writing (spec 44) has a page on which its effect can be seen.

## What to do

### A. The API client — `src/server/firewallApi.ts`

- The only file that calls the API. It takes the address and the user from `getConfig()` and sends `X-User-Id` from **one** function.
- Read functions: `getRules()` and `getHealth()`. Never cached. Each call has a time limit of 5 seconds.
- The answer is checked with zod. Types come from the schema. Rule type, mode and direction are fixed lists, not free strings.
- Expected failures are returned, not thrown, as one of: `unreachable`, `timeout`, `rate_limited`, `rejected` (with the API's `code`),
  `unexpected`. The page shows a fixed text for each. The log gets the details; the page never shows the API's address, a stack or a
  raw answer.

### B. Firewall Rules tab

- The rules as a list or table: value, type, mode, direction, active or inactive, expiry if set, ID. Sorted by ID, newest first.
- Direction is shown for IP rules. A port rule says "destination port", because that is what the kernel matches today.
- The tab says which rules the kernel enforces today: active blacklist rules for IPs and ports. Domains and whitelists are stored and not
  enforced. Check this against `kernel/firewall-agent/src/rules.c` and name the lines in the log.
- No rules → a sentence that says so. A failure → the text for that failure and a link to try again.

### C. The other tabs

| Tab | Content |
|---|---|
| Overview | Counts of rules by type and mode, active and inactive, from the API's answer; whether the API answers `/health`. The text must not claim more: `/health` stays "ok" while the message broker is down |
| API Interface | The API's routes with method, path, purpose and a short example. Written from `node-service/src/adapters/in/http/` |
| Kernel Modules | What the module and the agent do, and how rules reach them. It states that this page cannot see whether the module is loaded |
| Logs & Testing | One sentence: no log source is connected yet, plus the command that shows dropped packets in the VM (check it against the module's log lines). Spec 45 settles this tab |

Loading states use `Suspense`: the layout appears at once, also when the API is slow.

## Acceptance criteria

1. ☐ Client tests for every failure kind, an answer with a missing field, an unknown rule type, extra unknown fields (accepted) and an empty
   rule set.
2. ☐ A test pins the API's shape: the client accepts `../kernel/firewall-agent/tests/fixtures/api_rules_grouped.json`, or the log says
   exactly why that file does not fit.
3. ☐ Component tests: a list with IP, domain and port rules, both modes, active and inactive; the empty state; each failure text.
4. ☐ A rule value of `<img src=x onerror=alert(1)>` is shown as text.
5. ☐ Live, dev stack: the number of rules on the page equals the number in `curl` to the API. Both pasted.
6. ☐ Live: `docker compose … stop backend` → `/?tab=rules` answers 200 within 6 seconds with the "unreachable" text and Navbar; the page's HTML
   contains neither `backend:3000` nor a stack. `start backend` → the rules are back without restarting the front end.
7. ☐ A slow API (a test server that waits 10 seconds): the layout arrives in under 1 second, the time-out text after about 5.
8. ☐ Requests per page view counted in the backend's log: Rules tab 1, Overview at most 2, API Interface and Kernel Modules 0.
9. ☐ The browser code contains no API address or user ID: `grep -rlE "X-User-Id|backend:3000|FIREWALL_USER_ID" frontend/.next/static` → nothing after a build.
   Control: the same pattern matches in `frontend/.next/server`.
10. ☐ Every route in the API Interface tab exists in the router and every route in the router is on the tab; checked by a test or a pasted comparison.
11. ☐ Mutations: skip the zod check; remove the time limit; show the raw error. Each turns a test red.
12. ☐ The full front-end gates pass; coverage 100%. R63 updated ("list done"). G1–G10.

**Commits:** `feat(frontend): add the API client`, `feat(frontend): show the existing rules`, `feat(frontend): fill the overview, API and kernel tabs`

## Out of scope

Writing (44); search, filters and sorting controls (optional, 14); automatic refresh; any change to the API.

## If blocked

The API's answer does not match the plan's table → Question; do not loosen the schema to make it fit.
