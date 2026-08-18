import { config } from '../src/main/env';
import { connectDatabaseWithRetry } from '../src/adapters/database/connectWithRetry';

async function testDatabaseConnection() {
    console.log('\n=== Testing Database Connection with Retry ===\n');

    // env.ts throws if a part is missing for the current ENV, so there is nothing to
    // null-check here; the throw propagates to the .catch() at the bottom.
    const databaseUrl = config.DATABASE_URI;

    // Redacted form is built from the parts with the password simply left out, rather
    // than by running a pattern over the finished URI - no pattern to fail to match.
    console.log(`Database URI (ENV=${config.ENV}):`, config.DATABASE_URI_REDACTED);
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
