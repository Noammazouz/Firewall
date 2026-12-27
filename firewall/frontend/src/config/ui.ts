/**
 * Texts and names shown in the browser. Safe to import from client components: this file must never
 * import anything from `src/server/`.
 */
import { ApiFailureKind, RuleDirection, RuleMode, RuleType } from './rules';

export const PRODUCT_NAME = 'FireWall';
export const PRODUCT_DESCRIPTION = 'Manage the IP, domain and port rules of the firewall.';
export const REPOSITORY_URL = 'https://github.com/Noammazouz/Firewall';

/** Shown when the address names no tab, as `/` does. */
export const DEFAULT_TAB = { key: 'overview', label: 'Overview' } as const;

/** The only list of tabs. The Navbar, the tabs bar, the main view and the website map all read it. */
export const TABS = [
  DEFAULT_TAB,
  { key: 'kernel', label: 'Kernel Modules' },
  { key: 'rules', label: 'Firewall Rules' },
  { key: 'api', label: 'API Interface' },
  { key: 'logs', label: 'Logs & Testing' },
] as const;

export type Tab = (typeof TABS)[number];
export type TabKey = Tab['key'];

export const LOADING_TEXT = 'Loading…';

/** What a page says when the API gave no usable answer. The details are in the server's log only. */
export const API_FAILURE_TEXTS: Readonly<Record<ApiFailureKind, string>> = {
  [ApiFailureKind.Unreachable]: 'The firewall API cannot be reached.',
  [ApiFailureKind.Timeout]: 'The firewall API took too long to answer.',
  [ApiFailureKind.RateLimited]: 'Too many requests to the firewall API. Try again later.',
  [ApiFailureKind.Rejected]: 'The firewall API refused the request.',
  [ApiFailureKind.Unexpected]:
    'The firewall API sent an answer that this page does not understand.',
};

export const RULE_TYPE_LABELS: Readonly<Record<RuleType, string>> = {
  [RuleType.Ip]: 'IP',
  [RuleType.Domain]: 'Domain',
  [RuleType.Port]: 'Port',
};

export const RULE_MODE_LABELS: Readonly<Record<RuleMode, string>> = {
  [RuleMode.Blacklist]: 'Blacklist',
  [RuleMode.Whitelist]: 'Whitelist',
};

export const RULE_DIRECTION_LABELS: Readonly<Record<RuleDirection, string>> = {
  [RuleDirection.Src]: 'source',
  [RuleDirection.Dst]: 'destination',
  [RuleDirection.Any]: 'source or destination',
};

/** The kernel matches a port rule against the destination port only. */
export const PORT_DIRECTION_LABEL = 'destination port';
