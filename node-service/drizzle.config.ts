import { defineConfig } from "drizzle-kit";
import { config } from "./src/main/env";

export default defineConfig({
    schema: "./src/adapters/database/schema.ts",
    out: "./src/adapters/database/migrations",
    dialect: "postgresql",
    dbCredentials: {
        // Assembled by env.ts from the same parts the app uses, so drizzle-kit's
        // generated migrations always target the service's own database.
        url: config.DATABASE_URI
    },
    verbose: true,
    strict: true,
});