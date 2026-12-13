/**
 * System test (spec 35): the Node-side happy flow against the RUNNING stack.
 *
 * Not part of `npm test` (jest.config.js ignores /tests/system/); run it with
 * `npm run test:system` once `docker compose ... up -d --build` is healthy. It talks to the real
 * gateway, the real CloudAMQP broker, the real python-rule-service and the real database -
 * nothing is mocked. A create -> deactivate -> delete round trip of one IP rule.
 *
 * Env: SYSTEM_TEST_BASE_URL (default http://localhost:3000), SYSTEM_TEST_USER_ID (default 1,
 * the seeded user).
 */

const BASE_URL: string = process.env.SYSTEM_TEST_BASE_URL ?? 'http://localhost:3000';
const USER_ID: string = process.env.SYSTEM_TEST_USER_ID ?? '1';
const API: string = `${BASE_URL}/api/firewall`;

/** This phase's fixture range is 203.0.113.90-.129 (PROMPT.md); .110 is used by nothing else. */
const TEST_IP: string = '203.0.113.110';

/** Each poll step gives Python this long to apply a command before failing with a clear message. */
const POLL_DEADLINE_MS: number = 30_000;
const POLL_INTERVAL_MS: number = 500;
/** Self-heal + appear + deactivate + delete = 4 polls; the jest timeout exceeds their sum (120 s). */
const POLL_STEPS: number = 4;
const JEST_TIMEOUT_MS: number = POLL_STEPS * POLL_DEADLINE_MS + 30_000;

const UUID_PATTERN: RegExp = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface IpRule {
  id: number;
  value: string;
  mode: string;
  direction: string;
  active: boolean;
}

interface JsonResponse {
  status: number;
  body: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isIpRule(value: unknown): value is IpRule {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    typeof value.value === 'string' &&
    typeof value.mode === 'string' &&
    typeof value.direction === 'string' &&
    typeof value.active === 'boolean'
  );
}

/** Narrows an accepted write response: `{ status: 'accepted', operation_id: <uuid> }`. */
function readOperationId(response: JsonResponse): string {
  const body: unknown = response.body;
  if (
    response.status !== 202 ||
    !isRecord(body) ||
    typeof body.operation_id !== 'string' ||
    !UUID_PATTERN.test(body.operation_id)
  ) {
    throw new Error(
      `expected 202 with a UUID operation_id, got ${response.status} ${JSON.stringify(body)}`
    );
  }
  return body.operation_id;
}

async function request(
  method: string,
  path: string,
  payload?: Record<string, unknown>
): Promise<JsonResponse> {
  const response: Response = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-User-Id': USER_ID },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
  const text: string = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // keep the raw text: a non-JSON body is itself the failure worth reporting
  }
  return { status: response.status, body };
}

/** Every IP rule of the user (blacklist and whitelist), narrowed from `GET /rules?type=ip`. */
async function listIpRules(): Promise<IpRule[]> {
  const { status, body } = await request('GET', '/rules?type=ip');
  if (status !== 200 || !isRecord(body) || !isRecord(body.ip)) {
    throw new Error(`GET /rules?type=ip answered ${status} ${JSON.stringify(body)}`);
  }
  const grouped: Record<string, unknown> = body.ip;
  const rules: IpRule[] = [];
  for (const list of [grouped.blacklist, grouped.whitelist]) {
    if (Array.isArray(list)) {
      for (const item of list as unknown[]) {
        if (isIpRule(item)) {
          rules.push(item);
        }
      }
    }
  }
  return rules;
}

async function findTestRule(): Promise<IpRule | undefined> {
  return (await listIpRules()).find((rule: IpRule): boolean => rule.value === TEST_IP);
}

const sleep = (ms: number): Promise<void> => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * The one bounded poll: re-reads the rule until `done` accepts it, or fails after POLL_DEADLINE_MS
 * with a message naming the step and the likely cause (never a bare jest timeout).
 */
async function pollRule(
  step: string,
  done: (rule: IpRule | undefined) => boolean
): Promise<IpRule | undefined> {
  const deadline: number = Date.now() + POLL_DEADLINE_MS;
  for (;;) {
    const rule: IpRule | undefined = await findTestRule();
    if (done(rule)) {
      return rule;
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `${step}: rule ${TEST_IP} did not reach the expected state within ${
          POLL_DEADLINE_MS / 1000
        } s - is python-rule-service running and bound to the queue?`
      );
    }
    await sleep(POLL_INTERVAL_MS);
  }
}

describe('system test: IP rule happy flow against the running stack', () => {
  let createdId: number | undefined;

  afterAll(async (): Promise<void> => {
    // Best effort, never masks the original failure. If the create is still queued (Python was
    // down) there is no id to delete; the self-heal step of the NEXT run cleans that up.
    if (createdId === undefined) {
      return;
    }
    try {
      const rule: IpRule | undefined = await findTestRule();
      if (rule !== undefined) {
        await request('DELETE', '/rules', { ids: [rule.id] });
      }
    } catch (error: unknown) {
      process.stderr.write(
        `system test cleanup failed: ${error instanceof Error ? error.message : String(error)}\n`
      );
    }
  });

  it(
    'creates, deactivates and deletes an IP rule through the broker and Python',
    async (): Promise<void> => {
      // 1. Self-heal: a previous failed run may have left the rule behind.
      const leftover: IpRule | undefined = await findTestRule();
      if (leftover !== undefined) {
        readOperationId(await request('DELETE', '/rules', { ids: [leftover.id] }));
        await pollRule('self-heal (delete leftover)', rule => rule === undefined);
      }

      // 2. Create.
      const created: JsonResponse = await request('POST', '/ips', {
        values: [TEST_IP],
        mode: 'blacklist',
      });
      readOperationId(created);

      // 3. Python applied it: active, blacklist, direction any (spec 32).
      const appeared: IpRule | undefined = await pollRule('create', rule => rule !== undefined);
      if (appeared === undefined) {
        throw new Error('unreachable: poll returned without the rule');
      }
      createdId = appeared.id;
      expect(appeared.active).toBe(true);
      expect(appeared.mode).toBe('blacklist');
      expect(appeared.direction).toBe('any');

      // 4. Deactivate.
      readOperationId(await request('PATCH', '/rules/status', { ids: [appeared.id], active: false }));
      await pollRule('deactivate', rule => rule !== undefined && !rule.active);

      // 5. Delete.
      readOperationId(await request('DELETE', '/rules', { ids: [appeared.id] }));
      await pollRule('delete', rule => rule === undefined);
      createdId = undefined;
    },
    JEST_TIMEOUT_MS
  );
});
