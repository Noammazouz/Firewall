import request from 'supertest';
import { Express } from 'express';
import { FakeCommandPublisher } from '../../../../fixtures/FakeCommandPublisher';
import { buildTestApp } from '../../../../fixtures/buildTestApp';
import { Logger } from '../../../../../src/main/Logger';
import {
  CommandPublisherPort,
  RuleCommand,
} from '../../../../../src/application/ports/out/CommandPublisherPort';
import {
  BodyParserErrorCode,
  INVALID_JSON_MESSAGE,
  PAYLOAD_TOO_LARGE_MESSAGE,
} from '../../../../../src/adapters/in/http/middleware/bodyParserErrors';

/**
 * Spec 26 (plan ruling 12): a body `express.json()` cannot accept is a client mistake - 400 for
 * malformed JSON, 413 for an oversized body - answered with a fixed message, logged at `warn`
 * without a stack, and never published. Through the real app (`buildTestApp`).
 */

type WriteMethod = 'post' | 'delete' | 'patch';

interface WriteRoute {
  method: WriteMethod;
  path: string;
  validBody: Record<string, unknown>;
}

/** The five write routes, each with a valid body for the positive control. */
const WRITE_ROUTES: readonly WriteRoute[] = [
  {
    method: 'post',
    path: '/api/firewall/ips',
    validBody: { values: ['203.0.113.90'], mode: 'blacklist' },
  },
  {
    method: 'post',
    path: '/api/firewall/domains',
    validBody: { values: ['closeout-malformed.example.test'], mode: 'blacklist' },
  },
  {
    method: 'post',
    path: '/api/firewall/ports',
    validBody: { values: [59100], mode: 'blacklist' },
  },
  { method: 'delete', path: '/api/firewall/rules', validBody: { ids: [1] } },
  { method: 'patch', path: '/api/firewall/rules/status', validBody: { ids: [1], active: false } },
];

const MALFORMED_BODY = '{"values": [';

/** Valid JSON, larger than Express's default 100 KB body limit. */
const OVERSIZED_BODY = JSON.stringify({
  values: ['203.0.113.91'],
  mode: 'blacklist',
  padding: 'x'.repeat(101 * 1024),
});

const ECHO_MARKER_SCRIPT = '<script>alert(1)</script>';
const ECHO_MARKER_LINE = 'CLOSEOUT-INJECTED-LINE';
const ECHO_BODY = `{"values": [${ECHO_MARKER_SCRIPT}\n${ECHO_MARKER_LINE}`;

function send(app: Express, route: WriteRoute, body: string): request.Test {
  return request(app)
    [route.method](route.path)
    .set('Content-Type', 'application/json')
    .set('X-User-Id', '1')
    .send(body);
}

/** A publisher that fails with a plain, non-domain Error - the generic 500 branch's input. */
class ThrowingPlainErrorPublisher implements CommandPublisherPort {
  public readonly calls: RuleCommand[] = [];

  async publish(command: RuleCommand): Promise<void> {
    this.calls.push(command);
    throw new Error('internal detail that must not reach the client');
  }
}

describe('Malformed / oversized request body (spec 26)', () => {
  let app: Express;
  let publisher: FakeCommandPublisher;

  beforeEach(() => {
    publisher = new FakeCommandPublisher();
    app = buildTestApp(publisher);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe.each(WRITE_ROUTES)('$method $path', (route) => {
    it('answers malformed JSON with 400 INVALID_JSON and publishes nothing', async () => {
      const response = await send(app, route, MALFORMED_BODY).expect(400);

      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.body).toStrictEqual({
        status: 'error',
        code: BodyParserErrorCode.InvalidJson,
        message: INVALID_JSON_MESSAGE,
      });
      expect(publisher.calls).toHaveLength(0);
    });

    it('positive control: the same route with a valid body answers 202 and publishes once', async () => {
      const response = await request(app)
        [route.method](route.path)
        .set('X-User-Id', '1')
        .send(route.validBody)
        .expect(202);

      expect(response.body.status).toBe('accepted');
      expect(publisher.calls).toHaveLength(1);
    });
  });

  it('answers a body over the default limit with 413 PAYLOAD_TOO_LARGE and publishes nothing', async () => {
    const response = await send(app, WRITE_ROUTES[0], OVERSIZED_BODY).expect(413);

    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toStrictEqual({
      status: 'error',
      code: BodyParserErrorCode.PayloadTooLarge,
      message: PAYLOAD_TOO_LARGE_MESSAGE,
    });
    expect(publisher.calls).toHaveLength(0);
  });

  it('never echoes the malformed body back in the response', async () => {
    const response = await send(app, WRITE_ROUTES[0], ECHO_BODY).expect(400);

    expect(response.text).not.toContain(ECHO_MARKER_SCRIPT);
    expect(response.text).not.toContain('<script>');
    expect(response.text).not.toContain(ECHO_MARKER_LINE);
    expect(response.body.message).toBe(INVALID_JSON_MESSAGE);
  });

  it('logs once at warn with the code only - no error log, no stack, no body text', async () => {
    const logger = Logger.getInstance();
    const warnSpy = jest.spyOn(logger, 'warn');
    const errorSpy = jest.spyOn(logger, 'error');

    await send(app, WRITE_ROUTES[0], ECHO_BODY).expect(400);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toStrictEqual({ code: BodyParserErrorCode.InvalidJson });
    expect(errorSpy).not.toHaveBeenCalled();

    const logged = JSON.stringify(warnSpy.mock.calls);
    expect(logged).not.toContain('stack');
    expect(logged).not.toContain(ECHO_MARKER_SCRIPT);
    expect(logged).not.toContain(ECHO_MARKER_LINE);
  });

  it('still answers a non-body-parser error with the unchanged generic 500', async () => {
    // Chosen input for the 500 branch: a publisher fake that throws a plain Error.
    const throwingPublisher = new ThrowingPlainErrorPublisher();
    const failingApp = buildTestApp(throwingPublisher);

    const response = await request(failingApp)
      .post('/api/firewall/ips')
      .set('X-User-Id', '1')
      .send(WRITE_ROUTES[0].validBody)
      .expect(500);

    expect(response.body).toStrictEqual({
      status: 'error',
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred',
    });
    expect(throwingPublisher.calls).toHaveLength(1);
    expect(response.text).not.toContain('internal detail');
  });
});
