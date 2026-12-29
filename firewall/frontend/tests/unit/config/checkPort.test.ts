import { spawnSync } from 'node:child_process';
import type { SpawnSyncReturns } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CHECK_PORT = path.resolve(__dirname, '../../../src/config/checkPort.mjs');
const MESSAGE = 'Invalid front-end settings:\n  - PORT must be a whole number from 1 to 65535\n';

describe('checkPort', () => {
  /** The production image's command, with a one-line program in place of Next.js's server.js. */
  function startServer(port: string | undefined): SpawnSyncReturns<string> {
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.PORT;
    if (port !== undefined) env.PORT = port;
    const args = ['--import', pathToFileURL(CHECK_PORT).href, '-e', 'console.log("started")'];
    return spawnSync(process.execPath, args, { env, encoding: 'utf8', timeout: 30_000 });
  }

  it.each([undefined, '', '0', 'abc', '70000'])(
    'stops with exit code 1 before the server starts when PORT is %j',
    port => {
      const result = startServer(port);
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toBe(MESSAGE);
    }
  );

  it('lets the server start with a valid PORT', () => {
    const result = startServer('3001');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('started\n');
    expect(result.stderr).toBe('');
  });

  // Coverage does not see a child process, so both branches also run in this one.
  it.each([
    ['3001', 0],
    ['0', 1],
  ])('with PORT=%s it calls exit(1) %i times', async (port, calls) => {
    const env = jest.replaceProperty(process, 'env', { ...process.env, PORT: port });
    const exit = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.resetModules();
    await import('@/config/checkPort.mjs');
    expect(exit.mock.calls).toEqual(Array.from({ length: calls }, () => [1]));
    expect(error).toHaveBeenCalledTimes(calls);
    env.restore();
    exit.mockRestore();
    error.mockRestore();
  });
});
