import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";
import { connectDatabaseWithRetry } from "./connectWithRetry";
import { QueryLogger } from "./QueryLogger";

export let db: ReturnType<typeof drizzle<typeof schema>>;

export async function initDb(databaseUrl: string, useExponentialBackoff: boolean): Promise<void> {
  const client = await connectDatabaseWithRetry(databaseUrl, useExponentialBackoff);
  db = drizzle(client, { schema, logger: new QueryLogger() });
}
