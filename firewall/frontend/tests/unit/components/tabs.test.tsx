/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { API_ROUTES, ApiInterfaceTab } from '@/components/tabs/ApiInterfaceTab';
import { FirewallRulesTab } from '@/components/tabs/FirewallRulesTab';
import { KernelModulesTab } from '@/components/tabs/KernelModulesTab';
import { LogsTestingTab } from '@/components/tabs/LogsTestingTab';
import { OverviewTab } from '@/components/tabs/OverviewTab';

// What the two show is in `rules.test.tsx`. Here each tab only has to show its own.
jest.mock('@/components/rules/RuleList', () => ({ RuleList: () => 'the rule list' }));
jest.mock('@/components/overview/RuleSummary', () => ({ RuleSummary: () => 'the rule summary' }));

it('the Firewall Rules tab shows the list and says what the kernel enforces', () => {
  const { container } = render(<FirewallRulesTab />);
  expect(container).toHaveTextContent('the rule list');
  expect(container).toHaveTextContent(
    'The kernel enforces only active blacklist rules for IP addresses and ports. Domain rules and whitelist rules are stored and not enforced.'
  );
});

it('the Overview tab shows the summary of the rules', () => {
  const { container } = render(<OverviewTab />);
  expect(container).toHaveTextContent('the rule summary');
});

it('the API Interface tab has a row for each route, with its example on one line', () => {
  render(<ApiInterfaceTab />);
  const rows = screen.getAllByRole('row').slice(1);
  expect(rows.map(row => [...row.children].map(cell => cell.textContent))).toEqual(
    API_ROUTES.map(({ method, path, purpose, example }) => [method, path, purpose, example])
  );
  expect(rows).toHaveLength(7);
  // On a phone the table scrolls inside its box, not the whole page.
  expect(screen.getByRole('table').parentElement).toHaveClass('overflow-x-auto');
  // A 202 is not a change that was made.
  expect(document.body).toHaveTextContent(
    'POST, PATCH and DELETE answer 202: the request is accepted, not yet applied'
  );
  // Broken where the column ends, an example cannot be read on a phone. The table scrolls instead.
  for (const row of rows) {
    const example = row.children[3]?.querySelector('code');
    expect(example).toHaveClass('whitespace-nowrap');
    expect(example).not.toHaveClass('break-all');
  }
});

it('the Kernel Modules tab says that it cannot see the module', () => {
  const { container } = render(<KernelModulesTab />);
  expect(container).toHaveTextContent(
    /hands the module the complete set of active blacklist rules for IP addresses and ports over Generic Netlink/
  );
  expect(container).toHaveTextContent(
    'This page cannot see whether the module is loaded or the agent is running.'
  );
});

it('the Logs & Testing tab says that no log source is connected and how to see the drops', () => {
  const { container } = render(<LogsTestingTab />);
  expect(container).toHaveTextContent('No log source is connected yet');
  expect(container.querySelector('pre code')?.textContent).toBe(
    "sudo dmesg | grep 'firewall_module: dropped'"
  );
});
