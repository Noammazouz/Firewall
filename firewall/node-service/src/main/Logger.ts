import winston from 'winston';
import { config } from './env';

/** Control characters (U+0000-U+001F, U+007F-U+009F) and the two Unicode line separators. */
const UNPRINTABLE = /[\p{Cc}\u2028\u2029]/gu;

const SHORT_ESCAPES: Readonly<Record<string, string>> = { '\n': '\\n', '\r': '\\r', '\t': '\\t' };

/**
 * Shows control characters as visible escapes. A sent value can hold a line break, and what follows it
 * would read as a log line of its own (log forging). The value stays readable: nothing is removed.
 */
function printable(text: string): string {
  return text.replace(
    UNPRINTABLE,
    char => SHORT_ESCAPES[char] ?? `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
}

/**
 * Logger Singleton
 *
 * Implements Singleton pattern to ensure only one logger instance exists.
 * Configures Winston based on environment:
 * - Dev: Console output, colorized, 'debug' level
 * - Prod: Console output, structured JSON, 'info' level
 *
 * Always logs to stdout (never to files) so container log tooling
 * (`docker compose logs`, Kubernetes, etc.) can capture it in every
 * environment - writing logs to a file inside an ephemeral container
 * is a well-known anti-pattern (12-factor apps: logs are event streams).
 *
 * Also overrides console.log/warn/error to use this logger.
 */
export class Logger {
  private static instance: Logger | null = null;
  private logger: winston.Logger;
  private originalConsole: {
    log: typeof console.log;
    warn: typeof console.warn;
    error: typeof console.error;
    info: typeof console.info;
    debug: typeof console.debug;
  };

  private constructor() {
    // Save original console methods before overriding
    /* eslint-disable no-console */
    this.originalConsole = {
      log: console.log.bind(console),
      warn: console.warn.bind(console),
      error: console.error.bind(console),
      info: console.info.bind(console),
      debug: console.debug.bind(console),
    };
    /* eslint-enable no-console */

    this.logger = this.createLogger();
    this.overrideConsole();
  }

  /**
   * Get the singleton instance
   */
  public static getInstance(): Logger {
    if (!Logger.instance) {
      Logger.instance = new Logger();
    }
    return Logger.instance;
  }

  /**
   * Create and configure Winston logger based on environment
   */
  private createLogger(): winston.Logger {
    const isDev = config.IS_DEVELOPMENT;
    const level = isDev ? 'debug' : 'info';

    // Format for structured logs (JSON)
    const jsonFormat = winston.format.combine(
      winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
      winston.format.errors({ stack: true }),
      winston.format.splat(),
      winston.format.json()
    );

    // Format for console (colorized, readable)
    const consoleFormat = winston.format.combine(
      winston.format.colorize(),
      winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
      winston.format.printf(({ timestamp, level, message, ...metadata }) => {
        let text = String(message);
        if (Object.keys(metadata).length > 0 && metadata.timestamp === undefined) {
          text += ` ${JSON.stringify(metadata)}`;
        }
        // Not the whole line: the colour of `level` is made of control characters too.
        return `${timestamp} [${level}] : ${printable(text)}`;
      })
    );

    const transports: winston.transport[] = [];

    if (isDev) {
      // Development: colorized, human-readable, debug level
      transports.push(
        new winston.transports.Console({
          format: consoleFormat,
        })
      );
    } else {
      // Production: structured JSON to stdout, info level -
      // let the container runtime capture and route it.
      transports.push(
        new winston.transports.Console({
          format: jsonFormat,
        })
      );
    }

    // Jest captures whatever a test prints, so without this every request a test makes
    // lands in the run output - including the full stack trace from the suite that feeds
    // the API deliberately malformed JSON, which reads as a real failure to anyone
    // scanning the results. Silencing the transport rather than removing it keeps the
    // logger's behaviour identical in every other respect, so a test can still assert on
    // calls to it.
    //
    // Set LOG_IN_TESTS=1 to get the output back when a test's logging is the thing you
    // are actually debugging.
    const silent = process.env.NODE_ENV === 'test' && process.env.LOG_IN_TESTS !== '1';

    return winston.createLogger({
      level,
      format: jsonFormat,
      transports,
      exitOnError: false,
      silent,
    });
  }

  /**
   * Override console methods to use Winston logger
   *
   * Benefits:
   * - Centralized logging configuration
   * - Consistent log format across codebase
   * - Easy to switch between console/file based on environment
   * - All logs go through single pipeline (can add middleware, etc.)
   */
  private overrideConsole(): void {
    // eslint-disable-next-line no-console
    console.log = (...args: unknown[]): void => {
      this.logger.info(this.formatMessage(args));
    };

    // eslint-disable-next-line no-console
    console.info = (...args: unknown[]): void => {
      this.logger.info(this.formatMessage(args));
    };

    console.warn = (...args: unknown[]): void => {
      this.logger.warn(this.formatMessage(args));
    };

    console.error = (...args: unknown[]): void => {
      this.logger.error(this.formatMessage(args));
    };

    // eslint-disable-next-line no-console
    console.debug = (...args: unknown[]): void => {
      this.logger.debug(this.formatMessage(args));
    };
  }

  /**
   * Format console arguments into a single message string
   */
  private formatMessage(args: unknown[]): string {
    return args
      .map(arg => {
        if (typeof arg === 'object') {
          try {
            return JSON.stringify(arg);
          } catch {
            return String(arg);
          }
        }
        return String(arg);
      })
      .join(' ');
  }

  /**
   * Restore original console methods (useful for testing)
   */
  public restoreConsole(): void {
    // eslint-disable-next-line no-console
    console.log = this.originalConsole.log;
    console.warn = this.originalConsole.warn;
    console.error = this.originalConsole.error;
    // eslint-disable-next-line no-console
    console.info = this.originalConsole.info;
    // eslint-disable-next-line no-console
    console.debug = this.originalConsole.debug;
  }

  // Winston logger methods (for direct use)

  public info(message: string, meta?: Record<string, unknown>): void {
    this.logger.info(message, meta);
  }

  public warn(message: string, meta?: Record<string, unknown>): void {
    this.logger.warn(message, meta);
  }

  public error(message: string, meta?: Record<string, unknown>): void {
    this.logger.error(message, meta);
  }

  public debug(message: string, meta?: Record<string, unknown>): void {
    this.logger.debug(message, meta);
  }
}
