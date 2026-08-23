import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { config } from '../../main/env';

// env.ts loads dotenv and validates the environment, then assembles the connection
// string from POSTGRES_USER/PASSWORD/DB + DB_HOST/DB_PORT - same source as the running
// app, so a migration can never point at a different database than the service does.
const migrationClient = postgres(config.DATABASE_URI, { max: 1 });
async function main() {
  await migrate(drizzle(migrationClient), {
    migrationsFolder: './src/adapters/database/migrations',
  });
  await migrationClient.end();
}

main();
