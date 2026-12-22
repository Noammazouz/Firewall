# Spec 39 — API input fixes: port code, domain rule, direction

**Completion promise:** `<promise>API-INPUT-COMPLETE</promise>` · **Max iterations:** 15

**Depends on:** spec 38 Reviewed. **Plan rulings:** 17, 18, 19. **Closes:** R12, R28, T9, T10, T11.

## Why

The brief asks for a UI that lets nobody create a rule the endpoint does not support. The form can only mirror rules
the API really has. Today the API has three gaps:

| Sent | Answer today | Wanted |
|---|---|---|
| port `70000` | 400 `VALIDATION_ERROR`, "Too big: expected number to be <=65535" | 400 `INVALID_PORT` with "Ports must be integers between 1 and 65535." |
| domain `999.999.999.999`, `1.2.3.4` or `a.-bad-` | 202, stored | 400 `INVALID_DOMAIN` |
| port or domain with `direction: "dst"` | 202, `direction` lost without a word | 400 `VALIDATION_ERROR` |

## What to do

### A. Ports

`addPortSchema` checks only that each item is a number. The `Port` value object, already called by
`PublishPortRulesUseCase`, then rejects the rest with `INVALID_PORT`. A string stays `VALIDATION_ERROR`.

### B. Domains, in both services

1. New rule (ruling 18): one or more dots; every label is 1–63 letters, digits or hyphens and neither starts nor ends with a
   hyphen; the last label contains at least one character that is not a digit.
2. Add the cases to `contracts/value-object-cases.json` **first** and watch both contract tests fail. At least: `1.2.3.4`,
   `999.999.999.999`, `a.-bad-`, `a.-b.com`, `a.b-.com`, `a.com-`, `example.123` invalid; `123.com`, `1.2.3.com`,
   `xn--mnchen-3ya.de`, `a.b1` valid.
3. Change `Domain.ts` and `domain.py` to the same rule. Update the comment in `domain.py` that describes the old one.
4. Move `create_domain_ipv4_looking.json` from `valid/` to `invalid/` and make the test replacements that
   `ralph/PROMPT.md` names. No others.
5. Stored rules are not touched. Listing, switching and deleting an old rule such as `1.2.3.4` must still work.

### C. Direction

`addPortSchema` and `addDomainSchema` reject a request that contains `direction`, with the fixed message
`direction is supported only for IP rules`. Other unknown fields are still ignored. IP rules do not change.

### D. Docs

`docs/API_EXAMPLES.md:224-241` explains that port errors are `VALIDATION_ERROR`; correct it. Grep the README, `docs/`,
the Postman collection and `AGENT.md` for `INVALID_PORT`, `VALIDATION_ERROR`, `ipv4_looking` and the domain rule. Dated
history (AI log, CHANGELOG, `docs/project9-migration-analysis.md`, archived files) stays as it is.

### E. Success tests per endpoint (R28)

The brief, stage 5: "test each endpoint with … Successful input - at least 3-4 tests with different parameters."

1. Endpoints: `POST /ips`, `POST /domains`, `POST /ports`, `DELETE /rules`, `PATCH /rules/status`, `GET /rules`.
2. After A–C, count for each one the existing HTTP tests that send **different valid input** and check both the success status and
   the effect: the published command for writes, the returned rules for `GET`. The same input twice counts once. A row
   of `it.each` counts as one test. A test that checks only the status does not count.
3. Add what is missing, so that each endpoint has at least 4. Vary what matters: one and several values, both modes, each direction,
   limits such as port 1 and 65535, one and several IDs, `active` true and false, `GET` with and without `?type=` and with
   no rules.
4. Use the existing fixtures (`buildTestApp`, `FakeCommandPublisher`, `SeedableRuleRepository`). Add tests only; change no existing one for this part.

## Acceptance criteria

1. ☐ The new contract cases fail on the old code in both services (output pasted), then pass.
2. ☐ Ports `0`, `65536`, `70000`, `-1`, `80.5` → 400 `INVALID_PORT`, nothing published. `"80"`, `null`, `true` → 400
   `VALIDATION_ERROR`, nothing published. `1` and `65535` → 202.
3. ☐ A mixed list `[443, 70000]` publishes nothing.
4. ☐ Every invalid domain from B2 sent to `POST /domains` → 400 `INVALID_DOMAIN`, nothing published.
5. ☐ The same invalid domains sent straight to Python's message handler are rejected and write nothing.
6. ☐ `direction` (`"dst"`, `"any"`, `null`) on `/ports` and `/domains` → 400 `VALIDATION_ERROR` with the fixed message,
   nothing published. An unrelated extra field still answers 202. `POST /ips` with a direction still works.
7. ☐ Old data: in a probe database, a stored domain rule `1.2.3.4` is listed by the Node repository, and Python can switch it
   off and delete it.
8. ☐ Speed: both domain checks handle 100 000 characters (all `a`, all `-`, `a.` repeated, digits and dots) in under 100 ms
   each; times pasted.
9. ☐ Mutations: remove the "not only digits" part, then the hyphen part, then the `direction` check, in turn; each turns a
   test red. Same for Python's two parts.
10. ☐ `git diff <base>..HEAD -- '*test*'` contains only additions and the replacements PROMPT.md names, listed with
    before and after.
11. ☐ `grep -c "value-object-cases\|domain" ../kernel/firewall-agent/tests/test_rules.c` pasted, with one sentence on
    whether the agent uses the domain cases. The file is not changed.
12. ☐ The doc greps from D, before and after. R12, T9, T10 and T11 updated in the review file.
13. ☐ R28: a table of the 6 endpoints with the count before, the count after, and each counted test by file and title. Every count
    after is at least 4. R28 updated in the review file.
14. ☐ R28 mutations: `PATCH /rules/status` always publishes `active: true`; `POST /ips` publishes only the first value. Each turns a test red.
15. ☐ G1–G10.

**Commits:** `fix(api): answer INVALID_PORT for a port out of range`, `fix: reject IPv4-like and hyphen-edged domains`,
`fix(api): reject direction on port and domain rules`, `test(api): cover at least four success cases per endpoint`

## Out of scope

`X-User-Id` checks (replaced in stage 15); a 253-character limit for domains (write a Note); `?type=` names (stage 17).

## If blocked

The kernel tests turn out to depend on a changed case → Question and Blocked; the VM is needed to run them.
