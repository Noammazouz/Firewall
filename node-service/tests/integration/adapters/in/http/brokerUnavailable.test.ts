jest.mock('amqplib', () => ({
  connect: jest.fn(),
}));

import request from 'supertest';
import { Express } from 'express';
import { connect } from 'amqplib';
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
import { connectOrStartDegraded } from '../../../../../src/main/brokerStartup';

const mockedConnect = connect as jest.MockedFunction<typeof connect>;

/**
 * Spec 15 (Project 8, Task 4): "use unavailable RabbitMQ configuration in Node.js and verify
 * the API returns 503 instead of 202." The REAL adapter runs here; only amqplib is mocked,
 * and its connect() always rejects with an error that embeds the URL and password.
 */
describe('POST /api/firewall/ips - broker unavailable (degraded start)', () => {
  const URL = 'amqps://nobody:hunter2-password@broker.invalid/none';
  const URL_REDACTED = 'amqps://nobody:****@broker.invalid/none';
  let app: Express;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockedConnect.mockRejectedValue(new Error(`connect ECONNREFUSED ${URL}`));

    const publisher = new RabbitMqCommandPublisher(
      URL,
      URL_REDACTED,
      'firewall.commands',
      'noammazouz.rule.create'
    );
    // The startup path: the failed connect must not stop the app being built and served.
    await connectOrStartDegraded(publisher, URL_REDACTED);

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

  it('answers 503 MESSAGE_BROKER_UNAVAILABLE, with no broker detail in the body', async () => {
    const response = await request(app)
      .post('/api/firewall/ips')
      .set('X-User-Id', '1')
      .send({ values: ['1.1.1.1'], mode: 'blacklist' });

    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      status: 'error',
      code: 'MESSAGE_BROKER_UNAVAILABLE',
      message: 'Unable to connect to the message broker',
    });

    const text = JSON.stringify(response.body).toLowerCase();
    expect(text).not.toContain('amqp');
    expect(text).not.toContain('hunter2');
    expect(text).not.toContain('broker.invalid');
    expect(text).not.toContain('econnrefused');
    expect(text).not.toContain(' at ');
  });
});
