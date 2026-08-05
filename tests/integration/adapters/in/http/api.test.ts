import request from 'supertest';
import { Express } from 'express';
import { createServer } from '../../../../../src/adapters/in/http/server';
import { createFirewallRoutes } from '../../../../../src/adapters/in/http/routes/firewallRoutes';
import { InMemoryRuleRepository } from '../../../../../src/adapters/out/persistence/InMemoryRuleRepository';
import { AddIpRulesUseCase } from '../../../../../src/application/use-cases/AddIpRulesUseCase';
import { AddDomainRulesUseCase } from '../../../../../src/application/use-cases/AddDomainRulesUseCase';
import { AddPortRulesUseCase } from '../../../../../src/application/use-cases/AddPortRulesUseCase';
import { RemoveRulesUseCase } from '../../../../../src/application/use-cases/RemoveRulesUseCase';
import { GetRulesUseCase } from '../../../../../src/application/use-cases/GetRulesUseCase';
import { UpdateRuleStatusUseCase } from '../../../../../src/application/use-cases/UpdateRuleStatusUseCase';
import { IpController } from '../../../../../src/adapters/in/http/controllers/IpController';
import { DomainController } from '../../../../../src/adapters/in/http/controllers/DomainController';
import { PortController } from '../../../../../src/adapters/in/http/controllers/PortController';
import { RulesController } from '../../../../../src/adapters/in/http/controllers/RulesController';

describe('Firewall API E2E Tests', () => {
  let app: Express;
  let repository: InMemoryRuleRepository;

  beforeEach(() => {
    repository = new InMemoryRuleRepository();

    const addIpRules = new AddIpRulesUseCase(repository);
    const addDomainRules = new AddDomainRulesUseCase(repository);
    const addPortRules = new AddPortRulesUseCase(repository);
    const removeRules = new RemoveRulesUseCase(repository);
    const getRules = new GetRulesUseCase(repository);
    const updateRuleStatus = new UpdateRuleStatusUseCase(repository);

    const ipController = new IpController(addIpRules);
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
    it('should add IPs to blacklist', async () => {
      const response = await request(app)
        .post('/api/firewall/ips')
        .send({ values: ['1.1.1.1', '8.8.8.8'], mode: 'blacklist' })
        .expect(201);

      expect(response.body.status).toBe('success');
      expect(response.body.type).toBe('ip');
      expect(response.body.values).toHaveLength(2);
      expect(response.body.values[0]).toMatchObject({
        id: 1,
        value: '1.1.1.1',
        active: true,
      });
    });

    it('should reject invalid IP', async () => {
      const response = await request(app)
        .post('/api/firewall/ips')
        .send({ values: ['999.999.999.999'], mode: 'blacklist' })
        .expect(400);

      expect(response.body.status).toBe('error');
      expect(response.body.code).toBe('INVALID_IPV4');
    });

    it('should reject invalid mode', async () => {
      const response = await request(app)
        .post('/api/firewall/ips')
        .send({ values: ['1.1.1.1'], mode: 'invalid' })
        .expect(400);

      expect(response.body.status).toBe('error');
    });

    it('should reject empty values array', async () => {
      const response = await request(app)
        .post('/api/firewall/ips')
        .send({ values: [], mode: 'blacklist' })
        .expect(400);

      expect(response.body.status).toBe('error');
    });
  });

  describe('POST /api/firewall/domains', () => {
    it('should add domains to blacklist', async () => {
      const response = await request(app)
        .post('/api/firewall/domains')
        .send({ values: ['malware.com', 'spam.net'], mode: 'blacklist' })
        .expect(201);

      expect(response.body.status).toBe('success');
      expect(response.body.type).toBe('domain');
      expect(response.body.values).toHaveLength(2);
    });

    it('should reject domain with protocol', async () => {
      const response = await request(app)
        .post('/api/firewall/domains')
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
        .send({ values: [22, 23, 3389], mode: 'blacklist' })
        .expect(201);

      expect(response.body.status).toBe('success');
      expect(response.body.type).toBe('port');
      expect(response.body.values).toHaveLength(3);
    });

    it('should reject port out of range', async () => {
      const response = await request(app)
        .post('/api/firewall/ports')
        .send({ values: [70000], mode: 'blacklist' })
        .expect(400);

      expect(response.body.status).toBe('error');
      expect(response.body.code).toBe('VALIDATION_ERROR');
    });

    it('should reject port 0', async () => {
      const response = await request(app)
        .post('/api/firewall/ports')
        .send({ values: [0], mode: 'blacklist' })
        .expect(400);

      expect(response.body.status).toBe('error');
    });
  });

  describe('GET /api/firewall/rules', () => {
    it('should return all rules', async () => {
      await request(app)
        .post('/api/firewall/ips')
        .send({ values: ['1.1.1.1'], mode: 'blacklist' });

      await request(app)
        .post('/api/firewall/domains')
        .send({ values: ['malware.com'], mode: 'blacklist' });

      const response = await request(app).get('/api/firewall/rules').expect(200);

      expect(response.body).toHaveProperty('ips');
      expect(response.body).toHaveProperty('domains');
      expect(response.body).toHaveProperty('ports');
      expect(response.body.ips.blacklist).toHaveLength(1);
      expect(response.body.domains.blacklist).toHaveLength(1);
    });

    it('should filter by type', async () => {
      await request(app)
        .post('/api/firewall/ips')
        .send({ values: ['1.1.1.1'], mode: 'blacklist' });

      const response = await request(app).get('/api/firewall/rules?type=ip').expect(200);

      expect(response.body).toHaveProperty('ip');
      expect(response.body.ip.blacklist).toHaveLength(1);
    });
  });

  describe('DELETE /api/firewall/rules', () => {
    it('should delete rules by ID', async () => {
      const addResponse = await request(app)
        .post('/api/firewall/ips')
        .send({ values: ['1.1.1.1', '8.8.8.8'], mode: 'blacklist' });

      const ids = addResponse.body.values.map((v: { id: number }) => v.id);

      const response = await request(app)
        .delete('/api/firewall/rules')
        .send({ ids: [ids[0]] })
        .expect(200);

      expect(response.body.status).toBe('success');
      expect(response.body.removed).toHaveLength(1);
      expect(response.body.removed[0].id).toBe(ids[0]);
    });

    it('should return 404 when trying to delete non-existent IDs', async () => {
      const response = await request(app)
        .delete('/api/firewall/rules')
        .send({ ids: [999, 1000] })
        .expect(404);

      expect(response.body.code).toBe('RULES_NOT_FOUND');
      expect(response.body.message).toContain('No rules found');
    });
  });

  describe('PATCH /api/firewall/rules/status', () => {
    it('should update rule status', async () => {
      const addResponse = await request(app)
        .post('/api/firewall/ips')
        .send({ values: ['1.1.1.1'], mode: 'blacklist' });

      const id = addResponse.body.values[0].id;

      const response = await request(app)
        .patch('/api/firewall/rules/status')
        .send({ ids: [id], active: false })
        .expect(200);

      expect(response.body.status).toBe('success');
      expect(response.body.updated[0].active).toBe(false);
    });

    it('should return 404 when trying to update non-existent IDs', async () => {
      const response = await request(app)
        .patch('/api/firewall/rules/status')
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
});
