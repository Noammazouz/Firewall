/**
 * Reusable environment fixtures for tests that need to load `src/main/env.ts`.
 *
 * `env.ts` validates and exits/throws at module scope, so a test cannot simply import
 * it and then change ENV - the parse has already happened. Tests that need a specific
 * environment must set `process.env` first and re-import the module in isolation; see
 * `withEnv` below, which packages that dance.
 */

/** A complete, valid set of database parts. Values are fake - nothing connects. */
export const VALID_DB_ENV: Readonly<Record<string, string>> = {
  POSTGRES_USER: 'test_user',
  POSTGRES_PASSWORD: 'test_password',
  POSTGRES_DB_DEV: 'firewall_dev',
  POSTGRES_DB_PROD: 'firewall_prod',
  DB_HOST: 'localhost',
  DB_PORT: '5433',
  DB_CONNECTION_INTERVAL: '1000',
  DB_MAX_RETRIES: '10',
};

/**
 * A password containing every character that would redraw a connection URI's component
 * boundaries if it were interpolated raw: "@" ends the userinfo section, ":" separates
 * user from password and host from port, "/" begins the path (the database name).
 */
export const HOSTILE_PASSWORD = 'p@ss:w/rd#1';

/** A complete, valid set of broker settings. Values are fake - nothing connects. */
export const VALID_BROKER_ENV: Readonly<Record<string, string>> = {
  CLOUDAMQP_URL: 'amqps://test_user:test_password@localhost/test_vhost',
  RABBITMQ_EXCHANGE: 'firewall.commands',
  RABBITMQ_QUEUE: 'test.queue',
  RABBITMQ_ROUTING_PREFIX: 'test',
};

/** The module shape `src/main/env.ts` exports, for the isolated re-imports below. */
export interface EnvModule {
  config: {
    ENV: 'dev' | 'production';
    DATABASE_URI: string;
    DATABASE_URI_REDACTED: string;
    RABBITMQ_EXCHANGE: string;
    RABBITMQ_QUEUE: string;
    RABBITMQ_ROUTING_PREFIX: string;
    routingKeyFor(commandType: 'create_rules' | 'delete_rules' | 'set_rule_status'): string;
    CLOUDAMQP_URL: string;
    CLOUDAMQP_URL_REDACTED: string;
  };
  selectDatabaseName: (env: 'dev' | 'production', devName: string, prodName: string) => string;
  ENV_WAS_DEFAULTED: boolean;
}

/**
 * Loads a fresh copy of `src/main/env.ts` under exactly the given environment.
 *
 * `env.ts` parses at import time and caches the result in a module-level `const`, so
 * every case needs its own module instance - hence `jest.isolateModules`. The previous
 * `process.env` is restored afterwards so suites cannot leak into one another.
 *
 * Only the keys passed in are present: the environment is replaced, not merged, so a
 * test asserting that a missing variable is reported cannot silently pass because the
 * developer's own shell happened to define it.
 *
 * NODE_ENV=test is the one key always added back. env.ts skips loading the .env files
 * when it sees it, and the replacement above would otherwise wipe the value Jest sets -
 * letting dotenv repopulate exactly the variables a test is withholding, so assertions
 * about missing configuration would pass while testing nothing.
 */
export function withEnv(vars: Record<string, string>): EnvModule {
  const originalEnv = process.env;
  process.env = { NODE_ENV: 'test', ...vars } as NodeJS.ProcessEnv;

  let loaded: EnvModule | undefined;
  try {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      loaded = require('../../src/main/env') as EnvModule;
    });
  } finally {
    process.env = originalEnv;
  }

  // isolateModules runs its callback synchronously, so this is always assigned.
  return loaded as EnvModule;
}
