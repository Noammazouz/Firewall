'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { normalizeRuleValue } from '@/config/ruleValues';
import {
  ApiFailureKind,
  MAX_RULE_ID,
  MAX_VALUES_PER_REQUEST,
  RuleDirection,
  RuleMode,
  RuleType,
  type RuleValue,
} from '@/config/rules';
import {
  API_FAILURE_TEXTS,
  BROKER_UNAVAILABLE_CODE,
  BROKER_UNAVAILABLE_TEXT,
  INVALID_REQUEST_TEXT,
  NOT_SENT_TEXT,
  SERVER_ERROR_TEXT,
  WRITE_FAILURE_TEXTS,
} from '@/config/ui';
import { WriteStatus, type ExistingRule, type WriteResult } from '@/config/writes';
import {
  deleteRuleById,
  getRules,
  patchRuleStatus,
  postRules,
  type Accepted,
  type ApiFailure,
  type ApiResult,
  type Rule,
} from '@/server/firewallApi';
import { Logger } from '@/server/Logger';

/*
 * A server action is a public endpoint: anyone can call it with any data. So each one takes `unknown` and validates it,
 * whatever the form already checked. None of them throws for an expected failure or passes on a message of the API.
 */

/** After a write the rules are read again, this often and this far apart, until the change shows. */
const READ_ATTEMPTS = 5;
const READ_INTERVAL_MS = 1000;

const isValid =
  (type: RuleType) =>
  (input: unknown): boolean =>
    normalizeRuleValue(type, input) !== undefined;

/** Each value once, then the limit of the API. */
function listOf<T extends RuleValue>(value: z.ZodType<T>): z.ZodType<T[]> {
  return z
    .array(value)
    .min(1)
    .transform(values => [...new Set(values)])
    .refine(values => values.length <= MAX_VALUES_PER_REQUEST);
}

const mode = z.enum(RuleMode);

// Strict objects: an extra field, such as a direction for a port, is refused and not dropped.
const addSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal(RuleType.Ip),
    mode,
    direction: z.enum(RuleDirection),
    values: listOf(z.string().refine(isValid(RuleType.Ip))),
  }),
  z.strictObject({
    type: z.literal(RuleType.Domain),
    mode,
    values: listOf(
      // The stored form, made in one place. A refused value gives `undefined`, which is no string.
      z
        .string()
        .transform(value => normalizeRuleValue(RuleType.Domain, value))
        .pipe(z.string())
    ),
  }),
  z.strictObject({
    type: z.literal(RuleType.Port),
    mode,
    values: listOf(z.number().refine(isValid(RuleType.Port))),
  }),
]);

const id = z.number().int().min(1).max(MAX_RULE_ID);
const switchSchema = z.strictObject({ id, active: z.boolean() });
const deleteSchema = z.strictObject({ id });

function failed(text: string): WriteResult {
  return { status: WriteStatus.Failed, text };
}

function invalidRequest(action: string): WriteResult {
  // The input is not logged: it is whatever a visitor sent.
  Logger.getInstance().warn('Server action refused its input', { action });
  return failed(INVALID_REQUEST_TEXT);
}

function writeFailed(failure: ApiFailure): WriteResult {
  if (failure.kind === ApiFailureKind.Rejected) {
    if (failure.code === BROKER_UNAVAILABLE_CODE) return failed(BROKER_UNAVAILABLE_TEXT);
    if (failure.isServerError) return failed(SERVER_ERROR_TEXT);
  }
  return failed(WRITE_FAILURE_TEXTS[failure.kind]);
}

const pause = (): Promise<void> => new Promise(resolve => setTimeout(resolve, READ_INTERVAL_MS));

/** A failed read counts as one attempt: the write is accepted either way. */
async function becomesVisible(isVisible: (rules: readonly Rule[]) => boolean): Promise<boolean> {
  for (let attempt = 0; attempt < READ_ATTEMPTS; attempt += 1) {
    await pause();
    const read = await getRules();
    if (read.ok && isVisible(read.data)) return true;
  }
  return false;
}

async function finish(
  write: ApiResult<Accepted>,
  isVisible: (rules: readonly Rule[]) => boolean,
  existing: readonly ExistingRule[] = []
): Promise<WriteResult> {
  if (!write.ok) return writeFailed(write.failure);
  const applied = await becomesVisible(isVisible);
  // Sends the page again, with the list as it is now.
  refresh();
  return {
    status: applied ? WriteStatus.Applied : WriteStatus.Pending,
    operationId: write.data.operation_id,
    existing,
  };
}

function toExisting(rule: Rule): ExistingRule {
  const { value, mode: ruleMode, active } = rule;
  return {
    value,
    mode: ruleMode,
    active,
    ...(rule.type === RuleType.Ip && { direction: rule.direction }),
  };
}

export async function addRules(input: unknown): Promise<WriteResult> {
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) return invalidRequest('addRules');
  const command = parsed.data;

  // The API accepts a value that exists already and then changes nothing, so the page has to look first.
  const before = await getRules();
  if (!before.ok) return failed(`${NOT_SENT_TEXT} ${API_FAILURE_TEXTS[before.failure.kind]}`);
  // A value is unique per type: neither the mode nor the direction makes a second rule.
  const stored = new Map(
    before.data.filter(rule => rule.type === command.type).map(rule => [rule.value, rule])
  );
  const values: readonly RuleValue[] = command.values;
  const existing = values.flatMap(value => {
    const rule = stored.get(value);
    return rule ? [toExisting(rule)] : [];
  });
  const fresh = values.filter(value => !stored.has(value));
  if (fresh.length === 0) return { status: WriteStatus.Unchanged, existing };

  const isStored = (rules: readonly Rule[]): boolean =>
    fresh.every(value =>
      rules.some(
        rule => rule.type === command.type && rule.value === value && rule.mode === command.mode
      )
    );
  return finish(await postRules({ ...command, values: fresh }), isStored, existing);
}

export async function setRuleActive(input: unknown): Promise<WriteResult> {
  const parsed = switchSchema.safeParse(input);
  if (!parsed.success) return invalidRequest('setRuleActive');
  const { id: ruleId, active } = parsed.data;
  return finish(await patchRuleStatus(ruleId, active), rules =>
    rules.some(rule => rule.id === ruleId && rule.active === active)
  );
}

export async function deleteRule(input: unknown): Promise<WriteResult> {
  const parsed = deleteSchema.safeParse(input);
  if (!parsed.success) return invalidRequest('deleteRule');
  const { id: ruleId } = parsed.data;
  return finish(await deleteRuleById(ruleId), rules => rules.every(rule => rule.id !== ruleId));
}
