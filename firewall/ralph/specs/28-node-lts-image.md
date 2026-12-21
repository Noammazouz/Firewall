# Spec 28 — Item 3: move the Node image to a current LTS

**Completion promise:** emit literally `<promise>NODE-LTS-COMPLETE</promise>` — the tags are required.
· **Max iterations:** 10

**Depends on spec 27, Reviewed.** Needs Docker Desktop (H3).

## Why this exists

Plan of record, item 3: *"the course rule is "use LTS". Both stages of `node-service/Dockerfile` use
`node:20-alpine`, and Node 20 reached end of life in April 2026."* An EOL runtime gets no security fixes —
a Dependencies-row finding in every audit until it moves.

Plan rulings this spec executes: **14** (`node:24-alpine`; 22 only through a Question), 29.

## What to do

1. `node-service/Dockerfile`: both `FROM node:20-alpine` lines (`:2` builder, `:15` production) →
   `FROM node:24-alpine`. Nothing else in the Dockerfile changes.
2. `"engines"` in `node-service/package.json` is **optional**. If you add it, it must accept the host's
   `node --version` (paste it) so `npm` on the host does not warn — e.g. `">=22"`. Say which you chose
   and why.
3. Rebuild and re-run inside the new image. The `backend` service keeps an anonymous `/app/node_modules`
   volume; when you bring the dev stack up, use `--renew-anon-volumes` so it does not keep modules built
   by the old image.
4. If anything fails only on Node 24 (a native module, a changed default), **do not switch to 22
   silently** — write a Question with the exact error, and Blocked.
5. Docs: grep `node:20\|Node 20\|node 20\|v20` in README, `AGENT.md`, `docs/*.md` (not the dated AI log
   or CHANGELOG history) and update what is current-tense. Paste before/after counts.

## Acceptance criteria (each needs pasted output in the log)

1. ☐ Spec 27 Reviewed (paste the line).
2. ☐ `grep -c "^FROM node:24-alpine" node-service/Dockerfile` → `2`; `grep -c "node:20" node-service/Dockerfile` → `0`.
3. ☐ `docker compose --env-file .env.dev -f docker-compose.dev.yml build backend` → exit 0 (paste the last
   lines and `echo $?`).
4. ☐ `docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm test node --version` →
   `v24.…`.
5. ☐ `docker compose --env-file .env.dev -f docker-compose.dev.yml run --rm test` → the jest summary,
   **every test passed**, same count as on the host (`npx jest` on the host, pasted beside it).
6. ☐ The production target builds: `docker compose --env-file .env.prod -f docker-compose.prod.yml build backend`
   → exit 0; `docker run --rm --entrypoint node <that image> --version` → `v24.…`. (Build only. Do not
   `up` the prod stack.)
7. ☐ The dev stack runs on it: `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build --renew-anon-volumes backend`
   then `curl -s http://localhost:3000/health` → `{"status":"ok"}` (paste).
8. ☐ Docs grep table before/after.
9. ☐ Full gates G3 on the host, audits vs the phase baseline (an EOL-runtime note in G6 Dependencies is
   now **closed** — say so with the grep from criterion 2); G1–G10.

## Out of scope

Python's base image (`python:3.14-slim`, current); image vulnerability scanning; the compose `migrate`
service (spec 29).

## If blocked

The image does not build or the suite fails only on Node 24 → Question + Blocked (ruling 14).
