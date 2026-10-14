import request from 'supertest';
import { Express } from 'express';
import { createServer } from '../../../../../src/adapters/in/http/server';
import { createFirewallRoutes } from '../../../../../src/adapters/in/http/routes/firewallRoutes';
import { InMemoryRuleRepository } from '../../../../../src/adapters/out/persistence/InMemoryRuleRepository';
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
import { RuleMode } from '../../../../../src/domain/enums/RuleMode';
import { FakeCommandPublisher } from '../../../../fixtures/FakeCommandPublisher';

/**
 * Project 7, Task 5 - the Node half. These tests exercise `POST /api/firewall/ips` end to end
 * through the real Express app, controller, Zod schema, use case and error handler, with only
 * the `CommandPublisherPort` replaced by a recording double. Nothing here opens a connection,
 * so the whole file runs with no broker URL configured at all.
 *
 * Every "nothing is published" assertion is meaningful ONLY because the happy-path test below
 * asserts the same recorder saw exactly one command. Without that positive control a recorder
 * that is never wired in would satisfy every negative test.
 */

const ENDPOINT = '/api/firewall/ips';
const USER_ID = 1;
const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('POST /api/firewall/ips - publishing contract (brief Task 5, Node half)', () => {
  let app: Express;
  let publisher: FakeCommandPublisher;

  beforeEach(() => {
    publisher = new FakeCommandPublisher();

    // The rest of the router is built from in-memory collaborators; none of it is exercised
    // here, but createFirewallRoutes needs all four controllers.
    const repository = new InMemoryRuleRepository();
    const routes = createFirewallRoutes(
      new IpController(new PublishIpRulesUseCase(publisher)),
      new DomainController(new AddDomainRulesUseCase(repository)),
      new PortController(new AddPortRulesUseCase(repository)),
      new RulesController(
        new RemoveRulesUseCase(repository),
        new GetRulesUseCase(repository),
        new UpdateRuleStatusUseCase(repository)
      )
    );

    app = createServer(routes);
  });

  /**
   * POSTs to the endpoint with a valid X-User-Id unless the caller overrides it. Pass `null`
   * to omit the header entirely - `undefined` would trigger the default and silently send a
   * valid user, which would make the missing-header test pass for the wrong reason.
   */
  function postIps(body: unknown, userId: string | null = String(USER_ID)): request.Test {
    const req = request(app).post(ENDPOINT);
    if (userId !== null) {
      req.set('X-User-Id', userId);
    }
    return req.send(body as object);
  }

  // ---------------------------------------------------------------------------------------
  // Brief bullet 3 - "A successful publish returns 202 with operation_id."
  // This block is also the POSITIVE CONTROL for every "nothing published" test below.
  // ---------------------------------------------------------------------------------------
  describe('success: 202 with an operation_id', () => {
    it('accepts the brief example 1.1.1.1, returns 202 and records exactly one command', async () => {
      const response = await postIps({ values: ['1.1.1.1'], mode: 'blacklist' }).expect(202);

      expect(response.body).toStrictEqual({
        status: 'accepted',
        operation_id: expect.stringMatching(UUID_V4_PATTERN),
      });

      // The positive control: exactly one command, with its complete expected shape.
      expect(publisher.calls).toHaveLength(1);
      expect(publisher.calls[0]).toStrictEqual({
        operation_id: response.body.operation_id,
        command_type: 'create_rules',
        payload: {
          type: 'ip',
          mode: RuleMode.BLACKLIST,
          values: ['1.1.1.1'],
          user_id: USER_ID,
        },
      });
    });

    it('returns the SAME operation_id in the response body as in the published command', async () => {
      const response = await postIps({ values: ['8.8.8.8'], mode: 'whitelist' }).expect(202);

      expect(publisher.calls).toHaveLength(1);
      expect(publisher.calls[0].operation_id).toBe(response.body.operation_id);
      expect(response.body.operation_id).toMatch(UUID_V4_PATTERN);
    });

    it('publishes a command with no fields beyond the intentionally small contract', async () => {
      await postIps({ values: ['1.1.1.1', '2.2.2.2'], mode: 'blacklist' }).expect(202);

      // An extra field here is a contract change: the Python consumer's Pydantic model is
      // strict (extra="forbid") and would reject the message.
      const [command] = publisher.calls;
      expect(Object.keys(command).sort()).toEqual(['command_type', 'operation_id', 'payload']);
      expect(Object.keys(command.payload).sort()).toEqual(['mode', 'type', 'user_id', 'values']);
    });

    it('carries the X-User-Id header value into payload.user_id', async () => {
      await postIps({ values: ['1.1.1.1'], mode: 'blacklist' }, '42').expect(202);

      expect(publisher.calls).toHaveLength(1);
      expect(publisher.calls[0].payload.user_id).toBe(42);
    });

    it('publishes every value of a batch, in order, in a single command', async () => {
      const values = ['1.1.1.1', '8.8.8.8', '9.9.9.9'];

      await postIps({ values, mode: 'whitelist' }).expect(202);

      expect(publisher.calls).toHaveLength(1);
      expect(publisher.calls[0].payload.values).toStrictEqual(values);
      expect(publisher.calls[0].payload.mode).toBe(RuleMode.WHITELIST);
    });

    it('gives each accepted request its own operation_id', async () => {
      const first = await postIps({ values: ['1.1.1.1'], mode: 'blacklist' }).expect(202);
      const second = await postIps({ values: ['1.1.1.1'], mode: 'blacklist' }).expect(202);

      expect(publisher.calls).toHaveLength(2);
      expect(first.body.operation_id).not.toBe(second.body.operation_id);
    });
  });

  // ---------------------------------------------------------------------------------------
  // Brief bullet 1 - "Malformed IP request returns 400 and no RabbitMQ message is published."
  // ---------------------------------------------------------------------------------------
  describe('malformed IP: 400 and nothing published', () => {
    it.each([
      ['an octet above 255', ['999.1.1.1']],
      ['a leading-zero octet (octal-injection guard)', ['01.2.3.4']],
      ['too few octets', ['1.2.3']],
      ['an empty string', ['']],
      ['a non-IP word', ['not-an-ip']],
    ])('rejects %s with 400 INVALID_IPV4', async (_label, values) => {
      const response = await postIps({ values, mode: 'blacklist' }).expect(400);

      expect(response.body.status).toBe('error');
      expect(response.body.code).toBe('INVALID_IPV4');
      expect(publisher.calls).toHaveLength(0);
    });

    it.each([
      ['second position', ['1.1.1.1', '999.1.1.1']],
      ['last position', ['1.1.1.1', '2.2.2.2', '3.3.3.3', '4.4.4.256']],
      ['middle of five', ['1.1.1.1', '2.2.2.2', 'garbage', '4.4.4.4', '5.5.5.5']],
    ])(
      'rejects the whole batch when the bad value is in the %s, publishing nothing',
      async (_label, values) => {
        const response = await postIps({ values, mode: 'blacklist' }).expect(400);

        // All-or-nothing: the valid values around the bad one must not be published either.
        expect(response.body.code).toBe('INVALID_IPV4');
        expect(publisher.calls).toHaveLength(0);
      }
    );
  });

  // ---------------------------------------------------------------------------------------
  // Brief bullet 2 - "Unsupported mode returns 400 and no RabbitMQ message is published."
  // ---------------------------------------------------------------------------------------
  describe('unsupported mode: 400 and nothing published', () => {
    it.each([
      ['an unknown mode', { values: ['1.1.1.1'], mode: 'greylist' }],
      ['a wrong-case mode', { values: ['1.1.1.1'], mode: 'BLACKLIST' }],
      ['a missing mode', { values: ['1.1.1.1'] }],
      ['a numeric mode', { values: ['1.1.1.1'], mode: 1 }],
      ['a null mode', { values: ['1.1.1.1'], mode: null }],
    ])('rejects %s with 400', async (_label, body) => {
      const response = await postIps(body).expect(400);

      expect(response.body.status).toBe('error');
      expect(response.body.code).toBe('VALIDATION_ERROR');
      expect(publisher.calls).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------------------------------
  // Request-shape rejections: the other ways a request can fail before anything is published.
  // ---------------------------------------------------------------------------------------
  describe('malformed request shape: 400 and nothing published', () => {
    it.each([
      ['an empty values array', { values: [], mode: 'blacklist' }],
      ['a missing values field', { mode: 'blacklist' }],
      ['a values field that is not an array', { values: '1.1.1.1', mode: 'blacklist' }],
      ['a non-string element', { values: [16843009], mode: 'blacklist' }],
      ['an empty body', {}],
    ])('rejects %s with 400', async (_label, body) => {
      const response = await postIps(body).expect(400);

      expect(response.body.status).toBe('error');
      expect(response.body.code).toBe('VALIDATION_ERROR');
      expect(publisher.calls).toHaveLength(0);
    });

    it('rejects a request with no X-User-Id header with 400 VALIDATION_ERROR', async () => {
      const response = await postIps({ values: ['1.1.1.1'], mode: 'blacklist' }, null).expect(400);

      expect(response.body.code).toBe('VALIDATION_ERROR');
      expect(response.body.message).toBe('User ID is required');
      expect(publisher.calls).toHaveLength(0);
    });

    it.each([['abc'], ['0'], ['']])(
      'rejects an unusable X-User-Id of %j with 400 and publishes nothing',
      async userId => {
        const response = await postIps({ values: ['1.1.1.1'], mode: 'blacklist' }, userId).expect(
          400
        );

        expect(response.body.code).toBe('VALIDATION_ERROR');
        expect(publisher.calls).toHaveLength(0);
      }
    );
  });

  // ---------------------------------------------------------------------------------------
  // Brief bullet 5 - "A RabbitMQ publishing failure returns 503."
  // ---------------------------------------------------------------------------------------
  describe('publishing failure: 503', () => {
    beforeEach(() => {
      publisher.shouldFail = true;
    });

    it('returns 503 MESSAGE_BROKER_UNAVAILABLE for a valid request the broker cannot take', async () => {
      const response = await postIps({ values: ['1.1.1.1'], mode: 'blacklist' }).expect(503);

      expect(response.body.status).toBe('error');
      expect(response.body.code).toBe('MESSAGE_BROKER_UNAVAILABLE');
      expect(response.body).not.toHaveProperty('operation_id');

      // Validation passed and a publish WAS attempted - distinguishing this from the 400s.
      expect(publisher.calls).toHaveLength(1);
    });

    it('leaks no broker detail: no URL, scheme, host, credential or stack frame', async () => {
      const response = await postIps({ values: ['1.1.1.1'], mode: 'blacklist' }).expect(503);

      // Exactly the three documented fields - nothing else can carry a leak.
      expect(Object.keys(response.body).sort()).toEqual(['code', 'message', 'status']);

      const bodyText = JSON.stringify(response.body).toLowerCase();
      for (const forbidden of ['amqp', 'cloudamqp', 'rmq', '@', 'localhost', 'stack', '.ts:']) {
        expect(bodyText).not.toContain(forbidden);
      }
    });

    it('does not return 202 or an operation_id when publishing fails', async () => {
      const response = await postIps({ values: ['1.1.1.1'], mode: 'blacklist' });

      expect(response.status).not.toBe(202);
      expect(response.body.operation_id).toBeUndefined();
    });

    it('still rejects an invalid request with 400, not 503, so validation stays ahead of the broker', async () => {
      const response = await postIps({ values: ['999.1.1.1'], mode: 'blacklist' }).expect(400);

      expect(response.body.code).toBe('INVALID_IPV4');
      expect(publisher.calls).toHaveLength(0);
    });
  });
});
