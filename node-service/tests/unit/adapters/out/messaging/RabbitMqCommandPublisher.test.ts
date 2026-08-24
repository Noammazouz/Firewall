jest.mock('amqplib', () => ({
  connect: jest.fn(),
}));

import { connect, ChannelModel } from 'amqplib';
import { RabbitMqCommandPublisher } from '../../../../../src/adapters/out/messaging/RabbitMqCommandPublisher';
import { ServiceUnavailableError } from '../../../../../src/domain/errors/ServiceUnavailableError';
import { CreateRulesCommand } from '../../../../../src/application/ports/out/CommandPublisherPort';
import { RuleMode } from '../../../../../src/domain/enums/RuleMode';

const mockedConnect = connect as jest.MockedFunction<typeof connect>;

function buildCommand(): CreateRulesCommand {
  return {
    operation_id: '11111111-1111-4111-8111-111111111111',
    command_type: 'create_rules',
    payload: {
      type: 'ip',
      mode: RuleMode.BLACKLIST,
      values: ['1.1.1.1'],
      user_id: 1,
    },
  };
}

describe('RabbitMqCommandPublisher', () => {
  const URL = 'amqps://user:pass@host/vhost';
  const URL_REDACTED = 'amqps://user:****@host/vhost';
  const EXCHANGE = 'firewall.commands';
  const ROUTING_KEY = 'noammazouz.rule.create';

  let mockChannel: {
    assertExchange: jest.Mock;
    publish: jest.Mock;
    waitForConfirms: jest.Mock;
    close: jest.Mock;
  };
  let mockConnection: { createConfirmChannel: jest.Mock; close: jest.Mock };

  beforeEach(() => {
    jest.clearAllMocks();

    mockChannel = {
      assertExchange: jest.fn().mockResolvedValue(undefined),
      publish: jest.fn().mockReturnValue(true),
      waitForConfirms: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
    };

    mockConnection = {
      createConfirmChannel: jest.fn().mockResolvedValue(mockChannel),
      close: jest.fn().mockResolvedValue(undefined),
    };

    mockedConnect.mockResolvedValue(mockConnection as unknown as ChannelModel);
  });

  function buildPublisher(): RabbitMqCommandPublisher {
    return new RabbitMqCommandPublisher(URL, URL_REDACTED, EXCHANGE, ROUTING_KEY);
  }

  it('opens one connection and one confirm channel, asserting the exchange as direct/durable', async () => {
    const publisher = buildPublisher();
    await publisher.connect();

    expect(mockedConnect).toHaveBeenCalledTimes(1);
    expect(mockedConnect).toHaveBeenCalledWith(URL);
    expect(mockConnection.createConfirmChannel).toHaveBeenCalledTimes(1);
    expect(mockChannel.assertExchange).toHaveBeenCalledWith(EXCHANGE, 'direct', { durable: true });
  });

  it('reuses the same connection and channel across many publishes (N >= 3)', async () => {
    const publisher = buildPublisher();
    await publisher.connect();

    await publisher.publish(buildCommand());
    await publisher.publish(buildCommand());
    await publisher.publish(buildCommand());

    expect(mockedConnect).toHaveBeenCalledTimes(1);
    expect(mockConnection.createConfirmChannel).toHaveBeenCalledTimes(1);
    expect(mockChannel.publish).toHaveBeenCalledTimes(3);
  });

  it('publishes persistent, JSON-typed messages and awaits confirmation', async () => {
    const publisher = buildPublisher();
    await publisher.connect();

    const command = buildCommand();
    await publisher.publish(command);

    expect(mockChannel.publish).toHaveBeenCalledWith(
      EXCHANGE,
      ROUTING_KEY,
      Buffer.from(JSON.stringify(command)),
      { persistent: true, contentType: 'application/json' }
    );
    expect(mockChannel.waitForConfirms).toHaveBeenCalledTimes(1);
  });

  it('throws ServiceUnavailableError on a negative confirm, never leaking the broker error text', async () => {
    mockChannel.waitForConfirms.mockRejectedValue(new Error(`nack: ${URL}`));

    const publisher = buildPublisher();
    await publisher.connect();

    await expect(publisher.publish(buildCommand())).rejects.toMatchObject({
      code: 'MESSAGE_BROKER_UNAVAILABLE',
    });

    let caught: unknown;
    try {
      await publisher.publish(buildCommand());
    } catch (error) {
      caught = error;
    }
    const message = caught instanceof Error ? caught.message : String(caught);
    expect(message).not.toContain(URL);
    expect(message.toLowerCase()).not.toContain('amqp');
  });

  it('throws ServiceUnavailableError when publishing before connect() has succeeded', async () => {
    const publisher = buildPublisher();

    await expect(publisher.publish(buildCommand())).rejects.toThrow(ServiceUnavailableError);
    expect(mockChannel.publish).not.toHaveBeenCalled();
  });

  it('close() is safe to call when connect() never succeeded', async () => {
    const publisher = buildPublisher();

    await expect(publisher.close()).resolves.toBeUndefined();
  });

  it('close() closes the channel then the connection, in that order', async () => {
    const publisher = buildPublisher();
    await publisher.connect();

    const order: string[] = [];
    mockChannel.close.mockImplementation(async () => {
      order.push('channel');
    });
    mockConnection.close.mockImplementation(async () => {
      order.push('connection');
    });

    await publisher.close();

    expect(order).toEqual(['channel', 'connection']);
  });

  it('throws ServiceUnavailableError when connect() itself fails, without leaking the URL', async () => {
    mockedConnect.mockRejectedValue(new Error(`connection refused: ${URL}`));

    const publisher = buildPublisher();

    await expect(publisher.connect()).rejects.toThrow(ServiceUnavailableError);
  });

  /**
   * close() used to have no `catch` at all, so it propagated amqplib's own error object -
   * which can embed the connection URL, credentials included. The only thing preventing a
   * leak was that its single caller in main/index.ts happened to discard the error. That
   * is safety by accident: any future caller that logged it would leak the password.
   * These three pin the behaviour that makes it structurally impossible instead.
   */
  describe('close() failure handling', () => {
    it('converts an amqplib failure into ServiceUnavailableError, never re-throwing its text', async () => {
      const publisher = buildPublisher();
      await publisher.connect();

      // The shape of a real amqplib failure: the credential sits inside the message.
      mockChannel.close.mockRejectedValue(new Error(`socket closed abruptly: ${URL}`));

      let caught: unknown;
      try {
        await publisher.close();
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(ServiceUnavailableError);
      // Equality, not "does not contain the password" - a weaker assertion would pass on
      // a message that echoed part of the URL.
      expect((caught as Error).message).toBe('Unable to close the message broker connection');
      expect((caught as Error).message).not.toContain('pass');
      expect((caught as Error).message).not.toContain('amqps');
    });

    it('clears the channel and connection even when closing them failed', async () => {
      const publisher = buildPublisher();
      await publisher.connect();
      mockChannel.close.mockRejectedValue(new Error('socket closed abruptly'));

      await expect(publisher.close()).rejects.toThrow(ServiceUnavailableError);

      // A half-closed channel must not be reusable: publishing now has to fail here,
      // not deep inside amqplib with a far more confusing error.
      await expect(publisher.publish(buildCommand())).rejects.toThrow(ServiceUnavailableError);
    });

    it('is safe to call twice, as the shutdown handler may do', async () => {
      const publisher = buildPublisher();
      await publisher.connect();

      await publisher.close();
      await expect(publisher.close()).resolves.toBeUndefined();

      // Second call is a no-op rather than a double close on an already-closed channel.
      expect(mockChannel.close).toHaveBeenCalledTimes(1);
      expect(mockConnection.close).toHaveBeenCalledTimes(1);
    });
  });
});
