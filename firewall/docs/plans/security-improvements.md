# Security improvements

Every security change that is still to be made, and when. Written 2026-12-29 on the user's request.
It belongs to [`stages13-20-ralph-plan.md`](./stages13-20-ralph-plan.md) (ruling 26). Task numbers (T) are in
[`project-review-stages-13-20.md`](./project-review-stages-13-20.md).

**How to use this file**

- Whoever writes the specs of a stage reads this file first and puts every open row of that stage into a spec.
- The last spec of a stage is not done while a row of that stage is open. The spec that closes a row ticks it here, in the same commit.
- A row moves to another stage only when the user says so.

Decided by the user (2026-12-29): the rate limiter fix goes into stage 15, and GitHub Actions is added.
The other rows and their timing are proposals until the user approves the spec that contains them.

## Order

| When | What | Rows |
|---|---|---|
| Spec 46, right after spec 45 | GitHub Actions | S1–S4 |
| Spec 47, before stage 14 | Small checks that need no login | S5–S8, S20 |
| Stage 15 | Login and everything that depends on it | S9–S18 |
| Close-out | Fuzzing | S19 |

Specs 46 and 47 come before login so that the login code is checked automatically from its first commit.

---

## Spec 46 — GitHub Actions (T23)

| Done | # | Change | Done when |
|---|---|---|---|
| ☑ | S1 | A workflow that runs the checks on every pull request | All chosen jobs are green on a real pull request, and a test broken on purpose turns its job red |
| ☑ | S2 | CodeQL: follows user input through the code to dangerous calls, and finds slow regular expressions | The first scan has finished and each alert is fixed or has a written reason |
| ☐ | S3 | Dependabot for npm (two folders), pip and the actions themselves | GitHub shows the last check of each one |
| ☑ | S4 | `main` accepts a pull request only when the required jobs are green (a repo setting; the user does it) | A pull request with a red job cannot be merged |

### What goes into the workflow

**Decided by the user (2026-12-29): jobs 1 to 6, and job 4 also runs once a week.**

| # | Job | Commands | Why | Include? |
|---|---|---|---|---|
| 1 | `node-service` | `npm ci`, both `tsc` checks, `npm run lint`, `npx jest --coverage` | The API; needs no database | Yes |
| 2 | `frontend` | `npm ci`, `typecheck`, `lint`, `format:check`, `test:coverage`, `build` | The website; needs no API | Yes |
| 3 | `python-rule-service` | `mypy src`, `alembic upgrade head`, `pytest` | Needs a temporary Postgres with user 1 in it, and invented settings | Yes |
| 4 | `dependencies` | `npm audit --omit=dev` in both npm folders, `pip-audit -r requirements.txt` | Known vulnerabilities in what is shipped. Weekly too: new ones become known while the code stays the same | Yes, and weekly |
| 5 | `secrets` | `gitleaks` over the whole history | The repo is public | Yes |
| 6 | `kernel-agent` | `make -C kernel/firewall-agent test` | C code; its tests run with memory checks (ASan, UBSan) | Yes |
| 7 | Build the Docker images | `docker compose build` | Finds a broken Dockerfile, but is slow | Later |
| 8 | System tests | `npm run test:system` | Would need the real message broker and its password | No |
| 9 | Load the kernel module | – | Needs the VM. Stays a manual check | No |
| 10 | `scripts/audit-g6.sh` | – | Compares with the real passwords in `.env.dev`, which must never be on GitHub. Stays a local check | No |
| 11 | Deploy | – | There is nowhere to deploy to, and production is blocked until login exists | No |

CodeQL (S2) needs no job here: it has been on since 2026-12-29 through the repo's settings ("default setup"). It is free for a public repo.

### Rules for the workflow

- **Place:** `.github/` in the root of the combined repo, not in `firewall/`. GitHub looks nowhere else.
- **Triggers:** `pull_request`, `push` to `main`, and a weekly `schedule` that runs job 4 only. GitHub runs a schedule only from the default branch, so it starts after the merge into `main`. Never `pull_request_target`: it can give a stranger's code access to the repo.
- **`permissions: contents: read`** for the whole workflow. A job gets more only with a written reason.
- **No real secret,** in the file or in the GitHub settings. Postgres and the broker URL get invented values.
- **Every action is pinned to a full commit hash,** with the version in a comment. A tag can be moved to other code.
- **Versions as in the images:** Node 24, Python 3.14.
- A new push cancels the older run of the same pull request.

### Known before starting

- A full `npm audit` is red today: 19 findings in `node-service` and 22 in `frontend` (2026-12-28), all in development tools. That is why job 4 uses `--omit=dev`.
- The Python integration tests expect user 1. An empty database has no user, so the job has to add one.
- The suites have mostly run on Windows. Tried in Linux containers on 2026-12-29 while writing spec 46: all of them pass.
- `gitleaks` reports one thing in the whole history (2026-12-29), a random connection key in the AI log, not a password. Spec 46 allows that one by name, never a whole folder.

---

## Spec 47 — small checks before stage 14

| Done | # | Change | Where | Done when |
|---|---|---|---|---|
| ☐ | S5 | **Reflected XSS:** the `?type=` error no longer repeats what was sent | `RulesController.ts` | `?type=<script>alert(1)</script>` answers 400 as JSON with `INVALID_TYPE`, and neither the answer nor the log contains the input |
| ☐ | S6 | **Stored XSS:** a test that HTML is refused as a domain | `node-service/tests/` | `POST /domains` with `<script>alert(1)</script>` answers 400 and publishes nothing; the same with `.example.test` behind it, because the first one is refused only for its missing dot |
| ☐ | S7 | **DOM-based XSS:** lint refuses `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML` and `document.write` in `src/` | `frontend/eslint.config.mjs` | Each of the five, added by hand, turns `npm run lint` red |
| ☐ | S8 | **ReDoS test:** its "malicious" domain is in fact a valid one, so it proves little. Use inputs that are refused at the very end, and compare the time for one length with the time for twice that length | `Domain.ReDoS.test.ts` | A slow pattern, put in by hand, turns the test red |
| ☐ | S20 | **Log forging:** a line break in a sent value starts a new line in the dev log. Show control characters as text and keep the value (user, 2026-12-29) | `node-service/src/main/Logger.ts` | A domain with a line break gives one log line that still shows the whole value |

Already there, nothing to do: the rules list shows a value that looks like HTML as text (`rules.test.tsx`).

S8 changes an existing test, so its replacement has to be listed in `ralph/PROMPT.md`.

**Decided by the user (2026-12-29, Q28 b):** the errors for a wrong IP, domain or port also repeat the value. They keep it, in the answer and in the log: they tell the caller which of
many values is wrong, they are sent as JSON, and the website shows its own texts.

---

## Stage 15 — login

| Done | # | Change | Severity | Task | Done when |
|---|---|---|---|---|---|
| ☐ | S9 | The user's ID comes from a verified token, not from `X-User-Id`. The kernel agent gets its own read-only token | **High** | T14 | No token answers 401; the header alone changes nothing; the agent still syncs |
| ☐ | S10 | Rate limiters run **before** `express.json()`. Today a request with broken JSON fails first and is never counted | Medium | T36 | With the write limit used up by broken bodies, the next request answers 429 |
| ☐ | S11 | Login gets its own, stricter limit, against guessing passwords | High with login | T36 | Repeated wrong passwords answer 429, and other users can still log in |
| ☐ | S12 | A user ID is a whole number from 1 to 2147483647. Today `-5` is accepted, and `1.5` answers 500 on reads | Medium | T17 | Every other value is refused before anything is published |
| ☐ | S13 | Salted password hashes; no plain password in `seed.ts`; no endpoint returns a hash | High with login | T15, R77 | Two users with the same password have different hashes |
| ☐ | S14 | The dev API and Postgres no longer listen on the whole network | Medium | T16 | Another computer cannot connect; the VM agent still can |
| ☐ | S15 | Helmet for the security headers (with `X-Content-Type-Options: nosniff`), no `X-Powered-By`, TLS in production | High with login | T18 | The headers are tested; production answers over HTTPS |
| ☐ | S16 | A Content-Security-Policy with `script-src` for the website. Next.js uses inline scripts, so read its guide first | Medium | – | An injected script does not run in a browser, and every page still works |
| ☐ | S17 | Tests that passwords and tokens never reach a log or an error answer | Medium | – | A forced failure with an invented password leaves no trace of it in the output |
| ☐ | S18 | `SECURITY_AUDIT.md` no longer says "ready for public production deployment" | Low | T27 | The text matches the state after stage 15 |

For S10, decide in the spec what else should count: requests refused by CORS are not counted today either.

The notes under "Stage 15" in `ralph/fix_plan.md` belong to this work too: passwords in the `next dev` log, redirects that carry the
token along, and one read limit shared by the agent and all clients of the host.

---

## Close-out

| Done | # | Change | Done when |
|---|---|---|---|
| ☐ | S19 | Fuzzing for the agent's JSON parser (`fw_parse_rules`): random input, with the memory checks on | A run of 10 minutes ends without a crash; every crash found before that has a unit test |
