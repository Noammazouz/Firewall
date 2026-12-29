import type { Instrumentation } from 'next';

/**
 * Next.js calls this once when a server starts, before the first request, and never during a build.
 * The Node-only code is imported dynamically so that it stays out of any other runtime's bundle.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startServer } = await import('./instrumentation-node');
    startServer();
  }
}

export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request
): Promise<void> => {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { logRequestError } = await import('./instrumentation-node');
    logRequestError(error, request);
  }
};
