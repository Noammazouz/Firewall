/** The fixed values of a rule, as the API spells them. Safe to import from client components. */
export enum RuleType {
  Ip = 'ip',
  Domain = 'domain',
  Port = 'port',
}

export enum RuleMode {
  Blacklist = 'blacklist',
  Whitelist = 'whitelist',
}

export enum RuleDirection {
  Src = 'src',
  Dst = 'dst',
  Any = 'any',
}

export enum ApiFailureKind {
  Unreachable = 'unreachable',
  Timeout = 'timeout',
  RateLimited = 'rate_limited',
  Rejected = 'rejected',
  Unexpected = 'unexpected',
}

/** How many values one add request may carry, as in the API. */
export const MAX_VALUES_PER_REQUEST = 100;

/** The largest rule ID: the API's `rules.id` is a PostgreSQL `serial`. */
export const MAX_RULE_ID = 2147483647;

/** A value as the API takes it: text for IPs and domains, a number for ports. */
export type RuleValue = string | number;
