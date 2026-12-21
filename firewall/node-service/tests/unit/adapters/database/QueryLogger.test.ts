import { QueryLogger } from '../../../../src/adapters/database/QueryLogger';
import { Logger } from '../../../../src/main/Logger';

/**
 * Spec 34 criterion 7. Drizzle hands `logQuery` the bound parameter values, and for the
 * users table one of them is a password. The P8 bug was exactly this: plaintext passwords
 * in the query log. The logger may report how many parameters there were - never what they
 * were.
 */
describe('QueryLogger', () => {
  const SECRET = 'S3cr3t-P@ssw0rd-do-not-log';
  let debugSpy: jest.SpyInstance;

  beforeEach(() => {
    debugSpy = jest.spyOn(Logger.getInstance(), 'debug').mockImplementation(() => undefined);
  });

  afterEach(() => {
    debugSpy.mockRestore();
  });

  it('logs no parameter values: a password-like string is absent from every logged argument', () => {
    new QueryLogger().logQuery('insert into "users" ("name", "password") values ($1, $2)', [
      'alice',
      SECRET,
    ]);

    expect(debugSpy).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(debugSpy.mock.calls)).not.toContain(SECRET);
    expect(JSON.stringify(debugSpy.mock.calls)).not.toContain('alice');
  });

  it('logs the query text at debug level with only the parameter count as metadata', () => {
    new QueryLogger().logQuery('select 1 where a = $1 and b = $2', ['x', 'y']);

    expect(debugSpy).toHaveBeenCalledWith('Query: select 1 where a = $1 and b = $2', {
      paramCount: 2,
    });
  });

  it('reports a count of 0 for a query with no parameters', () => {
    new QueryLogger().logQuery('select 1', []);

    expect(debugSpy).toHaveBeenCalledWith('Query: select 1', { paramCount: 0 });
  });
});
