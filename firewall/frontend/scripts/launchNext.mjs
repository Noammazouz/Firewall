import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { constants } from 'node:os';

/**
 * Runs `next <command>` as a child process on 127.0.0.1, passes on Ctrl+C and ends with the child's exit code.
 *
 * PORT is checked first, by checkPort.mjs. It is imported here and not at the top, because dev.mjs loads .env.dev
 * before it calls this function.
 *
 * @param {'dev' | 'start'} command
 */
export async function launchNext(command) {
  await import('../src/config/checkPort.mjs');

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
