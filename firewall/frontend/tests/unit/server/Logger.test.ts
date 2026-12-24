import type { Environment } from '@/server/env';
import type { Logger as LoggerType } from '@/server/Logger';

const BASE = { PORT: '3001', SERVER_URL: 'http://localhost:3000', FIREWALL_USER_ID: '1' };
/** Colour codes of the dev format. */
const COLOURS = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
const TIME = String.raw`\d{4}-\d\d-\d\d \d\d:\d\d:\d\d`;

/** The stream that winston's console transport writes to. */
const consoleOutput = (console as unknown as { _stdout: NodeJS.WritableStream })._stdout;

describe('Logger', () => {
  const originalEnv = process.env;
  const originalLog = console.log;
  let written: string[] = [];
  let started: LoggerType | undefined;

  /** Loads a new copy of the module, as Next.js does when it bundles it twice. */
  function loadModule(): typeof import('@/server/Logger') {
    let loaded: typeof import('@/server/Logger') | undefined;
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      loaded = require('@/server/Logger') as typeof import('@/server/Logger');
    });
    if (loaded === undefined) throw new Error('the module did not load');
    return loaded;
  }

  function start(environment: `${Environment}`): LoggerType {
    process.env = { ...originalEnv, ...BASE, ENV: environment };
    started = loadModule().Logger.getInstance();
    return started;
  }

  const lines = (): string[] => written.map(line => line.replace(COLOURS, '').trimEnd());
  const records = (): Record<string, unknown>[] =>
    written.map(line => JSON.parse(line) as Record<string, unknown>);

  beforeEach(() => {
    written = [];
    jest.spyOn(consoleOutput, 'write').mockImplementation(chunk => {
      written.push(String(chunk));
      return true;
    });
  });

  afterEach(() => {
    started?.restoreConsole();
    started = undefined;
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it('writes readable text from debug in dev', () => {
    const logger = start('dev');
    logger.debug('one');
    logger.info('two', { port: 3001 });

    expect(lines()).toEqual([
      expect.stringMatching(new RegExp(`^${TIME} \\[debug\\] : one$`)),
      expect.stringMatching(new RegExp(`^${TIME} \\[info\\] : two \\{"port":3001\\}$`)),
    ]);
  });

  it('writes one JSON object per line from info in production', () => {
    const logger = start('production');
    logger.debug('hidden');
    logger.info('two\nlines', { port: 3001 });
    logger.warn('careful');
    logger.error('broken');

    expect(written.every(line => line.trimEnd().split('\n').length === 1)).toBe(true);
    expect(records()).toEqual([
      {
        level: 'info',
        message: 'two\nlines',
        port: 3001,
        timestamp: expect.stringMatching(new RegExp(`^${TIME}$`)),
      },
      { level: 'warn', message: 'careful', timestamp: expect.any(String) },
      { level: 'error', message: 'broken', timestamp: expect.any(String) },
    ]);
  });

  it('takes over every console method, once per call', () => {
    start('dev');
    console.log('a');
    console.info('b');
    console.warn('c');
    console.error('d');
    console.debug('e');

    expect(lines().map(line => line.replace(new RegExp(`^${TIME} `), ''))).toEqual([
      '[info] : a',
      '[info] : b',
      '[warn] : c',
      '[error] : d',
      '[debug] : e',
    ]);
  });

  it('hides console.debug in production', () => {
    start('production');
    console.debug('hidden');
    expect(written).toEqual([]);
  });

  it('is one instance, also when the module is loaded twice', () => {
    const first = start('dev');
    const second = loadModule().Logger.getInstance();
    console.log('x');

    expect(second).toBe(first);
    expect(written).toHaveLength(1);
  });

  it('keeps the stack of an error, alone, inside an object and in the metadata', () => {
    const logger = start('production');
    const error = new Error('boom');
    console.error('failed:', error);
    console.error({ error });
    logger.error('failed', { error });

    expect(records()[0]?.message).toBe(`failed: ${error.stack}`);
    expect(JSON.parse(String(records()[1]?.message))).toEqual({ error: error.stack });
    expect(records()[2]?.error).toBe(error.stack);
  });

  it('prints an error that has no stack', () => {
    start('production');
    const error = new Error('boom');
    delete error.stack;
    console.error(error);

    expect(records()[0]?.message).toBe('Error: boom');
  });

  it('formats like console.log, but only when the caller wrote the format string', () => {
    start('production');
    console.log('%s has %d rules', 'dev', 3, { a: 1 });
    console.log({ text: '%s' }, 'x', 1, null, undefined);
    console.log();

    expect(records().map(record => record.message)).toEqual([
      'dev has 3 rules {"a":1}',
      '{"text":"%s"} x 1 null undefined',
      '',
    ]);
  });

  it('prints what JSON cannot hold instead of throwing', () => {
    const logger = start('production');
    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    console.log(circular);
    console.log({ big: BigInt(5) });
    logger.info('meta', { circular, big: BigInt(5), missing: undefined });

    expect(records()[0]?.message).toContain('[Circular *1]');
    expect(records()[1]?.message).toContain('5n');
    expect(records()[2]).toMatchObject({
      circular: expect.stringContaining('[Circular'),
      big: '5',
    });
  });

  it('does not call itself when printing an object logs again', () => {
    const originalConsoleLog = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    start('production');
    const noisy = {
      toJSON(): string {
        console.log(noisy);
        return 'noisy';
      },
    };
    console.log(noisy);

    expect(records().map(record => record.message)).toEqual(['noisy']);
    expect(originalConsoleLog).toHaveBeenCalledTimes(1);
  });

  it('cannot be made to change the level or the message through metadata', () => {
    start('production').info('real', { level: 'error', message: 'fake' });
    expect(records()).toEqual([{ level: 'info', message: 'real', timestamp: expect.any(String) }]);
  });

  it('gives the console back', () => {
    const logger = start('dev');
    expect(console.log).not.toBe(originalLog);
    logger.restoreConsole();
    expect(console.log).toBe(originalLog);
  });
});
