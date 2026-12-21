import { sql } from 'drizzle-orm';
import { config } from '../src/main/env';
import { Database } from '../src/adapters/database/db';
import { usersTable } from '../src/adapters/database/schema';

/**
 * Dev-only seed: makes sure the dev user exists (spec 33, Q10; upsert since spec 33a, Q17).
 *
 * Every integration test and every `X-User-Id: 1` example assumes user 1. The dev compose
 * `seed` service runs this on EVERY `up`, so it must be idempotent: an upsert keyed on the id,
 * never a second `Test User`. It inserts user 1 with an EXPLICIT id, so a deleted user 1 comes
 * back as 1 even when the `users` id sequence has moved on, then moves the sequence past the
 * highest id so the next default insert cannot collide with it. Both writes share one
 * transaction: a failure leaves nothing behind. Never run against production - the password is a
 * fixed test value.
 */
const SEED_USER_ID = 1;

/** Process exit codes, so compose sees a failed seed and keeps `backend` down. */
enum SeedExitCode {
  SUCCESS = 0,
  FAILURE = 1,
}

async function seed(): Promise<SeedExitCode> {
  console.log('Seeding database...');

  const db = await Database.init(config.DATABASE_URI, false);

  const created = await db.transaction(async tx => {
    const [user] = await tx
      .insert(usersTable)
      .values({
        id: SEED_USER_ID,
        name: 'Test User',
        password: 'password123', // In real app, hash this!
        role: 'admin',
      })
      // A user 1 that already exists is left exactly as it is, and nothing else is written.
      .onConflictDoNothing({ target: usersTable.id })
      // Explicit column list rather than a bare `returning` call, which returns every column
      // - including `password`. The row below is logged, so the safe fix is to never
      // fetch the secret in the first place rather than to remember to strip it here.
      .returning({
        id: usersTable.id,
        name: usersTable.name,
        role: usersTable.role,
      });

    if (user === undefined) {
      return undefined;
    }

    // An explicit id does not advance the serial sequence. Resync it to the highest id so the
    // next default insert gets max(id) + 1 and cannot hit users_pkey. GREATEST(COALESCE(..., 1), 1)
    // can never hand setval a NULL or a 0 (it refuses values below 1). Constants only: no client
    // input reaches this statement.
    await tx.execute(
      sql`SELECT setval(pg_get_serial_sequence('users', 'id'), (SELECT GREATEST(COALESCE(MAX(id), 1), 1) FROM users))`
    );
    return user;
  });

  if (created === undefined) {
    console.log(`Seed: user ${SEED_USER_ID} already present - nothing to do`);
    return SeedExitCode.SUCCESS;
  }

  console.log('Created user:', created);
  return SeedExitCode.SUCCESS;
}

/**
 * Fixed message plus the error's name and code only - never `err.message` (it can carry driver
 * text) and never the connection string.
 */
function reportSeedError(error: unknown): SeedExitCode {
  const name = error instanceof Error ? error.name : typeof error;
  const code = error instanceof Error ? (error as NodeJS.ErrnoException).code : undefined;
  console.error('Seed: failed', { name, code: code ?? 'none' });
  return SeedExitCode.FAILURE;
}

seed()
  .catch(reportSeedError)
  .then((exitCode: SeedExitCode): void => {
    process.exit(exitCode);
  });
