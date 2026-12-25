import { DEFAULT_TAB, PRODUCT_NAME, TABS, type Tab, type TabKey } from './ui';

export interface NavItem {
  readonly href: string;
  readonly label: string;
}

const HOME_PATH = '/';
export const TAB_PARAM = 'tab';

/** The `id` of the page's `main` element, the target of the "Skip to content" link. */
export const CONTENT_ID = 'content';

export function tabHref(key: TabKey): string {
  return `${HOME_PATH}?${TAB_PARAM}=${key}`;
}

/** Takes every value of the `tab` parameter. A missing, repeated or unknown one is the default tab, never an error. */
export function selectTab(values: readonly string[]): Tab {
  const [requested, ...repeated] = values;
  const found = TABS.find(tab => tab.key === requested);
  return found && repeated.length === 0 ? found : DEFAULT_TAB;
}

/** The address of the entry that stands for the current page. The home page counts as the tab it shows. */
export function currentHref(pathname: string, tabValues: readonly string[]): string {
  return pathname === HOME_PATH ? tabHref(selectTab(tabValues).key) : pathname;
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
