import request from 'supertest';
import { Express } from 'express';
import { FakeCommandPublisher } from '../../../../fixtures/FakeCommandPublisher';
import { buildTestApp } from '../../../../fixtures/buildTestApp';

/**
 * Spec 39 (plan rulings 17-19): which input the create routes refuse, and with which code.
 * Every "nothing published" assertion is paired with a positive control on the same route.
 */
describe('input rules of the create routes (spec 39)', () => {
  let app: Express;
  let publisher: FakeCommandPublisher;

  beforeEach(() => {
    publisher = new FakeCommandPublisher();
    app = buildTestApp(publisher);
  });

  const post = (path: string, body: object): request.Test =>
    request(app).post(`/api/firewall/${path}`).set('X-User-Id', '1').send(body);

  describe('ports', () => {
    it.each([0, 65536, 70000, -1, 80.5])(
      'port %s -> 400 INVALID_PORT and nothing published',
      async port => {
        const response = await post('ports', { values: [port], mode: 'blacklist' }).expect(400);

        expect(response.body).toStrictEqual({
          status: 'error',
          code: 'INVALID_PORT',
          message: `Invalid port: ${port}. Ports must be integers between 1 and 65535.`,
        });
        expect(publisher.calls).toHaveLength(0);
      }
    );

    it.each([['80'], [null], [true]])(
      'port %j is not a number -> 400 VALIDATION_ERROR and nothing published',
      async port => {
        const response = await post('ports', { values: [port], mode: 'blacklist' }).expect(400);

        expect(response.body.code).toBe('VALIDATION_ERROR');
        expect(publisher.calls).toHaveLength(0);
      }
    );

    it.each([1, 65535])('port %s is a limit and answers 202', async port => {
      await post('ports', { values: [port], mode: 'blacklist' }).expect(202);

      expect(publisher.calls).toHaveLength(1);
      expect(publisher.calls[0].payload).toMatchObject({ type: 'port', values: [port] });
    });

    it('one bad port in a list publishes nothing', async () => {
      const response = await post('ports', { values: [443, 70000], mode: 'blacklist' }).expect(400);

      expect(response.body.code).toBe('INVALID_PORT');
      expect(publisher.calls).toHaveLength(0);
    });
  });

  describe('domains', () => {
    it.each([
      '1.2.3.4',
      '999.999.999.999',
      'a.-bad-',
      'a.-b.com',
      'a.b-.com',
      'a.com-',
      'example.123',
    ])('domain %s -> 400 INVALID_DOMAIN and nothing published', async domain => {
      const response = await post('domains', { values: [domain], mode: 'blacklist' }).expect(400);

      expect(response.body.code).toBe('INVALID_DOMAIN');
      expect(publisher.calls).toHaveLength(0);
    });
  });

  // Spec 47 B (row S6): stored XSS needs HTML to be stored, and the domain rule is what stops it.
  describe('HTML is not a domain', () => {
    const VALID = 's13-html.example.test';

    it.each([
      // No dot: refused for that, not for its `<`. The next three have a dot and are refused only
      // because of their characters.
      '<script>alert(1)</script>',
      '<script>alert(1)</script>.example.test',
      '<b>s13</b>.example.test',
      '"onerror=alert(1).example.test',
    ])('domain %s -> 400 INVALID_DOMAIN and nothing published', async domain => {
      const response = await post('domains', { values: [domain], mode: 'blacklist' }).expect(400);

      expect(response.body.code).toBe('INVALID_DOMAIN');
      expect(publisher.calls).toHaveLength(0);
    });

    it('one HTML value in a list with a valid domain publishes nothing', async () => {
      const response = await post('domains', {
        values: [VALID, '<b>s13</b>.example.test'],
        mode: 'blacklist',
      }).expect(400);

      expect(response.body.code).toBe('INVALID_DOMAIN');
      expect(publisher.calls).toHaveLength(0);
    });

    it('positive control: the valid domain alone is published', async () => {
      await post('domains', { values: [VALID], mode: 'blacklist' }).expect(202);

      expect(publisher.calls).toHaveLength(1);
      expect(publisher.calls[0].payload).toMatchObject({ type: 'domain', values: [VALID] });
    });
  });

  describe.each([
    ['domains', 's13-input.example.test'],
    ['ports', 59200],
  ])('POST /%s has no direction', (path, value) => {
    it.each([['dst'], ['any'], [null]])(
      'direction %j -> 400 with the fixed message and nothing published',
      async direction => {
        const response = await post(path, {
          values: [value],
          mode: 'blacklist',
          direction,
        }).expect(400);

        expect(response.body).toStrictEqual({
          status: 'error',
          code: 'VALIDATION_ERROR',
          message: 'direction is supported only for IP rules',
        });
        expect(publisher.calls).toHaveLength(0);
      }
    );

    it('another unknown field is still ignored: 202', async () => {
      await post(path, { values: [value], mode: 'blacklist', comment: 'x' }).expect(202);

      expect(publisher.calls).toHaveLength(1);
    });
  });
});
