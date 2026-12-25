/**
 * Texts and names shown in the browser. Safe to import from client components: this file must never
 * import anything from `src/server/`.
 */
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
