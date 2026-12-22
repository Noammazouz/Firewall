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
- They use new write functions in `firewallApi.ts` with the same failure kinds. A 503 gets its own text: the message broker is not reachable,
  nothing was changed.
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
- Adding a value that already exists (also with the other mode) changes nothing in the API. The page compares with the rules it read before sending and
  says "already exists as …" for those values.
- Results are announced to screen readers (`role="status"`, errors `role="alert"`).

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

**Commits:** `feat(frontend): add rules from the dashboard`, `feat(frontend): switch and delete rules`

**Manual — not a loop criterion:** M10.

## Out of scope

Login; bulk switch or delete; editing a rule (the API has no such endpoint); expiry dates (T21).

## If blocked

Broker unreachable in 9 or 10 → Blocked, no promise.
