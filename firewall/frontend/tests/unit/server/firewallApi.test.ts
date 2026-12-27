import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { ApiFailureKind } from '@/config/rules';
import { getHealth, getRules } from '@/server/firewallApi';
import { Logger } from '@/server/Logger';

type Handler = (request: http.IncomingMessage, response: http.ServerResponse) => void;

const EMPTY = {
  ips: { blacklist: [], whitelist: [] },
  domains: { blacklist: [], whitelist: [] },
  ports: { blacklist: [], whitelist: [] },
};
const IP_RULE = {
  id: 1,
  userId: 7,
  type: 'ip',
  mode: 'blacklist',
  value: '203.0.113.5',
  active: true,
  direction: 'src',
  expiresAt: null,
};
/** A file of the kernel agent's tests: the same answer of the API, read by the other consumer. */
const FIXTURE = path.resolve(
  __dirname,
  '../../../../../kernel/firewall-agent/tests/fixtures/api_rules_grouped.json'
);

let handler: Handler;
let warn: jest.SpyInstance;
const server = http.createServer((request, response) => handler(request, response));

function reply(status: number, body: string): void {
  handler = (_request, response) => {
    response.writeHead(status, { 'Content-Type': 'application/json' }).end(body);
  };
}

const replyJson = (body: unknown, status = 200): void => reply(status, JSON.stringify(body));
const withIpRule = (rule: unknown): unknown => ({
  ...EMPTY,
  ips: { blacklist: [rule], whitelist: [] },
});

beforeAll(async () => {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  Object.assign(process.env, {
    ENV: 'production',
    PORT: '3001',
    SERVER_URL: `http://127.0.0.1:${port}`,
    FIREWALL_USER_ID: '7',
  });
});

beforeEach(() => {
  warn = jest.spyOn(Logger.getInstance(), 'warn').mockImplementation();
});

afterEach(() => warn.mockRestore());

afterAll(() => {
  Logger.getInstance().restoreConsole();
  server.closeAllConnections();
  server.close();
});

// A static page would keep an answer of `fetch`: the rules and the health have to be read each time.
it.each([
  ['getRules', getRules],
  ['getHealth', getHealth],
])('%s never takes its answer from a cache', async (_name, read) => {
  reply(200, JSON.stringify(EMPTY));
  const fetched = jest.spyOn(globalThis, 'fetch');
  await read();
  expect(fetched.mock.calls.map(([, init]) => init?.cache)).toEqual(['no-store']);
  fetched.mockRestore();
});

describe('getRules', () => {
  it('asks for the rules of the configured user and returns one list', async () => {
    const seen: unknown[] = [];
    handler = (request, response) => {
      seen.push([request.method, request.url, request.headers['x-user-id']]);
      response.end(JSON.stringify(withIpRule(IP_RULE)));
    };
    await expect(getRules()).resolves.toEqual({ ok: true, data: [IP_RULE] });
    expect(seen).toEqual([['GET', '/api/firewall/rules', '7']]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('returns an empty list for an empty rule set', async () => {
    replyJson(EMPTY);
    await expect(getRules()).resolves.toEqual({ ok: true, data: [] });
  });

  it('accepts and drops fields that it does not know', async () => {
    replyJson({ ...(withIpRule({ ...IP_RULE, note: 'x' }) as object), extra: 1 });
    await expect(getRules()).resolves.toEqual({ ok: true, data: [IP_RULE] });
  });

  it('accepts the answer that the kernel agent is tested with', async () => {
    reply(200, fs.readFileSync(FIXTURE, 'utf8'));
    const result = await getRules();
    expect(result.ok && result.data.map(rule => rule.id).sort()).toEqual([
      10, 11, 12, 13, 20, 21, 30, 31,
    ]);
  });

  it.each([
    ['a missing field', withIpRule({ ...IP_RULE, active: undefined })],
    ['an IP rule without a direction', withIpRule({ ...IP_RULE, direction: undefined })],
    ['an unknown rule type', withIpRule({ ...IP_RULE, type: 'mac' })],
    ['an unknown direction', withIpRule({ ...IP_RULE, direction: 'both' })],
    ['a rule in the list of the other mode', withIpRule({ ...IP_RULE, mode: 'whitelist' })],
    ['an expiry that is not a date', withIpRule({ ...IP_RULE, expiresAt: 'soon' })],
    ['a missing group', { ...EMPTY, ports: undefined }],
  ])('calls an answer with %s unexpected', async (_case, body) => {
    replyJson(body);
    await expect(getRules()).resolves.toEqual({
      ok: false,
      failure: { kind: ApiFailureKind.Unexpected },
    });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'a refusal, with its code',
      400,
      '{"status":"error","code":"VALIDATION_ERROR","message":"User ID is required"}',
      { kind: ApiFailureKind.Rejected, code: 'VALIDATION_ERROR' },
    ],
    [
      'a server error, with its code',
      500,
      '{"status":"error","code":"INTERNAL_SERVER_ERROR","message":"x"}',
      { kind: ApiFailureKind.Rejected, code: 'INTERNAL_SERVER_ERROR' },
    ],
    ['the rate limit', 429, '{"status":"error"}', { kind: ApiFailureKind.RateLimited }],
    ['an error page', 502, '<html>bad gateway</html>', { kind: ApiFailureKind.Unexpected }],
    ['text that is not JSON', 200, 'hello', { kind: ApiFailureKind.Unexpected }],
  ])('returns %s', async (_case, status, body, failure) => {
    reply(status, body);
    await expect(getRules()).resolves.toEqual({ ok: false, failure });
    expect(warn).toHaveBeenCalledWith(
      'API call failed',
      expect.objectContaining({ ...failure, status })
    );
  });

  it('returns unreachable when the connection is cut', async () => {
    handler = request => request.socket.destroy();
    await expect(getRules()).resolves.toEqual({
      ok: false,
      failure: { kind: ApiFailureKind.Unreachable },
    });
  });

  it('gives up after 5 seconds', async () => {
    let answer: NodeJS.Timeout | undefined;
    handler = (_request, response) => {
      answer = setTimeout(() => response.end(JSON.stringify(EMPTY)), 10_000);
    };
    const started = Date.now();
    await expect(getRules()).resolves.toEqual({
      ok: false,
      failure: { kind: ApiFailureKind.Timeout },
    });
    clearTimeout(answer);
    expect(Date.now() - started).toBeGreaterThanOrEqual(4900);
    expect(Date.now() - started).toBeLessThan(7000);
  }, 15_000);
});

it('lets an error that Next.js uses to stop a render through', async () => {
  const signal = Object.assign(new Error('stop'), { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
  const fetchSpy = jest.spyOn(global, 'fetch').mockRejectedValueOnce(signal);
  await expect(getRules()).rejects.toBe(signal);
  fetchSpy.mockRestore();
});

describe('getHealth', () => {
  it('reads /health', async () => {
    const seen: unknown[] = [];
    handler = (request, response) => {
      seen.push(request.url);
      response.end('{"status":"ok"}');
    };
    await expect(getHealth()).resolves.toEqual({ ok: true, data: { status: 'ok' } });
    expect(seen).toEqual(['/health']);
  });

  it('calls another status unexpected', async () => {
    replyJson({ status: 'down' });
    await expect(getHealth()).resolves.toEqual({
      ok: false,
      failure: { kind: ApiFailureKind.Unexpected },
    });
  });
});
