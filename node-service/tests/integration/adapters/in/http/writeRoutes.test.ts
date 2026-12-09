import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import request from 'supertest';
import { Express } from 'express';
import { MAX_ITEMS_PER_COMMAND } from '../../../../../src/application/ports/out/CommandPublisherPort';
import { FakeCommandPublisher } from '../../../../fixtures/FakeCommandPublisher';
import { buildTestApp } from '../../../../fixtures/buildTestApp';

/**
 * Spec 22 §5 and §7: the five write routes through the real Express app, controllers, Zod
 * schemas, use cases and error handler, with only the publisher replaced by a recorder.
 *
 * Every "publishes nothing" assertion is evidence only next to a positive control that sees
 * exactly one command for the same route - both are below, per route.
 */
type Method = 'post' | 'delete' | 'patch';

interface WriteRoute {
  readonly name: string;
  readonly method: Method;
  readonly path: string;
  readonly commandType: 'create_rules' | 'delete_rules' | 'set_rule_status';
  /** A valid body for this route. */
  readonly validBody: Record<string, unknown>;
  /** The payload the valid body must be published as (user 1). */
  readonly expectedPayload: Record<string, unknown>;
  /** A body carrying `count` items - the route's own array field. */
  readonly bodyWithItems: (items: unknown[]) => Record<string, unknown>;
  /** `count` distinct valid items for this route. */
  readonly distinctItems: (count: number) => unknown[];
}

const range = (count: number): number[] => Array.from({ length: count }, (_, index) => index + 1);

const ROUTES: readonly WriteRoute[] = [
  {
    name: 'POST /ips',
    method: 'post',
    path: '/api/firewall/ips',
    commandType: 'create_rules',
    validBody: { values: ['1.1.1.1'], mode: 'blacklist' },
    expectedPayload: {
      type: 'ip',
      mode: 'blacklist',
      direction: 'any',
      values: ['1.1.1.1'],
      user_id: 1,
    },
    bodyWithItems: items => ({ values: items, mode: 'blacklist' }),
    distinctItems: count => range(count).map(n => `10.0.${Math.floor(n / 256)}.${n % 256}`),
  },
  {
    name: 'POST /domains',
    method: 'post',
    path: '/api/firewall/domains',
    commandType: 'create_rules',
    validBody: { values: ['p9-example.example.test'], mode: 'whitelist' },
    expectedPayload: {
      type: 'domain',
      mode: 'whitelist',
      values: ['p9-example.example.test'],
      user_id: 1,
    },
    bodyWithItems: items => ({ values: items, mode: 'blacklist' }),
    distinctItems: count => range(count).map(n => `host${n}.example.com`),
  },
  {
    name: 'POST /ports',
    method: 'post',
    path: '/api/firewall/ports',
    commandType: 'create_rules',
    validBody: { values: [59001], mode: 'blacklist' },
    expectedPayload: { type: 'port', mode: 'blacklist', values: [59001], user_id: 1 },
    bodyWithItems: items => ({ values: items, mode: 'blacklist' }),
    distinctItems: range,
  },
  {
    name: 'DELETE /rules',
    method: 'delete',
    path: '/api/firewall/rules',
    commandType: 'delete_rules',
    validBody: { ids: [5, 6] },
    expectedPayload: { ids: [5, 6], user_id: 1 },
    bodyWithItems: items => ({ ids: items }),
    distinctItems: range,
  },
  {
    name: 'PATCH /rules/status',
    method: 'patch',
    path: '/api/firewall/rules/status',
    commandType: 'set_rule_status',
    validBody: { ids: [5], active: true },
    expectedPayload: { ids: [5], active: true, user_id: 1 },
    bodyWithItems: items => ({ ids: items, active: false }),
    distinctItems: range,
  },
];

const routeNamed = (name: string): WriteRoute => {
  const route = ROUTES.find(candidate => candidate.name === name);
  if (!route) {
    throw new Error(`no route ${name}`);
  }
  return route;
};

const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('write routes publish commands (spec 22)', () => {
  let app: Express;
  let publisher: FakeCommandPublisher;

  beforeEach(() => {
    publisher = new FakeCommandPublisher();
    app = buildTestApp(publisher);
  });

  function send(route: WriteRoute, body: unknown, userId: string | null = '1'): request.Test {
    const req = request(app)[route.method](route.path);
    if (userId !== null) {
      req.set('X-User-Id', userId);
    }
    return req.send(body as object);
  }

  // ---------------------------------------------------------------------------------------
  // Success: 202 {status, operation_id}; the published command carries the same id. Also the
  // POSITIVE CONTROL for every "publishes nothing" test below.
  // ---------------------------------------------------------------------------------------
  describe.each(ROUTES)('$name success', route => {
    it('answers 202 with only status and operation_id, and publishes exactly one command', async () => {
      const response = await send(route, route.validBody).expect(202);

      expect(response.body).toStrictEqual({
        status: 'accepted',
        operation_id: expect.stringMatching(UUID_V4_PATTERN),
      });
      expect(publisher.calls).toStrictEqual([
        {
          operation_id: response.body.operation_id,
          command_type: route.commandType,
          payload: route.expectedPayload,
        },
      ]);
    });

    it('answers 503, not 202, when the publisher fails - and attempted exactly one publish', async () => {
      publisher.shouldFail = true;

      const response = await send(route, route.validBody).expect(503);

      expect(response.body.code).toBe('MESSAGE_BROKER_UNAVAILABLE');
      expect(response.body.operation_id).toBeUndefined();
      expect(Object.keys(response.body).sort()).toEqual(['code', 'message', 'status']);
      expect(publisher.calls).toHaveLength(1);
    });

    it('answers 400 and publishes nothing without an X-User-Id header', async () => {
      const response = await send(route, route.validBody, null).expect(400);

      expect(response.body.code).toBe('VALIDATION_ERROR');
      expect(publisher.calls).toHaveLength(0);
    });

    // user_id is the ownership key Python scopes every rule statement by. Every other test here
    // sends user 1, which a controller hard-coding 1 would also satisfy - so use a different one.
    it('carries the X-User-Id header value (4, not the default 1) into payload.user_id', async () => {
      await send(route, route.validBody, '4').expect(202);

      expect(publisher.calls).toHaveLength(1);
      expect(publisher.calls[0].payload.user_id).toBe(4);
    });

    // Spec 24, brief Task 5 bullet 2: the operation_id is the idempotency key, so two requests must
    // never share one - a constant or a hash of the body would pass every test above.
    it('answers each request with a fresh operation_id, equal to the one that request published', async () => {
      const first = await send(route, route.validBody).expect(202);
      const second = await send(route, route.validBody).expect(202);

      expect(first.body.operation_id).not.toBe(second.body.operation_id);
      expect(publisher.calls.map(call => call.operation_id)).toStrictEqual([
        first.body.operation_id,
        second.body.operation_id,
      ]);
    });
  });

  it('POST /domains publishes the normalized domain (trimmed, lower-cased)', async () => {
    await send(routeNamed('POST /domains'), {
      values: ['  Example.COM  '],
      mode: 'blacklist',
    }).expect(202);

    expect(publisher.calls[0].payload).toMatchObject({ values: ['example.com'] });
  });

  // ---------------------------------------------------------------------------------------
  // Malformed requests: a synchronous 400 and NOTHING published (brief Task 3).
  // ---------------------------------------------------------------------------------------
  describe('malformed bodies: 400 and nothing published', () => {
    it.each([
      // POST /ips
      ['POST /ips', 'missing values', { mode: 'blacklist' }, 'VALIDATION_ERROR'],
      [
        'POST /ips',
        'values not an array',
        { values: '1.1.1.1', mode: 'blacklist' },
        'VALIDATION_ERROR',
      ],
      ['POST /ips', 'empty values', { values: [], mode: 'blacklist' }, 'VALIDATION_ERROR'],
      [
        'POST /ips',
        'an invalid IP',
        { values: ['1.1.1.1', '256.1.1.1'], mode: 'blacklist' },
        'INVALID_IPV4',
      ],
      ['POST /ips', 'missing mode', { values: ['1.1.1.1'] }, 'VALIDATION_ERROR'],
      // POST /domains
      ['POST /domains', 'missing values', { mode: 'blacklist' }, 'VALIDATION_ERROR'],
      [
        'POST /domains',
        'a number as a domain',
        { values: [123], mode: 'blacklist' },
        'VALIDATION_ERROR',
      ],
      ['POST /domains', 'empty values', { values: [], mode: 'blacklist' }, 'VALIDATION_ERROR'],
      [
        'POST /domains',
        'a blank domain',
        { values: ['   '], mode: 'blacklist' },
        'VALIDATION_ERROR',
      ],
      [
        'POST /domains',
        'a domain with a scheme',
        { values: ['a.com', 'https://b.com'], mode: 'blacklist' },
        'INVALID_DOMAIN',
      ],
      [
        'POST /domains',
        'a domain with a port',
        { values: ['a.com:8080'], mode: 'blacklist' },
        'INVALID_DOMAIN',
      ],
      [
        'POST /domains',
        'a domain with no dot',
        { values: ['localhost'], mode: 'blacklist' },
        'INVALID_DOMAIN',
      ],
      [
        'POST /domains',
        'an unknown mode',
        { values: ['a.com'], mode: 'greylist' },
        'VALIDATION_ERROR',
      ],
      // POST /ports
      ['POST /ports', 'missing values', { mode: 'blacklist' }, 'VALIDATION_ERROR'],
      ['POST /ports', 'empty values', { values: [], mode: 'blacklist' }, 'VALIDATION_ERROR'],
      ['POST /ports', 'port 0', { values: [0], mode: 'blacklist' }, 'VALIDATION_ERROR'],
      ['POST /ports', 'port 65536', { values: [65536], mode: 'blacklist' }, 'VALIDATION_ERROR'],
      [
        'POST /ports',
        'a port as a string',
        { values: ['80'], mode: 'blacklist' },
        'VALIDATION_ERROR',
      ],
      [
        'POST /ports',
        'a fractional port',
        { values: [80.5], mode: 'blacklist' },
        'VALIDATION_ERROR',
      ],
      ['POST /ports', 'missing mode', { values: [80] }, 'VALIDATION_ERROR'],
      // DELETE /rules
      ['DELETE /rules', 'missing ids', {}, 'VALIDATION_ERROR'],
      ['DELETE /rules', 'ids not an array', { ids: 5 }, 'VALIDATION_ERROR'],
      ['DELETE /rules', 'empty ids', { ids: [] }, 'VALIDATION_ERROR'],
      ['DELETE /rules', 'ids: [0]', { ids: [0] }, 'VALIDATION_ERROR'],
      ['DELETE /rules', 'a negative id', { ids: [5, -1] }, 'VALIDATION_ERROR'],
      ['DELETE /rules', 'ids: [2147483648]', { ids: [2147483648] }, 'VALIDATION_ERROR'],
      ['DELETE /rules', 'an id as a string', { ids: ['5'] }, 'VALIDATION_ERROR'],
      ['DELETE /rules', 'a fractional id', { ids: [1.5] }, 'VALIDATION_ERROR'],
      ['DELETE /rules', 'a boolean id', { ids: [true] }, 'VALIDATION_ERROR'],
      // PATCH /rules/status
      ['PATCH /rules/status', 'missing ids', { active: true }, 'VALIDATION_ERROR'],
      ['PATCH /rules/status', 'empty ids', { ids: [], active: true }, 'VALIDATION_ERROR'],
      ['PATCH /rules/status', 'ids: [0]', { ids: [0], active: true }, 'VALIDATION_ERROR'],
      [
        'PATCH /rules/status',
        'ids: [2147483648]',
        { ids: [2147483648], active: true },
        'VALIDATION_ERROR',
      ],
      [
        'PATCH /rules/status',
        'an id as a string',
        { ids: ['5'], active: true },
        'VALIDATION_ERROR',
      ],
      ['PATCH /rules/status', 'active: "true"', { ids: [5], active: 'true' }, 'VALIDATION_ERROR'],
      ['PATCH /rules/status', 'active: 1', { ids: [5], active: 1 }, 'VALIDATION_ERROR'],
      ['PATCH /rules/status', 'missing active', { ids: [5] }, 'VALIDATION_ERROR'],
    ])('%s: %s -> 400 %s', async (routeName, _label, body, code) => {
      const response = await send(routeNamed(routeName), body).expect(400);

      expect(response.body.status).toBe('error');
      expect(response.body.code).toBe(code);
      expect(publisher.calls).toHaveLength(0);
    });

    it.each([['2147483647'], ['1']])(
      'the id range is inclusive: DELETE ids [%s] is accepted',
      async id => {
        await send(routeNamed('DELETE /rules'), { ids: [Number(id)] }).expect(202);
        expect(publisher.calls).toHaveLength(1);
      }
    );
  });

  // ---------------------------------------------------------------------------------------
  // The 100-item bound (spec 21 review ruling, amendment 2026-12-02): counted as sent.
  // ---------------------------------------------------------------------------------------
  describe.each(ROUTES)('$name: at most MAX_ITEMS_PER_COMMAND items', route => {
    it('accepts exactly MAX_ITEMS_PER_COMMAND items (boundary control): 202 + one publish', async () => {
      const items = route.distinctItems(MAX_ITEMS_PER_COMMAND);

      await send(route, route.bodyWithItems(items)).expect(202);

      expect(publisher.calls).toHaveLength(1);
      const payload: { values?: readonly unknown[]; ids?: readonly unknown[] } =
        publisher.calls[0].payload;
      expect((payload.values ?? payload.ids)?.length).toBe(MAX_ITEMS_PER_COMMAND);
    });

    it('rejects MAX_ITEMS_PER_COMMAND + 1 items: 400 with fixed text, nothing published', async () => {
      const items = route.distinctItems(MAX_ITEMS_PER_COMMAND + 1);

      const response = await send(route, route.bodyWithItems(items)).expect(400);

      expect(response.body.code).toBe('VALIDATION_ERROR');
      expect(response.body.message).toMatch(/^(values|ids) must contain at most 100 items$/);
      expect(publisher.calls).toHaveLength(0);
    });

    it('counts the list as sent: 101 entries with duplicates (2 distinct) -> 400, nothing published', async () => {
      const [first, second] = route.distinctItems(2);
      const items = [...Array.from({ length: 50 }, () => [first, second]).flat(), first];
      expect(items).toHaveLength(MAX_ITEMS_PER_COMMAND + 1);

      await send(route, route.bodyWithItems(items)).expect(400);

      expect(publisher.calls).toHaveLength(0);
    });

    it('counts the list as sent: 101 copies of one value -> 400, nothing published', async () => {
      const [only] = route.distinctItems(1);
      const items = Array.from({ length: MAX_ITEMS_PER_COMMAND + 1 }, () => only);

      await send(route, route.bodyWithItems(items)).expect(400);

      expect(publisher.calls).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------------------------------
  // The shared bound contract: contracts/commands/invalid/*_too_many*.json (101 items each),
  // read at test time - the same files Python's test_command_contract.py rejects.
  // ---------------------------------------------------------------------------------------
  describe('the five *_too_many*.json contract files', () => {
    const INVALID_DIR = join(__dirname, '../../../../../../contracts/commands/invalid');
    const TOO_MANY_FILES = readdirSync(INVALID_DIR)
      .filter(name => name.includes('_too_many') && name.endsWith('.json'))
      .sort();

    interface TooManyFile {
      message: {
        command_type: string;
        payload: { type?: string; values?: unknown[]; ids?: unknown[]; user_id: number } & Record<
          string,
          unknown
        >;
      };
    }

    const load = (name: string): TooManyFile =>
      JSON.parse(readFileSync(join(INVALID_DIR, name), 'utf-8')) as TooManyFile;

    /** Which route a contract message is the body of. */
    function routeFor(file: TooManyFile): WriteRoute {
      const { command_type: commandType, payload } = file.message;
      if (commandType === 'create_rules') {
        return routeNamed(`POST /${payload.type}s`);
      }
      return routeNamed(commandType === 'delete_rules' ? 'DELETE /rules' : 'PATCH /rules/status');
    }

    it('there are exactly five, one per write route', () => {
      expect(TOO_MANY_FILES).toStrictEqual([
        'ids_too_many_delete.json',
        'ids_too_many_status.json',
        'values_too_many.json',
        'values_too_many_domain.json',
        'values_too_many_ip.json',
      ]);
      expect(new Set(TOO_MANY_FILES.map(name => routeFor(load(name)).name)).size).toBe(5);
    });

    it('every file carries exactly MAX_ITEMS_PER_COMMAND + 1 items - ties the constant to the contract', () => {
      for (const name of TOO_MANY_FILES) {
        const { payload } = load(name).message;
        expect({ name, length: (payload.values ?? payload.ids)?.length }).toStrictEqual({
          name,
          length: MAX_ITEMS_PER_COMMAND + 1,
        });
      }
    });

    it.each(TOO_MANY_FILES)('%s sent to its route -> 400, nothing published', async name => {
      const file = load(name);
      const { user_id: userId, type: _type, ...body } = file.message.payload;

      const response = await send(routeFor(file), body, String(userId)).expect(400);

      expect(response.body.code).toBe('VALIDATION_ERROR');
      expect(publisher.calls).toHaveLength(0);
    });
  });
});
