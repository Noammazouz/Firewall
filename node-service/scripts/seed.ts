import { eq } from 'drizzle-orm';
import { config } from '../src/main/env';
import { Database } from '../src/adapters/database/db';
import { usersTable } from '../src/adapters/database/schema';

/**
 * Dev-only seed: makes sure the dev user exists (spec 33, Q10).
 *
 * Every integration test and every `X-User-Id: 1` example assumes user 1. The dev compose
 * `seed` service runs this on EVERY `up`, so it must be idempotent: create user 1 only if it is
 * missing, never a second `Test User`. Never run against production - the password is a fixed
 * test value.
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

  // Read first: a re-run on an already seeded database writes nothing.
  const existing = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.id, SEED_USER_ID));
  if (existing.length > 0) {
    console.log(`Seed: user ${SEED_USER_ID} already present - nothing to do`);
    return SeedExitCode.SUCCESS;
  }

  const [user] = await db
    .insert(usersTable)
    .values({
      name: 'Test User',
      password: 'password123', // In real app, hash this!
      role: 'admin',
    })
    // Explicit column list rather than a bare .returning(), which returns every column
    // - including `password`. The row below is logged, so the safe fix is to never
    // fetch the secret in the first place rather than to remember to strip it here.
    .returning({
      id: usersTable.id,
      name: usersTable.name,
      role: usersTable.role,
    });

  // The table was empty but its id sequence had moved on: say so and fail rather than leave the
  // dev user under an id nothing expects. No sequence manipulation, no explicit id insert.
  if (user?.id !== SEED_USER_ID) {
    console.error(
      `Seed: the new user did not get id ${SEED_USER_ID} (the users id sequence has moved on) - failing`
    );
    return SeedExitCode.FAILURE;
  }

  console.log('Created user:', user);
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
