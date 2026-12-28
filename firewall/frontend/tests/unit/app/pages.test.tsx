/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usePathname, useSearchParams } from 'next/navigation';
import RootLayout, { metadata } from '@/app/layout';
import NotFound, { metadata as notFoundMetadata } from '@/app/not-found';
import Home, { generateMetadata } from '@/app/page';
import ProfilePage, { metadata as profileMetadata } from '@/app/profile/page';
import SettingsPage, { metadata as settingsMetadata } from '@/app/settings/page';
import { PRODUCT_DESCRIPTION, PRODUCT_NAME, TABS } from '@/config/ui';
import { renderOnServer } from '../../helpers/renderOnServer';

jest.mock('next/navigation', () => ({
  ...jest.requireActual<typeof import('next/navigation')>('next/navigation'),
  usePathname: jest.fn(),
  useSearchParams: jest.fn(),
}));

// The API is not part of these tests; `tests/unit/components/rules.test.tsx` has the two components that read it.
jest.mock('@/components/rules/RuleList', () => ({ RuleList: () => null }));
jest.mock('@/components/overview/RuleSummary', () => ({ RuleSummary: () => null }));

const NOT_FOUND_ERROR = expect.objectContaining({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });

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

  it('has the tabs bar', async () => {
    const page = parse(await renderOnServer(<Home searchParams={Promise.resolve({})} />));
    expect(page.querySelectorAll('nav[aria-label="Tabs"]')).toHaveLength(1);
  });

  it('shows the overview when the value is missing', async () => {
    const searchParams = Promise.resolve({ tab: undefined });
    expect(texts(parse(await renderOnServer(<Home searchParams={searchParams} />)), 'h1')).toEqual([
      'Overview',
    ]);
    await expect(generateMetadata({ searchParams })).resolves.toEqual({
      title: 'Overview | FireWall',
    });
  });

  it.each([
    ['empty', ''],
    ['unknown', 'nope'],
    ['repeated', ['overview', 'api']],
    ['HTML', '<script>alert(1)</script>'],
    ['__proto__', '__proto__'],
  ])(
    'asks for the not-found page, and shows neither a tab nor the value, when it is %s',
    async (_case, tab) => {
      const searchParams = Promise.resolve({ tab });
      await expect(generateMetadata({ searchParams })).rejects.toEqual(NOT_FOUND_ERROR);
      // No Next.js here to turn the error into the not-found page: React reports it and leaves the tab's place empty.
      const reported = jest.spyOn(console, 'error').mockImplementation();
      const html = await renderOnServer(<Home searchParams={searchParams} />);
      const otherValue = await renderOnServer(
        <Home searchParams={Promise.resolve({ tab: 'other' })} />
      );
      expect(reported.mock.calls).toEqual([[NOT_FOUND_ERROR], [NOT_FOUND_ERROR]]);
      reported.mockRestore();
      expect(texts(parse(html), 'h1')).toEqual([]);
      expect(html).toBe(otherValue);
    }
  );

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
      'DIV',
      'HEADER',
      'MAIN',
      'FOOTER',
    ]);
    // The first thing the Tab key reaches, and the only thing in the row above the Navbar.
    const skipLink = page.querySelector('a, button, input, select, textarea, [tabindex]');
    expect([...page.body.children[0].children]).toEqual([skipLink]);
    expect(skipLink?.textContent).toBe('Skip to content');
    expect(page.querySelector(skipLink?.getAttribute('href') ?? '')?.tagName).toBe('MAIN');
  });

  // The order test above reads the HTML: it also passes for a link that is hidden or taken out of the Tab order.
  it('has a skip link that the first press of the Tab key reaches', async () => {
    const html = await renderOnServer(
      <RootLayout>
        <ProfilePage />
      </RootLayout>
    );
    const before = document.body.innerHTML;
    document.body.innerHTML = parse(html).body.innerHTML;
    try {
      await userEvent.tab();
      expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveFocus();
    } finally {
      document.body.innerHTML = before;
    }
  });

  it('has a skip link whose target can take the focus', () => {
    render(<ProfilePage />);
    const target = screen.getByRole('main');
    target.focus();
    expect(target).toHaveFocus();
  });

  it('names the product in the browser tab', () => {
    expect(metadata).toMatchObject({ title: PRODUCT_NAME, description: PRODUCT_DESCRIPTION });
  });
});
