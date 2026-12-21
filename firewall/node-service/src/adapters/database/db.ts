import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from './schema';
import { connectDatabaseWithRetry } from './connectWithRetry';
import { QueryLogger } from './QueryLogger';

/** The Drizzle handle, bound to this project's schema. */
export type DrizzleDb = ReturnType<typeof drizzle<typeof schema>>;

/**
 * Singleton access to the database handle.
 *
 * Both project briefs single out Singleton as the pattern for "a single instance of an
 * object is needed", and a pooled database connection is the textbook case: opening a
 * second pool because two modules each initialised one wastes connections against a
 * server that has a hard limit on them.
 *
 * This replaces a mutable `export let db`, which had two problems the pattern fixes:
 *
 *   1. It was `undefined` until `initDb()` resolved, and nothing stopped a caller from
 *      using it before then. The failure surfaced as "Cannot read properties of
 *      undefined (reading 'insert')" from deep inside a repository - an error that says
 *      nothing about the actual mistake. getInstance() now names it.
 *   2. Calling the initialiser twice silently replaced the handle, leaking the first
 *      connection pool. init() is idempotent instead.
 *
 * The constructor is private because the point of the pattern is that there is no second
 * way to produce one. All state is static; this class is never instantiated.
 */
export class Database {
  private static instance: DrizzleDb | null = null;

  private constructor() {}

  /**
   * Connects (with retry) and stores the single handle. Safe to call more than once -
   * later calls return the existing handle rather than opening a second pool.
   */
  static async init(databaseUrl: string, useExponentialBackoff: boolean): Promise<DrizzleDb> {
    if (Database.instance !== null) {
      return Database.instance;
    }
    const client = await connectDatabaseWithRetry(databaseUrl, useExponentialBackoff);
    Database.instance = drizzle(client, { schema, logger: new QueryLogger() });
    return Database.instance;
  }

  /**
   * The handle. Throws if init() has not completed, so a use-before-init mistake fails
   * at the point of misuse with a message that explains it.
   */
  static getInstance(): DrizzleDb {
    if (Database.instance === null) {
      throw new Error(
        'Database has not been initialised. Call Database.init() during startup before using a repository.'
      );
    }
    return Database.instance;
  }

  /** Whether init() has completed. Lets callers check without triggering the throw. */
  static isInitialised(): boolean {
    return Database.instance !== null;
  }
}
