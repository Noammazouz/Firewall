jest.mock('amqplib', () => ({
  connect: jest.fn(),
}));

import { EventEmitter } from 'events';
import { connect, ChannelModel } from 'amqplib';
import { RabbitMqCommandPublisher } from '../../../../../src/adapters/out/messaging/RabbitMqCommandPublisher';
import { CommandType } from '../../../../../src/domain/enums/CommandType';
import { RuleMode } from '../../../../../src/domain/enums/RuleMode';
import { RuleDirection } from '../../../../../src/domain/enums/RuleDirection';
import { CreateRulesCommand } from '../../../../../src/application/ports/out/CommandPublisherPort';
import { Logger } from '../../../../../src/main/Logger';

/**
 * Spec 34: two reconnect paths of the publisher that RabbitMqCommandPublisher.test.ts leaves
 * unexercised - a late event from a channel we already replaced (the channel twin of the
 * existing "late event from a replaced connection" case), and the old connection refusing
 * to close once its channel is lost.
 */
const mockedConnect = connect as jest.MockedFunction<typeof connect>;

const URL = 'amqps://user:pass@host/vhost';
const URL_REDACTED = 'amqps://user:****@host/vhost';
const ROUTING_KEYS: Readonly<Record<CommandType, string>> = {
  create_rules: 'noammazouz.rule.create',
  delete_rules: 'noammazouz.rule.delete',
  set_rule_status: 'noammazouz.rule.status',
};

type MockChannel = EventEmitter & {
  assertExchange: jest.Mock;
  publish: jest.Mock;
  waitForConfirms: jest.Mock;
  close: jest.Mock;
};
type MockConnection = EventEmitter & { createConfirmChannel: jest.Mock; close: jest.Mock };

function buildChannel(): MockChannel {
  return Object.assign(new EventEmitter(), {
    assertExchange: jest.fn().mockResolvedValue(undefined),
    publish: jest.fn().mockReturnValue(true),
    waitForConfirms: jest.fn().mockResolvedValue(undefined),
    close: jest.fn().mockResolvedValue(undefined),
  });
}

function buildConnection(channel: MockChannel): MockConnection {
  return Object.assign(new EventEmitter(), {
    createConfirmChannel: jest.fn().mockResolvedValue(channel),
    close: jest.fn().mockResolvedValue(undefined),
  });
}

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

describe('RabbitMqCommandPublisher - lost channel handling (spec 34)', () => {
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    warnSpy = jest.spyOn(Logger.getInstance(), 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  function buildPublisher(): RabbitMqCommandPublisher {
    return new RabbitMqCommandPublisher(URL, URL_REDACTED, 'firewall.commands', t => ROUTING_KEYS[t]);
  }

  it('a late close from a replaced channel does not drop the new channel', async () => {
    const oldChannel = buildChannel();
    const oldConnection = buildConnection(oldChannel);
    const newChannel = buildChannel();
    const newConnection = buildConnection(newChannel);
    mockedConnect
      .mockResolvedValueOnce(oldConnection as unknown as ChannelModel)
      .mockResolvedValueOnce(newConnection as unknown as ChannelModel);
    const publisher = buildPublisher();
    await publisher.connect();
    oldChannel.emit('close');
    await publisher.publish(buildCommand());
    expect(mockedConnect).toHaveBeenCalledTimes(2);

    oldChannel.emit('close');
    await publisher.publish(buildCommand());

    expect(mockedConnect).toHaveBeenCalledTimes(2);
    expect(newChannel.publish).toHaveBeenCalledTimes(2);
    expect(newConnection.close).not.toHaveBeenCalled();
  });

  it('warns, without the broker error text, when the connection of a lost channel will not close', async () => {
    const channel = buildChannel();
    const connection = buildConnection(channel);
    connection.close.mockRejectedValue(new Error(`socket closed ${URL} hunter2-password`));
    mockedConnect.mockResolvedValue(connection as unknown as ChannelModel);
    const publisher = buildPublisher();
    await publisher.connect();

    channel.emit('close');
    await new Promise(resolve => setImmediate(resolve));

    expect(warnSpy).toHaveBeenCalledWith('Failed to close a stale message broker connection', {
      broker: URL_REDACTED,
    });
    expect(JSON.stringify(warnSpy.mock.calls)).not.toContain('hunter2-password');
  });
});
