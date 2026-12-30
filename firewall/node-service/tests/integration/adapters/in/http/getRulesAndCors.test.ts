import request from 'supertest';
import { Express } from 'express';
import { FakeCommandPublisher } from '../../../../fixtures/FakeCommandPublisher';
import { buildTestApp } from '../../../../fixtures/buildTestApp';
import { SeedableRuleRepository } from '../../../../fixtures/SeedableRuleRepository';
import { CONSTANTS } from '../../../../../src/main/env';
import { CORS_ORIGIN_DENIED_CODE } from '../../../../../src/adapters/in/http/middleware/corsErrors';
import { Logger } from '../../../../../src/main/Logger';

/**
 * Spec 34: two HTTP paths no earlier suite reached, through the real app (`buildTestApp`).
 *
 * 1. `GET /rules` rejecting bad input - an unknown `?type=` and a missing identity - with the
 *    centralised `{status, code, message}` 400, and reading nothing from the repository.
 * 2. The CORS rejection. A foreign `Origin` is answered 403 `CORS_ORIGIN_DENIED`: the origin
 *    callback receives a `CorsOriginDeniedError`, which `errorHandler` maps to that 403 with
 *    no CORS header (spec 35a, Q16 A).
 */
describe('GET /api/firewall/rules - rejected requests', () => {
  let app: Express;

  beforeEach(() => {
    app = buildTestApp(new FakeCommandPublisher(), new SeedableRuleRepository());
  });

  it('answers 400 INVALID_TYPE for a type that is not ip, domain or port', async () => {
    const response = await request(app)
      .get('/api/firewall/rules?type=banana')
      .set('X-User-Id', '1');

    expect(response.status).toBe(400);
    expect(response.body.status).toBe('error');
    expect(response.body.code).toBe('INVALID_TYPE');
  });

  // Spec 47 A (row S5): the message is fixed. It goes to the client and into the log, so nothing of the
  // input may be in it. `marker` is a part of the input that would survive any escaping.
  it.each([
    ['HTML', `type=${encodeURIComponent('<script>alert(1)</script>')}`, 'script'],
    [
      'a value with a line break',
      `type=${encodeURIComponent('ip\nFORGED-LOG-LINE')}`,
      'FORGED-LOG-LINE',
    ],
    ['type sent twice', 'type=s13-first&type=s13-second', 's13-'],
  ])('answers %s with the fixed message and repeats none of it', async (_name, query, marker) => {
    const logger = Logger.getInstance();
    const spies = (['info', 'warn', 'error', 'debug'] as const).map(level =>
      jest.spyOn(logger, level)
    );

    const response = await request(app).get(`/api/firewall/rules?${query}`).set('X-User-Id', '1');

    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toStrictEqual({
      status: 'error',
      code: 'INVALID_TYPE',
      message: 'Invalid type parameter. Must be one of: ip, domain, port',
    });
    expect(response.text).not.toContain(marker);

    // The request line is logged with the path alone; the error is logged with code and message.
    const logged = JSON.stringify(spies.flatMap(spy => spy.mock.calls));
    expect(logged).toContain('INVALID_TYPE');
    expect(logged).not.toContain(marker);
    jest.restoreAllMocks();
  });

  it('answers 400 VALIDATION_ERROR when X-User-Id is absent', async () => {
    const response = await request(app).get('/api/firewall/rules');

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ status: 'error', code: 'VALIDATION_ERROR' });
  });

  it('answers 400 VALIDATION_ERROR when X-User-Id is not a number', async () => {
    const response = await request(app).get('/api/firewall/rules').set('X-User-Id', 'abc');

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION_ERROR');
  });
});

describe('CORS', () => {
  const app = buildTestApp(new FakeCommandPublisher());
  const ALLOWED = CONSTANTS.ALLOWED_ORIGINS[0];
  const FOREIGN = 'https://evil.example.test';

  it('echoes an allowed Origin back and lets the request through', async () => {
    const response = await request(app).get('/health').set('Origin', ALLOWED);

    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe(ALLOWED);
  });

  it('lets a request with no Origin through (curl, mobile apps)', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
  });

  it('answers a foreign Origin with 403 CORS_ORIGIN_DENIED, granting it no CORS header', async () => {
    const response = await request(app).get('/health').set('Origin', FOREIGN);

    expect(response.status).toBe(403);
    expect(response.body.code).toBe(CORS_ORIGIN_DENIED_CODE);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(response.body.status).toBe('error');
  });

  it('does not echo the foreign Origin or the CORS error text in the response', async () => {
    const response = await request(app).get('/health').set('Origin', FOREIGN);

    expect(JSON.stringify(response.body)).not.toContain(FOREIGN);
    expect(JSON.stringify(response.body)).not.toContain('Not allowed by CORS');
  });
});
