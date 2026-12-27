import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { ApiFailureKind, RuleDirection, RuleMode, RuleType } from '@/config/rules';
import { CONSTANTS, getConfig } from './env';
import { Logger } from './Logger';

/*
 * The only file that calls the firewall API. An expected failure is returned, never thrown, and its details go to the
 * log only: a page gets the kind, so it cannot show the API's address, a stack or a raw answer.
 */

export type ApiFailure =
  | { readonly kind: Exclude<ApiFailureKind, ApiFailureKind.Rejected> }
  | { readonly kind: ApiFailureKind.Rejected; readonly code: string };

export type ApiResult<T> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly failure: ApiFailure };

const HTTP_TOO_MANY_REQUESTS = 429;
/** How many schema problems one log line names. */
const LOGGED_ISSUES = 5;

const ruleFields = {
  id: z.number().int().positive(),
  userId: z.number().int().positive(),
  mode: z.enum(RuleMode),
  active: z.boolean(),
  expiresAt: z.iso.datetime().nullable(),
};

/** A direction means something for IP rules only, so the other types may leave it out. */
const unusedDirection = z.enum(RuleDirection).optional();

// Unknown extra fields are dropped.
const ipRule = z.object({
  ...ruleFields,
  type: z.literal(RuleType.Ip),
  value: z.string(),
  direction: z.enum(RuleDirection),
});
const domainRule = z.object({
  ...ruleFields,
  type: z.literal(RuleType.Domain),
  value: z.string(),
  direction: unusedDirection,
});
const portRule = z.object({
  ...ruleFields,
  type: z.literal(RuleType.Port),
  value: z.number().int(),
  direction: unusedDirection,
});

export type Rule =
  z.output<typeof ipRule> | z.output<typeof domainRule> | z.output<typeof portRule>;

interface RuleLists<R> {
  readonly blacklist: readonly R[];
  readonly whitelist: readonly R[];
}

/** The two lists of one rule type. A rule in the list of the other mode is refused. */
function byMode<R extends { readonly mode: RuleMode }>(
  rule: z.ZodType<R>
): z.ZodType<RuleLists<R>> {
  const list = (mode: RuleMode): z.ZodType<R[]> =>
    z.array(
      rule.refine(value => value.mode === mode, { error: 'is in the list of the other mode' })
    );
  return z.object({
    blacklist: list(RuleMode.Blacklist),
    whitelist: list(RuleMode.Whitelist),
  });
}

const rulesSchema = z.object({
  ips: byMode(ipRule),
  domains: byMode(domainRule),
  ports: byMode(portRule),
});

const healthSchema = z.object({ status: z.literal('ok') });
const errorSchema = z.object({ status: z.literal('error'), code: z.string() });

/** The one place that says who is acting. Stage 15 replaces it with a token. */
function apiHeaders(): Record<string, string> {
  return { 'X-User-Id': String(getConfig().FIREWALL_USER_ID) };
}

function failed<T>(failure: ApiFailure, details: Record<string, unknown>): ApiResult<T> {
  Logger.getInstance().warn('API call failed', { ...failure, ...details });
  return { ok: false, failure };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // Not an error to hide: `undefined` matches no schema, so the caller reports the answer as unexpected.
    return undefined;
  }
}

async function get<T>(path: string, schema: z.ZodType<T>): Promise<ApiResult<T>> {
  const url = `${getConfig().SERVER_URL}${path}`;
  const headers = apiHeaders();
  let status: number;
  let text: string;
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      headers,
      signal: AbortSignal.timeout(CONSTANTS.API_TIMEOUT_MS),
    });
    status = response.status;
    text = await response.text();
  } catch (error) {
    // Next.js stops a render by throwing: that has to reach Next.js.
    unstable_rethrow(error);
    // By name: the `DOMException` of a time limit is not an `instanceof Error` everywhere (Jest's sandbox).
    const timedOut = (error as { readonly name?: unknown }).name === 'TimeoutError';
    return failed(
      { kind: timedOut ? ApiFailureKind.Timeout : ApiFailureKind.Unreachable },
      { url, error: String(error), cause: error instanceof Error ? String(error.cause) : undefined }
    );
  }

  if (status === HTTP_TOO_MANY_REQUESTS) {
    return failed({ kind: ApiFailureKind.RateLimited }, { url, status });
  }

  const body = parseJson(text);
  if (status < 200 || status >= 300) {
    const refusal = errorSchema.safeParse(body);
    return failed(
      refusal.success
        ? { kind: ApiFailureKind.Rejected, code: refusal.data.code }
        : { kind: ApiFailureKind.Unexpected },
      { url, status }
    );
  }

  const answer = schema.safeParse(body);
  if (!answer.success) {
    const issues = answer.error.issues
      .slice(0, LOGGED_ISSUES)
      .map(issue => `${issue.path.join('.')}: ${issue.message}`);
    return failed({ kind: ApiFailureKind.Unexpected }, { url, status, issues });
  }
  return { ok: true, data: answer.data };
}

/** Every rule of the acting user, in no particular order. */
export async function getRules(): Promise<ApiResult<readonly Rule[]>> {
  const result = await get(CONSTANTS.API_PATHS.RULES, rulesSchema);
  if (!result.ok) return result;
  const { ips, domains, ports } = result.data;
  return {
    ok: true,
    data: [ips, domains, ports].flatMap<Rule>(group => [...group.blacklist, ...group.whitelist]),
  };
}

/** "ok" says that the API answers, not that the message broker behind it is up. */
export async function getHealth(): Promise<ApiResult<z.output<typeof healthSchema>>> {
  return get(CONSTANTS.API_PATHS.HEALTH, healthSchema);
}
