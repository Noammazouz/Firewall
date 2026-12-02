jest.mock('amqplib', () => ({
  connect: jest.fn(),
}));

import { connect } from 'amqplib';
import { createCommandPublisher, connectOrStartDegraded } from '../../../src/main/brokerStartup';
import { Logger } from '../../../src/main/Logger';
import { ServiceUnavailableError } from '../../../src/domain/errors/ServiceUnavailableError';
import { VALID_DB_ENV, VALID_BROKER_ENV, withEnv } from '../../fixtures/env';

const mockedConnect = connect as jest.MockedFunction<typeof connect>;

/**
 * Spec 15 (Project 8, Task 4): an unreachable broker is a degraded start, not a crash - but
 * a MISSING broker setting is a misconfiguration and still fails fast.
 */
describe('broker startup', () => {
  const URL_REDACTED = 'amqps://user:****@host/vhost';
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    warnSpy = jest.spyOn(Logger.getInstance(), 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  describe('connectOrStartDegraded', () => {
    it('returns "connected" and logs nothing when the broker answers', async () => {
      const publisher = { connect: jest.fn().mockResolvedValue(undefined) };

      await expect(connectOrStartDegraded(publisher, URL_REDACTED)).resolves.toBe('connected');
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('returns "degraded" and logs one warning with only the redacted URL when connect fails', async () => {
      const publisher = {
        connect: jest
          .fn()
          .mockRejectedValue(
            new ServiceUnavailableError('Unable to connect to the message broker')
          ),
      };

      await expect(connectOrStartDegraded(publisher, URL_REDACTED)).resolves.toBe('degraded');

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(
        'Message broker unavailable at startup - starting degraded',
        { broker: URL_REDACTED }
      );
    });
  });

  describe('missing configuration still fails fast', () => {
    it('throws from the config getters, before any connect attempt, when RABBITMQ_QUEUE is unset', () => {
      const { RABBITMQ_QUEUE: _omitted, ...withoutQueue } = VALID_BROKER_ENV;
      const { config } = withEnv({ ENV: 'dev', ...VALID_DB_ENV, ...withoutQueue });

      expect(() => createCommandPublisher(config)).toThrow(/RABBITMQ_QUEUE/);
      expect(mockedConnect).not.toHaveBeenCalled();
    });

    it('resolves every routing key at build time: a key that cannot be built fails here, not on first publish', () => {
      // Spec 22: the publisher takes a resolver, but createCommandPublisher must still fail fast -
      // a misconfiguration is a start-up error, never a 503 on the first request.
      const brokenRouting = {
        CLOUDAMQP_URL: 'amqps://user:pass@host/vhost',
        CLOUDAMQP_URL_REDACTED: 'amqps://user:****@host/vhost',
        RABBITMQ_EXCHANGE: 'firewall.commands',
        routingKeyFor: (): string => {
          throw new Error('Broker settings do not match ENV=production');
        },
      };

      expect(() => createCommandPublisher(brokenRouting)).toThrow(/do not match ENV/);
      expect(mockedConnect).not.toHaveBeenCalled();
    });

    it('builds the publisher without connecting when the settings are complete', () => {
      const { config } = withEnv({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });

      expect(() => createCommandPublisher(config)).not.toThrow();
      expect(mockedConnect).not.toHaveBeenCalled();
    });
  });

  it('a publisher that started degraded can still be closed cleanly', async () => {
    mockedConnect.mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:1'));
    const { config } = withEnv({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });
    const publisher = createCommandPublisher(config);

    await expect(connectOrStartDegraded(publisher, config.CLOUDAMQP_URL_REDACTED)).resolves.toBe(
      'degraded'
    );
    await expect(publisher.close()).resolves.toBeUndefined();
  });
});
