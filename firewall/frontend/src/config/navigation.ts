import { DEFAULT_TAB, PRODUCT_NAME, TABS, type Tab, type TabKey } from './ui';

export interface NavItem {
  readonly href: string;
  readonly label: string;
}

const HOME_PATH = '/';
export const TAB_PARAM = 'tab';

/** Next.js's own address of `app/not-found.tsx`. A folder name in `app/` with `_` is private, so no page can take it. */
export const NOT_FOUND_PATH = '/_not-found';

/** The `id` of the page's `main` element, the target of the "Skip to content" link. */
export const CONTENT_ID = 'content';

export function tabHref(key: TabKey): string {
  return `${HOME_PATH}?${TAB_PARAM}=${key}`;
}

/**
 * The only rule for what a valid tab is. Takes every value of the `tab` parameter. No value is the default tab;
 * an empty, unknown or repeated one is `undefined`, and the address does not exist.
 */
export function selectTab(values: readonly string[]): Tab | undefined {
  if (values.length === 0) return DEFAULT_TAB;
  return values.length === 1 ? TABS.find(tab => tab.key === values[0]) : undefined;
}

/**
 * The address of the entry that stands for the current page. The home page counts as the tab it shows; with a wrong
 * tab value it shows the not-found page, which has no entry.
 */
export function currentHref(pathname: string, tabValues: readonly string[]): string | undefined {
  if (pathname !== HOME_PATH) return pathname;
  const tab = selectTab(tabValues);
  return tab && tabHref(tab.key);
}

export function pageTitle(label: string): string {
  return `${label} | ${PRODUCT_NAME}`;
}

export const HOME_ITEM: NavItem = { href: HOME_PATH, label: 'Home' };
export const SETTINGS_ITEM: NavItem = { href: '/settings', label: 'Settings' };
export const PROFILE_ITEM: NavItem = { href: '/profile', label: 'Profile' };

export const TAB_ITEMS: readonly NavItem[] = TABS.map(({ key, label }) => ({
  href: tabHref(key),
  label,
}));
export const NAVBAR_ITEMS: readonly NavItem[] = [...TAB_ITEMS, SETTINGS_ITEM, PROFILE_ITEM];
export const WEBSITE_MAP_ITEMS: readonly NavItem[] = [HOME_ITEM, ...NAVBAR_ITEMS];
