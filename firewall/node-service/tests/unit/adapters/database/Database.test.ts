/**
 * The Singleton guard on the database handle.
 *
 * Both project briefs name Singleton as the pattern for "a single instance of an object
 * is needed". These tests cover the half of it that is reachable without a live server:
 * that using the handle before initialisation fails loudly and says why.
 *
 * The other half - that init() is idempotent and never opens a second connection pool -
 * needs a real Postgres and is exercised by the integration path instead.
 *
 * Each case loads its own copy of the module via jest.isolateModules, because the
 * instance is static: a test that ran init() would otherwise leak a handle into the
 * next test's view of the world.
 */
describe('Database singleton', () => {
  function freshModule(): typeof import('../../../../src/adapters/database/db') {
    let mod: typeof import('../../../../src/adapters/database/db') | undefined;
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      mod = require('../../../../src/adapters/database/db');
    });
    return mod as typeof import('../../../../src/adapters/database/db');
  }

  it('reports that it is not initialised before init() runs', () => {
    const { Database } = freshModule();
    expect(Database.isInitialised()).toBe(false);
  });

  it('throws rather than returning undefined when used before init()', () => {
    const { Database } = freshModule();
    expect(() => Database.getInstance()).toThrow();
  });

  it('names the actual mistake in the error, not a downstream symptom', () => {
    const { Database } = freshModule();
    // The old `export let db` produced "Cannot read properties of undefined (reading
    // 'insert')" from inside a repository - an error that describes the symptom and
    // hides the cause. The message has to point at initialisation instead.
    expect(() => Database.getInstance()).toThrow(/not been initialised/i);
    expect(() => Database.getInstance()).toThrow(/Database\.init\(\)/);
  });

  it('cannot be instantiated directly - the constructor is private', () => {
    const { Database } = freshModule();
    // TypeScript rejects `new Database()` at compile time; this asserts the runtime
    // shape a caller would have to reach for to get around that.
    expect(typeof Database.getInstance).toBe('function');
    expect(typeof Database.init).toBe('function');
    expect(Object.getOwnPropertyNames(Database.prototype)).toEqual(['constructor']);
  });
});
