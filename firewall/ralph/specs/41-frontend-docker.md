# Spec 41 — Front-end image and compose services

**Completion promise:** `<promise>FRONTEND-DOCKER-COMPLETE</promise>` · **Max iterations:** 15

**Depends on:** spec 40 Reviewed; H3 (Docker running), H4 (queue checked). **Plan rulings:** 6, 11, 12. **Closes:** R21, R24, T28.

## Why

The brief, stage 13 task 7: both compose files contain front end, backend and database, with the right start order, env files,
ports and volumes. Stage 4 also asks for a front-end `Dockerfile` and `.dockerignore`.

## What to do

1. `frontend/Dockerfile`, all stages from `node:24-alpine`: `deps` (`npm ci`), `development`, `builder` (`next build`),
   `production`. The production stage contains only the standalone output, `public/` and `.next/static`, runs as a
   non-root user and starts `node server.js`. Set `output: 'standalone'`. Set `HOSTNAME=0.0.0.0`: Docker otherwise sets it to the
   container's ID and the server listens on the wrong address.
2. `frontend/.dockerignore`, like the one in `node-service/`: no `.env*` except the example, no `node_modules`, `.next`, tests
   or coverage.
3. `backend` in both compose files gets a health check on `GET /health`, every 10 seconds, with a tool the image already has.
4. `frontend` in both compose files:

| | dev | prod |
|---|---|---|
| Build target | `development` | `production` |
| `env_file` | `frontend/.env.dev` only | `frontend/.env.prod` only |
| `environment` | `SERVER_URL: http://backend:3000` | same |
| Ports | `127.0.0.1:3001:3001` | same |
| Starts after | `backend` healthy | same |
| Volumes | `./frontend:/app`, plus anonymous `/app/node_modules` and `/app/.next` | none |
| Other | `*default-logging` | `*default-logging`, `restart: unless-stopped`, CPU and memory limits like `backend` |

5. In the dev container the server must listen on all container addresses, unlike on the host. File changes made on Windows do not
   reach the container as events, so use the polling option from the Next.js docs, switched on **only** by the dev compose
   file.
6. README and `AGENT.md`: the new service, its port, the new env files, the start order.

## Acceptance criteria

1. ☐ Both images build with exit code 0: dev, and prod with `docker compose --env-file .env.prod -f docker-compose.prod.yml build frontend`.
2. ☐ The prod image runs as a non-root user and contains no `.env.dev`, `.env.prod`, `src/` or tests (names listed from inside a
   throwaway container). Its size is pasted.
3. ☐ The prod image on its own, with settings given by `docker run -e`, answers 200 on `/`. With `PORT=70000` it exits 1. The
   container is removed afterwards.
4. ☐ `up -d --build` starts the dev stack. `ps` shows `backend` healthy and `frontend` running. `curl` to
   `http://127.0.0.1:3001/` → 200.
5. ☐ Start order proven from `docker compose … config --format json` piped into a checker that prints only the `depends_on`
   conditions, for both files. The config itself is never printed.
6. ☐ The front-end container has no database or broker variable: `exec frontend sh -c 'env | grep -cE "POSTGRES|CLOUDAMQP|RABBITMQ"'` → 0.
7. ☐ From inside the front-end container, `http://backend:3000/health` answers `{"status":"ok"}`.
8. ☐ Port 3001 is bound to `127.0.0.1` only (`docker compose … port frontend 3001`). Port 3000 is unchanged.
9. ☐ Editing the home page text on the host changes the page in the container without a restart; seconds measured. Reverted.
10. ☐ The health check's requests do not use up another client's read limit: explain from the limiter's key, with the
    `RateLimit` headers of two host requests one minute apart.
11. ☐ `docker compose … stop frontend` finishes in under 5 seconds.
12. ☐ Doc greps for the service list and ports. R21, R24 and T28 updated. G1–G10.

**Commit:** `feat(docker): add the front end to the dev and prod stacks`

**Manual — not a loop criterion:** M8.

## Out of scope

Changing how port 3000 or 5433 is published (T16, stage 15: the VM agent needs 3000); TLS; starting the prod stack.

## If blocked

The broker is unreachable → `frontend` and `backend` still start; note it. Port 3001 is in use → name the process and Blocked.
