import request from 'supertest';
import { Express } from 'express';
import { CONSTANTS } from '../../../../../src/main/env';
import { FakeCommandPublisher } from '../../../../fixtures/FakeCommandPublisher';
import { buildTestApp } from '../../../../fixtures/buildTestApp';

// The read test sends 1001 requests through the real app; the default 5 s is too tight on a busy host.
jest.setTimeout(60_000);

const WRITE_MAX = CONSTANTS.RATE_LIMIT.WRITE.MAX_REQUESTS;
const READ_MAX = CONSTANTS.RATE_LIMIT.READ.MAX_REQUESTS;
const VALID_IP_BODY = { values: ['203.0.113.90'], mode: 'blacklist' };

/** Sends `count` valid POSTs and returns the status of each, in order. */
async function postIps(app: Express, count: number): Promise<number[]> {
  const statuses: number[] = [];
  for (let i = 0; i < count; i++) {
    const res = await request(app)
      .post('/api/firewall/ips')
      .set('X-User-Id', '1')
      .send(VALID_IP_BODY);
    statuses.push(res.status);
  }
  return statuses;
}

/** Sends `count` GETs to /health and returns the status of each, in order. */
async function getHealth(app: Express, count: number): Promise<number[]> {
  const statuses: number[] = [];
  for (let i = 0; i < count; i++) {
    statuses.push((await request(app).get('/health')).status);
  }
  return statuses;
}

describe('read / write rate limits (spec 30)', () => {
  let app: Express;

  // A fresh app per test: each app owns its own limiter counters, so nothing leaks between tests.
  beforeEach(() => {
    app = buildTestApp(new FakeCommandPublisher());
  });

  it('never rate-limits the 101st GET while the 101st POST is limited', async () => {
    const gets = await getHealth(app, WRITE_MAX + 1);
    expect(gets.filter((status) => status === 429)).toHaveLength(0);

    const freshApp = buildTestApp(new FakeCommandPublisher());
    const posts = await postIps(freshApp, WRITE_MAX + 1);
    expect(posts.slice(0, WRITE_MAX).every((status) => status === 202)).toBe(true);
    expect(posts[WRITE_MAX]).toBe(429);
  });

  it('keeps the counters independent: a GET still works after the write limit is reached', async () => {
    await postIps(app, WRITE_MAX + 1);

    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
  });

  it('keeps the counters independent: a POST still works after 101 GETs', async () => {
    await getHealth(app, WRITE_MAX + 1);

    const res = await request(app).post('/api/firewall/ips').set('X-User-Id', '1').send(VALID_IP_BODY);

    expect(res.status).toBe(202);
  });

  it('keeps the counters independent: a POST still works after the read limit is exhausted', async () => {
    // Fills the read counter to its maximum; a read limiter that also counted writes would 429 this POST.
    await getHealth(app, READ_MAX);

    const res = await request(app).post('/api/firewall/ips').set('X-User-Id', '1').send(VALID_IP_BODY);

    expect(res.status).toBe(202);
  });

  it('answers 429 with the JSON body and RateLimit headers once the read limit is reached', async () => {
    const statuses = await getHealth(app, READ_MAX);
    expect(statuses.every((status) => status === 200)).toBe(true);

    const res = await request(app).get('/health');

    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      status: 'error',
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests from this IP, please try again later.',
    });
    expect(res.headers['ratelimit-limit']).toBeDefined();
  });

  it('counts a PATCH as a write once the write limit is reached', async () => {
    await postIps(app, WRITE_MAX);

    const res = await request(app).patch('/api/firewall/rules/status').set('X-User-Id', '1').send({});

    expect(res.status).toBe(429);
    expect(res.body.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('counts a DELETE as a write once the write limit is reached', async () => {
    await postIps(app, WRITE_MAX);

    const res = await request(app).delete('/api/firewall/rules').set('X-User-Id', '1').send({});

    expect(res.status).toBe(429);
    expect(res.body.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('counts a HEAD as a read: it still works after the write limit is reached', async () => {
    await postIps(app, WRITE_MAX + 1);

    const res = await request(app).head('/health');

    expect(res.status).toBe(200);
  });

  it('counts an unknown GET route as a read, not a write', async () => {
    await postIps(app, WRITE_MAX + 1);

    const res = await request(app).get('/no-such-route');

    expect(res.status).toBe(404);
  });
});
