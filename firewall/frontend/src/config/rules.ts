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
