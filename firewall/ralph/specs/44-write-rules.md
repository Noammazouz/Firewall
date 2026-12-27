# Spec 44 — Add, switch and delete rules

**Completion promise:** `<promise>WRITE-RULES-COMPLETE</promise>` · **Max iterations:** 20

**Depends on:** spec 43 Reviewed; H3, H4. **Plan rulings:** 8, 9, 14. **Closes:** R62, R63.

## Why

The brief: the UI "should be flexible enough to accommodate all the different variations to create new rules the same way that the endpoint is,
and yet … restrictive enough to not let the user select and create nonsensical" rules. Each rule in the list gets a switch that turns it on or
off and a delete button.

The API answers 202 before anything is stored. A page that simply shows "saved" would be wrong whenever the change is skipped or rejected later.

## What to do

### A. Server actions — `src/server/actions/rules.ts`

- `addRules`, `setRuleActive`, `deleteRule`. A server action is a public endpoint: anyone can call it with any data. Each one validates its input
  with zod, whatever the form already checked.
- They use new write functions in `firewallApi.ts` with the same failure kinds. A 503 gets its own text: "The message broker is not reachable.
  Check the list before you try again." It does not say that nothing was changed: the API also answers 503 when the connection breaks while it waits for the
  broker's confirmation, and then the command may still be applied (user, 2026-12-27, Q20).
- They return plain data: accepted with the operation ID, or a failure. API messages are not passed on; its `code` selects a fixed text.

### B. The add form

| Type | Fields | Checked before sending |
|---|---|---|
| IP | values, blacklist or whitelist, direction (source, destination, any) | IPv4 as in the API |
| Domain | values, blacklist or whitelist | the rule from spec 39 |
| Port | values, blacklist or whitelist | integer 1–65535 |

- Values: several at once, separated by commas, spaces or new lines. At most 100, as in the API. Duplicates are removed and the form says so.
- The direction field exists only for IPs. Changing the type clears values that no longer fit.
- An error names each wrong value. Nothing is sent while one is wrong.
- The form's checks must give the same result as the API's: one test runs the form's checks over **every** case in
  `contracts/value-object-cases.json`.
- Choosing whitelist or domain shows the note from spec 43 that the kernel does not enforce it today.

### C. Switch and delete

- The switch is a real `switch` control with a name such as "Rule 203.0.113.130 active". Delete asks for confirmation and names the rule.
- While a request runs, that rule's controls are disabled. A second click does not send a second request.

### D. After a write

- Read the rules again once a second, at most 5 times, and stop as soon as the change is visible. The reads happen inside **one** server action
  call, so the browser does not send five.
- Visible → "Applied". Not visible → "Accepted, but not applied yet", with the operation ID and a link to refresh.
- The outcome, a failure too, names the rule it is about, for example "Rule 59210: applied."; an add of several values gives their number (user, 2026-12-27, Q22).
- Adding a value that already exists (also with the other mode) changes nothing in the API. The page compares with the rules it read before sending and
  says "already exists as …" for those values.
- Results are announced to screen readers (`role="status"`, errors `role="alert"`).

### E. Unknown hosts and foreign frames (user, 2026-12-27; C1 of the review of spec 40)

From this spec on the page can change rules, and there is no login until stage 15. Listening on `127.0.0.1` does not keep a foreign web page out: it can
put this page in an invisible frame and make the user click in it, or point its own domain name at `127.0.0.1` (DNS rebinding) and then count as the same site.

- `src/proxy.ts` answers 403 with a short fixed text when the host name in `Host` is not `127.0.0.1` or `localhost`. The port does not matter. The answer does
  not repeat the host. The two names are listed once, in `src/config/`.
- The check covers every page and every server action. Only `/_next/static/` may be left out. No request header may switch it off (no `has` or `missing` in the matcher).
- The 404 for a wrong `?tab=` stays on the home page only: `/profile?tab=nope` still answers 200 (Q15 a).
- Every page, the 404 page included, is sent with `X-Frame-Options: DENY` and `Content-Security-Policy: frame-ancestors 'none'`. A CSP for scripts and styles is out of scope.
- Next.js itself refuses a server action whose `Origin` differs from the host. Do not add origins to `allowedOrigins`; prove that it works (criterion 15).

Permitted test replacement, this spec only: in `frontend/tests/unit/proxy.test.ts`, "runs for %s: %s", the rows `/profile?tab=nope` and `/settings` become
`true`. The other rows and all other tests of the file stay as they are.

Permitted test replacements added by the user on 2026-12-27 (Q19 b and c), after the first pass:

- `proxy.test.ts`: the requests of `answerTo` carry a `Host` header, because a request without one is now refused.
- `components/rules.test.tsx`: the list has an eighth column, "Actions", with no text.
- `components/layout.test.tsx`: the Rules tab has a second heading, "Add rules".

Added by the user on 2026-12-27 (Q22): the expected message texts in `components/writes.test.tsx` and `components/ruleListControls.test.tsx`. Inputs unchanged.

## Acceptance criteria

1. ☐ Tests for every combination: 3 IP directions × 2 modes, domain × 2, port × 2: the request sent to the API has exactly the right path and
   body. `direction` is never sent for domains and ports.
2. ☐ The form agrees with the API on every case in `contracts/value-object-cases.json`.
3. ☐ 100 values accepted, 101 refused, in the form and in the action. Duplicates counted once.
4. ☐ Each action called directly with bad data (missing fields, wrong types, ID 0, ID as text, 101 values, extra fields) makes **no** request to the API.
5. ☐ After-write tests with fake time: visible on the first read, on the fifth, never. Number of reads checked in each.
6. ☐ Tests for "already exists", same mode and other mode.
7. ☐ Tests for 400, 429, 503, time-out and unreachable: each has its own text, and the form keeps the user's input.
8. ☐ Double click on add, switch and delete sends one request.
9. ☐ Live, with the dev stack and the real broker: a script `frontend/tests/system/rules.test.ts` (own npm script, not part of `npm test`) uses the real
   `firewallApi.ts` to add, switch off, switch on and delete one IP, one domain and one port from this stage's reserved values. It waits for each change to
   appear, checks first that the values are absent, and cleans up when it fails. Output pasted, and a final `GET` that shows none of the values.
10. ☐ Live: with `python-rule-service` stopped, an add ends in "Accepted, but not applied yet". Start it again → the rule appears. Clean up.
11. ☐ Mutations: skip the action's validation; send `direction` for ports; treat 202 as applied. Each turns a test red.
12. ☐ The full front-end gates pass; coverage 100%. R62 and R63 updated. G1–G10.
13. ☐ Host check, by test and live with `curl -H 'Host: …'` on the dev container and the production build: `127.0.0.1:3001`, `localhost:3001` and `LOCALHOST` → 200;
    `evil.test`, `evil.test:3001`, `127.0.0.1.evil.test`, `localhost.evil.test` and `evil.test` on `/profile` → 403, without the host in the answer, and no request reaches the API.
14. ☐ `curl -D -` on `/`, `/profile`, `/settings` and `/?tab=nope`, dev and production: both framing headers on each. A test pins them.
15. ☐ A real server action request (path, `Next-Action` ID and body taken from the browser's or the form's own request) sent with `Origin: http://evil.test`, and once with
    `Host: evil.test` and the matching origin: neither reaches the API. Control: the same request with the right origin does.
16. ☐ Mutations: accept every host; compare the host with `startsWith`; set the matcher back to `/`; remove the framing headers. Each turns a test red.

**Commits:** `feat(frontend): add rules from the dashboard`, `feat(frontend): switch and delete rules`, `feat(frontend): refuse unknown hosts and foreign frames`

**Manual — not a loop criterion:** M10.

## Out of scope

Login; bulk switch or delete; editing a rule (the API has no such endpoint); expiry dates (T21).

## If blocked

Broker unreachable in 9 or 10 → Blocked, no promise.
