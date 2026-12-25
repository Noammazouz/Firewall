/**
 * Texts and names shown in the browser. Safe to import from client components: this file must never
 * import anything from `src/server/`.
 */
export const PRODUCT_NAME = 'FireWall';
export const PRODUCT_DESCRIPTION = 'Manage the IP, domain and port rules of the firewall.';
export const REPOSITORY_URL = 'https://github.com/Noammazouz/Firewall';

/** Shown when the address names no tab, or not exactly one that exists. */
export const DEFAULT_TAB = { key: 'rules', label: 'Firewall Rules' } as const;

/** The only list of tabs. The Navbar, the tabs bar, the main view and the website map all read it. */
export const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'kernel', label: 'Kernel Modules' },
  DEFAULT_TAB,
  { key: 'api', label: 'API Interface' },
  { key: 'logs', label: 'Logs & Testing' },
] as const;

export type Tab = (typeof TABS)[number];
export type TabKey = Tab['key'];
