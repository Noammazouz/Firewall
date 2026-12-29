import 'server-only';
import { z } from 'zod';
import { isWholeNumberUpTo, MAX_PORT, wholeNumberRule } from '@/config/wholeNumber.mjs';

export enum Environment {
  Dev = 'dev',
  Production = 'production',
}

/** Largest value of the PostgreSQL `integer` column that holds a user ID. */
const MAX_USER_ID = 2147483647;

/** Server-side constants: they do not depend on the environment. */
export const CONSTANTS = {
  API_PATHS: {
    HEALTH: '/health',
    RULES: '/api/firewall/rules',
    RULES_STATUS: '/api/firewall/rules/status',
    IPS: '/api/firewall/ips',
    DOMAINS: '/api/firewall/domains',
    PORTS: '/api/firewall/ports',
  },
  /** How long one call to the API may take before it counts as failed. */
  API_TIMEOUT_MS: 5000,
} as const;

/** The rule for each variable, as shown when it is broken. A rule never contains the wrong value. */
const RULES = {
  ENV: `must be "${Environment.Dev}" or "${Environment.Production}"`,
  PORT: wholeNumberRule(MAX_PORT),
  SERVER_URL:
    'must start with http:// or https://, followed by a host and an optional port only ' +
    '(no user name, password, path, query or fragment)',
  FIREWALL_USER_ID: wholeNumberRule(MAX_USER_ID),
} as const;

type VariableName = keyof typeof RULES;

const wholeNumber = (max: number): z.ZodType<number, string> =>
  z
    .string()
    .refine(text => isWholeNumberUpTo(text, max))
    .transform(Number);

const envSchema = z.object({
  ENV: z.enum(Environment),
  PORT: wholeNumber(MAX_PORT),
  SERVER_URL: z
    .string()
    // `new URL()` repairs bad input ("http:x", "http:\\x", spaces) instead of refusing it, so the shape is checked first.
    .regex(/^https?:\/\/[^\s/\\?#@]+\/?$/i)
    .refine(value => URL.canParse(value))
    .transform(value => new URL(value).origin),
  FIREWALL_USER_ID: wholeNumber(MAX_USER_ID),
});

export interface AppConfig extends Readonly<z.output<typeof envSchema>> {
  readonly IS_DEVELOPMENT: boolean;
  readonly IS_PRODUCTION: boolean;
}

/** One or more environment variables are wrong. The message has names and rules, never values. */
export class InvalidSettingsError extends Error {
  public constructor(names: readonly VariableName[]) {
    super(
      ['Invalid front-end settings:', ...names.map(name => `  - ${name} ${RULES[name]}`)].join('\n')
    );
    this.name = 'InvalidSettingsError';
  }
}

/**
 * Validates raw environment variables. Pure: it reads nothing but its argument.
 *
 * @throws InvalidSettingsError naming every wrong variable, not only the first one.
 */
export function parseEnv(raw: Readonly<Record<string, string | undefined>>): AppConfig {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const wrong = new Set(result.error.issues.map(issue => issue.path[0]));
    const names = envSchema.keyof().options.filter(name => wrong.has(name));
    throw new InvalidSettingsError(names);
  }
  return Object.freeze({
    ...result.data,
    IS_DEVELOPMENT: result.data.ENV === Environment.Dev,
    IS_PRODUCTION: result.data.ENV === Environment.Production,
  });
}

let cachedConfig: AppConfig | undefined;

/**
 * The validated settings. `process.env` is read on the first call, not on import: `next build` imports
 * the pages without any settings. `instrumentation-node.ts` makes that first call when the server starts.
 */
export function getConfig(): AppConfig {
  cachedConfig ??= parseEnv(process.env);
  return cachedConfig;
}
