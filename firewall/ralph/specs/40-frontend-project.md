# Spec 40 — Front-end project: settings, logger, start-up

**Completion promise:** `<promise>FRONTEND-PROJECT-COMPLETE</promise>` · **Max iterations:** 20

**Depends on:** spec 39 Reviewed. **Plan rulings:** 4–10, 15, 16. **Closes:** R59, R60, R65.

## Why

The brief, stage 13, tasks 3, 4 and 6:

- `env.ts` validates all environment variables with zod and exports a config object and constants. If a variable is wrong,
  "the server should error and halt". Variables: `ENV` (dev | production), `PORT` (valid range), `SERVER_URL`.
- `Logger.ts` uses that config and winston, always writes to the console, prints from info level in production and everything in
  dev, is started through `instrumentation.ts`, and takes over `console.log()`.
- The files `.env.dev`, `.env.prod` and `.env.example`.

## What to do

### A. Create the project

From `firewall/`:

```bash
npx --yes create-next-app@16.5.3 frontend --ts --eslint --tailwind --app --src-dir --import-alias "@/*" --use-npm --disable-git --yes
```

Delete the demo page content, demo images and the generated README (the project's README covers it). Keep `AGENTS.md`. The
generated `.gitignore` ignores every `.env*`: allow `.env.example`. Add the ruling 16 packages. Use the Prettier settings of
`node-service/.prettierrc.json`. Keep the generated `cacheComponents` and `partialPrefetching` settings and read their docs.

`package.json` scripts: `dev`, `build`, `start`, `lint`, `typecheck` (`tsc --noEmit`), `test`, `test:coverage`, `format`,
`format:check`. Set `engines.node` to `>=22`.

### B. Settings — `src/server/env.ts`

| Variable | Rule |
|---|---|
| `ENV` | `dev` or `production` |
| `PORT` | integer, 1–65535 |
| `SERVER_URL` | `http://` or `https://`, no user name or password, no path, query or fragment; a trailing `/` is removed |
| `FIREWALL_USER_ID` | integer, 1–2147483647; the acting user until stage 15 |

- `parseEnv(raw)` is a pure function. It reports **all** wrong variables at once, by name and rule, never by value.
- `getConfig()` parses `process.env` once and returns a frozen object, including derived values such as `IS_DEVELOPMENT`.
- Server constants (API paths, time limits) are exported from here. Texts and tab names used in the browser go to
  `src/config/ui.ts`, because the browser must not load `env.ts`.

### C. Logger — `src/server/Logger.ts`

- One instance per process, also when Next.js loads the module twice (keep it on `globalThis` under a `Symbol`).
- Dev: readable text from `debug`. Production: one JSON object per line from `info`.
- `console.log`, `info`, `warn`, `error` and `debug` go through it. Errors keep their stack. An object that cannot be turned
  into JSON does not throw. A log call must never call itself in a loop.
- Follow `node-service/src/main/Logger.ts` for names and formats.

### D. Start-up — `src/instrumentation.ts`

- `register()` does its work only when `NEXT_RUNTIME === 'nodejs'`: loads the settings, starts the logger, logs one line with
  `ENV` and `PORT`. The Node-only part is in `src/instrumentation-node.ts`, imported dynamically.
- A wrong setting: write the names and rules to standard error and `process.exit(1)`. The logger may not exist yet.
- `onRequestError` logs the message, digest, method and path without its query string. **Never the headers:** they will hold
  the login cookie.

### E. Env files and the dev launcher

- `.env.example` (committed, every variable explained), `.env.dev` and `.env.prod` (created on this machine, ignored by git).
  Values: `PORT=3001`, `SERVER_URL=http://localhost:3000`, `FIREWALL_USER_ID=1`.
- Next.js does not load a file named `.env.dev`, and `node --env-file` breaks `next dev`. So `npm run dev` runs
  `scripts/dev.mjs`: it calls `process.loadEnvFile('.env.dev')`, starts `next dev` on `127.0.0.1` as a child process, passes on
  Ctrl+C and returns the child's exit code. A missing file gives a clear message that names `.env.example`.

### F. Repo integration

- A placeholder home page with the product name, until spec 42.
- `scripts/test-all.sh` and `.ps1` also run the front end's type check and tests. `AGENT.md` gets a front-end section and a
  layout row. `scripts/audit-g6.sh` picks up `frontend/`.

## Acceptance criteria

1. ☐ `npm run typecheck`, `lint`, `format:check` and `build` pass, **the build with none of the four variables set**.
2. ☐ `npm run test:coverage` → `All files | 100 |` statements, threshold set in the Jest config; the config excludes only `*.d.ts`.
3. ☐ Tests for each variable: valid, missing, wrong type, both sides of each limit. For `SERVER_URL` also `ftp://x`, `http://u:p@x`,
   `http://x/api`, and the trailing slash.
4. ☐ With two wrong variables the message names both and contains neither value.
5. ☐ `PORT=70000` with `npm run dev`, and again with the production start: exit code 1 each time, and `curl` to the port gets no
   answer. Output pasted.
6. ☐ With good settings, `npm run dev` answers 200 on `http://127.0.0.1:3001/`, and the start line appears in the log.
7. ☐ `console.log('x')` in server code appears once, in the logger's format, in dev and in production. A `debug` line appears in dev
   and not in production.
8. ☐ Test: an error thrown in a server component reaches the log through `onRequestError`, and a `Cookie` header sent with that
   request does not appear in it.
9. ☐ Mutations: drop the exit call; drop the `globalThis` guard; make production log at `debug`. Each turns a test red.
10. ☐ `git ls-files frontend | grep -c "\.env"` → 1, and it is `.env.example`.
11. ☐ `npm audit --omit=dev` in `frontend/` → 0. The full audit's findings listed; anything outside dev tools is a Question.
12. ☐ `grep -rn "process.env" frontend/src frontend/next.config.ts` matches only the files the PROMPT table allows.
13. ☐ `./scripts/test-all.sh` runs all three projects and exits 0. A failing front-end test makes it exit 1.
14. ☐ The Next.js docs pages used are named in the log. R59, R60 and R65 updated in the review file. G1–G10.

**Commits:** `feat(frontend): create the Next.js project`, `feat(frontend): validate settings and halt on bad ones`,
`feat(frontend): add the logger and start-up hook`

## Out of scope

Docker (41); any layout (42); any API call (43).

## If blocked

The generator installs versions other than 16.5.3, or a package outside ruling 16 is needed → Question.
