import { VALID_DB_ENV, HOSTILE_PASSWORD, withEnv } from '../../fixtures/env';

/**
 * Project 2, Task 3.3b: "There should be 2 databases - one for dev and one for
 * production, please use ENV variable to connect the correct database."
 *
 * These tests are the standing proof of that requirement, and they deliberately run
 * with no Docker, no server and no .env file on disk - if the selection can only be
 * demonstrated by starting the stack by hand, it is not really implemented.
 */
describe('env', () => {
  describe('selectDatabaseName', () => {
    it('returns the dev database for ENV=dev', () => {
      const { selectDatabaseName } = withEnv({ ENV: 'dev', ...VALID_DB_ENV });
      expect(selectDatabaseName('dev', 'firewall_dev', 'firewall_prod')).toBe('firewall_dev');
    });

    it('returns the production database for ENV=production', () => {
      const { selectDatabaseName } = withEnv({ ENV: 'dev', ...VALID_DB_ENV });
      expect(selectDatabaseName('production', 'firewall_dev', 'firewall_prod')).toBe(
        'firewall_prod'
      );
    });

    it('never returns the same database for both environments', () => {
      const { selectDatabaseName } = withEnv({ ENV: 'dev', ...VALID_DB_ENV });
      const dev = selectDatabaseName('dev', 'firewall_dev', 'firewall_prod');
      const prod = selectDatabaseName('production', 'firewall_dev', 'firewall_prod');
      expect(dev).not.toBe(prod);
    });
  });

  /**
   * The block above only proves the helper works. These prove the assembled connection
   * string actually goes through it - the wiring, not just the function.
   */
  describe('DATABASE_URI reflects ENV', () => {
    it('targets the dev database when ENV=dev', () => {
      const { config } = withEnv({ ENV: 'dev', ...VALID_DB_ENV });
      expect(config.DATABASE_URI).toMatch(/\/firewall_dev$/);
      expect(config.DATABASE_URI).not.toContain('firewall_prod');
    });

    it('targets the production database when ENV=production', () => {
      const { config } = withEnv({ ENV: 'production', ...VALID_DB_ENV });
      expect(config.DATABASE_URI).toMatch(/\/firewall_prod$/);
      expect(config.DATABASE_URI).not.toContain('firewall_dev');
    });

    it('changes nothing but the database name between environments', () => {
      const dev = withEnv({ ENV: 'dev', ...VALID_DB_ENV }).config.DATABASE_URI;
      const prod = withEnv({ ENV: 'production', ...VALID_DB_ENV }).config.DATABASE_URI;
      expect(dev.replace(/\/firewall_dev$/, '')).toBe(prod.replace(/\/firewall_prod$/, ''));
    });
  });

  describe('missing configuration', () => {
    it('names the missing production database when ENV=production', () => {
      const { POSTGRES_DB_PROD: _omitted, ...withoutProdDb } = VALID_DB_ENV;
      const { config } = withEnv({ ENV: 'production', ...withoutProdDb });
      expect(() => config.DATABASE_URI).toThrow(/POSTGRES_DB_PROD/);
    });

    it('does not require the production database in order to run in dev', () => {
      const { POSTGRES_DB_PROD: _omitted, ...withoutProdDb } = VALID_DB_ENV;
      const { config } = withEnv({ ENV: 'dev', ...withoutProdDb });
      expect(() => config.DATABASE_URI).not.toThrow();
    });

    it('reports every missing part at once rather than one at a time', () => {
      const { config } = withEnv({ ENV: 'dev' });
      expect(() => config.DATABASE_URI).toThrow(/POSTGRES_USER.*POSTGRES_PASSWORD/);
    });
  });

  describe('credential handling', () => {
    it('percent-encodes a password that would otherwise redraw the URI', () => {
      const { config } = withEnv({
        ENV: 'dev',
        ...VALID_DB_ENV,
        POSTGRES_PASSWORD: HOSTILE_PASSWORD,
      });

      // The raw password must not survive verbatim, and - the point of encoding - the
      // host and database boundaries must still land where they were meant to.
      expect(config.DATABASE_URI).not.toContain(HOSTILE_PASSWORD);
      expect(config.DATABASE_URI).toContain('@localhost:5433/');
      expect(config.DATABASE_URI).toMatch(/\/firewall_dev$/);
    });

    it('keeps the password out of the redacted URI', () => {
      const { config } = withEnv({
        ENV: 'dev',
        ...VALID_DB_ENV,
        POSTGRES_PASSWORD: HOSTILE_PASSWORD,
      });

      expect(config.DATABASE_URI_REDACTED).not.toContain(HOSTILE_PASSWORD);
      expect(config.DATABASE_URI_REDACTED).toContain('****');
      // Still useful for diagnostics: you can see which database you reached.
      expect(config.DATABASE_URI_REDACTED).toMatch(/\/firewall_dev$/);
    });
  });

  describe('ENV_WAS_DEFAULTED', () => {
    it('is false when ENV is set explicitly', () => {
      expect(withEnv({ ENV: 'dev', ...VALID_DB_ENV }).ENV_WAS_DEFAULTED).toBe(false);
      expect(withEnv({ ENV: 'production', ...VALID_DB_ENV }).ENV_WAS_DEFAULTED).toBe(false);
    });

    it('is true when ENV is absent, and the process falls back to the dev database', () => {
      const { config, ENV_WAS_DEFAULTED } = withEnv({ ...VALID_DB_ENV });
      expect(ENV_WAS_DEFAULTED).toBe(true);
      expect(config.ENV).toBe('dev');
      expect(config.DATABASE_URI).toMatch(/\/firewall_dev$/);
    });
  });
});
