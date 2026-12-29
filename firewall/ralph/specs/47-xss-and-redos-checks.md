# Spec 47 — Checks for XSS and slow regular expressions

**Completion promise:** `<promise>SECURITY-CHECKS-COMPLETE</promise>` · **Max iterations:** 10

**Depends on:** spec 46 Reviewed. **Plan rulings:** 24, 25, 26. **Closes:** rows S5–S8 and S20 of `docs/plans/security-improvements.md`. **Manual check:** M13.

## Why

Nothing here is a hole that can be used today: the API answers in JSON, and the website shows values as text. These checks keep it that way
once stage 15 brings a login that is worth stealing. Two of them replace a check that proves nothing.

## What to do

One commit per part.

### A. S5 — the `?type=` error repeats what was sent

`node-service/src/adapters/in/http/controllers/RulesController.ts:48` puts the value into the message. `errorHandler` sends that message to the client and writes
it to the log.

1. The message becomes `Invalid type parameter. Must be one of: ip, domain, port`. Status and code stay: 400, `INVALID_TYPE`.
2. The list in the message comes from `RuleType`, so that it cannot differ from the check above it.
3. New tests in `getRulesAndCors.test.ts`, sent URL-encoded: `<script>alert(1)</script>`; a value with a line break (it could forge a log line); `type` sent twice. Each
   answers 400 as JSON with that exact message; no part of the input is in the answer, nor in anything given to the logger. See
   `malformedBody.test.ts:143` for how a test watches the logger.
4. `GET /rules` with a valid type, or with none, stays identical: the kernel agent reads it.

The errors for a wrong IP, domain or port keep the value they name, in the answer and in the log (Q28 b). Part E makes the log safe for it.

### B. S6 — HTML is refused as a domain

New tests next to those of the write routes. `POST /domains` answers 400 `INVALID_DOMAIN` and publishes nothing for:

| Value | Why this one |
|---|---|
| `<script>alert(1)</script>` | The example of row S6. It has no dot, so it is refused for **that**, not for its `<` |
| `<script>alert(1)</script>.example.test` | Refused only because of its characters |
| `<b>s13</b>.example.test` | The same, without parentheses |
| `"onerror=alert(1).example.test` | No `<` at all: would break out of an attribute |

Also one list with a valid domain and one of these: the whole request is refused. Positive control: the valid domain alone is published.

### C. S7 — the website's lint refuses raw HTML

`frontend/eslint.config.mjs`, only for `src/**/*.{ts,tsx}`: `no-restricted-syntax` as an error, with a message that says what to do instead. It covers
`dangerouslySetInnerHTML` (as an attribute, and as a key of an object that is spread into one), `innerHTML`, `outerHTML`, `insertAdjacentHTML`, and
`document.write` / `writeln`, also through `window.document` and with `['innerHTML']`. No new package.

Tried on 2026-12-29: selectors on `JSXAttribute`, `Property` and `MemberExpression` catch all of these, ignore the plain text `'innerHTML'` and
`process.stdout.write`, and find nothing in today's `src/`. The two test files that use `innerHTML` are outside `src/` and stay as they are.

### D. S8 — a ReDoS test that can fail

`node-service/tests/unit/domain/value-objects/Domain.ReDoS.test.ts` has two tests. The "malicious" input `a.a.….x` is a valid domain, and the other one is refused after 64
characters. Replace both (permitted in `PROMPT.md`). `Domain.ts` does not change.

1. **Shapes that are refused at the very end,** built from a repeated part and a fixed ending, so that doubling makes only the repeated part longer. At least these
   (`k` is 1 or 2). Each is first checked to be refused:

   | Shape | Attacks |
   |---|---|
   | `'a' × 50000k` + `!.com` | one long label |
   | `'a.' × 50000k` + `-` | many short labels |
   | (`'a' × 63` + `.`) × 1500k + `-` | many full labels |
   | `'a-' × 50000k` + `.com` | hyphens, the optional middle of the pattern |
   | `'a'` + `' ' × 50000k` + `!.com` | `trim()` |

2. **Twice as long may take at most 3 times as long.** Copy the method of `_growth` in `python-rule-service/tests/unit/test_value_objects.py`, with its reasons: time both
   lengths alternately, parse the short one twice per run, take the fastest of 9 to 60 runs. Measured with today's code: 1.82 to 2.19.
3. **A hard end for each call.** Jest cannot interrupt a regular expression: a really bad one would not turn the test red, it would hang the job. Run each call through
   `node:vm` with a `timeout` of 2 seconds, which does interrupt it (tried 2026-12-29). This does not measure speed: today's calls take at most 5 ms.
   It only turns "hangs" into "red".

### E. S20 — a sent line break cannot fake a log line

`POST /domains` with a line break in the value writes it as it is into the dev log, because the message holds the value. What follows the break looks like a log line of its own
(seen 2026-12-29). The production log is JSON and already writes `\n`.

1. The dev format in `node-service/src/main/Logger.ts` shows control characters in the text it prints as visible escapes: `\n`, `\r`, `\t`, `\u001b` and so on. That means U+0000–U+001F,
   U+007F–U+009F, U+2028 and U+2029, in the message and in the metadata behind it. One entry is always one line. Nothing else changes: the value stays readable, and the colour
   that winston gives the level stays.
2. Only there, not in `errorHandler` or in single messages: a message added later is then safe too. The production format does not change.
3. New tests in `node-service/tests/unit/main/Logger.test.ts`: a message with a line break and an invented second log line is one line and still holds the whole value; the
   same for a colour code (`\u001b[31m`), for U+2028 and for a value in the metadata; ordinary text, with `ü` and `<`, is unchanged.

### F. Docs and close-out

1. Tick S5–S8 and S20, each in the commit of its part.
2. `docs/TESTING.md`, `AGENT.md`, `README.md`, `scripts/test-all.*`: the new counts, measured. `docs/TESTING.md` describes the new ReDoS test truthfully.
3. CHANGELOG `[6.0.1]`: the changed message of `INVALID_TYPE`; the dev log; GitHub Actions, CodeQL and Dependabot (spec 46); the new checks. The same version in both `package.json` and
   both `package-lock.json`. Row 15 of the table in `docs/plans/project9-ralph-plan.md` (log forging) gets a closing remark: closed by this spec, and not by logging the
   code alone but by making control characters visible, so that the log still says what was wrong (user, 2026-12-29). Dated records stay.
4. Plan: a short "How the loop actually went" for specs 46 and 47. `fix_plan.md`: sort the open Notes.

## Acceptance criteria

1. ☐ A: `curl` against the running dev API with `?type=%3Cscript%3Ealert(1)%3C%2Fscript%3E`: status, `Content-Type` and body pasted. `docker compose … logs backend` since then
   contains the request but not `script` (count 0; control: `INVALID_TYPE` is found).
2. ☐ A, mutation: the old message back → the new tests are red.
3. ☐ A: the answers of `GET /rules`, `?type=ip`, `?type=domain` and `?type=port` are identical at `<base>` and HEAD.
4. ☐ B, mutation: `<`, `>`, `(`, `)`, `/`, `"` and `=` allowed in `Domain.LABEL` → the rows with a dot are red. Paste which row stays green, and why.
5. ☐ C: each of the five of row S7, added by hand to a file in `src/`, makes `npm run lint` red; so do the spread object, `['innerHTML']` and `window.document.write`. The plain
   text `'innerHTML'` does not. Removed: lint 0, `git status --short` empty.
6. ☐ D, mutations of `Domain.LABEL`, each with the time the test file took:
   (a) `/^(?:[a-zA-Z0-9]+-?)+$/` → red within 30 s, and Jest ends by itself; (b) without the `timeout`, the same pattern does not end (stop it after 60 s): this proves that
   the limit is needed; (c) a quadratic check that stays under 2 s → red because of the ratio, about 4.
7. ☐ D: the test file 10 times while every core is busy: 10 green, highest ratio pasted.
8. ☐ D: the two old tests at `<base>` stay green with mutation (a), or they hang: paste which. It is the reason for the replacement.
9. ☐ E: the dev API gets a domain with a line break and an invented log line behind it. `docker compose … logs backend` shows **one** line with the whole value (pasted).
10. ☐ E, mutation: the escaping removed → the new tests are red. The production output for the same entry is identical at `<base>` and HEAD, apart from the time.
11. ☐ S1–S8 and S20: every row that this branch can close is ticked; the open ones (S3, and S1 or S4 if M12 is not finished) are named.
12. ☐ The jobs of `checks.yml` that this spec touches (`node-service`, `frontend`) pass in a clean clone in Linux containers, one after the other.
13. ☐ G1–G10.

**Commits:** `fix: do not repeat the type parameter in the error`, `test: check that HTML is refused as a domain`, `chore(frontend): refuse raw HTML in the lint`,
`test: make the ReDoS test able to fail`, `fix: show control characters in the dev log as text`, `docs: record the security checks`

## Out of scope

Security headers and a Content-Security-Policy (S15, S16, stage 15); the texts of the other errors; the Python timing test, which has no hard end either (a Note, if
you agree it needs one); new cases in `contracts/value-object-cases.json`; any change to `Domain.ts`; the website's dev log
(`frontend/src/server/Logger.ts`), which prints error stacks over several lines on purpose (a Note in `fix_plan.md`).

## If blocked

The limit of 3 does not hold in criterion 7 → Question with the measured numbers. Do not raise it.
