# Stages 13–20 — father plan, executed as a Ralph loop

**Take the project from "backend and kernel firewall" to the full product in the 2026 brief:** a Next.js front
end, authentication, PCAP analysis, source ports and whitelists in the kernel.

Source of record: [`project-review-stages-13-20.md`](./project-review-stages-13-20.md) (requirements R, tasks T).
Successor to [`closeout-ralph-plan.md`](./closeout-ralph-plan.md). Written 2026-12-22 on the user's request to work
"in ralph loop like I worked before … like the stages says, 13-20, if we will need to improve things than we
will do that."

**Only stage 13 has specs so far (38–45).** Each later stage gets its specs when the stage before it is done,
because they depend on what that stage builds. The user approves every spec, one at a time.

---

## Context — where the code stands (verified 2026-12-22)

| Fact | Where |
|---|---|
| No front end exists; no compose service for one | `docker-compose.dev.yml`, `docker-compose.prod.yml` |
| The API listens on host port 3000; the VM agent polls `http://192.168.56.1:3000/api/firewall/rules` | `docker-compose.dev.yml`, `kernel/README.md` |
| CORS allows `http://localhost:3000` and `:3001`, and only the headers `Content-Type` and `Authorization`: a browser cannot send `X-User-Id` cross-origin | `node-service/src/main/env.ts:558`, `adapters/in/http/server.ts:46` |
| Limits per IP per 15 minutes: 100 writes, 1000 reads. All browser users behind one Next.js server share its IP | `env.ts` `CONSTANTS.RATE_LIMIT` |
| Writes answer 202 `{status, operation_id}` before the rule exists; there is no operation-status endpoint | `utils/responseHelpers.ts` |
| `GET /rules` returns `{ips, domains, ports}`, each `{blacklist: [], whitelist: []}`; a rule is `{id, userId, type, mode, direction, value, active, expiresAt}` | `GetRulesUseCase.ts` |
| A port outside 1–65535 answers `VALIDATION_ERROR`; the brief wants `INVALID_PORT` | `adapters/in/http/validation/schemas.ts:46` |
| `1.2.3.4`, `999.999.999.999` and `a.-bad-` are accepted as domains by both services; `1.2.3.4` is pinned as valid | `Domain.ts`, `domain.py`, `contracts/commands/valid/create_domain_ipv4_looking.json` |
| `direction` on a domain or port POST is dropped and still answers 202; two tests pin that | `ipDirection.test.ts:81-107` |
| Dropped packets are logged only in the VM's kernel log | `kernel/kernel/firewall_module.c:324`, `:343` |
| The combined checkout has no `python-rule-service/venv` | — |
| Host Node is v22.21.0; images use `node:24-alpine` | `node-service/Dockerfile` |

**Checked with a throwaway Next.js 16.5.3 project (2026-12-22):**

- `next build` succeeds with no environment variables, and `register()` does not run during the build.
- `process.exit(1)` called from `register()` stops the server with exit code 1 in `next dev`, `next start` and
  the standalone server. "Ready" is printed first, but no request is answered.
- `next start` warns that it does not work with `output: "standalone"`; the image must run `node server.js`.
- `npm audit` on the fresh project: 0. After adding Jest 30.5: moderate findings in dev tools only (`glob`, the same
  family already accepted for `node-service`); `--omit=dev` stays 0.
- `node --env-file=.env.dev …/next dev` fails ("--env-file= is not allowed in NODE_OPTIONS"). A small launcher that calls
  `process.loadEnvFile('.env.dev')` and then starts `next dev` works, and `PORT` is respected.
- winston, a console override and `server-only` work inside `instrumentation`, and `next/jest` handles `server-only`.
- `next dev` shows its network address and listens on every interface unless told otherwise.

---

## Rulings (the loop executes these, it does not revisit them)

### From the user (final)

1. The user owns the project and makes every decision. Course submission is not a requirement.
2. Stage order is the brief's: 13, 14, 15 (authentication), 15 (cap files), 17, 18, 19, 20.
3. Existing code is improved when a stage needs it, or in the close-out. Nothing else is improved on the side.
4. No mock data. A page never shows invented rules, users, logs or numbers. When there is no data it says so.
5. Logs go to the console only.

### Design rulings for the front end (approved with the first spec that uses them)

6. **Place and stack:** `firewall/frontend/`, npm, Next.js 16 App Router with TypeScript, port **3001**. It joins
   the existing two compose files.
7. **Tailwind from the start.** The brief introduces it in stage 14. Installing it with the project avoids writing
   the layout's CSS twice. shadcn/ui still waits for stage 14.
8. **Only the Next.js server talks to the API.** Pages read through server components and write through server
   actions. The browser never calls port 3000. All calls live in one `server-only` module.
9. **The acting user is `FIREWALL_USER_ID`, a server-side setting, until stage 15.** It is sent as `X-User-Id` from
   one place, so stage 15 can swap it for a token.
10. **`env.ts` validates on first use, not on import.** The brief wants an exported config object, but a build
    imports pages without any settings. `getConfig()` returns that object, and `instrumentation.ts` calls it at
    start-up so a bad setting stops the server.
11. **The front end gets only its own env file,** never the root `.env.*`, which holds the database and broker
    passwords.
12. **The front end is published on `127.0.0.1` only** until stage 15, because it has no login.
13. **The selected tab lives in the URL** (`/?tab=rules`). The server then loads only that tab's data, and a tab can
    be linked and refreshed. `/rules` redirects to `/?tab=rules`.
14. **After a write the page reads the rules again for a few seconds.** If the change does not appear, the page says
    that the request was accepted but is not applied yet, and shows the operation ID. It never shows a change that
    the API has not confirmed.
15. **Tests: Jest 30 through `next/jest`, with Testing Library.** Same runner as `node-service`. Statement coverage
    is 100% over `frontend/src`, excluding only type files and, from stage 14, generated shadcn files in
    `src/components/ui/`.
16. **Allowed new packages (stage 13), all inside `frontend/`:** what `create-next-app@16.5.3` installs, plus `zod`,
    `winston`, `server-only`, `jest`, `@types/jest`, `ts-node`, `jest-environment-jsdom`, `@testing-library/react`,
    `@testing-library/dom`, `@testing-library/jest-dom`, `@testing-library/user-event`, `prettier`,
    `eslint-config-prettier`. Any other package is a Question.

### API rulings (approved with spec 39)

17. **Bad port numbers answer `INVALID_PORT`,** through the `Port` value object, the way IPs already work.
    A value that is not a number at all stays `VALIDATION_ERROR`.
18. **A domain's last label must contain a character that is not a digit, and no label starts or ends with a
    hyphen.** This rejects everything that looks like an IPv4 address. It **reverses** the older pinned contract
    that `1.2.3.4` is a valid domain. Rules already stored are not touched and can still be listed and deleted.
19. **`direction` on a domain or port POST answers 400.** Other unknown fields are still ignored. Stage 19 gives
    ports a real direction.

### Process rulings (carried over; the user confirms ruling 20 with the first approval)

20. **Tutor mode is suspended for this loop** (implementer and reviewer), as in the earlier phases.
21. Opus writes plan, specs, PROMPT and REVIEW and reviews every spec in a fresh chat. Sonnet implements each
    spec in a fresh terminal `/ralph-loop:ralph-loop` session.
22. **One branch per stage,** cut from the tip of the previous stage's branch or from `main` after the user merged
    it. Stage 13: `feature/stage-13-front-end`. The loop never commits to `main` and never pushes. The user opens
    and merges the PR.
23. Spec numbers continue at 38. The close-out's driver files are in `ralph/archive/closeout-*.md`, its specs in
    `ralph/archive/specs/`.
24. The CHANGELOG is written once per stage, in that stage's last spec.
25. **Every stage ends with a full manual run of the whole project** by the user and the reviewer (user, 2026-12-22: "so we will check that is working and
    nothing is broken"). It is a manual check of the stage's last spec; the stage is not done, and its branch not merged, before it is observed.
    Steps: `ralph/REVIEW.md` §7, "Full stage run".
26. **Security work is listed in [`security-improvements.md`](./security-improvements.md)** (user, 2026-12-29). After spec 45 come spec 46 (GitHub
    Actions) and spec 47 (small checks), before stage 14. Whoever writes the specs of a later stage reads that file first and puts every open
    row of that stage into a spec. A stage's last spec is not done while a row of its stage is open.

---

## Scope fence for stage 13

Not in this stage: login, tokens or roles; shadcn/ui; profile and settings content; dark mode, translations,
filter bar; a change to `GET /rules`; the `?type=` names; any kernel or agent change; an operation-status endpoint;
WebSockets; mock data. If a spec seems to need one of these, write a Question.

---

## Specs — stage 13

| Spec | What | Closes | Manual check |
|---|---|---|---|
| **38** | Working environment, measured baseline, `scripts/audit-g6.sh` | — | — |
| **39** | API input fixes: `INVALID_PORT`, domain rule, `direction`; at least 4 success tests per endpoint | R12, R28, T9, T10, T11 | — |
| **38a** | Gaps in `audit-g6.sh` found by the review of 38 (Q2, Q4); runs after 39 | — | — |
| **40** | Front-end project: `env.ts`, `Logger.ts`, `instrumentation.ts`, env files, tests | R59, R60, R65 | — |
| **41** | Front-end image and both compose files | R21, R24, T28 | M8 |
| **42** | Layout: Navbar, TabsBar, MainView, Footer, pages | R61 | M9 |
| **43** | API client; rules list, Overview, API Interface, Kernel Modules | part of R63 | — |
| **44** | Add, toggle and delete rules | R62, R63 | M10 |
| **45** | Stage close-out: Logs tab text, docs, CHANGELOG | — (R64 moves to stage 19) | M11 |

R13 stays open until stage 15, where the `X-User-Id` header is replaced (T17).

## Specs — security, before stage 14

Branch `feature/security-checks`. Written 2026-12-29.

| Spec | What | Closes | Manual check |
|---|---|---|---|
| **46** | GitHub Actions (six jobs) and Dependabot | T23, S1, S3, S4 | M12 |
| **47** | Checks for XSS and slow regular expressions; the dev log; CHANGELOG 6.0.1 | S5–S8, S20 | M13 |

## Later stages (outline, not specs)

| Stage | Work | Tasks | To decide at its start |
|---|---|---|---|
| **Security, before 14** | Specs 46 and 47: GitHub Actions; checks for XSS and slow regular expressions. Rows S1–S8 of [`security-improvements.md`](./security-improvements.md) | T23 | Which jobs the workflow runs: decided 2026-12-29, jobs 1 to 6 and a weekly run of job 4 |
| **14** | shadcn/ui; `/profile`; `/settings` with `SettingsMenu`; messages of the Firewall Rules tab visible wherever the user has scrolled (user, 2026-12-27, Q23 c of spec 44); focus back on the trash button after a double click on Cancel in the delete question (user, 2026-12-28, Q24 b of spec 44) | R66–R68 | Which optional items to build (R69–R74) |
| **15 authentication** | Sign-up, login, JWT, salted hashes, user and admin roles; a read-only token for the agent; login pages; a first production user; a real `POSTGRES_PASSWORD` in `.env.prod`, which still holds the example value; rate limiters before the JSON parser and a stricter one for login; rows S9–S18 of [`security-improvements.md`](./security-improvements.md) | R43, R75–R78, T14–T19, T27, T29, T36 | `POST /login` instead of the brief's endpoint that returns the hash; which service writes users |
| **15 cap files** | `POST /api/firewall/analyze-cap`, `pass.cap`, `fail.cap`, filtered-packet table, tests with Wireshark samples | R79–R82 | How long result files are kept |
| **17** | `?type=ips\|urls\|ports`, one response key; the Docker stack inside the VM | R83, R84, T8, T13, T31 | — |
| **18** | Nothing to build: already met | R86 | — |
| **19** | Port direction in both services, UI, agent and module; whitelists; both in one protocol v3. Filter logs from the agent to the API and the Logs & Testing tab | R64, R87, R88, R90, R92, T3 | Whether to skip unchanged rulesets (R58) |
| **20** | System test covers source ports and whitelists | R93, T24 | — |
| **Close-out** | Unused code, `updated_at`, `expires_at`, readiness check; row S19 of [`security-improvements.md`](./security-improvements.md) | T12, T20, T21, T32 | Implement or drop `expires_at` |

Whitelists belong to stage 20 in the brief. They move to stage 19 so the kernel protocol changes once.

---

## Answered question

**Q1 — where do the filter logs in the "Logs & Testing" tab come from?** The brief wants the tab to show the filter's logs, but a dropped
packet is only written to the VM's kernel log today. **User, 2026-12-22: "build the filter logs in stage 19".** The agent will read the
drops and send them to a new API endpoint, using the token it gets in stage 15. Until then the tab says that no log source is
connected and shows the command that prints the drops in the VM.

## How the loop actually went

### Security, before stage 14 (2026-12-29 to 2026-12-30)

| Spec | Implementation passes | Reviews | Findings |
|---|---|---|---|
| 46 GitHub Actions and Dependabot | 1 | 1 | 0 (one Low point carried) |
| 47 XSS and ReDoS checks | 3 | 2 (both sent back) | 3 |

### Stage 13 (2026-12-22 to 2026-12-28)

| Spec | Implementation passes | Reviews | Findings |
|---|---|---|---|
| 38 baseline and audit script | 1 | 1 | 0 (four Low points carried) |
| 39 API input fixes | 5 (the first was blocked by one existing test) | 4 | 6 |
| 38a gaps in the audit script | 2 | 2 | 3 |
| 40 front-end project | 2 | 2 | 2 |
| 41 Docker | 2 | 1 | 0 |
| 42 layout | 3 | 3 | 5 |
| 43 API client and read tabs | 2 | 2 | 4 |
| 44 write rules | 5 | 5 | 12 |
| 45 close-out | 2 | 2 | 4 |

- **What worked:** the separate reviewer. Most findings were things a green suite and 100% coverage did not show: an unused test
  path, a page that could lose a part without a test noticing, and clicks that hit the wrong row.
- **What did not:** jsdom has no layout, so every problem with position, double clicks or focus was found in a browser, late. Spec 44
  took five passes for that reason.
- **Ruling 21 was not always followed:** several passes ran on Opus, not on Sonnet (the log names them). The reviews were in fresh chats.

**Change for stage 14:**
1. A spec that changes something clickable names its browser measurement as a criterion from the start, not after a finding.
2. A spec that quotes a page's text quotes it word for word.
3. A time limit in a test is a ratio or is not there.
