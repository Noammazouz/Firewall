import dotenv from 'dotenv';
import { z } from 'zod';
import { CommandType } from '../domain/enums/CommandType';

/*
 * Loading the env files is done here, not at each entry point, because this module
 * parses and validates at import time: whoever imports `config` must already have a
 * populated process.env. Making that a property of this module beats making it a rule
 * three separate entry points have to remember (index.ts, seed.ts,
 * scripts/test-connection.ts).
 *
 * Two files, because the configuration is deliberately split: the repo-root .env.dev
 * holds the credentials shared with the `db` container, while node-service/.env.dev
 * holds this service's own location settings. Merging them would put the password in
 * two places, which is what the component-based config exists to avoid. Paths are
 * relative to cwd, which is this package directory in both places it runs - on the host
 * via npm scripts, and in the container where the bind mount makes /app this directory.
 *
 * This only matters outside Docker. In a container, Compose has already injected
 * everything from its own `env_file:` before Node starts, and dotenv NEVER overwrites a
 * variable that is already set. That non-override behaviour is load-bearing rather than
 * incidental: docker-compose.dev.yml bind-mounts ./node-service into the container, so
 * /app/.env.dev really does exist in there, carrying DB_HOST=localhost - which is wrong
 * inside the container, where Postgres is reachable as `db`. Compose sets DB_HOST=db
 * first and dotenv leaves it alone. Do not add `override: true`; it would silently point
 * the dev container at its own localhost.
 *
 * Skipped under test. tests/fixtures/env.ts replaces process.env wholesale to load this
 * module under a specific environment, and re-running dotenv there would repopulate the
 * very variables a test is deliberately withholding - quietly turning assertions about
 * missing configuration into assertions about nothing.
 */
if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: ['../.env.dev', '.env.dev'], quiet: true });
}

// The connection string is assembled here from individual parts rather than read as a
// single pre-joined DATABASE_URL, so the credentials live in exactly one place. The
// POSTGRES_* names are reused deliberately: the postgres image already requires them
// for the `db` container, and a second pre-joined copy of the same password under a
// different name would mean two values to rotate and two chances to miss one.
const DB_SCHEME = 'postgresql';

// The selected database name must carry this suffix when ENV=production and must not
// when ENV=dev. Kept byte-identical to _PROD_DATABASE_SUFFIX in
// python-rule-service/src/main/settings.py.
const PROD_DATABASE_SUFFIX = '_prod';

// Host is interpolated into the URL unescaped (percent-encoding a hostname would break
// it), so it is restricted to the characters a hostname or IPv4 literal can contain.
// A `/`, `@`, `:` or `?` slipping in here would redraw the URL's component boundaries.
// Single anchored character class with no nesting or alternation - linear time, so no
// catastrophic backtracking (ReDoS).
const SAFE_HOST_PATTERN = /^[A-Za-z0-9._-]+$/;

/**
 * Whether ENV was absent from the environment and fell back to the schema default.
 *
 * Captured before parsing, because once `.default('dev')` has run the parsed value is
 * indistinguishable from an explicitly-set `ENV=dev`. ENV selects which database this
 * process talks to (see selectDatabaseName), so a production deployment that forgets
 * to set it would otherwise boot as dev and write production traffic into the dev
 * database - silently, and looking perfectly healthy. The default stays for the
 * convenience of a bare `npm run dev`; main/index.ts warns when this flag is set so
 * that case is no longer silent.
 */
export const ENV_WAS_DEFAULTED = !process.env.ENV;

// Environment schema with Zod validation
const envSchema = z.object({
  ENV: z.enum(['dev', 'production']).default('dev'),
  PORT: z
    .string()
    .transform(val => parseInt(val, 10))
    .refine(val => val >= 1 && val <= 65535, {
      message: 'PORT must be between 1 and 65535',
    }),
  // The five database parts are optional at parse time and required only when a
  // connection string is actually requested (see requireDatabaseParts). Unit and
  // integration tests import this module transitively via server.ts but never touch
  // a real database, so making them mandatory here would fail `npm test` on a machine
  // that has no database credentials at all.
  POSTGRES_USER: z.string().min(1, 'POSTGRES_USER must not be empty').optional(),
  POSTGRES_PASSWORD: z.string().min(1, 'POSTGRES_PASSWORD must not be empty').optional(),
  // Two database names, one per environment, both declared together and selected by
  // ENV at connection time (see selectDatabaseName). Declaring both here rather than
  // supplying a single POSTGRES_DB per env file is what makes the choice a property of
  // the code - visible, and unit-testable without Docker or a second .env on disk.
  // Everything else about the connection (credentials, host, port) is shared: the two
  // databases live on the same server, so only the name differs.
  POSTGRES_DB_DEV: z.string().min(1, 'POSTGRES_DB_DEV must not be empty').optional(),
  POSTGRES_DB_PROD: z.string().min(1, 'POSTGRES_DB_PROD must not be empty').optional(),
  DB_HOST: z
    .string()
    .refine(val => SAFE_HOST_PATTERN.test(val), {
      message: 'DB_HOST must contain only letters, digits, dots, hyphens or underscores',
    })
    .optional(),
  DB_PORT: z
    .string()
    .transform(val => parseInt(val, 10))
    .refine(val => Number.isInteger(val) && val >= 1 && val <= 65535, {
      message: 'DB_PORT must be an integer between 1 and 65535',
    })
    .optional(),
  DB_CONNECTION_INTERVAL: z
    .string()
    .transform(val => parseInt(val, 10))
    .refine(val => val >= 1000 && val <= 10000, {
      message: 'DB_CONNECTION_INTERVAL must be between 1000 and 10000 milliseconds',
    }),
  DB_MAX_RETRIES: z
    .string()
    .transform(val => parseInt(val, 10))
    .refine(val => val >= 1 && val <= 20, {
      message: 'DB_MAX_RETRIES must be between 1 and 20',
    }),
  DB_USE_EXPONENTIAL_BACKOFF: z
    .enum(['true', 'false'])
    .default('false')
    .transform(val => val === 'true'),
  // Broker settings. Optional at parse time for the same reason as the database parts
  // above: every test imports this module transitively via server.ts, so making these
  // mandatory here would fail `npm test` on a machine with no broker configured at all.
  // Narrowed to required at use time by requireCloudAmqpUrl / requireBrokerSettings.
  //
  // Deliberately no `.default(...)` on any of the three below - unlike the database
  // parts, a default here is exactly the mechanism that would let a production process
  // with a missing RABBITMQ_QUEUE fall back to the dev queue silently. Missing
  // configuration must fail loudly instead.
  CLOUDAMQP_URL: z.string().min(1).optional(),
  RABBITMQ_EXCHANGE: z.string().min(1).optional(),
  RABBITMQ_QUEUE: z.string().min(1).optional(),
  RABBITMQ_ROUTING_PREFIX: z.string().min(1).optional(),
});

type ParsedEnv = z.infer<typeof envSchema>;

/** The five validated parts a Postgres connection string is built from. */
interface DatabaseParts {
  user: string;
  password: string;
  host: string;
  port: number;
  database: string;
}

/**
 * Picks the database for the running environment.
 *
 * This is the whole of the dev/production split: credentials, host and port are shared
 * because both databases live on the same server, so the environment decides exactly
 * one thing - which database name to connect to. Exported so a unit test can assert
 * that `production` and `dev` resolve to different databases without needing Docker or
 * a live server.
 */
export function selectDatabaseName(
  env: 'dev' | 'production',
  devName: string,
  prodName: string
): string {
  return env === 'production' ? prodName : devName;
}

/** Which env var supplies the database name for this environment, for error messages. */
function databaseNameVarFor(env: 'dev' | 'production'): 'POSTGRES_DB_DEV' | 'POSTGRES_DB_PROD' {
  return env === 'production' ? 'POSTGRES_DB_PROD' : 'POSTGRES_DB_DEV';
}

/**
 * Narrows the optional database parts to a complete set for the current ENV.
 *
 * Throws rather than calling process.exit: exiting from inside a property getter makes
 * reading a field able to terminate the process, and the diagnostic would be written
 * through the console methods Logger has already replaced with Winston - whose
 * transports may not have flushed by the time the process is gone. Throwing lets the
 * failure travel the normal error path, and makes this function unit-testable.
 *
 * Only the name for the *current* environment is required. Needing POSTGRES_DB_PROD
 * present in order to run in dev would defeat the point of splitting them.
 */
function requireDatabaseParts(parsed: ParsedEnv): DatabaseParts {
  const databaseNameVar = databaseNameVarFor(parsed.ENV);
  const databaseName = selectDatabaseName(
    parsed.ENV,
    parsed.POSTGRES_DB_DEV ?? '',
    parsed.POSTGRES_DB_PROD ?? ''
  );

  const missing = (
    [
      ['POSTGRES_USER', parsed.POSTGRES_USER],
      ['POSTGRES_PASSWORD', parsed.POSTGRES_PASSWORD],
      [databaseNameVar, databaseName || undefined],
      ['DB_HOST', parsed.DB_HOST],
      ['DB_PORT', parsed.DB_PORT],
    ] as const
  )
    .filter(([, value]) => value === undefined)
    .map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(
      `Cannot build a database connection string for ENV=${parsed.ENV} - missing: ` +
        `${missing.join(', ')}. Please set these environment variables and try again.`
    );
  }

  // Both databases share one server, user and password, so the name is the whole of the
  // split: equal names would put dev and production writes in the same database with
  // nothing else to object. Only comparable when both are set - see the note above on
  // why the other environment's name is not required.
  if (parsed.POSTGRES_DB_DEV && parsed.POSTGRES_DB_DEV === parsed.POSTGRES_DB_PROD) {
    throw new Error(
      'POSTGRES_DB_DEV and POSTGRES_DB_PROD name the same database - dev and production ' +
        'must use different databases. Please give each environment its own name.'
    );
  }

  // Covers what the comparison above cannot: the other environment's name is optional,
  // so a dev process with only POSTGRES_DB_DEV=firewall_prod has nothing to compare
  // against. Checking the selected name against ENV needs no other value - the same
  // shape as the broker rule in requireEnvironmentBrokerNames.
  const isProduction = parsed.ENV === 'production';
  if (databaseName.endsWith(PROD_DATABASE_SUFFIX) !== isProduction) {
    throw new Error(
      `${databaseNameVar} must ${isProduction ? '' : 'not '}end with "${PROD_DATABASE_SUFFIX}" ` +
        `when ENV=${parsed.ENV} - dev and production share one database server, so the ` +
        'name is what keeps them apart.'
    );
  }

  return {
    user: parsed.POSTGRES_USER!,
    password: parsed.POSTGRES_PASSWORD!,
    database: databaseName,
    host: parsed.DB_HOST!,
    port: parsed.DB_PORT!,
  };
}

/**
 * Builds `postgresql://<user>:<password>@<host>:<port>/<database>`.
 *
 * User, password and database name are percent-encoded rather than concatenated raw:
 * a password containing `@`, `:` or `/` would otherwise move the URL's boundaries and
 * silently point the client at a different host or database. encodeURIComponent is
 * used instead of a hand-written escape because it already covers every character
 * that is reserved in a URI, which a bespoke pattern tends to under-cover.
 */
function buildDatabaseUrl(parts: DatabaseParts): string {
  const user = encodeURIComponent(parts.user);
  const password = encodeURIComponent(parts.password);
  const database = encodeURIComponent(parts.database);
  return `${DB_SCHEME}://${user}:${password}@${parts.host}:${parts.port}/${database}`;
}

/**
 * The same string with the password replaced, for logging and diagnostics.
 *
 * Built from the parts rather than by running a regex over the finished URL: the
 * password is simply never placed into this string, so there is no pattern that can
 * fail to match it and leak the secret.
 */
function buildRedactedDatabaseUrl(parts: DatabaseParts): string {
  const user = encodeURIComponent(parts.user);
  const database = encodeURIComponent(parts.database);
  return `${DB_SCHEME}://${user}:****@${parts.host}:${parts.port}/${database}`;
}

/** The three non-secret broker settings, narrowed to required. */
interface BrokerSettings {
  exchange: string;
  queue: string;
  routingPrefix: string;
}

// The naming convention that keeps dev and production apart on the one shared vhost
// (plan ruling 13). Kept byte-identical to _PROD_QUEUE_SUFFIX / _PROD_ROUTING_PREFIX_SUFFIX
// in python-rule-service/src/main/settings.py - the two services must accept and
// reject exactly the same pairs.
const PROD_QUEUE_SUFFIX = '.prod';
const PROD_ROUTING_PREFIX_SUFFIX = '-prod';

/**
 * Throws unless the queue and routing prefix carry the naming of the running environment.
 *
 * Both environments publish to the same exchange on the same vhost, so the queue and
 * the routing prefix are the whole of the separation - and the prefix matters more than
 * the queue: with a direct exchange, two queues bound with the same key each get a copy
 * of every message. A test cannot see the gitignored .env.prod, so the only place to
 * catch a production process configured with dev values is here, at start-up, against
 * the values it actually loaded. Dev is held to the mirror rule so that a dev process
 * can never drain the production queue either.
 */
function requireEnvironmentBrokerNames(
  env: 'dev' | 'production',
  queue: string,
  routingPrefix: string
): void {
  const isProduction = env === 'production';
  const problems = (
    [
      ['RABBITMQ_QUEUE', queue, PROD_QUEUE_SUFFIX],
      ['RABBITMQ_ROUTING_PREFIX', routingPrefix, PROD_ROUTING_PREFIX_SUFFIX],
    ] as const
  )
    .filter(([, value, suffix]) => value.endsWith(suffix) !== isProduction)
    .map(([name, , suffix]) => `${name} must ${isProduction ? '' : 'not '}end with "${suffix}"`);

  if (problems.length > 0) {
    throw new Error(
      `Broker settings do not match ENV=${env} - ${problems.join('; ')}. Dev and ` +
        'production share one vhost, so the queue and routing prefix are what keep them apart.'
    );
  }
}

/**
 * Narrows the optional CLOUDAMQP_URL to a required string, or throws.
 *
 * Kept separate from requireBrokerSettings below: CLOUDAMQP_URL_REDACTED must be
 * readable with only the URL set, independent of whether RABBITMQ_EXCHANGE/QUEUE/
 * ROUTING_PREFIX are present, so it cannot share a single all-or-nothing narrowing
 * function with them.
 */
function requireCloudAmqpUrl(parsed: ParsedEnv): string {
  if (!parsed.CLOUDAMQP_URL) {
    throw new Error(
      'Cannot resolve CLOUDAMQP_URL - it is not set. Please set this environment variable and try again.'
    );
  }
  return parsed.CLOUDAMQP_URL;
}

/**
 * Narrows the three optional broker settings to a complete set, or throws - also when
 * the queue or prefix belongs to the other environment (requireEnvironmentBrokerNames).
 *
 * Throws rather than calling process.exit, for the same reason as requireDatabaseParts
 * above - exiting from inside a property getter would make reading a field able to
 * terminate the process.
 */
function requireBrokerSettings(parsed: ParsedEnv): BrokerSettings {
  const missing = (
    [
      ['RABBITMQ_EXCHANGE', parsed.RABBITMQ_EXCHANGE],
      ['RABBITMQ_QUEUE', parsed.RABBITMQ_QUEUE],
      ['RABBITMQ_ROUTING_PREFIX', parsed.RABBITMQ_ROUTING_PREFIX],
    ] as const
  )
    .filter(([, value]) => value === undefined)
    .map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(
      `Cannot resolve broker settings - missing: ${missing.join(', ')}. Please set these ` +
        'environment variables and try again.'
    );
  }

  requireEnvironmentBrokerNames(
    parsed.ENV,
    parsed.RABBITMQ_QUEUE!,
    parsed.RABBITMQ_ROUTING_PREFIX!
  );

  return {
    exchange: parsed.RABBITMQ_EXCHANGE!,
    queue: parsed.RABBITMQ_QUEUE!,
    routingPrefix: parsed.RABBITMQ_ROUTING_PREFIX!,
  };
}

/**
 * One routing-key suffix per command type (plan ruling 7) - the single table every key is
 * derived from. Byte-identical to ROUTING_SUFFIXES in python-rule-service/src/main/settings.py;
 * contracts/routing-keys.json holds the same mapping and a test in each service asserts its own
 * table equals the file, so the two cannot drift apart silently.
 *
 * A `Record` over `CommandType`, so a new command type without a suffix is a compile error.
 */
export const ROUTING_SUFFIXES: Readonly<Record<CommandType, string>> = {
  [CommandType.CREATE_RULES]: 'rule.create',
  [CommandType.DELETE_RULES]: 'rule.delete',
  [CommandType.SET_RULE_STATUS]: 'rule.status',
};

/** `<prefix>.<suffix>` for one command type. Built only from configuration and the type table. */
export function buildRoutingKey(routingPrefix: string, commandType: CommandType): string {
  return `${routingPrefix}.${ROUTING_SUFFIXES[commandType]}`;
}

/**
 * Stand-in for a CLOUDAMQP_URL that could not be parsed into a host.
 *
 * Deliberately carries nothing from the input. See buildRedactedAmqpUrl for why an
 * unparseable URL must never be echoed even partially.
 */
const UNPARSEABLE_AMQP_URL = '<unparseable CLOUDAMQP_URL>';

/**
 * The CloudAMQP URL with its password masked, for logging and diagnostics.
 *
 * Reassembled from the individually named components Node's URL class parsed, never by
 * mutating the parsed URL and calling toString(). That distinction is the whole
 * safeguard, and the earlier `parsed.password = '****'; return parsed.toString()` form
 * did not have it: WHATWG only recognises a userinfo section after a `//` authority, so
 * a single-character typo like `amqps:/user:pw@host/vhost` parses as an opaque path, no
 * password field is found to overwrite, and toString() hands back the credential intact
 * - from the one value in this module documented as safe to log.
 *
 * Hence the two rules here, matching buildRedactedDatabaseUrl above: only ever emit
 * components that were positively identified, and if the parse did not yield a host,
 * emit a fixed placeholder rather than any part of the input. A password can then only
 * appear in the output if URL identified it as the password - in which case it is
 * masked.
 *
 * The path is kept: it carries the vhost, which is the point of logging this at all.
 * Query and fragment are dropped - CloudAMQP puts connection options there, and none of
 * them are worth the risk of forwarding an unexamined component.
 */
function buildRedactedAmqpUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    // Thrown by the URL constructor on input it cannot parse at all. Swallowed
    // deliberately and narrowly: the caller wants a loggable string, and the failure is
    // already reported by whatever tries to connect with the real URL.
    return UNPARSEABLE_AMQP_URL;
  }

  if (!parsed.hostname) {
    return UNPARSEABLE_AMQP_URL;
  }

  const credentials = parsed.username ? `${parsed.username}${parsed.password ? ':****' : ''}@` : '';
  const port = parsed.port ? `:${parsed.port}` : '';

  return `${parsed.protocol}//${credentials}${parsed.hostname}${port}${parsed.pathname}`;
}

// Parse and validate environment variables
function loadEnv(): ParsedEnv {
  try {
    return envSchema.parse({
      ENV: process.env.ENV,
      PORT: process.env.PORT || '3000',
      POSTGRES_USER: process.env.POSTGRES_USER,
      POSTGRES_PASSWORD: process.env.POSTGRES_PASSWORD,
      POSTGRES_DB_DEV: process.env.POSTGRES_DB_DEV,
      POSTGRES_DB_PROD: process.env.POSTGRES_DB_PROD,
      DB_HOST: process.env.DB_HOST,
      DB_PORT: process.env.DB_PORT,
      DB_CONNECTION_INTERVAL: process.env.DB_CONNECTION_INTERVAL || '1000',
      DB_MAX_RETRIES: process.env.DB_MAX_RETRIES || '10',
      DB_USE_EXPONENTIAL_BACKOFF: process.env.DB_USE_EXPONENTIAL_BACKOFF,
      CLOUDAMQP_URL: process.env.CLOUDAMQP_URL,
      RABBITMQ_EXCHANGE: process.env.RABBITMQ_EXCHANGE,
      RABBITMQ_QUEUE: process.env.RABBITMQ_QUEUE,
      RABBITMQ_ROUTING_PREFIX: process.env.RABBITMQ_ROUTING_PREFIX,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error('❌ Environment variable validation failed:');
      error.issues.forEach((err: z.ZodIssue) => {
        console.error(`  - ${err.path.join('.')}: ${err.message}`);
      });
      console.error('\n💡 Please set the required environment variables and try again.');
      process.exit(1);
    }
    throw error;
  }
}

const parsedEnv = loadEnv();

export interface AppConfig {
  readonly ENV: 'dev' | 'production';
  readonly PORT: number;
  readonly IS_PRODUCTION: boolean;
  readonly IS_DEVELOPMENT: boolean;
  readonly DB_CONNECTION_INTERVAL: number;
  readonly DB_MAX_RETRIES: number;
  readonly DB_USE_EXPONENTIAL_BACKOFF: boolean;
  /**
   * Connection string for the database selected by ENV, password included.
   * Never log this - use DATABASE_URI_REDACTED.
   *
   * Named URI rather than URL to match the term both project briefs use. It is a
   * derived value, not an environment variable: the parts are the input, this is what
   * configuration exposes to the rest of the application.
   */
  readonly DATABASE_URI: string;
  /** Same string with the password masked. Safe to log. */
  readonly DATABASE_URI_REDACTED: string;
  /** The exchange the Node publisher publishes to and the Python consumer binds to. */
  readonly RABBITMQ_EXCHANGE: string;
  /** The queue the Python consumer reads from. */
  readonly RABBITMQ_QUEUE: string;
  /** The prefix every routing key is derived from (see routingKeyFor). */
  readonly RABBITMQ_ROUTING_PREFIX: string;
  /**
   * The routing key a command of this type is published under - derived, not an env var:
   * `<RABBITMQ_ROUTING_PREFIX>.<ROUTING_SUFFIXES[commandType]>` (plan ruling 7). Throws, like
   * the other broker getters, when the broker settings are missing or name the wrong ENV.
   */
  routingKeyFor(commandType: CommandType): string;
  /** The CloudAMQP connection string, credentials included. Never log this. */
  readonly CLOUDAMQP_URL: string;
  /** Same string with the password masked. Safe to log. */
  readonly CLOUDAMQP_URL_REDACTED: string;
}

// Export validated config. The two URI members are getters so the database parts are
// only required by code that actually asks for a connection string.
export const config: AppConfig = {
  ENV: parsedEnv.ENV,
  PORT: parsedEnv.PORT,
  IS_PRODUCTION: parsedEnv.ENV === 'production',
  IS_DEVELOPMENT: parsedEnv.ENV === 'dev',
  DB_CONNECTION_INTERVAL: parsedEnv.DB_CONNECTION_INTERVAL,
  DB_MAX_RETRIES: parsedEnv.DB_MAX_RETRIES,
  DB_USE_EXPONENTIAL_BACKOFF: parsedEnv.DB_USE_EXPONENTIAL_BACKOFF,
  get DATABASE_URI(): string {
    return buildDatabaseUrl(requireDatabaseParts(parsedEnv));
  },
  get DATABASE_URI_REDACTED(): string {
    return buildRedactedDatabaseUrl(requireDatabaseParts(parsedEnv));
  },
  get RABBITMQ_EXCHANGE(): string {
    return requireBrokerSettings(parsedEnv).exchange;
  },
  get RABBITMQ_QUEUE(): string {
    return requireBrokerSettings(parsedEnv).queue;
  },
  get RABBITMQ_ROUTING_PREFIX(): string {
    return requireBrokerSettings(parsedEnv).routingPrefix;
  },
  routingKeyFor(commandType: CommandType): string {
    return buildRoutingKey(requireBrokerSettings(parsedEnv).routingPrefix, commandType);
  },
  get CLOUDAMQP_URL(): string {
    return requireCloudAmqpUrl(parsedEnv);
  },
  get CLOUDAMQP_URL_REDACTED(): string {
    return buildRedactedAmqpUrl(requireCloudAmqpUrl(parsedEnv));
  },
};

// Constants used across the application
export const CONSTANTS = {
  APP_NAME: 'Firewall API',
  API_PREFIX: '/api/firewall',
  HEALTH_ENDPOINT: '/health',
  MAX_REQUEST_SIZE: '10mb',
  ALLOWED_ORIGINS: ['http://localhost:3000', 'http://localhost:3001'],
  // Two independent limiters, one counter each (spec 30). Read = GET/HEAD, write = every other method.
  RATE_LIMIT: {
    WRITE: {
      WINDOW_MS: 15 * 60 * 1000, // 15 minutes
      MAX_REQUESTS: 100, // Max write requests per window per IP
    },
    READ: {
      WINDOW_MS: 15 * 60 * 1000, // 15 minutes
      // Why 1000: the kernel agent polling GET /rules at POLL_INTERVAL_SECONDS=5 makes 180 requests
      // per 15 minutes. 1000 leaves more than 5x that for the system test, manual curls and a
      // shorter poll interval, while still bounding a runaway client to ~1.1 requests/s.
      MAX_REQUESTS: 1000, // Max read requests per window per IP
    },
  },
  // How long a graceful shutdown waits for open connections to drain before exiting
  // anyway. Deliberately inside Docker's default 10s stop grace period, so the process
  // closes the broker connection and exits on its own terms rather than being SIGKILLed
  // mid-handshake. See the shutdown handler in main/index.ts.
  SHUTDOWN_TIMEOUT_MS: 5000,
  // How long one broker connection attempt may take before it is abandoned. Passed to
  // amqplib as the socket `timeout`; without it an unreachable host holds the request for
  // the OS TCP timeout instead of answering 503. Same 5s as the Python service's
  // libpq connect_timeout.
  BROKER_CONNECT_TIMEOUT_MS: 5000,
} as const;

// Rule-related constants
export const RULE_CONSTANTS = {
  MIN_PORT: 1,
  MAX_PORT: 65535,
  SUPPORTED_RULE_TYPES: ['ip', 'domain', 'port'] as const,
  SUPPORTED_MODES: ['blacklist', 'whitelist'] as const,
} as const;
