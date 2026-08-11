import 'dotenv/config';
import { connectDatabaseWithRetry } from '../src/adapters/database/connectWithRetry';

async function testDatabaseConnection() {
    console.log('\n=== Testing Database Connection with Retry ===\n');
    
    const databaseUrl = process.env.DATABASE_URL as string;
    
    if (!databaseUrl) {
        console.error('❌ DATABASE_URL not set in .env file');
        process.exit(1);
    }
    
    console.log('Database URL:', databaseUrl.replace(/:[^:@]+@/, ':****@')); // Hide password
    console.log('\n--- Test 1: Stop and Wait (Linear) ---');
    
    try {
        const client1 = await connectDatabaseWithRetry(databaseUrl, false);
        console.log('✓ Connection successful with Stop and Wait strategy');
        await client1.end();
    } catch (error) {
        console.error('✗ Connection failed with Stop and Wait:', error instanceof Error ? error.message : error);
    }
    
    console.log('\n--- Test 2: Exponential Backoff ---');
    
    try {
        const client2 = await connectDatabaseWithRetry(databaseUrl, true);
        console.log('✓ Connection successful with Exponential Backoff strategy');
        await client2.end();
    } catch (error) {
        console.error('✗ Connection failed with Exponential Backoff:', error instanceof Error ? error.message : error);
    }
    
    console.log('\n=== Test Complete ===\n');
}

testDatabaseConnection().catch(console.error);
