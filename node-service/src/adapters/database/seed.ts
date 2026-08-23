import { config } from '../../main/env';
import { Database } from './db';
import { usersTable } from './schema';

async function seed() {
  console.log('Seeding database...');

  const db = await Database.init(config.DATABASE_URI, false);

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

  console.log('Created user:', user);
  process.exit(0);
}

seed();
