import "dotenv/config";
import { db } from './db';
import { usersTable } from './schema';

async function seed() {
  console.log('Seeding database...');
  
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