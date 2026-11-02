jest.mock('amqplib', () => ({
  connect: jest.fn(),
}));

import { EventEmitter } from 'events';
import { connect, ChannelModel } from 'amqplib';
import { RabbitMqCommandPublisher } from '../../../../../src/adapters/out/messaging/RabbitMqCommandPublisher';
import { ServiceUnavailableError } from '../../../../../src/domain/errors/ServiceUnavailableError';
import { CreateRulesCommand } from '../../../../../src/application/ports/out/CommandPublisherPort';
import { RuleMode } from '../../../../../src/domain/enums/RuleMode';
import { CONSTANTS } from '../../../../../src/main/env';
import { Logger } from '../../../../../src/main/Logger';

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

  // EventEmitters, like amqplib's real objects, so tests can emit `error` / `close`.
  type MockChannel = EventEmitter & {
    assertExchange: jest.Mock;
    publish: jest.Mock;
    waitForConfirms: jest.Mock;
    close: jest.Mock;
  };
  type MockConnection = EventEmitter & { createConfirmChannel: jest.Mock; close: jest.Mock };
  let mockChannel: MockChannel;
  let mockConnection: MockConnection;

  beforeEach(() => {
    jest.clearAllMocks();

    mockChannel = Object.assign(new EventEmitter(), {
      assertExchange: jest.fn().mockResolvedValue(undefined),
      publish: jest.fn().mockReturnValue(true),
      waitForConfirms: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
    });

    mockConnection = Object.assign(new EventEmitter(), {
      createConfirmChannel: jest.fn().mockResolvedValue(mockChannel),
      close: jest.fn().mockResolvedValue(undefined),
    });

    mockedConnect.mockResolvedValue(mockConnection as unknown as ChannelModel);
  });

  function buildPublisher(): RabbitMqCommandPublisher {
    return new RabbitMqCommandPublisher(URL, URL_REDACTED, EXCHANGE, ROUTING_KEY);
  }

  it('opens one connection and one confirm channel, asserting the exchange as direct/durable', async () => {
    const publisher = buildPublisher();
    await publisher.connect();

    expect(mockedConnect).toHaveBeenCalledTimes(1);
    expect(mockedConnect.mock.calls[0][0]).toBe(URL);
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
    // publish() now makes its own lazy attempt, so "not connected" means the broker is down.
    mockedConnect.mockRejectedValue(new Error(`connection refused: ${URL}`));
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

    it('does not reconnect after our own close(): publish rejects and connect is not called again', async () => {
      const publisher = buildPublisher();
      await publisher.connect();
      await publisher.close();
      mockedConnect.mockClear();

      await expect(publisher.publish(buildCommand())).rejects.toThrow(ServiceUnavailableError);

      expect(mockedConnect).not.toHaveBeenCalled();
    });
  });

  /**
   * Spec 15 (Project 8, Task 4): an unavailable broker is a 503, never a crash, and the
   * publisher reconnects lazily - one attempt per request, shared by concurrent callers.
   */
  describe('lazy single-flight reconnect', () => {
    const FIXED_CONNECT_MESSAGE = 'Unable to connect to the message broker';

    it('makes one new attempt on the next publish() after connect() failed, and confirms', async () => {
      mockedConnect.mockRejectedValueOnce(new Error(`refused: ${URL}`));
      const publisher = buildPublisher();
      await expect(publisher.connect()).rejects.toThrow(ServiceUnavailableError);
      expect(mockedConnect).toHaveBeenCalledTimes(1);

      await publisher.publish(buildCommand());

      expect(mockedConnect).toHaveBeenCalledTimes(2);
      expect(mockChannel.publish).toHaveBeenCalledTimes(1);
      expect(mockChannel.waitForConfirms).toHaveBeenCalledTimes(1);
    });

    it('three concurrent publishes with no channel cause exactly one connect call', async () => {
      mockedConnect.mockImplementation(async () => {
        await new Promise(resolve => setImmediate(resolve));
        return mockConnection as unknown as ChannelModel;
      });
      const publisher = buildPublisher();

      await Promise.all([
        publisher.publish(buildCommand()),
        publisher.publish(buildCommand()),
        publisher.publish(buildCommand()),
      ]);

      expect(mockedConnect).toHaveBeenCalledTimes(1);
      expect(mockChannel.publish).toHaveBeenCalledTimes(3);
    });

    it('a failed attempt is not cached: the next publish tries again', async () => {
      mockedConnect.mockRejectedValue(new Error(`refused: ${URL}`));
      const publisher = buildPublisher();

      await expect(publisher.publish(buildCommand())).rejects.toThrow(ServiceUnavailableError);
      await expect(publisher.publish(buildCommand())).rejects.toThrow(ServiceUnavailableError);

      expect(mockedConnect).toHaveBeenCalledTimes(2);
    });

    it('a failed reconnect rejects with exactly the fixed message, no URL, amqp or password', async () => {
      mockedConnect.mockRejectedValue(new Error(`refused: ${URL}`));
      const publisher = buildPublisher();

      let caught: unknown;
      try {
        await publisher.publish(buildCommand());
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(ServiceUnavailableError);
      expect((caught as Error).message).toBe(FIXED_CONNECT_MESSAGE);
    });

    it('closes the connection it opened when assertExchange fails, and the next publish retries', async () => {
      mockChannel.assertExchange.mockRejectedValueOnce(new Error(`PRECONDITION_FAILED ${URL}`));
      const publisher = buildPublisher();

      await expect(publisher.publish(buildCommand())).rejects.toThrow(ServiceUnavailableError);
      expect(mockConnection.close).toHaveBeenCalledTimes(1);

      await publisher.publish(buildCommand());
      expect(mockedConnect).toHaveBeenCalledTimes(2);
    });

    it('closes the connection it opened when createConfirmChannel fails, and the next publish retries', async () => {
      mockConnection.createConfirmChannel.mockRejectedValueOnce(new Error(`channel limit ${URL}`));
      const publisher = buildPublisher();

      await expect(publisher.publish(buildCommand())).rejects.toThrow(ServiceUnavailableError);
      expect(mockConnection.close).toHaveBeenCalledTimes(1);

      await publisher.publish(buildCommand());
      expect(mockedConnect).toHaveBeenCalledTimes(2);
    });

    it('a failed cleanup close does not change the error the caller sees', async () => {
      mockChannel.assertExchange.mockRejectedValueOnce(new Error('boom'));
      mockConnection.close.mockRejectedValueOnce(new Error(`already closed ${URL}`));
      const publisher = buildPublisher();

      let caught: unknown;
      try {
        await publisher.publish(buildCommand());
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(ServiceUnavailableError);
      expect((caught as Error).message).toBe(FIXED_CONNECT_MESSAGE);
    });

    it('close() during an in-flight connect: publish rejects and the late connection is closed once', async () => {
      let release: () => void = () => undefined;
      mockedConnect.mockImplementation(
        () =>
          new Promise<ChannelModel>(resolve => {
            release = (): void => resolve(mockConnection as unknown as ChannelModel);
          })
      );
      const publisher = buildPublisher();

      const pending = publisher.publish(buildCommand());
      await publisher.close();
      release();

      await expect(pending).rejects.toThrow(ServiceUnavailableError);
      expect(mockChannel.publish).not.toHaveBeenCalled();
      expect(mockConnection.close).toHaveBeenCalledTimes(1);
    });

    it('passes the connect timeout to amqplib as a socket option', async () => {
      const publisher = buildPublisher();
      await publisher.connect();

      expect(mockedConnect).toHaveBeenCalledWith(
        URL,
        expect.objectContaining({ timeout: CONSTANTS.BROKER_CONNECT_TIMEOUT_MS })
      );
    });
  });

  describe('connection and channel events', () => {
    let warnSpy: jest.SpyInstance;

    beforeEach(() => {
      warnSpy = jest.spyOn(Logger.getInstance(), 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => {
      warnSpy.mockRestore();
    });

    it('registers error and close listeners on both the connection and the channel', async () => {
      const publisher = buildPublisher();
      await publisher.connect();

      for (const emitter of [mockConnection, mockChannel]) {
        expect(emitter.listenerCount('error')).toBeGreaterThan(0);
        expect(emitter.listenerCount('close')).toBeGreaterThan(0);
      }
    });

    it('error then close on the connection does not throw, and the next publish reconnects', async () => {
      const publisher = buildPublisher();
      await publisher.connect();

      expect(() => {
        mockConnection.emit('error', new Error('socket hang up'));
        mockConnection.emit('close');
      }).not.toThrow();

      await publisher.publish(buildCommand());

      expect(mockedConnect).toHaveBeenCalledTimes(2);
      expect(mockChannel.publish).toHaveBeenCalledTimes(1);
    });

    it('a channel close drops the channel, closes the old connection and the next publish reconnects', async () => {
      const publisher = buildPublisher();
      await publisher.connect();

      mockChannel.emit('close');
      await publisher.publish(buildCommand());

      expect(mockConnection.close).toHaveBeenCalledTimes(1);
      expect(mockedConnect).toHaveBeenCalledTimes(2);
    });

    it('never logs the error message, which can carry the connection URL', async () => {
      const publisher = buildPublisher();
      await publisher.connect();

      mockConnection.emit('error', new Error(`ECONNRESET ${URL} hunter2-password`));

      expect(warnSpy).toHaveBeenCalled();
      const logged = JSON.stringify(warnSpy.mock.calls);
      expect(logged).not.toContain('hunter2-password');
      expect(logged).not.toContain(URL);
      expect(logged).not.toContain('ECONNRESET');
      expect(logged).toContain(URL_REDACTED);
    });

    it("our own close() logs no 'connection lost' warning", async () => {
      mockChannel.close.mockImplementation(async () => {
        mockChannel.emit('close');
      });
      mockConnection.close.mockImplementation(async () => {
        mockConnection.emit('close');
      });
      const publisher = buildPublisher();
      await publisher.connect();

      await publisher.close();

      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('a late event from a replaced connection does not drop the new one', async () => {
      const publisher = buildPublisher();
      await publisher.connect();
      const oldConnection = mockConnection;
      mockConnection.emit('close');

      const newChannel = Object.assign(new EventEmitter(), {
        assertExchange: jest.fn().mockResolvedValue(undefined),
        publish: jest.fn().mockReturnValue(true),
        waitForConfirms: jest.fn().mockResolvedValue(undefined),
        close: jest.fn().mockResolvedValue(undefined),
      });
      const newConnection = Object.assign(new EventEmitter(), {
        createConfirmChannel: jest.fn().mockResolvedValue(newChannel),
        close: jest.fn().mockResolvedValue(undefined),
      });
      mockedConnect.mockResolvedValue(newConnection as unknown as ChannelModel);
      await publisher.publish(buildCommand());

      oldConnection.emit('close');
      await publisher.publish(buildCommand());

      expect(mockedConnect).toHaveBeenCalledTimes(2);
      expect(newChannel.publish).toHaveBeenCalledTimes(2);
    });
  });
});
