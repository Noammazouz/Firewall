/** @jest-environment jsdom */
import { cloneElement, isValidElement, type ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RuleList } from '@/components/rules/RuleList';
import { FirewallRulesTab } from '@/components/tabs/FirewallRulesTab';
import { RuleDirection, RuleMode, RuleType } from '@/config/rules';
import { WriteStatus, type WriteResult } from '@/config/writes';
import { deleteRule, setRuleActive } from '@/server/actions/rules';
import { getRules, type Rule } from '@/server/firewallApi';

jest.mock('@/server/firewallApi', () => ({ getRules: jest.fn() }));
jest.mock('@/server/actions/rules', () => ({
  addRules: jest.fn(),
  setRuleActive: jest.fn(),
  deleteRule: jest.fn(),
}));

const COMMON = { userId: 1, mode: RuleMode.Blacklist, expiresAt: null };
const RULES: readonly Rule[] = [
  {
    ...COMMON,
    id: 2,
    type: RuleType.Ip,
    value: '203.0.113.130',
    direction: RuleDirection.Any,
    active: true,
  },
  { ...COMMON, id: 9, type: RuleType.Domain, value: 's13-a.example.test', active: true },
  { ...COMMON, id: 5, type: RuleType.Port, value: 59200, active: false },
];
const APPLIED: WriteResult = { status: WriteStatus.Applied, operationId: 'op-1', existing: [] };

/**
 * The tree of the tab with the list filled in. The list is an async server component, which a browser does not run: the
 * server sends what it returns.
 */
async function asSent(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(asSent));
  if (!isValidElement<{ readonly children?: ReactNode }>(node)) return node;
  if (node.type === RuleList) return RuleList();
  const { children } = node.props;
  if (children === undefined) return node;
  const sent = await asSent(children);
  // As separate arguments, the way they were written: an array would ask for keys.
  return Array.isArray(children)
    ? cloneElement(node, undefined, ...(sent as ReactNode[]))
    : cloneElement(node, undefined, sent);
}

beforeEach(async () => {
  jest.mocked(getRules).mockResolvedValue({ ok: true, data: RULES });
  for (const action of [setRuleActive, deleteRule]) {
    jest.mocked(action).mockReset().mockResolvedValue(APPLIED);
  }
  render(await asSent(FirewallRulesTab()));
});

describe('the list on the rules tab', () => {
  it.each([
    ['203.0.113.130', { id: 2, active: false }],
    ['s13-a.example.test', { id: 9, active: false }],
    ['59200', { id: 5, active: true }],
  ])('switches the rule %s and no other', async (value, sent) => {
    await userEvent.click(screen.getByRole('switch', { name: `Rule ${value} active` }));
    expect(jest.mocked(setRuleActive).mock.calls).toEqual([[sent]]);
    expect(screen.getByRole('status')).toHaveTextContent(`Rule ${value}: applied.`);
  });

  it.each([
    ['203.0.113.130', 2],
    ['s13-a.example.test', 9],
    ['59200', 5],
  ])('deletes the rule %s and no other', async (value, id) => {
    await userEvent.click(screen.getByRole('button', { name: `Delete rule ${value}` }));
    await userEvent.click(screen.getByRole('button', { name: `Yes, delete rule ${value}` }));
    expect(jest.mocked(deleteRule).mock.calls).toEqual([[{ id }]]);
    expect(screen.getByRole('status')).toHaveTextContent(`Rule ${value}: applied.`);
  });
});
