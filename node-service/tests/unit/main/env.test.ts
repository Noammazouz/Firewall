import { VALID_DB_ENV, VALID_BROKER_ENV, HOSTILE_PASSWORD, withEnv } from '../../fixtures/env';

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

  /**
   * Spec 06 (Project 7, Task 0): "Add CLOUDAMQP_URL, RABBITMQ_EXCHANGE, RABBITMQ_QUEUE
   * and RABBITMQ_ROUTING_PREFIX to the validated configuration." These are the standing
   * proof that the settings are optional at parse time, required at use time, and that
   * a missing one fails loudly rather than falling back to another environment's queue.
   */
  describe('broker configuration', () => {
    it('exposes the four documented values, deriving the routing key from the prefix', () => {
      const { config } = withEnv({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });
      expect(config.RABBITMQ_EXCHANGE).toBe('firewall.commands');
      expect(config.RABBITMQ_QUEUE).toBe('test.queue');
      expect(config.RABBITMQ_ROUTING_PREFIX).toBe('test');
      expect(config.RABBITMQ_ROUTING_KEY).toBe('test.rule.create');
    });

    it('parses with no CLOUDAMQP_URL set at all, same as the database parts', () => {
      const { CLOUDAMQP_URL: _omitted, ...withoutUrl } = VALID_BROKER_ENV;
      expect(() => withEnv({ ENV: 'dev', ...VALID_DB_ENV, ...withoutUrl })).not.toThrow();
    });

    it('keeps the password out of the redacted CloudAMQP URL', () => {
      const { config } = withEnv({
        ENV: 'dev',
        ...VALID_DB_ENV,
        ...VALID_BROKER_ENV,
        CLOUDAMQP_URL: 'amqps://u:p@h/v',
      });

      expect(config.CLOUDAMQP_URL_REDACTED).not.toMatch(/:p@/);
      expect(config.CLOUDAMQP_URL_REDACTED).toContain('****');
      expect(config.CLOUDAMQP_URL_REDACTED).toContain('h');
      expect(config.CLOUDAMQP_URL_REDACTED).toContain('/v');
    });

    /**
     * The regression that motivated rebuilding CLOUDAMQP_URL_REDACTED from named
     * components. WHATWG only recognises a userinfo section after a `//` authority, so
     * each of these parses as an opaque path or not at all - and the earlier
     * `parsed.password = '****'; return parsed.toString()` implementation found no
     * password field to overwrite and handed the credential straight back, from the one
     * value in env.ts documented as safe to log. A one-character typo in .env.dev was
     * enough. The getter must never echo input it could not parse.
     */
    it.each([
      ['a single slash after the scheme', 'amqps:/user:supersecret@host/vhost'],
      ['no colon after the scheme', 'amqps//user:supersecret@host/vhost'],
      ['no scheme at all', 'user:supersecret@host/vhost'],
      ['a scheme and nothing else', 'amqps://'],
      ['not a URL in any form', 'not-a-url-at-all'],
    ])('never echoes an unparseable CLOUDAMQP_URL - %s', (_label, malformedUrl) => {
      const { config } = withEnv({
        ENV: 'dev',
        ...VALID_DB_ENV,
        ...VALID_BROKER_ENV,
        CLOUDAMQP_URL: malformedUrl,
      });

      expect(config.CLOUDAMQP_URL_REDACTED).not.toContain('supersecret');
      // Stronger than checking for the password alone: nothing from the input may
      // survive, because whatever could not be parsed might itself be the credential.
      expect(config.CLOUDAMQP_URL_REDACTED).toBe('<unparseable CLOUDAMQP_URL>');
    });

    it('does not invent a password that was never there', () => {
      // A URL with a user but no password must not gain a ':****', which would read as
      // "the password was masked" when there is no password to mask. Python's
      // CLOUDAMQP_URL_REDACTED is held to the same behaviour by its own suite.
      const withUserOnly = withEnv({
        ENV: 'dev',
        ...VALID_DB_ENV,
        ...VALID_BROKER_ENV,
        CLOUDAMQP_URL: 'amqps://useronly@host/vhost',
      });
      expect(withUserOnly.config.CLOUDAMQP_URL_REDACTED).toBe('amqps://useronly@host/vhost');

      const withNoUserinfo = withEnv({
        ENV: 'dev',
        ...VALID_DB_ENV,
        ...VALID_BROKER_ENV,
        CLOUDAMQP_URL: 'amqps://host/vhost',
      });
      expect(withNoUserinfo.config.CLOUDAMQP_URL_REDACTED).toBe('amqps://host/vhost');
    });

    it('keeps the port and drops the query', () => {
      // The port is diagnostic; the query carries CloudAMQP connection options that are
      // not worth forwarding unexamined into a log line.
      const { config } = withEnv({
        ENV: 'dev',
        ...VALID_DB_ENV,
        ...VALID_BROKER_ENV,
        CLOUDAMQP_URL: 'amqps://user:supersecret@host:5671/vhost?heartbeat=30',
      });
      expect(config.CLOUDAMQP_URL_REDACTED).toBe('amqps://user:****@host:5671/vhost');
    });

    it('throws a named error, not process.exit, when CLOUDAMQP_URL is read but unset', () => {
      const { CLOUDAMQP_URL: _omitted, ...withoutUrl } = VALID_BROKER_ENV;
      const { config } = withEnv({ ENV: 'dev', ...VALID_DB_ENV, ...withoutUrl });
      expect(() => config.CLOUDAMQP_URL_REDACTED).toThrow(/CLOUDAMQP_URL/);
    });

    it('throws a named error, not process.exit, when a broker setting is missing', () => {
      const { RABBITMQ_QUEUE: _omitted, ...withoutQueue } = VALID_BROKER_ENV;
      const { config } = withEnv({ ENV: 'dev', ...VALID_DB_ENV, ...withoutQueue });
      expect(() => config.RABBITMQ_QUEUE).toThrow(/RABBITMQ_QUEUE/);
    });

    it('never falls back to a default queue - there is none to fall back to', () => {
      const { RABBITMQ_QUEUE: _omitted, ...withoutQueue } = VALID_BROKER_ENV;
      const { config } = withEnv({ ENV: 'production', ...VALID_DB_ENV, ...withoutQueue });
      expect(() => config.RABBITMQ_QUEUE).toThrow();
    });
  });
});
