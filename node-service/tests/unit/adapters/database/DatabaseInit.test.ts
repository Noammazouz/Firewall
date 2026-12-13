/**
 * `Database.init()` and `isInitialised()` - the half of the singleton that
 * Database.test.ts leaves to "a real Postgres". Here the connection step and Drizzle are
 * replaced, so what is asserted is the singleton's own contract: one connection, one
 * handle, however many times init() is called.
 *
 * Each case loads its own copy of the module (the instance is static) with the two
 * collaborators swapped via jest.doMock inside the isolated registry.
 */
describe('Database.init', () => {
  const URL = 'postgres://user:pw@localhost:5433/db';

  function load(): {
    Database: typeof import('../../../../src/adapters/database/db').Database;
    connectMock: jest.Mock;
    drizzleMock: jest.Mock;
    handle: object;
    client: object;
  } {
    const client = { fake: 'sql client' };
    const handle = { fake: 'drizzle handle' };
    const connectMock = jest.fn().mockResolvedValue(client);
    const drizzleMock = jest.fn().mockReturnValue(handle);
    let mod: typeof import('../../../../src/adapters/database/db') | undefined;
    jest.isolateModules(() => {
      jest.doMock('../../../../src/adapters/database/connectWithRetry', () => ({
        connectDatabaseWithRetry: connectMock,
      }));
      jest.doMock('drizzle-orm/postgres-js', () => ({ drizzle: drizzleMock }));
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      mod = require('../../../../src/adapters/database/db');
    });
    const { Database } = mod as typeof import('../../../../src/adapters/database/db');
    return { Database, connectMock, drizzleMock, handle, client };
  }

  it('connects with the given URL and backoff flag, then stores and returns the Drizzle handle', async () => {
    const { Database, connectMock, drizzleMock, handle, client } = load();

    const result = await Database.init(URL, true);

    expect(connectMock).toHaveBeenCalledWith(URL, true);
    expect(drizzleMock).toHaveBeenCalledTimes(1);
    expect(drizzleMock.mock.calls[0][0]).toBe(client);
    expect(result).toBe(handle);
    expect(Database.getInstance()).toBe(handle);
  });

  it('reports initialised only once init() has completed', async () => {
    const { Database } = load();
    expect(Database.isInitialised()).toBe(false);

    await Database.init(URL, false);

    expect(Database.isInitialised()).toBe(true);
  });

  it('is idempotent: a second init() returns the same handle and opens no second connection', async () => {
    const { Database, connectMock, drizzleMock } = load();

    const first = await Database.init(URL, false);
    const second = await Database.init(URL, false);

    expect(second).toBe(first);
    expect(connectMock).toHaveBeenCalledTimes(1);
    expect(drizzleMock).toHaveBeenCalledTimes(1);
  });

  it('leaves the handle unset when the connection fails', async () => {
    const { Database, connectMock } = load();
    connectMock.mockRejectedValue(new Error('Failed to connect to database after 10 attempts'));

    await expect(Database.init(URL, false)).rejects.toThrow(/Failed to connect/);

    expect(Database.isInitialised()).toBe(false);
  });
});
