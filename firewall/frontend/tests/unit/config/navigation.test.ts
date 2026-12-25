import {
  currentHref,
  NAVBAR_ITEMS,
  pageTitle,
  selectTab,
  TAB_ITEMS,
  tabHref,
  WEBSITE_MAP_ITEMS,
} from '@/config/navigation';
import { DEFAULT_TAB, TABS } from '@/config/ui';
import nextConfig from '../../../next.config';

describe('selectTab', () => {
  it.each(TABS)('finds the tab $key', tab => {
    expect(selectTab([tab.key])).toBe(tab);
  });

  it.each([
    ['missing', []],
    ['empty', ['']],
    ['unknown', ['nope']],
    ['repeated with different values', ['overview', 'api']],
    ['repeated with the same value', ['api', 'api']],
    ['HTML', ['<script>alert(1)</script>']],
    ['a name every object has', ['__proto__']],
    ['another name every object has', ['constructor']],
    ['a key in capitals', ['API']],
    ['a key with a space', ['api ']],
  ])('shows the rules when the value is %s', (_case, values) => {
    expect(selectTab(values)).toBe(DEFAULT_TAB);
  });

  it('has the rules as the default tab', () => {
    expect(DEFAULT_TAB.key).toBe('rules');
  });
});

describe('currentHref', () => {
  it('is the address of the shown tab on the home page', () => {
    expect(currentHref('/', ['api'])).toBe('/?tab=api');
    expect(currentHref('/', [])).toBe('/?tab=rules');
    expect(currentHref('/', ['nope'])).toBe('/?tab=rules');
  });

  it('is the path on every other page, whatever the tab parameter says', () => {
    expect(currentHref('/profile', ['api'])).toBe('/profile');
  });
});

describe('the lists of links', () => {
  const tabs = [
    { label: 'Overview', href: '/?tab=overview' },
    { label: 'Kernel Modules', href: '/?tab=kernel' },
    { label: 'Firewall Rules', href: '/?tab=rules' },
    { label: 'API Interface', href: '/?tab=api' },
    { label: 'Logs & Testing', href: '/?tab=logs' },
  ];
  const pages = [
    { label: 'Settings', href: '/settings' },
    { label: 'Profile', href: '/profile' },
  ];

  it('have the names and addresses the brief asks for', () => {
    expect(TAB_ITEMS).toEqual(tabs);
    expect(NAVBAR_ITEMS).toEqual([...tabs, ...pages]);
    expect(WEBSITE_MAP_ITEMS).toEqual([{ label: 'Home', href: '/' }, ...tabs, ...pages]);
  });
});

describe('pageTitle', () => {
  it('puts the product name after the page', () => {
    expect(pageTitle('Profile')).toBe('Profile | FireWall');
  });
});

describe('/rules', () => {
  it('leads to the rules tab, and is not remembered by the browser for ever', async () => {
    await expect(nextConfig.redirects?.()).resolves.toEqual([
      { source: '/rules', destination: tabHref('rules'), permanent: false },
    ]);
  });
});
