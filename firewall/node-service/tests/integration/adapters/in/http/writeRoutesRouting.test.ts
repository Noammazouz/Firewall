jest.mock('amqplib', () => ({
  connect: jest.fn(),
}));

import { EventEmitter } from 'events';
import request from 'supertest';
import { Express } from 'express';
import { connect, ChannelModel } from 'amqplib';
import { createCommandPublisher } from '../../../../../src/main/brokerStartup';
import { buildTestApp } from '../../../../fixtures/buildTestApp';
import { BROKER_UNROUTABLE_MESSAGE } from '../../../../../src/adapters/out/messaging/brokerErrorMessages';
import { VALID_BROKER_ENV, VALID_DB_ENV, withEnv } from '../../../../fixtures/env';

const mockedConnect = connect as jest.MockedFunction<typeof connect>;

/**
 * Spec 22 §2 end to end (plan ruling 7): each write route reaches the broker under its own
 * routing key. The REAL publisher, built by main/brokerStartup.ts from the REAL configuration
 * module, runs here; only amqplib's connection is mocked. The prefix comes from configuration
 * (`test`), the suffix from the command type - never from the request.
 */
describe('write routes: routing key per command family', () => {
  let app: Express;
  let channelPublish: jest.Mock;
  let channel: EventEmitter & { waitForConfirms: jest.Mock };

  beforeEach(async () => {
    jest.clearAllMocks();

    channelPublish = jest.fn().mockReturnValue(true);
    channel = Object.assign(new EventEmitter(), {
      assertExchange: jest.fn().mockResolvedValue(undefined),
      publish: channelPublish,
      waitForConfirms: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
    });
    const connection = Object.assign(new EventEmitter(), {
      createConfirmChannel: jest.fn().mockResolvedValue(channel),
      close: jest.fn().mockResolvedValue(undefined),
    });
    mockedConnect.mockResolvedValue(connection as unknown as ChannelModel);

    const { config } = withEnv({ ENV: 'dev', ...VALID_DB_ENV, ...VALID_BROKER_ENV });
    app = buildTestApp(createCommandPublisher(config));
  });

  const CASES = [
    [
      'post',
      '/api/firewall/ips',
      { values: ['1.1.1.1'], mode: 'blacklist' },
      'test.rule.create',
      'create_rules',
    ],
    [
      'post',
      '/api/firewall/domains',
      { values: ['a.example.test'], mode: 'blacklist' },
      'test.rule.create',
      'create_rules',
    ],
    [
      'post',
      '/api/firewall/ports',
      { values: [59001], mode: 'blacklist' },
      'test.rule.create',
      'create_rules',
    ],
    ['delete', '/api/firewall/rules', { ids: [5] }, 'test.rule.delete', 'delete_rules'],
    [
      'patch',
      '/api/firewall/rules/status',
      { ids: [5], active: true },
      'test.rule.status',
      'set_rule_status',
    ],
  ] as const;

  it.each(CASES)(
    '%s %s (body %j) is published to firewall.commands under %s',
    async (method, path, body, routingKey, commandType) => {
      const response = await request(app)
        [method](path)
        .set('X-User-Id', '1')
        .send(body)
        .expect(202);

      expect(channelPublish).toHaveBeenCalledTimes(1);
      const [exchange, key, content, options] = channelPublish.mock.calls[0];
      expect(exchange).toBe(VALID_BROKER_ENV.RABBITMQ_EXCHANGE);
      expect(key).toBe(routingKey);
      const published = JSON.parse((content as Buffer).toString());
      expect(published.command_type).toBe(commandType);
      expect(published.operation_id).toBe(response.body.operation_id);
      expect(options).toMatchObject({ mandatory: true, messageId: response.body.operation_id });
    }
  );
  /**
   * Plan ruling 8 through the whole stack: the broker confirms but first returns the message as
   * unroutable (no queue bound for the key - e.g. an expired binding). The route must answer 503
   * with the fixed message, never 202 for a command that went nowhere.
   */
  it.each(CASES)(
    '%s %s answers 503 when the broker returns the message as unroutable',
    async (method, path, body) => {
      channel.waitForConfirms.mockImplementationOnce(async () => {
        const [, , , options] = channelPublish.mock.calls[0];
        channel.emit('return', { properties: { messageId: options.messageId } });
      });

      const response = await request(app)
        [method](path)
        .set('X-User-Id', '1')
        .send(body)
        .expect(503);

      expect(response.body).toStrictEqual({
        status: 'error',
        code: 'MESSAGE_BROKER_UNAVAILABLE',
        message: BROKER_UNROUTABLE_MESSAGE,
      });
    }
  );
});
