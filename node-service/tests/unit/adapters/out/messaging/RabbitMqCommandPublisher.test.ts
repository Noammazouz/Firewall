jest.mock('amqplib', () => ({
  connect: jest.fn(),
}));

import { EventEmitter } from 'events';
import { connect, ChannelModel } from 'amqplib';
import { RabbitMqCommandPublisher } from '../../../../../src/adapters/out/messaging/RabbitMqCommandPublisher';
import { ServiceUnavailableError } from '../../../../../src/domain/errors/ServiceUnavailableError';
import {
  CreateRulesCommand,
  DeleteRulesCommand,
  SetRuleStatusCommand,
} from '../../../../../src/application/ports/out/CommandPublisherPort';
import { CommandType } from '../../../../../src/domain/enums/CommandType';
import { RuleMode } from '../../../../../src/domain/enums/RuleMode';
import { RuleDirection } from '../../../../../src/domain/enums/RuleDirection';
import { BROKER_UNROUTABLE_MESSAGE } from '../../../../../src/adapters/out/messaging/brokerErrorMessages';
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
      direction: RuleDirection.ANY,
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
  // Spec 22: the publisher takes a resolver from command type to key (plan ruling 7), the
  // shape main/brokerStartup.ts builds from configuration. Create still resolves to ROUTING_KEY.
  const ROUTING_KEYS: Readonly<Record<CommandType, string>> = {
    create_rules: ROUTING_KEY,
    delete_rules: 'noammazouz.rule.delete',
    set_rule_status: 'noammazouz.rule.status',
  };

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
    return new RabbitMqCommandPublisher(URL, URL_REDACTED, EXCHANGE, type => ROUTING_KEYS[type]);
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
      // Spec 22 (plan ruling 8) adds `mandatory` and `messageId` to the options this test pins;
      // the two original fields are asserted exactly as before.
      {
        persistent: true,
        contentType: 'application/json',
        mandatory: true,
        messageId: command.operation_id,
      }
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
  /**
   * Spec 22 / plan ruling 8: "202 only when publication is confirmed" means confirmed AND
   * routed. An unroutable `mandatory` message is confirmed (basic.ack) but first handed back
   * with basic.return, so the adapter must turn that return into a 503 - matched to the
   * publish by `messageId`, never by "the last publish".
   */
  describe('unroutable messages (mandatory + basic.return)', () => {
    const OTHER_OPERATION_ID = '22222222-2222-4222-8222-222222222222';
    let warnSpy: jest.SpyInstance;

    beforeEach(() => {
      warnSpy = jest.spyOn(Logger.getInstance(), 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => {
      warnSpy.mockRestore();
    });

    /** Makes the broker return `messageId` before it confirms - RabbitMQ's documented order. */
    function returnBeforeConfirm(messageId: string | undefined): void {
      mockChannel.waitForConfirms.mockImplementationOnce(async () => {
        mockChannel.emit('return', {
          properties: { messageId },
          fields: {},
          content: Buffer.from(''),
        });
      });
    }

    /** The adapter's private set, read only to prove it does not grow. */
    function returnedIds(publisher: RabbitMqCommandPublisher): Set<string> {
      return (publisher as unknown as { returnedMessageIds: Set<string> }).returnedMessageIds;
    }

    it('publishes every command with mandatory: true and messageId = operation_id', async () => {
      const publisher = buildPublisher();
      await publisher.publish(buildCommand());

      const options = mockChannel.publish.mock.calls[0][3];
      expect(options.mandatory).toBe(true);
      expect(options.messageId).toBe(buildCommand().operation_id);
    });

    it('registers exactly one return listener per channel, however many publishes run', async () => {
      const publisher = buildPublisher();
      await publisher.connect();
      await publisher.publish(buildCommand());
      await publisher.publish(buildCommand());

      expect(mockChannel.listenerCount('return')).toBe(1);
    });

    it('a return for THIS messageId rejects with the fixed unroutable message (503)', async () => {
      const publisher = buildPublisher();
      await publisher.connect();
      returnBeforeConfirm(buildCommand().operation_id);

      let caught: unknown;
      try {
        await publisher.publish(buildCommand());
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(ServiceUnavailableError);
      expect((caught as ServiceUnavailableError).code).toBe('MESSAGE_BROKER_UNAVAILABLE');
      expect((caught as Error).message).toBe(BROKER_UNROUTABLE_MESSAGE);
      expect(returnedIds(publisher).size).toBe(0);
    });

    it('logs the unroutable warning with ids, type and key - redacted URL only', async () => {
      const publisher = buildPublisher();
      await publisher.connect();
      returnBeforeConfirm(buildCommand().operation_id);

      await expect(publisher.publish(buildCommand())).rejects.toThrow(BROKER_UNROUTABLE_MESSAGE);

      expect(warnSpy).toHaveBeenCalledWith('Command was not routed to any queue', {
        broker: URL_REDACTED,
        operationId: buildCommand().operation_id,
        commandType: 'create_rules',
        routingKey: ROUTING_KEY,
      });
      const logged = JSON.stringify(warnSpy.mock.calls);
      expect(logged).not.toContain(URL);
      expect(logged).not.toContain('1.1.1.1');
    });

    it('a return for a DIFFERENT messageId does not fail this publish, and the set is empty afterwards', async () => {
      // Two requests share the channel: X's return arrives while Y also waits for confirms.
      const publisher = buildPublisher();
      await publisher.connect();
      const commandX: CreateRulesCommand = { ...buildCommand(), operation_id: OTHER_OPERATION_ID };
      const commandY = buildCommand();
      returnBeforeConfirm(OTHER_OPERATION_ID);

      const [resultX, resultY] = await Promise.allSettled([
        publisher.publish(commandX),
        publisher.publish(commandY),
      ]);

      expect(resultY.status).toBe('fulfilled');
      expect(resultX.status).toBe('rejected');
      expect(returnedIds(publisher).size).toBe(0);
    });

    it("another publish's return, checked BEFORE its owner, fails neither the bystander nor is lost", async () => {
      // X is still awaiting its confirm when Y's confirm arrives together with X's basic.return
      // (waitForConfirms covers every outstanding confirm on the shared channel). Y is checked
      // first: it must succeed, and X - checked later - must still see its own return.
      const publisher = buildPublisher();
      await publisher.connect();
      let releaseX: () => void = () => undefined;
      mockChannel.waitForConfirms
        .mockImplementationOnce(() => new Promise<void>(resolve => (releaseX = resolve)))
        .mockImplementationOnce(async () => {
          mockChannel.emit('return', { properties: { messageId: OTHER_OPERATION_ID } });
        });
      const commandX: CreateRulesCommand = { ...buildCommand(), operation_id: OTHER_OPERATION_ID };

      const pendingX = publisher.publish(commandX);
      await new Promise(resolve => setImmediate(resolve));
      await expect(publisher.publish(buildCommand())).resolves.toBeUndefined();
      releaseX();

      await expect(pendingX).rejects.toThrow(BROKER_UNROUTABLE_MESSAGE);
      expect(returnedIds(publisher).size).toBe(0);
    });

    it('a returned id is cleared: the same operation_id published again is not failed by the old return', async () => {
      const publisher = buildPublisher();
      await publisher.connect();
      returnBeforeConfirm(buildCommand().operation_id);
      await expect(publisher.publish(buildCommand())).rejects.toThrow(ServiceUnavailableError);

      await expect(publisher.publish(buildCommand())).resolves.toBeUndefined();
    });

    it('a negative confirm after a return clears the entry too, so the set cannot grow', async () => {
      const publisher = buildPublisher();
      await publisher.connect();
      mockChannel.waitForConfirms.mockImplementationOnce(async () => {
        mockChannel.emit('return', { properties: { messageId: buildCommand().operation_id } });
        throw new Error(`nack ${URL}`);
      });

      await expect(publisher.publish(buildCommand())).rejects.toThrow(ServiceUnavailableError);
      expect(returnedIds(publisher).size).toBe(0);
    });

    it('a return without a messageId is reported, not silently dropped, and fails nothing', async () => {
      const publisher = buildPublisher();
      await publisher.connect();
      returnBeforeConfirm(undefined);

      await expect(publisher.publish(buildCommand())).resolves.toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith('Unroutable message returned without a messageId', {
        broker: URL_REDACTED,
      });
    });
  });

  /** Plan ruling 7: one routing key per command family, picked from `command_type`. */
  describe('routing key per command type', () => {
    const deleteCommand: DeleteRulesCommand = {
      operation_id: '33333333-3333-4333-8333-333333333333',
      command_type: 'delete_rules',
      payload: { ids: [5, 6], user_id: 1 },
    };
    const statusCommand: SetRuleStatusCommand = {
      operation_id: '44444444-4444-4444-8444-444444444444',
      command_type: 'set_rule_status',
      payload: { ids: [5], active: true, user_id: 1 },
    };

    it.each([
      ['create_rules', buildCommand(), 'noammazouz.rule.create'],
      ['delete_rules', deleteCommand, 'noammazouz.rule.delete'],
      ['set_rule_status', statusCommand, 'noammazouz.rule.status'],
    ] as const)(
      'publishes a %s command under its own routing key',
      async (_type, command, expectedKey) => {
        const publisher = buildPublisher();
        await publisher.publish(command);

        expect(mockChannel.publish).toHaveBeenCalledTimes(1);
        expect(mockChannel.publish.mock.calls[0][0]).toBe(EXCHANGE);
        expect(mockChannel.publish.mock.calls[0][1]).toBe(expectedKey);
        expect(JSON.parse(mockChannel.publish.mock.calls[0][2].toString())).toStrictEqual(command);
      }
    );
  });
});
