import { refresh } from 'next/cache';
import { RuleDirection, RuleMode, RuleType } from '@/config/rules';
import { WriteStatus, type WriteResult } from '@/config/writes';
import { addRules, deleteRule, setRuleActive } from '@/server/actions/rules';
import { Logger } from '@/server/Logger';

/* The actions run with the real API client; only `fetch` stands in for the API. */

jest.mock('next/cache', () => ({ refresh: jest.fn() }));

const SERVER = 'http://127.0.0.1:3000';
const OPERATION = '7b0c6a52-0000-4000-8000-000000000001';

interface Sent {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
  readonly headers: unknown;
}

interface StoredRule {
  readonly id: number;
  readonly type: RuleType;
  readonly mode: RuleMode;
  readonly value: string | number;
  readonly active: boolean;
  readonly direction: RuleDirection;
}

let writes: Sent[];
let reads: number;
/** The rules that read number `n` (from 1) sees. */
let rulesAt: (n: number) => readonly StoredRule[] | Response;
let answerWrite: () => Response;

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status });

function grouped(rules: readonly StoredRule[]): unknown {
  const of = (type: RuleType): unknown => ({
    blacklist: rules.filter(r => r.type === type && r.mode === RuleMode.Blacklist),
    whitelist: rules.filter(r => r.type === type && r.mode === RuleMode.Whitelist),
  });
  return { ips: of(RuleType.Ip), domains: of(RuleType.Domain), ports: of(RuleType.Port) };
}

function stored(
  id: number,
  type: RuleType,
  value: string | number,
  other: Partial<StoredRule> = {}
): StoredRule {
  const rule = {
    id,
    type,
    value,
    mode: RuleMode.Blacklist,
    active: true,
    direction: RuleDirection.Any,
    ...other,
  };
  return { ...rule, userId: 1, expiresAt: null } as StoredRule;
}

async function fakeFetch(url: unknown, init: RequestInit = {}): Promise<Response> {
  if (init.method === 'GET') {
    reads += 1;
    const answer = rulesAt(reads);
    return answer instanceof Response ? answer : json(grouped(answer));
  }
  writes.push({
    method: init.method ?? '',
    path: String(url).replace(SERVER, ''),
    body: JSON.parse(String(init.body)) as unknown,
    headers: init.headers,
  });
  return answerWrite();
}

/** Runs an action to its end without waiting in real time. */
async function run(action: Promise<WriteResult>): Promise<WriteResult> {
  await jest.runAllTimersAsync();
  return action;
}

beforeAll(() => {
  Object.assign(process.env, {
    ENV: 'production',
    PORT: '3001',
    SERVER_URL: SERVER,
    FIREWALL_USER_ID: '7',
  });
});

beforeEach(() => {
  writes = [];
  reads = 0;
  rulesAt = () => [];
  answerWrite = () => json({ status: 'accepted', operation_id: OPERATION }, 202);
  jest.useFakeTimers();
  jest.spyOn(globalThis, 'fetch').mockImplementation(fakeFetch);
  jest.spyOn(Logger.getInstance(), 'warn').mockImplementation();
  jest.mocked(refresh).mockClear();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

afterAll(() => Logger.getInstance().restoreConsole());

const IP = '203.0.113.130';
const ADDS = [
  ...Object.values(RuleDirection).flatMap(direction =>
    Object.values(RuleMode).map(mode => ({
      input: { type: RuleType.Ip, mode, direction, values: [IP] },
      path: '/api/firewall/ips',
      body: { values: [IP], mode, direction },
    }))
  ),
  ...Object.values(RuleMode).map(mode => ({
    input: { type: RuleType.Domain, mode, values: ['S13-A.Example.test'] },
    path: '/api/firewall/domains',
    body: { values: ['s13-a.example.test'], mode },
  })),
  ...Object.values(RuleMode).map(mode => ({
    input: { type: RuleType.Port, mode, values: [59200] },
    path: '/api/firewall/ports',
    body: { values: [59200], mode },
  })),
];

describe('addRules', () => {
  it('has a case for every combination', () => expect(ADDS).toHaveLength(10));

  it.each(ADDS)('sends $body to $path', async ({ input, path, body }) => {
    await run(addRules(input));
    expect(writes).toEqual([
      {
        method: 'POST',
        path,
        body,
        headers: { 'X-User-Id': '7', 'Content-Type': 'application/json' },
      },
    ]);
  });

  const ips = (count: number): string[] => Array.from({ length: count }, (_, i) => `10.0.0.${i}`);
  const ofIps = (values: unknown): unknown => ({
    type: 'ip',
    mode: 'blacklist',
    direction: 'any',
    values,
  });

  it('takes 100 values, and counts a repeated one once', async () => {
    await run(addRules(ofIps([...ips(100), ...ips(100)])));
    expect((writes[0]?.body as { values: unknown[] }).values).toHaveLength(100);
  });

  it.each([
    ['nothing', undefined],
    ['a text', 'ip'],
    ['no type', { mode: 'blacklist', values: ['1.1.1.1'] }],
    ['an unknown type', { type: 'url', mode: 'blacklist', values: ['a.com'] }],
    ['no mode', { type: 'domain', values: ['a.com'] }],
    ['an unknown mode', { type: 'domain', mode: 'greylist', values: ['a.com'] }],
    ['no direction for an IP', { type: 'ip', mode: 'blacklist', values: ['1.1.1.1'] }],
    ['a direction for a port', { type: 'port', mode: 'blacklist', values: [1], direction: 'any' }],
    [
      'a direction for a domain',
      { type: 'domain', mode: 'blacklist', values: ['a.com'], direction: 'src' },
    ],
    ['an extra field', { type: 'port', mode: 'blacklist', values: [1], userId: 2 }],
    ['no values', { type: 'port', mode: 'blacklist' }],
    ['an empty list', { type: 'port', mode: 'blacklist', values: [] }],
    ['values that are no list', ofIps('1.1.1.1')],
    ['101 values', ofIps(ips(101))],
    ['a wrong IP', ofIps(['1.1.1.1', '256.1.1.1'])],
    ['a wrong domain', { type: 'domain', mode: 'blacklist', values: ['1.2.3.4'] }],
    ['a port as text', { type: 'port', mode: 'blacklist', values: ['80'] }],
    ['port 0', { type: 'port', mode: 'blacklist', values: [0] }],
  ])('asks the API nothing for %s', async (_case, input) => {
    await expect(run(addRules(input))).resolves.toEqual({
      status: WriteStatus.Failed,
      text: 'The request is not valid. Nothing was changed.',
    });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});

describe('setRuleActive and deleteRule', () => {
  it('send the one ID', async () => {
    await run(setRuleActive({ id: 4, active: false }));
    await run(deleteRule({ id: 5 }));
    expect(writes.map(({ method, path, body }) => [method, path, body])).toEqual([
      ['PATCH', '/api/firewall/rules/status', { ids: [4], active: false }],
      ['DELETE', '/api/firewall/rules', { ids: [5] }],
    ]);
  });

  const BAD_IDS: readonly (readonly [string, object])[] = [
    ['no ID', {}],
    ['ID 0', { id: 0 }],
    ['a negative ID', { id: -1 }],
    ['a fraction', { id: 1.5 }],
    ['an ID as text', { id: '1' }],
    ['an ID too large', { id: 2147483648 }],
    ['a list of IDs', { id: [1] }],
    ['an extra field', { id: 1, ids: [2] }],
  ];

  it.each([
    ...BAD_IDS.map(([name, input]) => [name, { active: true, ...input }] as const),
    ['no state', { id: 1 }] as const,
    ['a state as text', { id: 1, active: 'false' }] as const,
    ['nothing', null] as const,
  ])('setRuleActive asks the API nothing for %s', async (_case, input) => {
    await expect(run(setRuleActive(input))).resolves.toMatchObject({ status: WriteStatus.Failed });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it.each([...BAD_IDS, ['nothing', null] as const])(
    'deleteRule asks the API nothing for %s',
    async (_case, input) => {
      await expect(run(deleteRule(input))).resolves.toMatchObject({ status: WriteStatus.Failed });
      expect(globalThis.fetch).not.toHaveBeenCalled();
    }
  );
});

describe('after a write', () => {
  const rule = stored(4, RuleType.Port, 59200);
  const WRITES = [
    {
      name: 'add',
      start: () => addRules({ type: 'port', mode: 'blacklist', values: [59200] }),
      before: [] as StoredRule[],
      after: [rule],
      /** Reads before the write. */
      first: 1,
    },
    {
      name: 'switch',
      start: () => setRuleActive({ id: 4, active: false }),
      before: [rule],
      after: [{ ...rule, active: false }],
      first: 0,
    },
    {
      name: 'delete',
      start: () => deleteRule({ id: 4 }),
      before: [rule],
      after: [] as StoredRule[],
      first: 0,
    },
  ];

  describe.each(WRITES)('$name', ({ start, before, after, first }) => {
    it.each([1, 5])('is applied when read %i shows it, and reads no more', async visible => {
      rulesAt = n => (n >= first + visible ? after : before);
      await expect(run(start())).resolves.toEqual({
        status: WriteStatus.Applied,
        operationId: OPERATION,
        existing: [],
      });
      expect(reads).toBe(first + visible);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('is pending after 5 reads that do not show it', async () => {
      rulesAt = () => before;
      await expect(run(start())).resolves.toEqual({
        status: WriteStatus.Pending,
        operationId: OPERATION,
        existing: [],
      });
      expect(reads).toBe(first + 5);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('waits a second before each read, and counts a failed read', async () => {
      rulesAt = n => (n <= first ? before : new Response('', { status: 429 }));
      const action = start();
      await jest.advanceTimersByTimeAsync(999);
      expect(reads).toBe(first);
      await jest.advanceTimersByTimeAsync(1);
      expect(reads).toBe(first + 1);
      await expect(run(action)).resolves.toMatchObject({ status: WriteStatus.Pending });
      expect(reads).toBe(first + 5);
    });
  });

  it('is not applied while the rule has the other mode', async () => {
    rulesAt = n => (n === 1 ? [] : [{ ...rule, mode: RuleMode.Whitelist }]);
    await expect(
      run(addRules({ type: 'port', mode: 'blacklist', values: [59200] }))
    ).resolves.toMatchObject({ status: WriteStatus.Pending });
  });
});

describe('a value that exists already', () => {
  it.each([
    ['the same mode', RuleMode.Blacklist],
    ['the other mode', RuleMode.Whitelist],
  ])('is reported and not sent, with %s', async (_case, mode) => {
    rulesAt = () => [
      stored(1, RuleType.Ip, IP, { mode, active: false, direction: RuleDirection.Src }),
    ];
    await expect(
      run(addRules({ type: 'ip', mode: 'blacklist', direction: 'any', values: [IP] }))
    ).resolves.toEqual({
      status: WriteStatus.Unchanged,
      existing: [{ value: IP, mode, active: false, direction: RuleDirection.Src }],
    });
    expect(writes).toEqual([]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('leaves the other values to be sent', async () => {
    const old = stored(1, RuleType.Port, 59200);
    rulesAt = n => (n === 1 ? [old] : [old, stored(2, RuleType.Port, 59201)]);
    await expect(
      run(addRules({ type: 'port', mode: 'blacklist', values: [59200, 59201] }))
    ).resolves.toEqual({
      status: WriteStatus.Applied,
      operationId: OPERATION,
      existing: [{ value: 59200, mode: RuleMode.Blacklist, active: true }],
    });
    expect(writes.map(write => write.body)).toEqual([{ values: [59201], mode: 'blacklist' }]);
  });

  it('is not the same value of another type', async () => {
    rulesAt = () => [stored(1, RuleType.Domain, 'a.com')];
    await run(addRules({ type: 'port', mode: 'blacklist', values: [59200] }));
    expect(writes).toHaveLength(1);
  });
});

describe('a failed write', () => {
  const refusal = (status: number, code: string) => (): Response =>
    json({ status: 'error', code, message: 'secret detail' }, status);
  const FAILURES: readonly (readonly [string, () => Response, string])[] = [
    [
      '400',
      refusal(400, 'VALIDATION_ERROR'),
      'The firewall API refused the request. Nothing was changed.',
    ],
    [
      '429',
      refusal(429, 'RATE_LIMIT_EXCEEDED'),
      'Too many requests to the firewall API. Nothing was changed. Try again later.',
    ],
    [
      '503',
      refusal(503, 'MESSAGE_BROKER_UNAVAILABLE'),
      'The message broker is not reachable. Check the list before you try again.',
    ],
    [
      'another server error',
      refusal(500, 'INTERNAL_SERVER_ERROR'),
      'The firewall API reported an error. The change may or may not be applied: check the list before you try again.',
    ],
    [
      'a time-out',
      () => {
        throw new DOMException('late', 'TimeoutError');
      },
      'The firewall API took too long to answer. The change may or may not be applied: check the list before you try again.',
    ],
    [
      'no connection',
      () => {
        throw new TypeError('fetch failed');
      },
      'The firewall API cannot be reached. Check the list before you try again.',
    ],
    [
      'an unknown answer',
      () => json({ status: 'ok' }),
      'The firewall API sent an answer that this page does not understand. Check the list before you try again.',
    ],
  ];

  it('has its own text for each', () => {
    expect(new Set(FAILURES.map(([, , text]) => text)).size).toBe(FAILURES.length);
  });

  it.each(FAILURES)('says so for %s, and reads no more', async (_case, answer, text) => {
    answerWrite = answer;
    for (const action of [
      () => addRules({ type: 'port', mode: 'blacklist', values: [59200] }),
      () => setRuleActive({ id: 4, active: false }),
      () => deleteRule({ id: 4 }),
    ]) {
      reads = 0;
      const result = await run(action());
      expect(result).toEqual({ status: WriteStatus.Failed, text });
      expect(reads).toBeLessThanOrEqual(1);
    }
    expect(refresh).not.toHaveBeenCalled();
  });

  it('sends nothing when the rules cannot be read first', async () => {
    rulesAt = () => new Response('', { status: 429 });
    await expect(
      run(addRules({ type: 'port', mode: 'blacklist', values: [59200] }))
    ).resolves.toEqual({
      status: WriteStatus.Failed,
      text: 'The stored rules could not be read, so nothing was sent. Too many requests to the firewall API. Try again later.',
    });
    expect(writes).toEqual([]);
  });
});
