import 'server-only';
import { format, inspect } from 'node:util';
import winston from 'winston';
import { getConfig } from './env';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';
type ConsoleMethod = 'log' | LogLevel;
type LogMeta = Readonly<Record<string, unknown>>;

const LEVEL_OF_CONSOLE_METHOD: Readonly<Record<ConsoleMethod, LogLevel>> = {
  log: 'info',
  info: 'info',
  warn: 'warn',
  error: 'error',
  debug: 'debug',
};
const CONSOLE_METHODS = Object.keys(LEVEL_OF_CONSOLE_METHOD) as ConsoleMethod[];

const TIMESTAMP_FORMAT = 'YYYY-MM-DD HH:mm:ss';

/**
 * `Symbol.for`, not `Symbol`: Next.js bundles this module more than once, and every copy has to find
 * the same key.
 */
const INSTANCE_KEY = Symbol.for('firewall.frontend.logger');
const globalStore = globalThis as { [INSTANCE_KEY]?: Logger };

function errorText(error: Error): string {
  return error.stack ?? String(error);
}

/** Makes any value safe for JSON. Errors become their stack; what JSON cannot hold becomes text. */
function toSerializable(value: unknown): unknown {
  if (value instanceof Error) return errorText(value);
  if (typeof value === 'bigint') return String(value);
  if (typeof value !== 'object' || value === null) return value;
  try {
    const json = JSON.stringify(value, (_key, nested: unknown) =>
      nested instanceof Error ? errorText(nested) : nested
    );
    return JSON.parse(json) as unknown;
  } catch {
    // Circular, holds a bigint, or its toJSON failed. customInspect is off so that no code of the object runs.
    return inspect(value, { customInspect: false });
  }
}

/** Objects as JSON text; everything else unchanged, so that `format` still handles %d and %s. */
function toPrintable(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  const safe = toSerializable(value);
  return typeof safe === 'string' ? safe : JSON.stringify(safe);
}

function formatConsoleArguments(args: readonly unknown[]): string {
  const [first, ...rest] = args;
  // Only a string the caller wrote is a format string; a "%s" inside a printed object is just text.
  if (typeof first === 'string') return format(first, ...rest.map(toPrintable));
  return args.map(arg => format('%s', toPrintable(arg))).join(' ');
}

const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: TIMESTAMP_FORMAT }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const suffix = Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : '';
    return `${timestamp} [${level}] : ${message}${suffix}`;
  })
);

const jsonFormat = winston.format.combine(
  winston.format.timestamp({ format: TIMESTAMP_FORMAT }),
  winston.format.json()
);

/**
 * The only logger of the front end, one per process. Same names and formats as the logger of node-service:
 * - dev: coloured text, from `debug`
 * - production: one JSON object per line, from `info`
 *
 * It always writes to stdout, never to a file, and takes over the `console` methods.
 */
export class Logger {
  private readonly logger: winston.Logger;
  private readonly originalConsole: Readonly<Record<ConsoleMethod, (...args: unknown[]) => void>>;
  private isWriting = false;

  private constructor() {
    const isDevelopment = getConfig().IS_DEVELOPMENT;

    this.logger = winston.createLogger({
      level: isDevelopment ? 'debug' : 'info',
      format: isDevelopment ? consoleFormat : jsonFormat,
      transports: [new winston.transports.Console()],
      exitOnError: false,
    });

    /* eslint-disable no-console */
    this.originalConsole = {
      log: console.log,
      info: console.info,
      warn: console.warn,
      error: console.error,
      debug: console.debug,
    };
    /* eslint-enable no-console */
    this.overrideConsole();
  }

  public static getInstance(): Logger {
    return (globalStore[INSTANCE_KEY] ??= new Logger());
  }

  public debug(message: string, meta?: LogMeta): void {
    this.write('debug', message, meta);
  }

  public info(message: string, meta?: LogMeta): void {
    this.write('info', message, meta);
  }

  public warn(message: string, meta?: LogMeta): void {
    this.write('warn', message, meta);
  }

  public error(message: string, meta?: LogMeta): void {
    this.write('error', message, meta);
  }

  /** Puts the original console methods back and forgets the instance. Used by tests. */
  public restoreConsole(): void {
    Object.assign(console, this.originalConsole);
    delete globalStore[INSTANCE_KEY];
  }

  private overrideConsole(): void {
    for (const method of CONSOLE_METHODS) {
      // eslint-disable-next-line no-console
      console[method] = (...args: unknown[]): void => {
        // Printing an object can run its own code (toJSON). If that code logs, it must not come back here.
        if (this.isWriting) {
          this.originalConsole[method](...args);
          return;
        }
        this.guarded(() => {
          this.logger.log({
            level: LEVEL_OF_CONSOLE_METHOD[method],
            message: formatConsoleArguments(args),
          });
        });
      };
    }
  }

  private write(level: LogLevel, message: string, meta: LogMeta = {}): void {
    this.guarded(() => {
      const safeMeta = Object.fromEntries(
        Object.entries(meta).map(([key, value]) => [key, toSerializable(value)])
      );
      this.logger.log({ ...safeMeta, level, message });
    });
  }

  private guarded(action: () => void): void {
    const wasWriting = this.isWriting;
    this.isWriting = true;
    try {
      action();
    } finally {
      this.isWriting = wasWriting;
    }
  }
}
