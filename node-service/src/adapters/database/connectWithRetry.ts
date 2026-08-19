import postgres from 'postgres';
import { config } from '../../main/env';
import { Logger } from '../../main/Logger';

const logger = Logger.getInstance();

/**
 * Renders a connection failure into something a reader can act on.
 *
 * `error.message` alone is not enough. postgres.js surfaces a refused connection as an
 * `AggregateError` whose own `message` is the empty string, so the obvious
 * `error instanceof Error ? error.message : String(error)` produced log lines ending in
 * "failed: " with nothing after them - ten identical, informationless retries. Node
 * builds an AggregateError whenever a host resolves to several addresses (`localhost` is
 * both 127.0.0.1 and ::1) and every attempt fails; the real cause lives on `.code` and
 * in `.errors[]`, never on `.message`.
 *
 * Exported for tests: this is pure formatting, so it can be exercised without a database.
 */
export function describeConnectionError(error: unknown): string {
    if (!(error instanceof Error)) {
        return String(error);
    }

    const parts: string[] = [];
    if (error.message) {
        parts.push(error.message);
    }

    const code = (error as NodeJS.ErrnoException).code;
    if (code) {
        parts.push(code);
    }

    if (error instanceof AggregateError && Array.isArray(error.errors)) {
        // Deduplicated: one entry per distinct cause, because the IPv4 and IPv6 attempts
        // almost always fail identically and "ECONNREFUSED, ECONNREFUSED" says no more
        // than "ECONNREFUSED" does.
        const causes = error.errors
            .map((inner: unknown) =>
                inner instanceof Error
                    ? inner.message || (inner as NodeJS.ErrnoException).code || ''
                    : String(inner)
            )
            .filter((text: string) => text.length > 0);

        const distinct = [...new Set(causes)];
        if (distinct.length > 0) {
            parts.push(`(${distinct.join(', ')})`);
        }
    }

    // Last resort: a name beats an empty string, which is what this function exists to
    // stop being logged.
    return parts.length > 0 ? parts.join(' ') : error.constructor.name;
}

export async function connectDatabaseWithRetry(
    databaseUrl: string,
    useExponentialBackoff: boolean = false
): Promise<postgres.Sql> {
    let attempt = 0;

    while (attempt < config.DB_MAX_RETRIES) {
        try {
            logger.info(`Attempting database connection (attempt ${attempt + 1}/${config.DB_MAX_RETRIES})...`);
            const client = postgres(databaseUrl);
            
            // Test the connection
            await client`SELECT 1`;
            
            logger.info(`✓ Database connected successfully on attempt ${attempt + 1}`);
            return client;
        } catch (error) {
            logger.error(
                `✗ Database connection attempt ${attempt + 1} failed: ${describeConnectionError(error)}`
            );
            
            attempt++;
            
            // If we haven't exhausted all retries, wait before next attempt
            if (attempt < config.DB_MAX_RETRIES) {
                const waitTime = useExponentialBackoff
                    ? config.DB_CONNECTION_INTERVAL * Math.pow(2, attempt - 1)
                    : config.DB_CONNECTION_INTERVAL;
                
                logger.warn(`Waiting ${waitTime}ms before retry ${attempt + 1}/${config.DB_MAX_RETRIES}...`);
                await new Promise(resolve => setTimeout(resolve, waitTime));
            }
        }
    }

    // All retries exhausted
    const errorMsg = `Failed to connect to database after ${config.DB_MAX_RETRIES} attempts`;
    logger.error(errorMsg);
    throw new Error(errorMsg);
}

