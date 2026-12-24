import fs from 'node:fs';
import type { Instrumentation } from 'next';
import { getConfig } from '@/server/env';
import { Logger } from '@/server/Logger';

const STANDARD_ERROR = 2;

type ErrorRequest = Parameters<Instrumentation.onRequestError>[1];

/** Loads the settings and starts the logger. A server that cannot do both must not answer requests. */
export function startServer(): void {
  try {
    const { ENV, PORT } = getConfig();
    Logger.getInstance().info('Front end starting', { ENV, PORT });
  } catch (error) {
    // Not the logger: it needs the settings that may be wrong. Synchronous, because the process ends on the next line.
    fs.writeSync(STANDARD_ERROR, `${String(error)}\n`);
    process.exit(1);
  }
}

/** Logs a failed request. Never the headers: they will hold the login cookie. */
export function logRequestError(
  error: unknown,
  request: Pick<ErrorRequest, 'method' | 'path'>
): void {
  const digest =
    typeof error === 'object' && error !== null && 'digest' in error
      ? String(error.digest)
      : undefined;
  Logger.getInstance().error('Request failed', {
    error: error instanceof Error ? error.message : String(error),
    digest,
    method: request.method,
    // The query string can hold what a user typed.
    path: request.path.split('?', 1)[0],
  });
}
