// Importing this file checks PORT and ends the process if it is wrong. It has to run before Next.js: depending on the
// value and the command, Next.js 16.5.3 hangs, ends with exit code 0, or silently takes port 3000, all before our
// start-up code (src/server/env.ts) sees the value.
//
// The production image loads it with `node --import` (Dockerfile), the launcher in scripts/ with `await import`.
import { isWholeNumberUpTo, MAX_PORT, wholeNumberRule } from './wholeNumber.mjs';

if (!isWholeNumberUpTo(process.env.PORT, MAX_PORT)) {
  console.error(`Invalid front-end settings:\n  - PORT ${wholeNumberRule(MAX_PORT)}`);
  process.exit(1);
}
