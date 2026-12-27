/**
 * Adds, switches off, switches on and deletes one IP, one domain and one port through the real API client, against the
 * dev stack. It writes real rules: it starts only when its three values are absent, and removes them if it fails.
 */
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { RuleDirection, RuleMode, RuleType } from '@/config/rules';
import type { AddRulesInput } from '@/config/writes';
import {
  deleteRuleById,
  getRules,
  patchRuleStatus,
  postRules,
  type ApiResult,
  type Rule,
} from '@/server/firewallApi';

const mode = RuleMode.Blacklist;
const CASES: readonly AddRulesInput[] = [
  { type: RuleType.Ip, mode, direction: RuleDirection.Src, values: ['203.0.113.130'] },
  { type: RuleType.Domain, mode, values: ['s13-write.example.test'] },
  { type: RuleType.Port, mode, values: [59200] },
];
const VALUES = CASES.map(({ values }) => values[0]);

/** Set when this run has seen that the values are absent: only then may it delete them. */
let mayCleanUp = false;

function unwrap<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new Error(`The API call failed: ${JSON.stringify(result.failure)}`);
  return result.data;
}

async function ownRules(): Promise<Rule[]> {
  return unwrap(await getRules()).filter(rule => VALUES.includes(rule.value));
}

/** Reads until the value's rule looks as wanted, and returns it. */
async function until(
  value: AddRulesInput['values'][number],
  isWanted: (rule: Rule | undefined) => boolean
): Promise<Rule | undefined> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const rule = (await ownRules()).find(one => one.value === value);
    if (isWanted(rule)) return rule;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`The change of ${value} did not appear`);
}

beforeAll(async () => {
  // Not `process.loadEnvFile`: it does not reach the copy of `process.env` that Jest gives a test.
  Object.assign(process.env, parseEnv(readFileSync('.env.dev', 'utf8')));
  expect(await ownRules()).toEqual([]);
  mayCleanUp = true;
});

afterAll(async () => {
  if (!mayCleanUp) return;
  for (const rule of await ownRules()) unwrap(await deleteRuleById(rule.id));
  for (const value of VALUES) await until(value, rule => rule === undefined);
  const left = await ownRules();
  process.stdout.write(`final GET: rules with ${VALUES.join(', ')}: ${JSON.stringify(left)}\n`);
  expect(left).toEqual([]);
});

it.each(CASES)('adds, switches and deletes a rule of type $type', async input => {
  const value = input.values[0];
  const step = (text: string, rule?: Rule): void => {
    process.stdout.write(`${input.type} ${value}: ${text} ${rule ? JSON.stringify(rule) : ''}\n`);
  };

  unwrap(await postRules(input));
  const added = await until(value, rule => rule?.active === true);
  step('added', added);
  const id = (added as Rule).id;

  unwrap(await patchRuleStatus(id, false));
  step('switched off', await until(value, rule => rule?.active === false));
  unwrap(await patchRuleStatus(id, true));
  step('switched on', await until(value, rule => rule?.active === true));

  unwrap(await deleteRuleById(id));
  await until(value, rule => rule === undefined);
  step('deleted');
});
