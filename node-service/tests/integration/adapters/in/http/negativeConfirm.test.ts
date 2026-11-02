jest.mock('amqplib', () => ({
  connect: jest.fn(),
}));

import { EventEmitter } from 'events';
import request from 'supertest';
import { Express } from 'express';
import { connect, ChannelModel } from 'amqplib';
import { createServer } from '../../../../../src/adapters/in/http/server';
import { createFirewallRoutes } from '../../../../../src/adapters/in/http/routes/firewallRoutes';
import { InMemoryRuleRepository } from '../../../../../src/adapters/out/persistence/InMemoryRuleRepository';
import { RabbitMqCommandPublisher } from '../../../../../src/adapters/out/messaging/RabbitMqCommandPublisher';
import { PublishIpRulesUseCase } from '../../../../../src/application/use-cases/PublishIpRulesUseCase';
import { AddDomainRulesUseCase } from '../../../../../src/application/use-cases/AddDomainRulesUseCase';
import { AddPortRulesUseCase } from '../../../../../src/application/use-cases/AddPortRulesUseCase';
import { RemoveRulesUseCase } from '../../../../../src/application/use-cases/RemoveRulesUseCase';
import { GetRulesUseCase } from '../../../../../src/application/use-cases/GetRulesUseCase';
import { UpdateRuleStatusUseCase } from '../../../../../src/application/use-cases/UpdateRuleStatusUseCase';
import { IpController } from '../../../../../src/adapters/in/http/controllers/IpController';
import { DomainController } from '../../../../../src/adapters/in/http/controllers/DomainController';
import { PortController } from '../../../../../src/adapters/in/http/controllers/PortController';
import { RulesController } from '../../../../../src/adapters/in/http/controllers/RulesController';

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
      'noammazouz.rule.create'
    );
    await publisher.connect();

    const repository = new InMemoryRuleRepository();
    app = createServer(
      createFirewallRoutes(
        new IpController(new PublishIpRulesUseCase(publisher)),
        new DomainController(new AddDomainRulesUseCase(repository)),
        new PortController(new AddPortRulesUseCase(repository)),
        new RulesController(
          new RemoveRulesUseCase(repository),
          new GetRulesUseCase(repository),
          new UpdateRuleStatusUseCase(repository)
        )
      )
    );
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
