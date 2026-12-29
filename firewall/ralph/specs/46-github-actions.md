# Spec 46 — GitHub Actions and Dependabot

**Completion promise:** `<promise>GITHUB-ACTIONS-COMPLETE</promise>` · **Max iterations:** 10

**Depends on:** stage 13 merged into `main` (done, 2026-12-29). **Plan rulings:** 22, 26. **Closes:** T23; rows S1, S3 and S4 of
`docs/plans/security-improvements.md` (S2 is done). **Manual check:** M12.

## Why

Today the tests run only when somebody starts them by hand. From stage 15 on there is login code; it must be checked automatically from its first
commit. The jobs were chosen by the user on 2026-12-29: 1 to 6 of the table in `security-improvements.md`, and job 4 also once a week.

## Measured before writing (2026-12-29, commit `815af47`, clean checkout in Linux containers, invented settings)

| Job | Result |
|---|---|
| `node-service` | Node 24.24: both `tsc` 0; lint 0 errors, 10 known warnings; 633 tests, 100% statements, 165 s with 4 workers |
| `frontend` | all six commands 0; 497 tests, 100%. `typecheck` passes without a build before it |
| `python-rule-service` | Python 3.14, `postgres:18`: mypy clean, migrations run on an empty database. **Without user 1: 32 failed.** With user 1: 669 passed |
| `dependencies` | `npm audit --omit=dev` 0 and 0; `pip-audit` 2.10.1: none |
| `secrets` | `gitleaks` 8.30.1, 571 commits: **1 finding**, not a secret (part B) |
| `kernel-agent` | Ubuntu 24.04 with the packages of part A: 0 failures |

So no product code and no test has to change for Linux. When the containers ran at the same time, 22 tests failed on Jest's 5 s limit; alone they
all passed. Run them one after the other.

## What to do

### A. The workflow: `.github/workflows/checks.yml`

`.github/` goes in the root of the combined repo, beside `firewall/` and `kernel/`. GitHub looks nowhere else.

1. **Triggers:** `pull_request`; `push` to `main`; `schedule`, once a week, not on the full hour (GitHub is busy then). Never `pull_request_target`.
   No `paths` filter: a required check that never starts blocks the pull request for good.
2. **For the whole workflow:** `permissions: contents: read`. A new push to a pull request cancels its older run; runs on `main` are not cancelled.
3. **For every job:** `runs-on: ubuntu-24.04`, a `timeout-minutes`, `persist-credentials: false` at the checkout. The job's `name` is exactly the name
   in the table: the setting in M12 finds it by that name.
4. **Actions:** only these three, pinned to the full commit hash with the version in a comment. Check each hash yourself with
   `gh api repos/<action>/commits/<tag> -q .sha`.

   | Action | Version | Commit |
   |---|---|---|
   | `actions/checkout` | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
   | `actions/setup-node` | v7.2.0 | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` |
   | `actions/setup-python` | v7.1.0 | `6d4fd22b20465ccc0f7354476588e8df7c9ca0e0` |

5. **The jobs:**

   | Job | Steps |
   |---|---|
   | `node-service` | Node 24. `npm ci`, `npx tsc --noEmit`, `npx tsc -p tsconfig.scripts.json`, `npm run lint`, `npx jest --coverage` |
   | `frontend` | Node 24. `npm ci`, `typecheck`, `lint`, `format:check`, `test:coverage`, `build` |
   | `python-rule-service` | Python 3.14 and a `postgres:18` service with a health check. Install both requirement files, `python -m mypy src`, `python -m alembic upgrade head`, add user 1, `python -m pytest -q -rw` |
   | `dependencies` | `npm audit --omit=dev` in `node-service/` and in `frontend/`; `pip-audit==2.10.1` with `-r requirements.txt`. One audit that fails must not hide the others: all three run, and the job is red if one was |
   | `secrets` | Checkout with the whole history (`fetch-depth: 0`), then `gitleaks` 8.30.1 (part B) |
   | `kernel-agent` | `apt-get install` of `build-essential pkg-config libcurl4-openssl-dev libcjson-dev libnl-3-dev libnl-genl-3-dev`, then `make -C kernel/firewall-agent test` |

6. **The weekly run** starts `dependencies` only. The other five skip the `schedule` event.
7. **User 1:** one `INSERT` of id 1 into `users` (`name` and `password` are required; the password is an invented word, no login exists). Not the seed
   script: this job would need Node for it.
8. **Settings of the Python job:** the names in `.env.example` and `python-rule-service/.env.example`, with invented values. `CLOUDAMQP_URL` points at a dead
   address, as in `AGENT.md`: `amqps://nobody:placeholder@127.0.0.1:1/none`. Nothing comes from GitHub's secret store.

### B. `gitleaks`

1. Run the official image pinned by digest, not the GitHub action (which wants a token and more rights):
   `zricethezav/gitleaks@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f` (v8.30.1), command `git`, with `--redact`.
2. **No `-v` in the workflow.** It prints the author's e-mail address into a public log. Without it the job only says how many leaks it found.
   `AGENT.md` gets the command that shows them locally.
3. The one finding is a `Sec-WebSocket-Key` header in `docs/AI convestion.txt`: a random number for one connection, not a password. Allow exactly this one in
   `.gitleaksignore` in the root of the repo, with the reason in a comment (tested 2026-12-29: works, also with the space in the path):

   ```text
   06a147aeb913274d29ac60f407796f7fa5dea7d6:firewall/docs/AI convestion.txt:generic-api-key:32629
   ```

   Never allow a whole file, folder or rule. A new finding is looked at first. If it is real, stop: see "If blocked".

### C. Dependabot: `.github/dependabot.yml`

1. Four entries, weekly: npm in `/firewall/node-service`, npm in `/firewall/frontend`, pip in `/firewall/python-rule-service`, `github-actions` in `/`.
2. Small updates (minor and patch) of one entry come as **one** pull request. Major versions come one by one.
3. Dependabot only proposes. The user merges; nothing is merged automatically.

### D. Docs

1. `AGENT.md`, new section "GitHub Actions": the six jobs, how to run each one locally, `gitleaks` with `-v`, how to allow a false finding, and that GitHub switches a
   weekly run off after 60 days without activity in a public repo (it can be switched on again on the Actions page).
2. The root `README.md` and `docs/TESTING.md`: one short paragraph each, where the checks run.
3. T23 in the review file, and its summary table if a count changes. No CHANGELOG entry here: spec 47 writes it (ruling 24).
4. **Do not tick S1, S3 or S4.** Each needs GitHub. The reviewer ticks S1 and S4 after M12; S3 follows after the merge.

## Acceptance criteria

The loop never pushes, so it proves the workflow locally and M12 proves it on GitHub.

1. ☐ `actionlint` (image `rhysd/actionlint:1.7.12`) reports nothing. Control: an invented mistake in a copy is reported.
2. ☐ The commands of each job, run **one job after the other** in a clean clone in Linux containers (`node:24`, `python:3.14-slim`, `ubuntu:24.04`, `postgres:18`), end
   with 0. Counts equal the Baseline. Containers and network removed afterwards; the dev stack was not touched.
3. ☐ The Python job without the user step is red; with it, green.
4. ☐ One test broken in the clone makes the `node-service` commands end with a code other than 0. The same for `frontend`, `python-rule-service` and `kernel-agent`.
5. ☐ `dependencies`: with the first of the three audits forced to fail, the other two still run and the job's last code is not 0.
6. ☐ `gitleaks` with `.gitleaksignore`: 0 leaks, and the number of commits it scanned is the number in the clone. An invented key committed in the clone → red.
   Without `.gitleaksignore` → exactly 1. None of the outputs contains an e-mail address (`grep -c '@'` → 0).
7. ☐ Every `uses:` line has a 40-character hash that `gh api` confirms for its tag (output pasted). `grep -cE 'secrets\.|pull_request_target|write'` over the workflow → 0.
8. ☐ `dependabot.yml`: four entries, each folder exists and holds a manifest (`ls` pasted).
9. ☐ `git diff --stat <base>` shows no change under any `src/` or `tests/`.
10. ☐ G1–G10.

**Commits:** `ci: run the checks on every pull request`, `chore: let Dependabot propose updates`, `docs: describe the GitHub Actions checks`

## Out of scope

Building the images, system tests, the kernel module, `audit-g6.sh`, deploying (rows 7 to 11 of the table); a cache for the packages; Dependabot for Docker
images; updating any package; fixing the known findings in development tools; anything in GitHub's settings (the user does that in M12).

## If blocked

- `gitleaks` finds a real password → write the commit and the file under "Blocked", never the value, and stop. It has to be replaced at its source.
- `npm audit --omit=dev` or `pip-audit` is no longer clean on the day → a Question with the package's name. Do not update it and do not lower the check.
- A suite is red on Linux when run alone → find the cause. If the fix changes product code or a test → Question.
