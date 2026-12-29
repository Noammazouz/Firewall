/** @jest-environment jsdom */
import { RuleSummary } from '@/components/overview/RuleSummary';
import { RuleList } from '@/components/rules/RuleList';
import { ApiFailureKind, RuleDirection, RuleMode, RuleType } from '@/config/rules';
import { getHealth, getRules, type ApiFailure, type Rule } from '@/server/firewallApi';
import { renderOnServer } from '../../helpers/renderOnServer';

jest.mock('@/server/firewallApi', () => ({ getRules: jest.fn(), getHealth: jest.fn() }));

const COMMON = { userId: 1, active: true, expiresAt: null };
const RULES: readonly Rule[] = [
  {
    ...COMMON,
    id: 2,
    type: RuleType.Ip,
    mode: RuleMode.Blacklist,
    value: '203.0.113.5',
    direction: RuleDirection.Src,
  },
  {
    ...COMMON,
    id: 9,
    type: RuleType.Domain,
    mode: RuleMode.Whitelist,
    value: 'good.example',
    expiresAt: '2027-01-02T03:04:05.000Z',
  },
  {
    ...COMMON,
    id: 5,
    type: RuleType.Port,
    mode: RuleMode.Blacklist,
    value: 8080,
    active: false,
  },
];

const FAILURES: readonly (readonly [ApiFailure, string])[] = [
  [{ kind: ApiFailureKind.Unreachable }, 'The firewall API cannot be reached.'],
  [{ kind: ApiFailureKind.Timeout }, 'The firewall API took too long to answer.'],
  [{ kind: ApiFailureKind.RateLimited }, 'Too many requests to the firewall API. Try again later.'],
  [{ kind: ApiFailureKind.Rejected, code: 'X_CODE' }, 'The firewall API refused the request.'],
  [
    { kind: ApiFailureKind.Unexpected },
    'The firewall API sent an answer that this page does not understand.',
  ],
];

function givenRules(data: readonly Rule[]): void {
  jest.mocked(getRules).mockResolvedValue({ ok: true, data });
}

async function pageOf(node: Promise<React.ReactNode>): Promise<Document> {
  return new DOMParser().parseFromString(await renderOnServer(await node), 'text/html');
}

function rows(page: Document): (string | null)[][] {
  return [...page.querySelectorAll('tbody tr')].map(row =>
    [...row.children].map(cell => cell.textContent)
  );
}

beforeEach(() => {
  jest.mocked(getHealth).mockResolvedValue({ ok: true, data: { status: 'ok' } });
});

describe('RuleList', () => {
  it('shows every rule with all its information, newest first', async () => {
    givenRules(RULES);
    const page = await pageOf(RuleList());
    expect([...page.querySelectorAll('thead th')].map(cell => cell.textContent)).toEqual([
      'ID',
      'Value',
      'Type',
      'Mode',
      'Direction',
      'State',
      'Expires',
      'Actions',
    ]);
    expect(rows(page)).toEqual([
      ['9', 'good.example', 'Domain', 'Whitelist', '—', 'Active', '2027-01-02 03:04 UTC', ''],
      ['5', '8080', 'Port', 'Blacklist', 'destination port', 'Inactive', '—', ''],
      ['2', '203.0.113.5', 'IP', 'Blacklist', 'source', 'Active', '—', ''],
    ]);
  });

  it('names the direction of an IP rule', async () => {
    const ip = { ...COMMON, type: RuleType.Ip, mode: RuleMode.Blacklist } as const;
    givenRules([
      { ...ip, id: 1, value: '203.0.113.1', direction: RuleDirection.Src },
      { ...ip, id: 2, value: '203.0.113.2', direction: RuleDirection.Dst },
      { ...ip, id: 3, value: '203.0.113.3', direction: RuleDirection.Any },
    ]);
    const page = await pageOf(RuleList());
    expect(rows(page).map(row => [row[1], row[4]])).toEqual([
      ['203.0.113.3', 'source or destination'],
      ['203.0.113.2', 'destination'],
      ['203.0.113.1', 'source'],
    ]);
  });

  it('says so when there are no rules', async () => {
    givenRules([]);
    const page = await pageOf(RuleList());
    expect(page.body.textContent).toBe('No rules are stored yet.');
    expect(page.querySelector('table')).toBeNull();
  });

  it.each(FAILURES)('shows a fixed text for %j and a link to try again', async (failure, text) => {
    jest.mocked(getRules).mockResolvedValue({ ok: false, failure });
    const page = await pageOf(RuleList());
    expect(page.querySelector('[role="alert"] p')?.textContent).toBe(text);
    expect(page.querySelector('a')?.getAttribute('href')).toBe('/?tab=rules');
    expect(page.body.textContent).toBe(`${text}Try again`);
  });

  it('shows a value that looks like HTML as text', async () => {
    const value = '<img src=x onerror=alert(1)>';
    givenRules([{ ...COMMON, id: 1, type: RuleType.Domain, mode: RuleMode.Blacklist, value }]);
    const page = await pageOf(RuleList());
    expect(page.querySelector('img')).toBeNull();
    expect(rows(page)[0]?.[1]).toBe(value);
  });
});

describe('RuleSummary', () => {
  it('counts the rules by type, mode and state', async () => {
    givenRules(RULES);
    const page = await pageOf(RuleSummary());
    expect(rows(page)).toEqual([
      ['IP', 'Blacklist', '1', '0'],
      ['IP', 'Whitelist', '0', '0'],
      ['Domain', 'Blacklist', '0', '0'],
      ['Domain', 'Whitelist', '1', '0'],
      ['Port', 'Blacklist', '0', '1'],
      ['Port', 'Whitelist', '0', '0'],
    ]);
    expect(page.body.textContent).toContain('The API answers its health check.');
    expect(page.body.textContent).toContain('does not show whether the message broker');
  });

  it.each(FAILURES)('shows the fixed text for %j and no counts', async (failure, text) => {
    jest.mocked(getRules).mockResolvedValue({ ok: false, failure });
    jest.mocked(getHealth).mockResolvedValue({ ok: false, failure });
    const page = await pageOf(RuleSummary());
    expect(page.querySelector('table')).toBeNull();
    expect(page.querySelector('[role="alert"]')?.textContent).toBe(text);
    expect(page.body.textContent).toContain(`health check failed. ${text}`);
  });
});
