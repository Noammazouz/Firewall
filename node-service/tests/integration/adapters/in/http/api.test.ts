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
import { RuleType } from '../../../../../src/domain/enums/RuleType';
import { RuleMode } from '../../../../../src/domain/enums/RuleMode';
import {
  CommandPublisherPort,
  CreateRulesCommand,
} from '../../../../../src/application/ports/out/CommandPublisherPort';
import { ServiceUnavailableError } from '../../../../../src/domain/errors/ServiceUnavailableError';

const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Simple in-file test double for this spec. Spec 08 builds the reusable
 * `FakeCommandPublisher` fixture; this one only needs to record calls and optionally fail,
 * mirroring how the real adapter converts every broker failure into ServiceUnavailableError
 * without forwarding amqplib's own error text.
 */
class FakeCommandPublisher implements CommandPublisherPort {
  public readonly calls: CreateRulesCommand[] = [];
  public shouldFail = false;

  async publish(command: CreateRulesCommand): Promise<void> {
    if (this.shouldFail) {
      throw new ServiceUnavailableError('Unable to publish command to the message broker');
    }
    this.calls.push(command);
  }
}

describe('Firewall API E2E Tests', () => {
  let app: Express;
  let repository: InMemoryRuleRepository;
  let fakePublisher: FakeCommandPublisher;

  beforeEach(() => {
    repository = new InMemoryRuleRepository();
    fakePublisher = new FakeCommandPublisher();

    const publishIpRules = new PublishIpRulesUseCase(fakePublisher);
    const addDomainRules = new AddDomainRulesUseCase(repository);
    const addPortRules = new AddPortRulesUseCase(repository);
    const removeRules = new RemoveRulesUseCase(repository);
    const getRules = new GetRulesUseCase(repository);
    const updateRuleStatus = new UpdateRuleStatusUseCase(repository);

    const ipController = new IpController(publishIpRules);
    const domainController = new DomainController(addDomainRules);
    const portController = new PortController(addPortRules);
    const rulesController = new RulesController(removeRules, getRules, updateRuleStatus);

    const firewallRoutes = createFirewallRoutes(
      ipController,
      domainController,
      portController,
      rulesController
    );

    app = createServer(firewallRoutes);
  });

  describe('POST /api/firewall/ips', () => {
    it('should accept a valid request, publish it and return 202', async () => {
      const response = await request(app)
        .post('/api/firewall/ips')
        .set('X-User-Id', '1')
        .send({ values: ['1.1.1.1', '8.8.8.8'], mode: 'blacklist' })
        .expect(202);

      expect(response.body.status).toBe('accepted');
      expect(response.body.operation_id).toMatch(UUID_V4_PATTERN);

      expect(fakePublisher.calls).toHaveLength(1);
      expect(fakePublisher.calls[0]).toMatchObject({
        operation_id: response.body.operation_id,
        command_type: 'create_rules',
        payload: {
          type: 'ip',
          mode: RuleMode.BLACKLIST,
          values: ['1.1.1.1', '8.8.8.8'],
          user_id: 1,
        },
      });
    });

    it('should reject invalid IP and publish nothing', async () => {
      const response = await request(app)
        .post('/api/firewall/ips')
        .set('X-User-Id', '1')
        .send({ values: ['999.999.999.999'], mode: 'blacklist' })
        .expect(400);

      expect(response.body.status).toBe('error');
      expect(response.body.code).toBe('INVALID_IPV4');
      expect(fakePublisher.calls).toHaveLength(0);
    });

    it('should reject a batch whose third value is malformed and publish nothing', async () => {
      const response = await request(app)
        .post('/api/firewall/ips')
        .set('X-User-Id', '1')
        .send({
          values: ['1.1.1.1', '2.2.2.2', 'not-an-ip', '4.4.4.4', '5.5.5.5'],
          mode: 'blacklist',
        })
        .expect(400);

      expect(response.body.code).toBe('INVALID_IPV4');
      expect(fakePublisher.calls).toHaveLength(0);
    });

    it('should reject invalid mode', async () => {
      const response = await request(app)
        .post('/api/firewall/ips')
        .set('X-User-Id', '1')
        .send({ values: ['1.1.1.1'], mode: 'invalid' })
        .expect(400);

      expect(response.body.status).toBe('error');
    });

    it('should reject empty values array', async () => {
      const response = await request(app)
        .post('/api/firewall/ips')
        .set('X-User-Id', '1')
        .send({ values: [], mode: 'blacklist' })
        .expect(400);

      expect(response.body.status).toBe('error');
    });
  });

  describe('POST /api/firewall/domains', () => {
    it('should add domains to blacklist', async () => {
      const response = await request(app)
        .post('/api/firewall/domains')
        .set('X-User-Id', '1')
        .send({ values: ['malware.com', 'spam.net'], mode: 'blacklist' })
        .expect(201);

      expect(response.body.status).toBe('success');
      expect(response.body.type).toBe('domain');
      expect(response.body.values).toHaveLength(2);
    });

    it('should reject domain with protocol', async () => {
      const response = await request(app)
        .post('/api/firewall/domains')
        .set('X-User-Id', '1')
        .send({ values: ['https://example.com'], mode: 'blacklist' })
        .expect(400);

      expect(response.body.status).toBe('error');
      expect(response.body.code).toBe('INVALID_DOMAIN');
    });
  });

  describe('POST /api/firewall/ports', () => {
    it('should add ports to blacklist', async () => {
      const response = await request(app)
        .post('/api/firewall/ports')
        .set('X-User-Id', '1')
        .send({ values: [22, 23, 3389], mode: 'blacklist' })
        .expect(201);

      expect(response.body.status).toBe('success');
      expect(response.body.type).toBe('port');
      expect(response.body.values).toHaveLength(3);
    });

    it('should reject port out of range', async () => {
      const response = await request(app)
        .post('/api/firewall/ports')
        .set('X-User-Id', '1')
        .send({ values: [70000], mode: 'blacklist' })
        .expect(400);

      expect(response.body.status).toBe('error');
      expect(response.body.code).toBe('VALIDATION_ERROR');
    });

    it('should reject port 0', async () => {
      const response = await request(app)
        .post('/api/firewall/ports')
        .set('X-User-Id', '1')
        .send({ values: [0], mode: 'blacklist' })
        .expect(400);

      expect(response.body.status).toBe('error');
    });
  });

  describe('GET /api/firewall/rules', () => {
    it('should return all rules', async () => {
      await repository.saveMany([
        {
          id: 0,
          type: RuleType.IP,
          mode: RuleMode.BLACKLIST,
          value: '1.1.1.1',
          active: true,
          userId: 1,
          expiresAt: null,
        },
      ]);

      await request(app)
        .post('/api/firewall/domains')
        .set('X-User-Id', '1')
        .send({ values: ['malware.com'], mode: 'blacklist' });

      const response = await request(app)
        .get('/api/firewall/rules')
        .set('X-User-Id', '1')
        .expect(200);

      expect(response.body).toHaveProperty('ips');
      expect(response.body).toHaveProperty('domains');
      expect(response.body).toHaveProperty('ports');
      expect(response.body.ips.blacklist).toHaveLength(1);
      expect(response.body.domains.blacklist).toHaveLength(1);
    });

    it('should filter by type', async () => {
      await repository.saveMany([
        {
          id: 0,
          type: RuleType.IP,
          mode: RuleMode.BLACKLIST,
          value: '1.1.1.1',
          active: true,
          userId: 1,
          expiresAt: null,
        },
      ]);

      const response = await request(app)
        .get('/api/firewall/rules?type=ip')
        .set('X-User-Id', '1')
        .expect(200);

      expect(response.body).toHaveProperty('ip');
      expect(response.body.ip.blacklist).toHaveLength(1);
    });
  });

  describe('DELETE /api/firewall/rules', () => {
    it('should delete rules by ID', async () => {
      const savedRules = await repository.saveMany([
        {
          id: 0,
          type: RuleType.IP,
          mode: RuleMode.BLACKLIST,
          value: '1.1.1.1',
          active: true,
          userId: 1,
          expiresAt: null,
        },
        {
          id: 0,
          type: RuleType.IP,
          mode: RuleMode.BLACKLIST,
          value: '8.8.8.8',
          active: true,
          userId: 1,
          expiresAt: null,
        },
      ]);

      const ids = savedRules.map(r => r.id);

      const response = await request(app)
        .delete('/api/firewall/rules')
        .set('X-User-Id', '1')
        .send({ ids: [ids[0]] })
        .expect(200);

      expect(response.body.status).toBe('success');
      expect(response.body.removed).toHaveLength(1);
      expect(response.body.removed[0].id).toBe(ids[0]);
    });

    it('should return 404 when trying to delete non-existent IDs', async () => {
      const response = await request(app)
        .delete('/api/firewall/rules')
        .set('X-User-Id', '1')
        .send({ ids: [999, 1000] })
        .expect(404);

      expect(response.body.code).toBe('RULES_NOT_FOUND');
      expect(response.body.message).toContain('No rules found');
    });
  });

  describe('PATCH /api/firewall/rules/status', () => {
    it('should update rule status', async () => {
      const savedRules = await repository.saveMany([
        {
          id: 0,
          type: RuleType.IP,
          mode: RuleMode.BLACKLIST,
          value: '1.1.1.1',
          active: true,
          userId: 1,
          expiresAt: null,
        },
      ]);

      const id = savedRules[0].id;

      const response = await request(app)
        .patch('/api/firewall/rules/status')
        .set('X-User-Id', '1')
        .send({ ids: [id], active: false })
        .expect(200);

      expect(response.body.status).toBe('success');
      expect(response.body.updated[0].active).toBe(false);
    });

    it('should return 404 when trying to update non-existent IDs', async () => {
      const response = await request(app)
        .patch('/api/firewall/rules/status')
        .set('X-User-Id', '1')
        .send({ ids: [999, 1000], active: false })
        .expect(404);

      expect(response.body.code).toBe('RULES_NOT_FOUND');
      expect(response.body.message).toContain('No rules found');
    });
  });

  describe('GET /health', () => {
    it('should return health status', async () => {
      const response = await request(app).get('/health').expect(200);

      expect(response.body).toEqual({ status: 'ok' });
    });
  });

  describe('Error Handling', () => {
    it('should handle unexpected errors with 500', async () => {
      // Send invalid JSON to trigger unexpected error
      const response = await request(app)
        .post('/api/firewall/ips')
        .set('Content-Type', 'application/json')
        .set('X-User-Id', '1')
        .send('{"invalid": json}') // Malformed JSON
        .expect(500); // Express catches JSON parse error, returns 500

      expect(response.body.status).toBe('error');
      expect(response.body.code).toBe('INTERNAL_SERVER_ERROR');
      expect(response.body.message).toBe('An unexpected error occurred');
    });

    it('should not leak stack traces in errors', async () => {
      const response = await request(app)
        .post('/api/firewall/ips')
        .set('X-User-Id', '1')
        .send({ values: ['999.999.999.999'], mode: 'blacklist' })
        .expect(400);

      expect(response.body).not.toHaveProperty('stack');
      expect(response.body.message).not.toContain('at ');
      expect(response.body.message).not.toContain('.ts:');
    });

    it('should return 503 when the publisher fails, without leaking broker details', async () => {
      fakePublisher.shouldFail = true;

      const response = await request(app)
        .post('/api/firewall/ips')
        .set('X-User-Id', '1')
        .send({ values: ['1.1.1.1'], mode: 'blacklist' })
        .expect(503);

      expect(response.body.status).toBe('error');
      expect(response.body.code).toBe('MESSAGE_BROKER_UNAVAILABLE');

      expect(response.body).not.toHaveProperty('stack');
      const bodyText = JSON.stringify(response.body);
      expect(bodyText).not.toContain('amqp');
      expect(bodyText).not.toContain('@');
      expect(bodyText).not.toContain('.ts:');
    });
  });

  describe('CORS', () => {
    it('should allow requests from allowed origins', async () => {
      const response = await request(app)
        .get('/health')
        .set('Origin', 'http://localhost:3000')
        .expect(200);

      expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    });

    it('should allow requests with no origin', async () => {
      // No Origin header (e.g., curl, mobile apps)
      const response = await request(app).get('/health').expect(200);

      expect(response.body).toEqual({ status: 'ok' });
    });

    it('should include CORS credentials header', async () => {
      const response = await request(app).get('/health').set('Origin', 'http://localhost:3000');

      expect(response.headers['access-control-allow-credentials']).toBe('true');
    });
  });

  describe('Rate Limiting', () => {
    it('should include rate limit headers', async () => {
      const response = await request(app).get('/health');

      expect(response.headers).toHaveProperty('ratelimit-limit');
      expect(response.headers).toHaveProperty('ratelimit-remaining');
      expect(response.headers).toHaveProperty('ratelimit-reset');
    });

    it('should show decreasing remaining requests', async () => {
      const response1 = await request(app).get('/health');
      const response2 = await request(app).get('/health');

      const remaining1 = parseInt(response1.headers['ratelimit-remaining'], 10);
      const remaining2 = parseInt(response2.headers['ratelimit-remaining'], 10);

      expect(remaining2).toBeLessThan(remaining1);
    });
  });
});
