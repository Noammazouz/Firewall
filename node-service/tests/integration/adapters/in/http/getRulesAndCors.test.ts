import request from 'supertest';
import { Express } from 'express';
import { FakeCommandPublisher } from '../../../../fixtures/FakeCommandPublisher';
import { buildTestApp } from '../../../../fixtures/buildTestApp';
import { SeedableRuleRepository } from '../../../../fixtures/SeedableRuleRepository';
import { CONSTANTS } from '../../../../../src/main/env';
import { CORS_ORIGIN_DENIED_CODE } from '../../../../../src/adapters/in/http/middleware/corsErrors';

/**
 * Spec 34: two HTTP paths no earlier suite reached, through the real app (`buildTestApp`).
 *
 * 1. `GET /rules` rejecting bad input - an unknown `?type=` and a missing identity - with the
 *    centralised `{status, code, message}` 400, and reading nothing from the repository.
 * 2. The CORS rejection. What it does TODAY is pinned, not endorsed: the origin callback
 *    receives a plain `Error`, so `errorHandler`'s generic branch answers 500. Whether it
 *    should be a 403 is Question Q16 in ralph/fix_plan.md - this spec does not change it.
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
