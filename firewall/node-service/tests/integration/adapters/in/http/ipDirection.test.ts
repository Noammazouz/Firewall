import request from 'supertest';
import { Express } from 'express';
import { RuleDirection } from '../../../../../src/domain/enums/RuleDirection';
import { RuleMode } from '../../../../../src/domain/enums/RuleMode';
import { RuleType } from '../../../../../src/domain/enums/RuleType';
import { CreateRulesPayload } from '../../../../../src/application/ports/out/CommandPublisherPort';
import { FakeCommandPublisher } from '../../../../fixtures/FakeCommandPublisher';
import { SeedableRuleRepository } from '../../../../fixtures/SeedableRuleRepository';
import { buildTestApp } from '../../../../fixtures/buildTestApp';

/**
 * Spec 32 (plan rulings 4, 5): `direction` on `POST /api/firewall/ips`, through the real app
 * with only the publisher replaced by a recorder. Every "zero publishes" assertion is paired
 * with the positive control in the first block (the recorder does see a command there).
 * Python rejects `direction` on domain and port commands even when it is "any", so those routes
 * must never forward it.
 */

const USER_ID = 1;

/** The payload of the single command a test published; fails the test if there was not one. */
function publishedPayload(publisher: FakeCommandPublisher): CreateRulesPayload {
  expect(publisher.calls).toHaveLength(1);
  const [command] = publisher.calls;
  if (command.command_type !== 'create_rules') {
    throw new Error('expected a create_rules command');
  }
  return command.payload;
}

describe('direction on the write routes (spec 32)', () => {
  let app: Express;
  let publisher: FakeCommandPublisher;
  let repository: SeedableRuleRepository;

  beforeEach(() => {
    publisher = new FakeCommandPublisher();
    repository = new SeedableRuleRepository();
    app = buildTestApp(publisher, repository);
  });

  const post = (path: string, body: unknown): request.Test =>
    request(app)
      .post(`/api/firewall/${path}`)
      .set('X-User-Id', String(USER_ID))
      .send(body as object);

  describe('POST /ips accepts the three directions', () => {
    it.each([RuleDirection.SRC, RuleDirection.DST, RuleDirection.ANY])(
      'direction "%s" -> 202 and the same value in the published payload',
      async direction => {
        await post('ips', { values: ['203.0.113.90'], mode: 'blacklist', direction }).expect(202);

        expect(publishedPayload(publisher)).toMatchObject({ type: 'ip', direction });
      }
    );

    it('an absent direction becomes "any" in the published payload', async () => {
      await post('ips', { values: ['203.0.113.90'], mode: 'blacklist' }).expect(202);

      expect(publishedPayload(publisher)).toMatchObject({ type: 'ip', direction: 'any' });
    });
  });

  describe('POST /ips rejects anything else before publishing', () => {
    it.each([['up'], ['SRC'], [null], [1], [''], [['src']]])(
      'direction %j -> 400 VALIDATION_ERROR and zero publishes',
      async direction => {
        const response = await post('ips', {
          values: ['203.0.113.90'],
          mode: 'blacklist',
          direction,
        }).expect(400);

        expect(response.body).toMatchObject({ status: 'error', code: 'VALIDATION_ERROR' });
        expect(publisher.calls).toHaveLength(0);
      }
    );
  });

  describe('domains and ports never carry a direction (Python would reject it, ruling 4)', () => {
    it('POST /domains: a sent direction is refused and nothing is published', async () => {
      const response = await post('domains', {
        values: ['closeout-a.example.test'],
        mode: 'blacklist',
        direction: 'src',
      }).expect(400);

      expect(response.body).toMatchObject({ status: 'error', code: 'VALIDATION_ERROR' });
      expect(publisher.calls).toHaveLength(0);
    });

    it('POST /ports: a sent direction is refused and nothing is published', async () => {
      const response = await post('ports', {
        values: [59100],
        mode: 'blacklist',
        direction: 'dst',
      }).expect(400);

      expect(response.body).toMatchObject({ status: 'error', code: 'VALIDATION_ERROR' });
      expect(publisher.calls).toHaveLength(0);
    });
  });

  describe('GET /rules shows direction on every rule', () => {
    beforeEach(() => {
      const base = { userId: USER_ID, mode: RuleMode.BLACKLIST, active: true, expiresAt: null };
      repository.seed([
        { ...base, id: 1, type: RuleType.IP, value: '203.0.113.90', direction: RuleDirection.SRC },
        { ...base, id: 2, type: RuleType.IP, value: '203.0.113.91', direction: RuleDirection.ANY },
        {
          ...base,
          id: 3,
          type: RuleType.DOMAIN,
          value: 'closeout-a.example.test',
          direction: RuleDirection.ANY,
        },
        { ...base, id: 4, type: RuleType.PORT, value: 59100, direction: RuleDirection.ANY },
      ]);
    });

    it('without ?type= every rule carries its direction', async () => {
      const response = await request(app)
        .get('/api/firewall/rules')
        .set('X-User-Id', '1')
        .expect(200);

      const directions = [
        ...response.body.ips.blacklist,
        ...response.body.domains.blacklist,
        ...response.body.ports.blacklist,
      ].map((rule: { value: string | number; direction: string }) => [rule.value, rule.direction]);
      expect(directions).toEqual([
        ['203.0.113.90', 'src'],
        ['203.0.113.91', 'any'],
        ['closeout-a.example.test', 'any'],
        [59100, 'any'],
      ]);
    });

    it('with ?type=ip every IP rule carries its direction', async () => {
      const response = await request(app)
        .get('/api/firewall/rules?type=ip')
        .set('X-User-Id', '1')
        .expect(200);

      expect(
        response.body.ip.blacklist.map((rule: { direction: string }) => rule.direction)
      ).toEqual(['src', 'any']);
    });
  });
});
