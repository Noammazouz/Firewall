jest.mock('amqplib', () => ({
  connect: jest.fn(),
}));

import { EventEmitter } from 'events';
import request from 'supertest';
import { Express } from 'express';
import { connect, ChannelModel } from 'amqplib';
import { RabbitMqCommandPublisher } from '../../../../../src/adapters/out/messaging/RabbitMqCommandPublisher';
import { buildTestApp } from '../../../../fixtures/buildTestApp';

const mockedConnect = connect as jest.MockedFunction<typeof connect>;

/**
 * Task 5 bullet 4, third case: the REAL adapter whose broker connection works but whose publisher
 * confirm comes back negative. The message was not accepted by the broker, so the API must answer
 * 503 and never 202 - a 202 here would tell the client a command is queued when it is not.
 */
describe('POST /api/firewall/ips - negative publisher confirm', () => {
  const URL = 'amqps://nobody:hunter2-password@broker.invalid/none';
  const URL_REDACTED = 'amqps://nobody:****@broker.invalid/none';
  let app: Express;
  let publishCalls: jest.Mock;

  beforeEach(async () => {
    jest.clearAllMocks();

    publishCalls = jest.fn().mockReturnValue(true);
    const channel = Object.assign(new EventEmitter(), {
      assertExchange: jest.fn().mockResolvedValue(undefined),
      publish: publishCalls,
      waitForConfirms: jest.fn().mockRejectedValue(new Error(`nack from ${URL}`)),
      close: jest.fn().mockResolvedValue(undefined),
    });
    const connection = Object.assign(new EventEmitter(), {
      createConfirmChannel: jest.fn().mockResolvedValue(channel),
      close: jest.fn().mockResolvedValue(undefined),
    });
    mockedConnect.mockResolvedValue(connection as unknown as ChannelModel);

    const publisher = new RabbitMqCommandPublisher(
      URL,
      URL_REDACTED,
      'firewall.commands',
      // Spec 22: the publisher takes a routing-key resolver; POST /ips resolves to the same key.
      () => 'noammazouz.rule.create'
    );
    await publisher.connect();

    app = buildTestApp(publisher);
  });

  it('answers 503 MESSAGE_BROKER_UNAVAILABLE, never 202, and leaks nothing', async () => {
    const response = await request(app)
      .post('/api/firewall/ips')
      .set('X-User-Id', '1')
      .send({ values: ['1.1.1.1'], mode: 'blacklist' });

    // Positive control: the adapter really tried to publish, so the 503 comes from the confirm.
    expect(publishCalls).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      status: 'error',
      code: 'MESSAGE_BROKER_UNAVAILABLE',
      message: expect.any(String),
    });
    expect(response.body.operation_id).toBeUndefined();

    const text = JSON.stringify(response.body).toLowerCase();
    expect(text).not.toContain('amqp');
    expect(text).not.toContain('hunter2');
    expect(text).not.toContain('broker.invalid');
    expect(text).not.toContain('nack');
  });
});
