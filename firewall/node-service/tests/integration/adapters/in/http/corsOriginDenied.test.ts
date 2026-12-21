import request from 'supertest';
import { Express } from 'express';
import { FakeCommandPublisher } from '../../../../fixtures/FakeCommandPublisher';
import { buildTestApp } from '../../../../fixtures/buildTestApp';
import { Logger } from '../../../../../src/main/Logger';
import {
  CORS_ORIGIN_DENIED_CODE,
  CORS_ORIGIN_DENIED_MESSAGE,
} from '../../../../../src/adapters/in/http/middleware/corsErrors';

/**
 * Spec 35a part A (Question Q16, ruled (A)): a request whose `Origin` is not allowed is a client
 * mistake - 403 `CORS_ORIGIN_DENIED` with a fixed message, logged once at `warn` with the code
 * only, never echoing the origin, never granting it a CORS header and never publishing. Through
 * the real app (`buildTestApp`). The `GET /health` case is in `getRulesAndCors.test.ts`.
 */

const FOREIGN = 'https://evil.example.test';
const FOREIGN_HOST = 'evil.example.test';
const OLD_CORS_ERROR_TEXT = 'Not allowed by CORS';

const EXPECTED_BODY = {
  status: 'error',
  code: CORS_ORIGIN_DENIED_CODE,
  message: CORS_ORIGIN_DENIED_MESSAGE,
} as const;

describe('CORS - a foreign Origin is answered 403 CORS_ORIGIN_DENIED (spec 35a)', () => {
  let app: Express;
  let publisher: FakeCommandPublisher;

  beforeEach(() => {
    publisher = new FakeCommandPublisher();
    app = buildTestApp(publisher);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('answers a foreign-Origin OPTIONS preflight with 403, no CORS header, nothing published', async () => {
    const response = await request(app)
      .options('/api/firewall/ips')
      .set('Origin', FOREIGN)
      .set('Access-Control-Request-Method', 'POST');

    expect(response.status).toBe(403);
    expect(response.body).toStrictEqual(EXPECTED_BODY);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(publisher.calls).toHaveLength(0);
  });

  it('answers a foreign-Origin POST write with 403, no CORS header, nothing published', async () => {
    const response = await request(app)
      .post('/api/firewall/ips')
      .set('Origin', FOREIGN)
      .set('X-User-Id', '1')
      .send({ values: ['203.0.113.121'], mode: 'blacklist' });

    expect(response.status).toBe(403);
    expect(response.body).toStrictEqual(EXPECTED_BODY);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(publisher.calls).toHaveLength(0);
  });

  it('never echoes the origin or the old CORS error text in the response', async () => {
    const response = await request(app)
      .post('/api/firewall/ips')
      .set('Origin', FOREIGN)
      .set('X-User-Id', '1')
      .send({ values: ['203.0.113.122'], mode: 'blacklist' });

    expect(response.text).not.toContain(FOREIGN_HOST);
    expect(response.text).not.toContain(OLD_CORS_ERROR_TEXT);
  });

  it('logs once at warn with the code only - no error log, no origin, no stack', async () => {
    const logger = Logger.getInstance();
    const warnSpy = jest.spyOn(logger, 'warn');
    const errorSpy = jest.spyOn(logger, 'error');

    await request(app).get('/health').set('Origin', FOREIGN).expect(403);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toStrictEqual({ code: CORS_ORIGIN_DENIED_CODE });
    expect(errorSpy).not.toHaveBeenCalled();

    const logged = JSON.stringify([...warnSpy.mock.calls, ...errorSpy.mock.calls]);
    expect(logged).not.toContain(FOREIGN_HOST);
    expect(logged).not.toContain(OLD_CORS_ERROR_TEXT);
    expect(logged).not.toContain('stack');
  });
});
