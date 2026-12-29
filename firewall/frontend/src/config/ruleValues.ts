/**
 * The checks of rule values, the same as the API's value objects (`node-service/src/domain/value-objects/`). The form
 * and the server actions both use them. A test runs them over `contracts/value-object-cases.json`.
 */
import { RuleType, type RuleValue } from './rules';
import { MAX_PORT } from './wholeNumber.mjs';

const OCTET = '(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])';
const IPV4 = new RegExp(`^${OCTET}\\.${OCTET}\\.${OCTET}\\.${OCTET}$`);
/** 1-63 letters, digits or hyphens, neither starting nor ending with a hyphen. */
const DOMAIN_LABEL = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
const DIGITS_ONLY = /^[0-9]+$/;
const SEPARATORS = /[\s,]+/;

/** At least one dot, every label valid, and a last label that is not only digits. */
function isDomain(text: string): boolean {
  const labels = text.split('.');
  return (
    labels.length > 1 &&
    labels.every(label => DOMAIN_LABEL.test(label)) &&
    !DIGITS_ONLY.test(labels[labels.length - 1])
  );
}

/** The value in its stored form, or `undefined` when the API would refuse it. */
export function normalizeRuleValue(type: RuleType, input: unknown): RuleValue | undefined {
  if (type === RuleType.Port) {
    return typeof input === 'number' && Number.isInteger(input) && input >= 1 && input <= MAX_PORT
      ? input
      : undefined;
  }
  if (typeof input !== 'string') return undefined;
  if (type === RuleType.Ip) return IPV4.test(input) ? input : undefined;
  const trimmed = input.trim();
  return isDomain(trimmed) ? trimmed.toLowerCase() : undefined;
}

export interface ParsedValues {
  /** The valid values, each once, in the order typed. */
  readonly values: readonly RuleValue[];
  /** The wrong entries as typed, each once. */
  readonly invalid: readonly string[];
  /** How many valid entries repeated an earlier one. */
  readonly duplicates: number;
}

export function splitValues(text: string): string[] {
  return text.split(SEPARATORS).filter(entry => entry !== '');
}

/** One typed entry in its stored form. A port is a number to the API, so plain digits become one first. */
export function normalizeEntry(type: RuleType, entry: string): RuleValue | undefined {
  const input = type === RuleType.Port && DIGITS_ONLY.test(entry) ? Number(entry) : entry;
  return normalizeRuleValue(type, input);
}

/** Values separated by commas, spaces or new lines. */
export function parseValues(type: RuleType, text: string): ParsedValues {
  const values = new Set<RuleValue>();
  const invalid = new Set<string>();
  let duplicates = 0;
  for (const entry of splitValues(text)) {
    const value = normalizeEntry(type, entry);
    if (value === undefined) invalid.add(entry);
    else if (values.has(value)) duplicates += 1;
    else values.add(value);
  }
  return { values: [...values], invalid: [...invalid], duplicates };
}
