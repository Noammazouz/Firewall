import { VALID_DB_ENV, VALID_BROKER_ENV } from '../../fixtures/env';

/**
 * The two start-up paths of `src/main/env.ts` that `withEnv` (which pins NODE_ENV=test and
 * feeds valid values) cannot reach: loading the .env files outside test mode, and the
 * "validation failed, print every problem and exit(1)" path.
 *
 * `process.exit` is replaced by a function that throws, so the module stops where the real
 * process would have, and the test can see the exit code without the runner dying.
 */

class ExitCalled extends Error {
  constructor(public readonly exitCode: number | undefined) {
    super(`process.exit(${String(exitCode)})`);
  }
}

const BASE_ENV: Record<string, string> = { ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV };

/** Loads a fresh env.ts under exactly the given process.env; the real one is restored after. */
function loadEnvModule(vars: Record<string, string>, dotenvConfig?: jest.Mock): void {
  const originalEnv = process.env;
  process.env = vars as NodeJS.ProcessEnv;
  try {
    jest.isolateModules(() => {
      if (dotenvConfig) {
        jest.doMock('dotenv', () => ({ __esModule: true, default: { config: dotenvConfig } }));
      }
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('../../../src/main/env');
    });
  } finally {
    process.env = originalEnv;
  }
}

describe('env.ts start-up', () => {
  let exitSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    exitSpy = jest.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new ExitCalled(code);
    }) as never);
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    exitSpy.mockRestore();
    errorSpy.mockRestore();
    jest.dontMock('dotenv');
  });

  describe('validation failure', () => {
    it('exits with code 1 and names each invalid variable', () => {
      expect(() => loadEnvModule({ NODE_ENV: 'test', ...BASE_ENV, PORT: '70000' })).toThrow(
        ExitCalled
      );

      expect(exitSpy).toHaveBeenCalledWith(1);
      const printed = errorSpy.mock.calls.map(call => String(call[0])).join('\n');
      expect(printed).toContain('Environment variable validation failed');
      expect(printed).toContain('PORT: PORT must be between 1 and 65535');
    });

    it('does not echo the rejected value or any password into the output', () => {
      expect(() =>
        loadEnvModule({ NODE_ENV: 'test', ...BASE_ENV, PORT: '70000-secret-marker' })
      ).toThrow(ExitCalled);

      const printed = errorSpy.mock.calls.map(call => String(call[0])).join('\n');
      expect(printed).not.toContain('70000-secret-marker');
      expect(printed).not.toContain(VALID_DB_ENV.POSTGRES_PASSWORD);
    });

    it('rethrows an error that is not a validation error, without calling process.exit', () => {
      // A getter that throws stands in for "reading the environment itself failed": the
      // failure is not the operator's mistake in a variable, so it must not be reported as one.
      const broken = { NODE_ENV: 'test', ...BASE_ENV };
      Object.defineProperty(broken, 'PORT', {
        enumerable: true,
        get(): string {
          throw new TypeError('environment unreadable');
        },
      });

      expect(() => loadEnvModule(broken)).toThrow(TypeError);

      expect(exitSpy).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('does not exit when everything is valid', () => {
      expect(() => loadEnvModule({ NODE_ENV: 'test', ...BASE_ENV })).not.toThrow();

      expect(exitSpy).not.toHaveBeenCalled();
    });
  });

  describe('.env files', () => {
    it('loads the root and the service .env.dev, quietly, when NODE_ENV is not "test"', () => {
      const dotenvConfig = jest.fn();

      loadEnvModule({ NODE_ENV: 'development', ...BASE_ENV }, dotenvConfig);

      expect(dotenvConfig).toHaveBeenCalledTimes(1);
      expect(dotenvConfig).toHaveBeenCalledWith({
        path: ['../.env.dev', '.env.dev'],
        quiet: true,
      });
    });

    it('does not touch the .env files under NODE_ENV=test', () => {
      const dotenvConfig = jest.fn();

      loadEnvModule({ NODE_ENV: 'test', ...BASE_ENV }, dotenvConfig);

      expect(dotenvConfig).not.toHaveBeenCalled();
    });
  });
});
