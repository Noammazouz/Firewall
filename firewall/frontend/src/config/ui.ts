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

/** What the kernel does with the stored rules today. */
export const ENFORCEMENT_NOTE =
  'The kernel enforces only active blacklist rules for IP addresses and ports. Domain rules and whitelist rules are stored and not enforced.';
export const NOT_ENFORCED_NOTE =
  'The kernel does not enforce this today: domain rules and whitelist rules are only stored.';

/** What a wrong entry has to look like, shown after the wrong values. */
export const VALUE_HINTS: Readonly<Record<RuleType, string>> = {
  [RuleType.Ip]: 'An IP address is four numbers from 0 to 255 with dots, without leading zeros.',
  [RuleType.Domain]:
    'A domain needs a dot, has no protocol, path or port, and its last part is not only digits.',
  [RuleType.Port]: 'A port is a whole number from 1 to 65535.',
};

/** The API's code for a request that it could not hand to the message broker. */
export const BROKER_UNAVAILABLE_CODE = 'MESSAGE_BROKER_UNAVAILABLE';
export const BROKER_UNAVAILABLE_TEXT =
  'The message broker is not reachable. Check the list before you try again.';
/** A write answered with another 5xx: the change may have been made, or not. */
export const SERVER_ERROR_TEXT =
  'The firewall API reported an error. The change may or may not be applied: check the list before you try again.';

/** Shown when a write gets no usable answer. Only some of these say for certain that nothing changed. */
export const WRITE_FAILURE_TEXTS: Readonly<Record<ApiFailureKind, string>> = {
  [ApiFailureKind.Unreachable]:
    'The firewall API cannot be reached. Check the list before you try again.',
  [ApiFailureKind.Timeout]:
    'The firewall API took too long to answer. The change may or may not be applied: check the list before you try again.',
  [ApiFailureKind.RateLimited]:
    'Too many requests to the firewall API. Nothing was changed. Try again later.',
  [ApiFailureKind.Rejected]: 'The firewall API refused the request. Nothing was changed.',
  [ApiFailureKind.Unexpected]:
    'The firewall API sent an answer that this page does not understand. Check the list before you try again.',
};

/** Before adding, the page reads the rules. When that fails, nothing is sent. */
export const NOT_SENT_TEXT = 'The stored rules could not be read, so nothing was sent.';
export const INVALID_REQUEST_TEXT = 'The request is not valid. Nothing was changed.';
export const PAGE_SERVER_TEXT =
  'The page could not reach its own server. Check the list before you try again.';
