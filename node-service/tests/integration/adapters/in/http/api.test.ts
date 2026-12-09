import request from 'supertest';
import { Express } from 'express';
import { RuleType } from '../../../../../src/domain/enums/RuleType';
import { RuleDirection } from '../../../../../src/domain/enums/RuleDirection';
import { RuleMode } from '../../../../../src/domain/enums/RuleMode';
import { FakeCommandPublisher } from '../../../../fixtures/FakeCommandPublisher';
import { SeedableRuleRepository } from '../../../../fixtures/SeedableRuleRepository';
import { buildTestApp } from '../../../../fixtures/buildTestApp';
import { INVALID_JSON_MESSAGE } from '../../../../../src/adapters/in/http/middleware/bodyParserErrors';

const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('Firewall API E2E Tests', () => {
  let app: Express;
  let repository: SeedableRuleRepository;
  let fakePublisher: FakeCommandPublisher;

  beforeEach(() => {
    repository = new SeedableRuleRepository();
    fakePublisher = new FakeCommandPublisher();

    // Wired as main/index.ts wires it (spec 22): every write publishes, GET /rules reads.
    app = buildTestApp(fakePublisher, repository);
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
          direction: RuleDirection.ANY,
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
    // Spec 22 (plan ruling 13) replaces 'should add domains to blacklist' (201 + created rules):
    // the route now publishes a command and answers 202; Python creates the rules.
    it('should accept domains for the blacklist, publish one command and return 202', async () => {
      const response = await request(app)
        .post('/api/firewall/domains')
        .set('X-User-Id', '1')
        .send({ values: ['malware.com', 'spam.net'], mode: 'blacklist' })
        .expect(202);

      expect(response.body).toStrictEqual({
        status: 'accepted',
        operation_id: expect.stringMatching(UUID_V4_PATTERN),
      });
      expect(fakePublisher.calls).toStrictEqual([
        {
          operation_id: response.body.operation_id,
          command_type: 'create_rules',
          payload: {
            type: 'domain',
            mode: RuleMode.BLACKLIST,
            values: ['malware.com', 'spam.net'],
            user_id: 1,
          },
        },
      ]);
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
    // Spec 22 (plan ruling 13) replaces 'should add ports to blacklist' (201 + created rules).
    it('should accept ports for the blacklist, publish one command and return 202', async () => {
      const response = await request(app)
        .post('/api/firewall/ports')
        .set('X-User-Id', '1')
        .send({ values: [22, 23, 3389], mode: 'blacklist' })
        .expect(202);

      expect(response.body).toStrictEqual({
        status: 'accepted',
        operation_id: expect.stringMatching(UUID_V4_PATTERN),
      });
      expect(fakePublisher.calls).toStrictEqual([
        {
          operation_id: response.body.operation_id,
          command_type: 'create_rules',
          payload: { type: 'port', mode: RuleMode.BLACKLIST, values: [22, 23, 3389], user_id: 1 },
        },
      ]);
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
      repository.seed([
        {
          id: 0,
          type: RuleType.IP,
          mode: RuleMode.BLACKLIST,
          direction: RuleDirection.ANY,
          value: '1.1.1.1',
          active: true,
          userId: 1,
          expiresAt: null,
        },
      ]);

      // Spec 22: POST /domains no longer writes (it publishes), so the same domain rule it used
      // to create is seeded directly - the read under test sees identical data.
      repository.seed([
        {
          id: 0,
          type: RuleType.DOMAIN,
          mode: RuleMode.BLACKLIST,
          direction: RuleDirection.ANY,
          value: 'malware.com',
          active: true,
          userId: 1,
          expiresAt: null,
        },
      ]);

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
      repository.seed([
        {
          id: 0,
          type: RuleType.IP,
          mode: RuleMode.BLACKLIST,
          direction: RuleDirection.ANY,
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

  // Spec 22 (plan rulings 2 and 13) replaces the four old-contract tests of these two routes -
  // 'should delete rules by ID' (200), 'should return 404 when trying to delete non-existent
  // IDs', 'should update rule status' (200), 'should return 404 when trying to update
  // non-existent IDs'. Both routes now publish and answer 202; whether the ids exist is
  // Python's asynchronous outcome (RULES_NOT_FOUND, logged with the operation_id).
  describe('DELETE /api/firewall/rules', () => {
    it('should accept ids, publish one delete_rules command and return 202', async () => {
      const response = await request(app)
        .delete('/api/firewall/rules')
        .set('X-User-Id', '1')
        .send({ ids: [1] })
        .expect(202);

      expect(response.body).toStrictEqual({
        status: 'accepted',
        operation_id: expect.stringMatching(UUID_V4_PATTERN),
      });
      expect(fakePublisher.calls).toStrictEqual([
        {
          operation_id: response.body.operation_id,
          command_type: 'delete_rules',
          payload: { ids: [1], user_id: 1 },
        },
      ]);
    });

    it('should answer 202, not 404, for ids Node cannot see - not-found is decided by Python', async () => {
      const response = await request(app)
        .delete('/api/firewall/rules')
        .set('X-User-Id', '1')
        .send({ ids: [999, 1000] })
        .expect(202);

      expect(response.body.status).toBe('accepted');
      expect(response.body.code).toBeUndefined();
      expect(fakePublisher.calls).toHaveLength(1);
      expect(fakePublisher.calls[0].payload).toStrictEqual({ ids: [999, 1000], user_id: 1 });
    });
  });

  describe('PATCH /api/firewall/rules/status', () => {
    it('should accept ids, publish one set_rule_status command and return 202', async () => {
      const response = await request(app)
        .patch('/api/firewall/rules/status')
        .set('X-User-Id', '1')
        .send({ ids: [1], active: false })
        .expect(202);

      expect(response.body).toStrictEqual({
        status: 'accepted',
        operation_id: expect.stringMatching(UUID_V4_PATTERN),
      });
      expect(fakePublisher.calls).toStrictEqual([
        {
          operation_id: response.body.operation_id,
          command_type: 'set_rule_status',
          payload: { ids: [1], active: false, user_id: 1 },
        },
      ]);
    });

    it('should answer 202, not 404, for ids Node cannot see - not-found is decided by Python', async () => {
      const response = await request(app)
        .patch('/api/firewall/rules/status')
        .set('X-User-Id', '1')
        .send({ ids: [999, 1000], active: false })
        .expect(202);

      expect(response.body.status).toBe('accepted');
      expect(response.body.code).toBeUndefined();
      expect(fakePublisher.calls).toHaveLength(1);
      expect(fakePublisher.calls[0].payload).toStrictEqual({
        ids: [999, 1000],
        active: false,
        user_id: 1,
      });
    });
  });

  describe('GET /health', () => {
    it('should return health status', async () => {
      const response = await request(app).get('/health').expect(200);

      expect(response.body).toEqual({ status: 'ok' });
    });
  });

  describe('Error Handling', () => {
    it('should answer malformed JSON with 400 INVALID_JSON', async () => {
      // Send invalid JSON - a client mistake, answered 400 since spec 26 (plan ruling 12)
      const response = await request(app)
        .post('/api/firewall/ips')
        .set('Content-Type', 'application/json')
        .set('X-User-Id', '1')
        .send('{"invalid": json}') // Malformed JSON
        .expect(400); // body-parser's entity.parse.failed, recognised by errorHandler

      expect(response.body.status).toBe('error');
      expect(response.body.code).toBe('INVALID_JSON');
      expect(response.body.message).toBe(INVALID_JSON_MESSAGE);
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
