/** @jest-environment jsdom */
import { render, screen, within } from '@testing-library/react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Footer } from '@/components/layout/Footer';
import { MainView } from '@/components/layout/MainView';
import { Navbar } from '@/components/layout/Navbar';
import { TabsBar } from '@/components/layout/TabsBar';
import { NAVBAR_ITEMS, TAB_ITEMS, tabHref, WEBSITE_MAP_ITEMS } from '@/config/navigation';
import { REPOSITORY_URL, TABS } from '@/config/ui';

jest.mock('next/navigation', () => ({ usePathname: jest.fn(), useSearchParams: jest.fn() }));
// The API is not part of these tests; `rules.test.tsx` has the two components that read it.
jest.mock('@/components/rules/RuleList', () => ({ RuleList: () => null }));
jest.mock('@/components/overview/RuleSummary', () => ({ RuleSummary: () => null }));

function openAt(pathname: string, query = ''): void {
  jest.mocked(usePathname).mockReturnValue(pathname);
  jest
    .mocked(useSearchParams)
    .mockReturnValue(new URLSearchParams(query) as ReturnType<typeof useSearchParams>);
}

function linksOf(navigation: string): { label: string | null; href: string | null }[] {
  return within(screen.getByRole('navigation', { name: navigation }))
    .getAllByRole('link')
    .map(link => ({ label: link.textContent, href: link.getAttribute('href') }));
}

function currentLinksOf(navigation: string): (string | null)[] {
  return within(screen.getByRole('navigation', { name: navigation }))
    .queryAllByRole('link', { current: 'page' })
    .map(link => link.getAttribute('href'));
}

const TAB_SENTENCES: Record<(typeof TABS)[number]['key'], RegExp> = {
  overview: /summary of the firewall rules/,
  kernel: /kernel module that filters packets/,
  rules: /IP, domain and port rules/,
  api: /routes of the firewall API/,
  logs: /logs of the packets/,
};

describe('Navbar', () => {
  it('has the logo, every tab, settings, profile and the home icon', () => {
    openAt('/');
    render(<Navbar />);
    expect(linksOf('Main')).toEqual([
      { label: 'FireWall', href: '/' },
      ...NAVBAR_ITEMS,
      { label: 'Home', href: '/' },
    ]);
    expect(screen.getByRole('banner')).toBeInTheDocument();
  });

  it('gives the icon link a name that a screen reader can read', () => {
    openAt('/');
    render(<Navbar />);
    const icon = screen.getByRole('link', { name: 'Home' }).querySelector('svg');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('TabsBar', () => {
  it('has the five tabs', () => {
    openAt('/');
    render(<TabsBar />);
    expect(linksOf('Tabs')).toEqual(TAB_ITEMS);
    expect(TAB_ITEMS).toHaveLength(5);
  });
});

describe('Footer', () => {
  it('links every page and tab in the website map', () => {
    openAt('/');
    render(<Footer />);
    expect(linksOf('Website map')).toEqual(WEBSITE_MAP_ITEMS);
  });

  it('names the project and links to its repository', () => {
    openAt('/');
    render(<Footer />);
    expect(screen.getByRole('contentinfo')).toHaveTextContent('FireWall, source code on GitHub');
    expect(screen.getByRole('link', { name: 'on GitHub' })).toHaveAttribute('href', REPOSITORY_URL);
  });
});

describe('the selected tab', () => {
  it.each(TABS)('$key is the only one shown and the only one marked', tab => {
    openAt('/', `tab=${tab.key}`);
    render(
      <>
        <Navbar />
        <TabsBar />
        <MainView tab={tab} />
        <Footer />
      </>
    );
    // The Rules tab has one more: the title of its add form.
    const headings = tab.key === 'rules' ? [tab.label, 'Add rules'] : [tab.label];
    expect(screen.getAllByRole('heading').map(heading => heading.textContent)).toEqual(headings);
    const shown = TABS.filter(({ key }) => screen.queryByText(TAB_SENTENCES[key]) !== null);
    expect(shown).toEqual([tab]);
    for (const navigation of ['Main', 'Tabs', 'Website map']) {
      expect(currentLinksOf(navigation)).toEqual([tabHref(tab.key)]);
    }
  });

  it.each(['/profile', '/settings'])('is not marked on %s, the page itself is', path => {
    openAt(path, 'tab=api');
    render(
      <>
        <Navbar />
        <Footer />
      </>
    );
    expect(currentLinksOf('Main')).toEqual([path]);
    expect(currentLinksOf('Website map')).toEqual([path]);
  });

  it('is not marked on an address that does not exist', () => {
    openAt('/nope', 'tab=api');
    render(<Navbar />);
    expect(currentLinksOf('Main')).toEqual([]);
  });
});
