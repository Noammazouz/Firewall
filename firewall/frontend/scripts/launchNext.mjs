import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { constants } from 'node:os';
import { isWholeNumberUpTo, MAX_PORT, wholeNumberRule } from '../src/config/wholeNumber.mjs';

/**
 * Runs `next <command>` as a child process on 127.0.0.1, passes on Ctrl+C and ends with the child's exit code.
 *
 * PORT is checked here as well as in src/server/env.ts. Next.js opens the port before it runs our start-up code, and
 * with a port that does not exist `next dev` hangs and `next start` ends with exit code 0 (seen with 16.5.3).
 *
 * @param {'dev' | 'start'} command
 */
export function launchNext(command) {
  if (!isWholeNumberUpTo(process.env.PORT, MAX_PORT)) {
    console.error(`Invalid front-end settings:\n  - PORT ${wholeNumberRule(MAX_PORT)}`);
    process.exit(1);
  }

  const nextBin = createRequire(import.meta.url).resolve('next/dist/bin/next');
  // Without -H Next.js listens on every network interface, and there is no login yet.
  const args = [nextBin, command, '-H', '127.0.0.1', ...process.argv.slice(2)];
  const child = spawn(process.execPath, args, { stdio: 'inherit' });

  for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM'])) {
    process.on(signal, () => {
      // On Windows the console already sent Ctrl+C to the child, and kill() would end it without a clean stop.
      if (process.platform !== 'win32') child.kill(signal);
    });
  }

  child.on('error', error => {
    console.error(`Could not start Next.js: ${error.message}`);
    process.exitCode = 1;
  });
  child.on('exit', (code, signal) => {
    // A child ended by a signal has no exit code of its own; 128 + the signal's number is what a shell reports.
    process.exitCode = signal === null ? (code ?? 1) : 128 + constants.signals[signal];
  });
}
