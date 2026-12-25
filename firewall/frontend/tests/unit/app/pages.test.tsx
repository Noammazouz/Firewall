/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { usePathname, useSearchParams } from 'next/navigation';
import RootLayout, { metadata } from '@/app/layout';
import NotFound, { metadata as notFoundMetadata } from '@/app/not-found';
import Home, { generateMetadata } from '@/app/page';
import ProfilePage, { metadata as profileMetadata } from '@/app/profile/page';
import SettingsPage, { metadata as settingsMetadata } from '@/app/settings/page';
import { PRODUCT_DESCRIPTION, PRODUCT_NAME, TABS } from '@/config/ui';
import { renderOnServer } from '../../helpers/renderOnServer';

jest.mock('next/navigation', () => ({ usePathname: jest.fn(), useSearchParams: jest.fn() }));

beforeEach(() => {
  jest.mocked(usePathname).mockReturnValue('/');
  jest
    .mocked(useSearchParams)
    .mockReturnValue(new URLSearchParams() as ReturnType<typeof useSearchParams>);
});

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

function texts(page: Document, selector: string): (string | null)[] {
  return [...page.querySelectorAll(selector)].map(element => element.textContent);
}

describe('home page', () => {
  it.each(TABS)('shows the tab $key as the only main heading', async ({ key, label }) => {
    const html = await renderOnServer(<Home searchParams={Promise.resolve({ tab: key })} />);
    const page = parse(html);
    expect(texts(page, 'h1')).toEqual([label]);
    expect(texts(page, 'main > h1')).toEqual([label]);
    expect(page.querySelectorAll('main')).toHaveLength(1);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['unknown', 'nope'],
    ['repeated', ['overview', 'api']],
    ['HTML', '<script>alert(1)</script>'],
    ['__proto__', '__proto__'],
  ])('shows the rules, and never the value, when it is %s', async (_case, tab) => {
    const withoutValue = await renderOnServer(<Home searchParams={Promise.resolve({})} />);
    const html = await renderOnServer(<Home searchParams={Promise.resolve({ tab })} />);
    expect(texts(parse(html), 'h1')).toEqual(['Firewall Rules']);
    expect(html).toBe(withoutValue);
  });

  it('names the selected tab in the browser tab', async () => {
    await expect(
      generateMetadata({ searchParams: Promise.resolve({ tab: 'api' }) })
    ).resolves.toEqual({ title: 'API Interface | FireWall' });
  });
});

describe('the other pages', () => {
  it.each([
    ['Profile', <ProfilePage key="profile" />, profileMetadata],
    ['Settings', <SettingsPage key="settings" />, settingsMetadata],
    ['Page not found', <NotFound key="not-found" />, notFoundMetadata],
  ])('%s has its heading, title and description', (heading, page, pageMetadata) => {
    render(page);
    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('heading', { level: 1, name: heading })
    );
    expect(pageMetadata.title).toBe(`${heading} | FireWall`);
    expect(pageMetadata.description).toEqual(expect.stringMatching(/\w/));
  });
});

describe('root layout', () => {
  it('sets the language and shows the skip link, Navbar, page and footer in this order', async () => {
    const html = await renderOnServer(
      <RootLayout>
        <ProfilePage />
      </RootLayout>
    );
    const page = parse(html);
    expect(page.documentElement.lang).toBe('en');
    expect([...page.body.children].map(element => element.tagName)).toEqual([
      'A',
      'HEADER',
      'MAIN',
      'FOOTER',
    ]);
    const skipLink = page.body.children[0];
    expect(skipLink.textContent).toBe('Skip to content');
    expect(page.querySelector(skipLink.getAttribute('href') ?? '')?.tagName).toBe('MAIN');
  });

  it('names the product in the browser tab', () => {
    expect(metadata).toMatchObject({ title: PRODUCT_NAME, description: PRODUCT_DESCRIPTION });
  });
});
