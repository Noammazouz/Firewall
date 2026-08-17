import type { Logger as DrizzleLogger } from 'drizzle-orm/logger';
import { Logger } from '../../main/Logger';

/**
 * Logs query text at debug level, never the bound parameter values -
 * those can contain sensitive data (e.g. users.password).
 */
export class QueryLogger implements DrizzleLogger {
  private readonly logger = Logger.getInstance();

  logQuery(query: string, params: unknown[]): void {
    this.logger.debug(`Query: ${query}`, { paramCount: params.length });
  }
}
