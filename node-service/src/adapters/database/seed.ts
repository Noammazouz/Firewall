import "dotenv/config";
import { db, initDb } from './db';
import { usersTable } from './schema';

async function seed() {
  console.log('Seeding database...');

  await initDb(process.env.DATABASE_URL as string, false);

  const [user] = await db.insert(usersTable)
    .values({
      name: 'Test User',
      password: 'password123', // In real app, hash this!
      role: 'admin',
    })
    .returning();
  
  console.log('Created user:', user);
  process.exit(0);
}

seed();