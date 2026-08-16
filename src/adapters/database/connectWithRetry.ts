import postgres from 'postgres';
import { config } from '../../main/env';
import { Logger } from '../../main/Logger';

const logger = Logger.getInstance();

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
            const errorMessage = error instanceof Error ? error.message : String(error);
            logger.error(`✗ Database connection attempt ${attempt + 1} failed: ${errorMessage}`);
            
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

