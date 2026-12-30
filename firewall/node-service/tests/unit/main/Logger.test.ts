import { VALID_DB_ENV, VALID_BROKER_ENV } from '../../fixtures/env';

/**
 * The Logger singleton: the console takeover, its message formatting, and the two
 * transports (dev: readable, prod: JSON).
 *
 * Constructing a Logger replaces `console.log/info/warn/error/debug` for the whole process,
 * so every case loads its own copy of the module (jest.isolateModules, as env.test.ts does
 * for env.ts) and puts the console back in afterEach - a leaked override would swallow
 * the output of every later test in this file.
 */

type LoggerModule = typeof import('../../../src/main/Logger');

/** The parts of the private winston logger these tests look at or replace. */
interface WinstonInternals {
  logger: {
    level: string;
    silent: boolean;
    transports: { format: { transform(info: object): Record<symbol, unknown> } }[];
    info: jest.Mock;
    warn: jest.Mock;
    error: jest.Mock;
    debug: jest.Mock;
  };
}

const PRODUCTION_ENV: Record<string, string> = {
  ENV: 'production',
  ...VALID_DB_ENV,
  ...VALID_BROKER_ENV,
  RABBITMQ_QUEUE: 'test.queue.prod',
  RABBITMQ_ROUTING_PREFIX: 'test-prod',
};

/**
 * A fresh Logger module under exactly the given environment (NODE_ENV stays "test"). The
 * environment stays replaced until this returns, because the Logger reads LOG_IN_TESTS
 * when it is constructed, not when it is imported - so the instance is built in here.
 */
function loadLogger(vars: Record<string, string>): LoggerModule {
  const originalEnv = process.env;
  process.env = { NODE_ENV: 'test', ...vars } as NodeJS.ProcessEnv;
  let loaded: LoggerModule | undefined;
  try {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      loaded = require('../../../src/main/Logger') as LoggerModule;
      loaded.Logger.getInstance();
      // winston registers its level colours when a logger is first used for output; the
      // colour table is what the dev format's colorize step looks the level up in.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('winston').addColors({ info: 'green' });
    });
  } finally {
    process.env = originalEnv;
  }
  return loaded as LoggerModule;
}

function internalsOf(instance: object): WinstonInternals {
  return instance as unknown as WinstonInternals;
}

/** Replaces the winston logger with recording fakes, so a call's level and text can be asserted. */
function fakeWinston(instance: object): WinstonInternals['logger'] {
  const fake = {
    ...internalsOf(instance).logger,
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  };
  internalsOf(instance).logger = fake;
  return fake;
}

describe('Logger', () => {
  const originalConsole = {
    log: console.log,
    info: console.info,
    warn: console.warn,
    error: console.error,
    debug: console.debug,
  };

  afterEach(() => {
    Object.assign(console, originalConsole);
  });

  describe('singleton', () => {
    it('returns the same instance on every call', () => {
      const { Logger } = loadLogger({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });

      expect(Logger.getInstance()).toBe(Logger.getInstance());
    });
  });

  describe('environment', () => {
    it('logs at debug level in dev', () => {
      const { Logger } = loadLogger({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });

      expect(internalsOf(Logger.getInstance()).logger.level).toBe('debug');
    });

    it('logs at info level in production, so query text (debug) never reaches the output', () => {
      const { Logger } = loadLogger(PRODUCTION_ENV);

      expect(internalsOf(Logger.getInstance()).logger.level).toBe('info');
    });

    it('writes JSON in production: one parsable object carrying level, message and timestamp', () => {
      const { Logger } = loadLogger(PRODUCTION_ENV);
      const [transport] = internalsOf(Logger.getInstance()).logger.transports;

      const out = transport.format.transform({
        level: 'info',
        message: 'service.ready',
        [Symbol.for('level')]: 'info',
      });

      const parsed = JSON.parse(out[Symbol.for('message')] as string);
      expect(parsed).toMatchObject({ level: 'info', message: 'service.ready' });
      expect(typeof parsed.timestamp).toBe('string');
    });

    it('is silent under test, and speaks when LOG_IN_TESTS=1', () => {
      const quiet = loadLogger({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });
      expect(internalsOf(quiet.Logger.getInstance()).logger.silent).toBe(true);

      const loud = loadLogger({
        ENV: 'dev',
        ...VALID_DB_ENV,
        ...VALID_BROKER_ENV,
        LOG_IN_TESTS: '1',
      });
      expect(internalsOf(loud.Logger.getInstance()).logger.silent).toBe(false);
    });
  });

  describe('dev console format', () => {
    function devFormat(info: object): string {
      const { Logger } = loadLogger({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });
      const [transport] = internalsOf(Logger.getInstance()).logger.transports;
      return transport.format.transform({ ...info, [Symbol.for('level')]: 'info' })[
        Symbol.for('message')
      ] as string;
    }

    it('prints "<timestamp> [level] : message" and nothing more when there is no metadata', () => {
      const line = devFormat({ level: 'info', message: 'hello' });

      expect(line).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} \[.*info.*\] : hello$/);
    });

    it('appends the metadata as JSON when there is some', () => {
      const line = devFormat({ level: 'info', message: 'hello', paramCount: 2 });

      expect(line).toMatch(/ : hello \{"paramCount":2\}$/);
    });

    // Spec 47 E (row S20): a sent value must not be able to look like a log line of its own.
    describe('control characters', () => {
      /** Everything after the prefix: the prefix holds winston's colour codes for the level. */
      const textOf = (line: string): string => line.slice(line.indexOf(' : ') + 3);

      it.each([
        [
          'a line break and an invented log line',
          'x\n2026-01-01 00:00:00 [info] : forged',
          'x\\n2026-01-01 00:00:00 [info] : forged',
        ],
        ['a carriage return and a tab', 'a\r\tb', 'a\\r\\tb'],
        ['a colour code', '\u001b[31mred', '\\u001b[31mred'],
        ['the Unicode line separators', 'a\u2028b\u2029c', 'a\\u2028b\\u2029c'],
        ['DEL and a C1 control', 'a\u007fb\u0085c', 'a\\u007fb\\u0085c'],
      ])('shows %s as text, on one line', (_name, message, expected) => {
        const line = devFormat({ level: 'info', message });

        expect(textOf(line)).toBe(expected);
        expect(line.split(/[\n\r\u2028\u2029]/)).toHaveLength(1);
      });

      it('does the same for a value in the metadata', () => {
        const line = devFormat({ level: 'info', message: 'm', value: 'a\nb\u2028c\u0085d' });

        expect(textOf(line)).toBe('m {"value":"a\\nb\\u2028c\\u0085d"}');
      });

      it('leaves ordinary text as it is, and the colour of the level', () => {
        const line = devFormat({ level: 'info', message: 'Müller <b> "x" \\ y' });

        expect(textOf(line)).toBe('Müller <b> "x" \\ y');
        expect(line).toContain('[\u001b[32minfo\u001b[39m]');
      });
    });
  });

  describe('console takeover', () => {
    it.each([
      ['log', 'info'],
      ['info', 'info'],
      ['warn', 'warn'],
      ['error', 'error'],
      ['debug', 'debug'],
    ] as const)('console.%s is routed to the winston %s level', (method, level) => {
      const { Logger } = loadLogger({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });
      const fake = fakeWinston(Logger.getInstance());

      console[method]('a message');

      expect(fake[level]).toHaveBeenCalledTimes(1);
      expect(fake[level]).toHaveBeenCalledWith('a message');
    });

    it('joins several arguments with a space and serialises objects as JSON', () => {
      const { Logger } = loadLogger({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });
      const fake = fakeWinston(Logger.getInstance());

      console.log('user', { id: 1 }, 42);

      expect(fake.info).toHaveBeenCalledWith('user {"id":1} 42');
    });

    it('falls back to String() for an object JSON.stringify cannot serialise (circular)', () => {
      const { Logger } = loadLogger({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });
      const fake = fakeWinston(Logger.getInstance());
      const circular: Record<string, unknown> = {};
      circular.self = circular;

      expect(() => console.log('cycle:', circular)).not.toThrow();

      expect(fake.info).toHaveBeenCalledWith('cycle: [object Object]');
    });

    it('restoreConsole() puts back the console methods that were there before', () => {
      // Sentinels installed BEFORE the Logger exists: it saves bound copies of whatever is
      // there, so after restoreConsole() a console call must reach the sentinel again.
      const sentinels = {
        log: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        debug: jest.fn(),
      };
      Object.assign(console, sentinels);
      const { Logger } = loadLogger({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });
      const fake = fakeWinston(Logger.getInstance());

      Logger.getInstance().restoreConsole();
      for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
        console[method]('after restore');
        expect(sentinels[method]).toHaveBeenCalledWith('after restore');
      }

      expect(fake.info).not.toHaveBeenCalled();
      expect(fake.warn).not.toHaveBeenCalled();
      expect(fake.error).not.toHaveBeenCalled();
      expect(fake.debug).not.toHaveBeenCalled();
    });
  });

  describe('direct methods', () => {
    it.each(['info', 'warn', 'error', 'debug'] as const)(
      '%s() forwards the message and metadata to winston unchanged',
      level => {
        const { Logger } = loadLogger({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });
        const instance = Logger.getInstance();
        const fake = fakeWinston(instance);

        instance[level]('something happened', { code: 'X' });

        expect(fake[level]).toHaveBeenCalledWith('something happened', { code: 'X' });
      }
    );
  });
});
