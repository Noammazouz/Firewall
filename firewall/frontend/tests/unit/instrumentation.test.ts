import fs from 'node:fs';
import type { Instrumentation } from 'next';
import { onRequestError, register } from '@/instrumentation';
import type { Logger } from '@/server/Logger';

const VALID = {
  NEXT_RUNTIME: 'nodejs',
  ENV: 'production',
  PORT: '3001',
  SERVER_URL: 'http://localhost:3000',
  FIREWALL_USER_ID: '1',
};
const CONTEXT: Parameters<Instrumentation.onRequestError>[2] = {
  routerKind: 'App Router',
  routePath: '/',
  routeType: 'render',
  renderSource: 'react-server-components',
  revalidateReason: undefined,
};

/** Where the logger keeps its one instance. */
const store = globalThis as { [key: symbol]: Logger | undefined };
const LOGGER_KEY = Symbol.for('firewall.frontend.logger');

const consoleOutput = (console as unknown as { _stdout: NodeJS.WritableStream })._stdout;

describe('instrumentation', () => {
  const originalEnv = process.env;
  let output = '';
  let standardError = '';
  let exit: jest.SpyInstance;

  beforeEach(() => {
    output = '';
    standardError = '';
    process.env = { ...originalEnv, ...VALID };
    jest.spyOn(consoleOutput, 'write').mockImplementation(chunk => {
      output += String(chunk);
      return true;
    });
    jest.spyOn(fs, 'writeSync').mockImplementation((_fd, text) => {
      standardError += String(text);
      return 0;
    });
    exit = jest.spyOn(process, 'exit').mockImplementation(() => undefined as never);
  });

  afterEach(() => {
    store[LOGGER_KEY]?.restoreConsole();
    process.env = originalEnv;
    jest.restoreAllMocks();
    jest.resetModules();
  });

  /** A fresh copy, so that the settings are read again. */
  async function registerFresh(): Promise<void> {
    jest.resetModules();
    const fresh = await import('@/instrumentation');
    await fresh.register();
  }

  it('logs one line with ENV and PORT, and does not exit', async () => {
    await registerFresh();

    expect(output.trimEnd().split('\n')).toHaveLength(1);
    expect(JSON.parse(output)).toEqual({
      level: 'info',
      message: 'Front end starting',
      ENV: 'production',
      PORT: 3001,
      timestamp: expect.any(String),
    });
    expect(exit).not.toHaveBeenCalled();
  });

  it('writes the names and rules to standard error and exits with 1 on wrong settings', async () => {
    process.env = { ...process.env, PORT: '70000', FIREWALL_USER_ID: 'hunter2' };
    await registerFresh();

    expect(exit).toHaveBeenCalledWith(1);
    expect(standardError).toContain('PORT must be a whole number from 1 to 65535');
    expect(standardError).toContain('FIREWALL_USER_ID must be');
    expect(standardError).not.toContain('70000');
    expect(standardError).not.toContain('hunter2');
    expect(output).toBe('');
  });

  it('does nothing outside the Node.js runtime', async () => {
    process.env = { ...process.env, NEXT_RUNTIME: 'edge', PORT: '70000' };
    await register();
    await onRequestError(new Error('boom'), { path: '/', method: 'GET', headers: {} }, CONTEXT);

    expect(exit).not.toHaveBeenCalled();
    expect(output).toBe('');
  });

  it('logs message, digest, method and path of a failed request, never headers or query', async () => {
    async function BrokenServerComponent(): Promise<never> {
      throw Object.assign(new Error('boom'), { digest: '42' });
    }
    const error: unknown = await BrokenServerComponent().catch((reason: unknown) => reason);
    const headers = { cookie: 'session=secret-cookie', authorization: 'Bearer secret-token' };
    await onRequestError(
      error,
      { path: '/rules?name=secret-query', method: 'GET', headers },
      CONTEXT
    );

    expect(JSON.parse(output)).toEqual({
      level: 'error',
      message: 'Request failed',
      error: 'boom',
      digest: '42',
      method: 'GET',
      path: '/rules',
      timestamp: expect.any(String),
    });
    expect(output).not.toMatch(/secret|cookie|authorization/i);
  });

  it.each([
    ['just text', 'just text'],
    [null, 'null'],
    [{ digest: 7 }, '[object Object]'],
  ])('logs a thrown value that is not an Error: %j', async (thrown, expected) => {
    await onRequestError(thrown, { path: '/', method: 'POST', headers: {} }, CONTEXT);
    expect(JSON.parse(output)).toMatchObject({ error: expected, method: 'POST', path: '/' });
  });
});
