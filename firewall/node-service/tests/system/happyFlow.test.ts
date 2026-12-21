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

import { setTimeout as sleep } from 'node:timers/promises';
import { RuleMode } from '../../src/domain/enums/RuleMode';
import { RuleDirection } from '../../src/domain/enums/RuleDirection';

const BASE_URL: string = process.env.SYSTEM_TEST_BASE_URL ?? 'http://localhost:3000';
const USER_ID: string = process.env.SYSTEM_TEST_USER_ID ?? '1';
const API: string = `${BASE_URL}/api/firewall`;

/** This phase's fixture range is 203.0.113.90-.129 (PROMPT.md); .110 is used by nothing else. */
const TEST_IP: string = '203.0.113.110';

/** Each poll step gives Python this long to apply a command before failing with a clear message. */
const POLL_DEADLINE_MS: number = 30_000;
const POLL_INTERVAL_MS: number = 500;
/**
 * Each HTTP request gets this long to be answered (spec 35a B2): a gateway that accepts the
 * connection and never answers fails the test with a named message, not jest's bare timeout.
 */
const REQUEST_TIMEOUT_MS: number = 10_000;
/** Self-heal + appear + deactivate + delete = 4 polls. */
const POLL_STEPS: number = 4;
/**
 * Requests outside the polls: the first look for a leftover, the self-heal DELETE, the POST,
 * the PATCH and the DELETE = 5.
 */
const NON_POLL_REQUESTS: number = 5;
/**
 * Worst case of one poll: its deadline can pass while it sleeps, so one more request starts
 * after it: 30 s + 0.5 s + 10 s = 40.5 s.
 */
const POLL_WORST_CASE_MS: number = POLL_DEADLINE_MS + POLL_INTERVAL_MS + REQUEST_TIMEOUT_MS;
/**
 * Exceeds the worst case: 4 polls x 40.5 s + 5 requests x 10 s = 212 s, + 10 s margin = 222 s.
 */
const JEST_TIMEOUT_MS: number =
  POLL_STEPS * POLL_WORST_CASE_MS + NON_POLL_REQUESTS * REQUEST_TIMEOUT_MS + 10_000;
/** The cleanup makes at most two requests (look up + DELETE): 2 x 10 s + 5 s margin = 25 s. */
const CLEANUP_TIMEOUT_MS: number = 2 * REQUEST_TIMEOUT_MS + 5_000;

/** Hint for a step that waits for Python's FIRST apply of this run (self-heal, create). */
const HINT_CONSUMER_NOT_APPLYING: string = 'is python-rule-service running and bound to the queue?';
/**
 * Hint for a step after the create was applied (deactivate, delete): the consumer is up, so the
 * command itself went wrong.
 */
const HINT_COMMAND_WRONG: string =
  'the consumer already applied the create, so this command was published or applied wrongly' +
  ' - look for its operation_id in the python-rule-service logs (the backend logs the request' +
  ' line, not the id)';

const UUID_PATTERN: RegExp = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RULE_MODES: readonly string[] = Object.values(RuleMode);
const RULE_DIRECTIONS: readonly string[] = Object.values(RuleDirection);

interface IpRule {
  id: number;
  value: string;
  mode: RuleMode;
  direction: RuleDirection;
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
    RULE_MODES.includes(value.mode) &&
    typeof value.direction === 'string' &&
    RULE_DIRECTIONS.includes(value.direction) &&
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

/**
 * True for the error `fetch` raises when `AbortSignal.timeout` fires: a `DOMException` named
 * `TimeoutError`. Checked by name, not `instanceof Error` - the `DOMException` comes from Node's own
 * realm, not jest's test context, so `instanceof` is false there (seen in spec 35a criterion 13).
 */
function isTimeoutError(error: unknown): boolean {
  return isRecord(error) && error.name === 'TimeoutError';
}

async function request(
  method: string,
  path: string,
  payload?: Record<string, unknown>
): Promise<JsonResponse> {
  try {
    // One signal covers the whole exchange: the response head and the body read below.
    const response: Response = await fetch(`${API}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-User-Id': USER_ID },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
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
  } catch (error: unknown) {
    if (isTimeoutError(error)) {
      throw new Error(
        `${method} ${API}${path}: the gateway did not answer within ${REQUEST_TIMEOUT_MS / 1000} s`
      );
    }
    throw error;
  }
}

function isTestRule(rule: IpRule): boolean {
  return rule.value === TEST_IP;
}

/** Poll predicates: what each step waits for. */
function isAbsent(rule: IpRule | undefined): boolean {
  return rule === undefined;
}

function isPresent(rule: IpRule | undefined): boolean {
  return rule !== undefined;
}

function isPresentAndInactive(rule: IpRule | undefined): boolean {
  return rule !== undefined && !rule.active;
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
  return (await listIpRules()).find(isTestRule);
}

/** What a poll step waits for, and what to tell the reader if it never comes. */
interface PollStep {
  name: string;
  /** The 202 `operation_id` of the command this step waits on. */
  operationId: string;
  hint: string;
}

/**
 * The one bounded poll: re-reads the rule until `done` accepts it, or fails after POLL_DEADLINE_MS
 * with a message naming the step, its operation_id and the likely cause (never a bare jest
 * timeout).
 */
async function pollRule(
  step: PollStep,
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
        `${step.name} (operation_id ${step.operationId}): rule ${TEST_IP} did not reach the` +
          ` expected state within ${POLL_DEADLINE_MS / 1000} s - ${step.hint}`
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
  }, CLEANUP_TIMEOUT_MS);

  it(
    'creates, deactivates and deletes an IP rule through the broker and Python',
    async (): Promise<void> => {
      // 1. Self-heal: a previous failed run may have left the rule behind.
      const leftover: IpRule | undefined = await findTestRule();
      if (leftover !== undefined) {
        const healId: string = readOperationId(
          await request('DELETE', '/rules', { ids: [leftover.id] })
        );
        await pollRule(
          {
            name: 'self-heal (delete leftover)',
            operationId: healId,
            hint: HINT_CONSUMER_NOT_APPLYING,
          },
          isAbsent
        );
      }

      // 2. Create.
      const created: JsonResponse = await request('POST', '/ips', {
        values: [TEST_IP],
        mode: 'blacklist',
      });
      const createId: string = readOperationId(created);

      // 3. Python applied it: active, blacklist, direction any (spec 32).
      const appeared: IpRule | undefined = await pollRule(
        { name: 'create', operationId: createId, hint: HINT_CONSUMER_NOT_APPLYING },
        isPresent
      );
      if (appeared === undefined) {
        throw new Error('unreachable: poll returned without the rule');
      }
      createdId = appeared.id;
      expect(appeared.active).toBe(true);
      expect(appeared.mode).toBe(RuleMode.BLACKLIST);
      expect(appeared.direction).toBe(RuleDirection.ANY);

      // 4. Deactivate.
      const deactivateId: string = readOperationId(
        await request('PATCH', '/rules/status', { ids: [appeared.id], active: false })
      );
      await pollRule(
        { name: 'deactivate', operationId: deactivateId, hint: HINT_COMMAND_WRONG },
        isPresentAndInactive
      );

      // 5. Delete.
      const deleteId: string = readOperationId(
        await request('DELETE', '/rules', { ids: [appeared.id] })
      );
      await pollRule({ name: 'delete', operationId: deleteId, hint: HINT_COMMAND_WRONG }, isAbsent);
      createdId = undefined;
    },
    JEST_TIMEOUT_MS
  );
});
