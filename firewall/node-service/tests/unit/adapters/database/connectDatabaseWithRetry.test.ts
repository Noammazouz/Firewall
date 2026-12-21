jest.mock('postgres', () => ({ __esModule: true, default: jest.fn() }));

import postgres from 'postgres';
import { connectDatabaseWithRetry } from '../../../../src/adapters/database/connectWithRetry';
import { config } from '../../../../src/main/env';

const mockedPostgres = postgres as unknown as jest.Mock;

/**
 * The retry loop of `connectDatabaseWithRetry`, with `postgres` replaced by a fake client
 * and Jest's fake timers standing in for the wait - nothing connects and no test sleeps.
 * (`describeConnectionError`, the formatter this loop calls, has its own suite.)
 */
describe('connectDatabaseWithRetry', () => {
  const URL = 'postgres://user:pw@localhost:5433/db';
  const MAX = config.DB_MAX_RETRIES;
  const INTERVAL = config.DB_CONNECTION_INTERVAL;

  /** A tagged-template client: `client\`SELECT 1\`` resolves, or rejects when told to. */
  function clientThatResolves(): jest.Mock {
    return jest.fn().mockResolvedValue([{ '?column?': 1 }]);
  }
  function clientThatRejects(): jest.Mock {
    return jest.fn().mockRejectedValue(new Error('connect ECONNREFUSED'));
  }

  let setTimeoutSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    mockedPostgres.mockReset();
    setTimeoutSpy = jest.spyOn(global, 'setTimeout');
  });

  afterEach(() => {
    setTimeoutSpy.mockRestore();
    jest.useRealTimers();
  });

  /** Every delay the loop asked for, in order. */
  function waits(): number[] {
    return setTimeoutSpy.mock.calls.map(call => call[1] as number);
  }

  it('returns the client at once, without waiting, when the first attempt works', async () => {
    const client = clientThatResolves();
    mockedPostgres.mockReturnValue(client);

    await expect(connectDatabaseWithRetry(URL)).resolves.toBe(client);

    expect(mockedPostgres).toHaveBeenCalledTimes(1);
    expect(mockedPostgres).toHaveBeenCalledWith(URL);
    expect(waits()).toEqual([]);
  });

  it('retries after a fixed interval and returns the client that finally connects', async () => {
    const good = clientThatResolves();
    mockedPostgres
      .mockReturnValueOnce(clientThatRejects())
      .mockReturnValueOnce(clientThatRejects())
      .mockReturnValueOnce(good);

    const result = connectDatabaseWithRetry(URL, false);
    await jest.runAllTimersAsync();

    await expect(result).resolves.toBe(good);
    expect(mockedPostgres).toHaveBeenCalledTimes(3);
    expect(waits()).toEqual([INTERVAL, INTERVAL]);
  });

  it('doubles the wait before each retry when exponential backoff is on', async () => {
    const good = clientThatResolves();
    mockedPostgres
      .mockReturnValueOnce(clientThatRejects())
      .mockReturnValueOnce(clientThatRejects())
      .mockReturnValueOnce(clientThatRejects())
      .mockReturnValueOnce(good);

    const result = connectDatabaseWithRetry(URL, true);
    await jest.runAllTimersAsync();

    await expect(result).resolves.toBe(good);
    expect(waits()).toEqual([INTERVAL, INTERVAL * 2, INTERVAL * 4]);
  });

  it('gives up after DB_MAX_RETRIES attempts, waiting between them but not after the last', async () => {
    mockedPostgres.mockImplementation(() => clientThatRejects());

    const result = connectDatabaseWithRetry(URL);
    const assertion = expect(result).rejects.toThrow(
      `Failed to connect to database after ${MAX} attempts`
    );
    await jest.runAllTimersAsync();

    await assertion;
    expect(mockedPostgres).toHaveBeenCalledTimes(MAX);
    expect(waits()).toHaveLength(MAX - 1);
  });

  it('never puts the connection string in the error it finally throws', async () => {
    mockedPostgres.mockImplementation(() => clientThatRejects());

    const result = connectDatabaseWithRetry(URL);
    const assertion = result.catch((error: Error) => error.message);
    await jest.runAllTimersAsync();

    const message = await assertion;
    expect(message).not.toContain('pw');
    expect(message).not.toContain('localhost');
  });
});
