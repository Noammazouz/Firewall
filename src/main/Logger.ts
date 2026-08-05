import winston from 'winston';
import * as fs from 'fs';
import * as path from 'path';
import { config, CONSTANTS } from './env';

/**
 * Logger Singleton
 *
 * Implements Singleton pattern to ensure only one logger instance exists.
 * Configures Winston based on environment:
 * - Dev: Console output with 'debug' level
 * - Prod: File output with 'info' level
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
        let msg = `${timestamp} [${level}] : ${message}`;
        if (Object.keys(metadata).length > 0 && metadata.timestamp === undefined) {
          msg += ` ${JSON.stringify(metadata)}`;
        }
        return msg;
      })
    );

    const transports: winston.transport[] = [];

    if (isDev) {
      // Development: Console only with debug level
      transports.push(
        new winston.transports.Console({
          format: consoleFormat,
        })
      );
    } else {
      // Production: File only with info level
      // Ensure log directory exists
      const logDir = path.resolve(process.cwd(), CONSTANTS.LOG_DIR);
      if (!fs.existsSync(logDir)) {
        fs.mkdirSync(logDir, { recursive: true });
      }

      transports.push(
        new winston.transports.File({
          filename: path.join(logDir, 'error.log'),
          level: 'error',
          format: jsonFormat,
          maxsize: 5242880, // 5MB
          maxFiles: 5,
        })
      );

      transports.push(
        new winston.transports.File({
          filename: path.join(logDir, 'combined.log'),
          format: jsonFormat,
          maxsize: 5242880,
          maxFiles: 5,
        })
      );
    }

    return winston.createLogger({
      level,
      format: jsonFormat,
      transports,
      exitOnError: false,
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
