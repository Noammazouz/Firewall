import request from 'supertest';
import { Express } from 'express';
import { RuleDirection } from '../../../../../src/domain/enums/RuleDirection';
import { RuleMode } from '../../../../../src/domain/enums/RuleMode';
import { RuleType } from '../../../../../src/domain/enums/RuleType';
import { FirewallRule } from '../../../../../src/domain/entities/FirewallRule';
import { FakeCommandPublisher } from '../../../../fixtures/FakeCommandPublisher';
import { SeedableRuleRepository } from '../../../../fixtures/SeedableRuleRepository';
import { buildTestApp } from '../../../../fixtures/buildTestApp';

/**
 * Spec 39 (R28): successful input with different parameters, for the endpoints that had fewer
 * than four such tests or did not vary what matters. Each checks the status and the effect:
 * the published command for a write, the returned rules for a read.
 */
describe('success cases per endpoint (R28)', () => {
  let app: Express;
  let publisher: FakeCommandPublisher;
  let repository: SeedableRuleRepository;

  beforeEach(() => {
    publisher = new FakeCommandPublisher();
    repository = new SeedableRuleRepository();
    app = buildTestApp(publisher, repository);
  });

  describe('POST /domains', () => {
    it.each([
      ['one punycode name, whitelist', ['xn--mnchen-3ya.de'], RuleMode.WHITELIST],
      ['digit labels before a named one', ['1.2.3.com', '123.com'], RuleMode.BLACKLIST],
      [
        'several subdomains, whitelist',
        ['s13-a.example.test', 's13-b.example.test', 'api.v1.s13-c.example.test'],
        RuleMode.WHITELIST,
      ],
    ])('%s -> 202 and the values as sent', async (_label, values, mode) => {
      const response = await request(app)
        .post('/api/firewall/domains')
        .set('X-User-Id', '1')
        .send({ values, mode })
        .expect(202);

      expect(publisher.calls).toStrictEqual([
        {
          operation_id: response.body.operation_id,
          command_type: 'create_rules',
          payload: { type: 'domain', mode, values, user_id: 1 },
        },
      ]);
    });
  });

  describe('POST /ports', () => {
    it('several ports, whitelist -> 202 and the values as sent', async () => {
      const values = [59202, 59203];

      const response = await request(app)
        .post('/api/firewall/ports')
        .set('X-User-Id', '1')
        .send({ values, mode: RuleMode.WHITELIST })
        .expect(202);

      expect(publisher.calls).toStrictEqual([
        {
          operation_id: response.body.operation_id,
          command_type: 'create_rules',
          payload: { type: 'port', mode: RuleMode.WHITELIST, values, user_id: 1 },
        },
      ]);
    });
  });

  describe('DELETE /rules', () => {
    it.each([
      ['the smallest and the largest id', [1, 2147483647], '1'],
      ['three ids of another user', [31, 32, 33], '7'],
    ])('%s -> 202 and those ids', async (_label, ids, userId) => {
      const response = await request(app)
        .delete('/api/firewall/rules')
        .set('X-User-Id', userId)
        .send({ ids })
        .expect(202);

      expect(publisher.calls).toStrictEqual([
        {
          operation_id: response.body.operation_id,
          command_type: 'delete_rules',
          payload: { ids, user_id: Number(userId) },
        },
      ]);
    });
  });

  describe('PATCH /rules/status', () => {
    it.each([
      ['switching several rules on', [11, 12, 13], true],
      ['switching one rule off', [14], false],
      ['switching the largest id on', [2147483647], true],
    ])('%s -> 202 and the same active value', async (_label, ids, active) => {
      const response = await request(app)
        .patch('/api/firewall/rules/status')
        .set('X-User-Id', '1')
        .send({ ids, active })
        .expect(202);

      expect(publisher.calls).toStrictEqual([
        {
          operation_id: response.body.operation_id,
          command_type: 'set_rule_status',
          payload: { ids, active, user_id: 1 },
        },
      ]);
    });
  });

  describe('GET /rules', () => {
    const base = { userId: 1, direction: RuleDirection.ANY, active: true, expiresAt: null };
    const domain: FirewallRule = {
      ...base,
      id: 1,
      type: RuleType.DOMAIN,
      mode: RuleMode.BLACKLIST,
      value: 's13-read.example.test',
    };
    const port: FirewallRule = {
      ...base,
      id: 2,
      type: RuleType.PORT,
      mode: RuleMode.WHITELIST,
      value: 59201,
      active: false,
    };

    it.each([
      ['domain', { domain: { blacklist: [domain], whitelist: [] } }],
      ['port', { port: { blacklist: [], whitelist: [port] } }],
    ])('?type=%s -> 200 and only that type', async (type, expected) => {
      repository.seed([domain, port]);

      const response = await request(app)
        .get(`/api/firewall/rules?type=${type}`)
        .set('X-User-Id', '1')
        .expect(200);

      expect(response.body).toStrictEqual(expected);
    });

    it('with no rules -> 200 and every list empty', async () => {
      const empty = { blacklist: [], whitelist: [] };

      const response = await request(app)
        .get('/api/firewall/rules')
        .set('X-User-Id', '1')
        .expect(200);

      expect(response.body).toStrictEqual({ ips: empty, domains: empty, ports: empty });
    });
  });
});
