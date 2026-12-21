import request from 'supertest';
import { Express } from 'express';
import { FakeCommandPublisher } from '../../../../fixtures/FakeCommandPublisher';
import { buildTestApp } from '../../../../fixtures/buildTestApp';
import { Logger } from '../../../../../src/main/Logger';
import {
  ROUTE_NOT_FOUND_CODE,
  ROUTE_NOT_FOUND_MESSAGE,
} from '../../../../../src/adapters/in/http/middleware/routeNotFound';

/**
 * Spec 27 (plan ruling 13): a request no route matches - an unknown path inside or outside
 * `/api/firewall`, or a known path with a method it does not have - is answered with JSON 404
 * `ROUTE_NOT_FOUND` and a fixed message, never Express's HTML page and never an echo of the path.
 * Through the real app (`buildTestApp`).
 */

type Method = 'get' | 'post' | 'put';

interface UnmatchedRequest {
  method: Method;
  path: string;
}

const UNMATCHED_REQUESTS: readonly UnmatchedRequest[] = [
  { method: 'get', path: '/api/firewall/nope' },
  { method: 'post', path: '/api/firewall/nope' },
  { method: 'get', path: '/nope' },
  { method: 'put', path: '/api/firewall/rules' },
];

const SCRIPT_PATH = '/api/firewall/%3Cscript%3E';

const EXPECTED_BODY = {
  status: 'error',
  code: ROUTE_NOT_FOUND_CODE,
  message: ROUTE_NOT_FOUND_MESSAGE,
};

describe('Unknown routes answer JSON 404 (spec 27)', () => {
  let app: Express;
  let publisher: FakeCommandPublisher;

  beforeEach(() => {
    publisher = new FakeCommandPublisher();
    app = buildTestApp(publisher);
  });

  afterEach(() => {
    // Nothing in this file may reach the broker.
    expect(publisher.calls).toHaveLength(0);
    jest.restoreAllMocks();
  });

  describe.each(UNMATCHED_REQUESTS)('$method $path', ({ method, path }) => {
    it('answers 404 application/json ROUTE_NOT_FOUND with the fixed message', async () => {
      const response = await request(app)[method](path).set('X-User-Id', '1').expect(404);

      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toStrictEqual(EXPECTED_BODY);
    });
  });

  it('never echoes the requested path back in the response', async () => {
    const response = await request(app).get(SCRIPT_PATH).expect(404);

    expect(response.text).not.toContain('<script>');
    expect(response.text).not.toContain('%3Cscript');
    expect(response.body).toStrictEqual(EXPECTED_BODY);
  });

  it('logs once at warn with the fixed code and message only - no path', async () => {
    const logger = Logger.getInstance();
    const warnSpy = jest.spyOn(logger, 'warn');
    const errorSpy = jest.spyOn(logger, 'error');

    await request(app).get(SCRIPT_PATH).expect(404);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toStrictEqual({
      code: ROUTE_NOT_FOUND_CODE,
      message: ROUTE_NOT_FOUND_MESSAGE,
    });
    expect(errorSpy).not.toHaveBeenCalled();

    const logged = JSON.stringify(warnSpy.mock.calls);
    expect(logged).not.toContain('script');
  });

  it('positive control: GET /health still answers 200 {status: "ok"}', async () => {
    const response = await request(app).get('/health').expect(200);

    expect(response.body).toStrictEqual({ status: 'ok' });
  });

  it('positive control: GET /api/firewall/rules still answers 200', async () => {
    const response = await request(app).get('/api/firewall/rules').set('X-User-Id', '1').expect(200);

    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toHaveProperty('ips');
  });
});
