/** @jest-environment jsdom */
import { act, render, screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { AddRuleForm } from '@/components/rules/AddRuleForm';
import { RuleControls } from '@/components/rules/RuleControls';
import { RuleWrites } from '@/components/rules/RuleWrites';
import { RuleDirection, RuleMode } from '@/config/rules';
import { WriteStatus, type WriteResult } from '@/config/writes';
import { addRules, deleteRule, setRuleActive } from '@/server/actions/rules';

jest.mock('@/server/actions/rules', () => ({
  addRules: jest.fn(),
  setRuleActive: jest.fn(),
  deleteRule: jest.fn(),
}));

const APPLIED: WriteResult = { status: WriteStatus.Applied, operationId: 'op-1', existing: [] };
const NOT_ENFORCED = /kernel does not enforce this today/;

let user: UserEvent;

beforeEach(() => {
  user = userEvent.setup();
  for (const action of [addRules, setRuleActive, deleteRule]) {
    jest.mocked(action).mockReset().mockResolvedValue(APPLIED);
  }
});

function show(): void {
  render(
    <RuleWrites>
      <AddRuleForm />
      <RuleControls id={4} value="203.0.113.130" active />
      <RuleControls id={5} value={59200} active={false} />
    </RuleWrites>
  );
}

/** A request that ends when the test says so. */
function held(action: typeof addRules): (result: WriteResult) => Promise<void> {
  let end: (result: WriteResult) => void = () => undefined;
  jest.mocked(action).mockReturnValue(new Promise(resolve => (end = resolve)));
  return async result => act(async () => end(result));
}

const values = (): HTMLTextAreaElement => screen.getByRole('textbox', { name: /^Values/ });
const choose = (name: string, option: string): Promise<void> =>
  user.selectOptions(screen.getByRole('combobox', { name }), option);
const add = (): Promise<void> =>
  user.click(screen.getByRole('button', { name: /^(Add|Sending…)$/ }));
const type = (text: string): Promise<void> => user.type(values(), text);
const status = (): string => screen.getByRole('status').textContent ?? '';
const alerts = (): string =>
  screen
    .getAllByRole('alert')
    .map(alert => alert.textContent)
    .join('');

describe('the add form', () => {
  it('sends an IP rule with its mode and direction', async () => {
    show();
    await choose('Mode', 'Whitelist');
    await choose('Direction', 'source');
    await type('203.0.113.131, 203.0.113.132');
    await add();
    expect(jest.mocked(addRules).mock.calls).toEqual([
      [
        {
          type: 'ip',
          mode: RuleMode.Whitelist,
          direction: RuleDirection.Src,
          values: ['203.0.113.131', '203.0.113.132'],
        },
      ],
    ]);
    expect(status()).toBe('Applied.');
    expect(values()).toHaveValue('');
  });

  it.each([
    ['Domain', 'S13-b.example.test', ['s13-b.example.test']],
    ['Port', '59201 59202', [59201, 59202]],
  ])('has no direction for %s, and sends none', async (label, text, sent) => {
    show();
    await choose('Type', label);
    expect(screen.queryByRole('combobox', { name: 'Direction' })).not.toBeInTheDocument();
    await type(text);
    await add();
    expect(jest.mocked(addRules).mock.calls).toEqual([
      [{ type: label.toLowerCase(), mode: 'blacklist', values: sent }],
    ]);
  });

  it('names each wrong value and sends nothing', async () => {
    show();
    await type('1.1.1.1 256.1.1.1 nope');
    await add();
    expect(alerts()).toBe(
      'Wrong values: 256.1.1.1, nope. An IP address is four numbers from 0 to 255 with dots, without leading zeros.'
    );
    expect(values()).toHaveAttribute('aria-invalid', 'true');
    expect(addRules).not.toHaveBeenCalled();
    await type(' ');
    expect(alerts()).toBe('');
  });

  it('explains why something like an IP address is no domain', async () => {
    show();
    await choose('Type', 'Domain');
    await type('1.2.3.4');
    await add();
    expect(alerts()).toMatch(/Wrong values: 1\.2\.3\.4\. .*last part is not only digits/);
    expect(addRules).not.toHaveBeenCalled();
  });

  it('asks for a value', async () => {
    show();
    await add();
    expect(alerts()).toBe('Enter at least one value.');
    expect(addRules).not.toHaveBeenCalled();
  });

  const ports = (count: number): string => Array.from({ length: count }, (_, i) => i + 1).join(' ');

  it('takes 100 values, repeated ones counted once', async () => {
    show();
    await choose('Type', 'Port');
    await user.click(values());
    await user.paste(`${ports(100)} 1 2`);
    expect(screen.getByText('2 duplicates are counted once.')).toBeInTheDocument();
    await add();
    expect(jest.mocked(addRules).mock.calls[0]?.[0]).toMatchObject({
      values: { length: 100 },
    });
    expect(status()).toBe('Applied.2 duplicates are counted once.');
  });

  it('refuses 101 values', async () => {
    show();
    await choose('Type', 'Port');
    await user.click(values());
    await user.paste(ports(101));
    await add();
    expect(alerts()).toBe('At most 100 values can be added at once. You entered 101.');
    expect(addRules).not.toHaveBeenCalled();
  });

  it('says that one duplicate is counted once', async () => {
    show();
    await type('1.1.1.1 1.1.1.1');
    expect(screen.getByText('1 duplicate is counted once.')).toBeInTheDocument();
  });

  it('clears the values that do not fit a new type, and keeps the others', async () => {
    show();
    await type('1.1.1.1 example.com 80');
    await choose('Type', 'Port');
    expect(values()).toHaveValue('80');
    await choose('Type', 'Domain');
    expect(values()).toHaveValue('');
  });

  it('keeps the text as typed when everything fits the new type', async () => {
    show();
    await choose('Type', 'Domain');
    await type('a.com, b.com');
    await choose('Type', 'Domain');
    expect(values()).toHaveValue('a.com, b.com');
  });

  it('says what the kernel does not enforce', async () => {
    show();
    expect(screen.queryByText(NOT_ENFORCED)).not.toBeInTheDocument();
    await choose('Mode', 'Whitelist');
    expect(screen.getByText(NOT_ENFORCED)).toBeInTheDocument();
    await choose('Mode', 'Blacklist');
    await choose('Type', 'Domain');
    expect(screen.getByText(NOT_ENFORCED)).toBeInTheDocument();
    await choose('Type', 'Port');
    expect(screen.queryByText(NOT_ENFORCED)).not.toBeInTheDocument();
  });

  it('shows the failure as an alert and keeps the input', async () => {
    jest.mocked(addRules).mockResolvedValue({ status: WriteStatus.Failed, text: 'No broker.' });
    show();
    await type('1.1.1.1');
    await add();
    expect(alerts()).toBe('No broker.');
    expect(status()).toBe('');
    expect(values()).toHaveValue('1.1.1.1');
  });

  it('keeps the input when its own server does not answer', async () => {
    jest.mocked(addRules).mockRejectedValue(new TypeError('Failed to fetch'));
    show();
    await type('1.1.1.1');
    await add();
    expect(alerts()).toBe(
      'The page could not reach its own server. Check the list before you try again.'
    );
    expect(values()).toHaveValue('1.1.1.1');
  });

  it('shows the operation ID and a link to refresh for a change that is not applied yet', async () => {
    jest
      .mocked(addRules)
      .mockResolvedValue({ status: WriteStatus.Pending, operationId: 'op-9', existing: [] });
    show();
    await type('1.1.1.1');
    await add();
    expect(status()).toBe('Accepted, but not applied yet. Operation ID: op-9Refresh');
    expect(
      within(screen.getByRole('status')).getByRole('link', { name: 'Refresh' })
    ).toHaveAttribute('href', '/?tab=rules');
  });

  it('says which values exist already, and as what', async () => {
    jest.mocked(addRules).mockResolvedValue({
      status: WriteStatus.Unchanged,
      existing: [
        { value: '1.1.1.1', mode: RuleMode.Whitelist, active: false, direction: RuleDirection.Src },
        { value: 80, mode: RuleMode.Blacklist, active: true },
      ],
    });
    show();
    await type('1.1.1.1');
    await add();
    expect(status()).toBe(
      '1.1.1.1 already exists as whitelist, direction source, inactive. It was not changed.' +
        '80 already exists as blacklist. It was not changed.'
    );
    expect(screen.queryByRole('link', { name: 'Refresh' })).not.toBeInTheDocument();
  });

  it('sends one request for a double click, and is disabled meanwhile', async () => {
    const end = held(addRules);
    show();
    await type('1.1.1.1');
    await user.dblClick(screen.getByRole('button', { name: 'Add' }));
    expect(addRules).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();
    expect(values()).toBeDisabled();
    await end(APPLIED);
    expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled();
  });
});

describe("a rule's controls", () => {
  const toggle = (value: string): HTMLElement =>
    screen.getByRole('switch', { name: `Rule ${value} active` });
  const trash = (value: string): HTMLElement =>
    screen.getByRole('button', { name: `Delete rule ${value}` });
  const confirm = (): HTMLElement =>
    screen.getByRole('button', { name: 'Yes, delete rule 203.0.113.130' });

  it('has a switch that says the state of the rule', () => {
    show();
    expect(toggle('203.0.113.130')).toBeChecked();
    expect(toggle('203.0.113.130')).toHaveTextContent('Active');
    expect(toggle('59200')).not.toBeChecked();
    expect(toggle('59200')).toHaveTextContent('Inactive');
  });

  it('asks for the other state', async () => {
    show();
    await user.click(toggle('203.0.113.130'));
    await user.click(toggle('59200'));
    expect(jest.mocked(setRuleActive).mock.calls).toEqual([
      [{ id: 4, active: false }],
      [{ id: 5, active: true }],
    ]);
  });

  it('sends one request for a double click on the switch and disables that rule only', async () => {
    const end = held(setRuleActive);
    show();
    await user.dblClick(toggle('203.0.113.130'));
    expect(setRuleActive).toHaveBeenCalledTimes(1);
    expect(toggle('203.0.113.130')).toBeDisabled();
    // Not shown as changed before the API confirms it.
    expect(toggle('203.0.113.130')).toBeChecked();
    expect(trash('203.0.113.130')).toBeDisabled();
    expect(toggle('59200')).toBeEnabled();
    expect(trash('59200')).toBeEnabled();
    await end(APPLIED);
    expect(toggle('203.0.113.130')).toBeEnabled();
  });

  it('asks before it deletes, naming the rule, and can be cancelled', async () => {
    show();
    await user.click(trash('203.0.113.130'));
    expect(screen.getByText('Delete rule 203.0.113.130?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(deleteRule).not.toHaveBeenCalled();
    expect(trash('203.0.113.130')).toBeInTheDocument();
  });

  it('sends one delete request for a double click and keeps the message', async () => {
    const end = held(deleteRule);
    show();
    await user.click(trash('203.0.113.130'));
    await user.dblClick(confirm());
    expect(jest.mocked(deleteRule).mock.calls).toEqual([[{ id: 4 }]]);
    expect(trash('203.0.113.130')).toBeDisabled();
    expect(toggle('203.0.113.130')).toBeDisabled();
    await end(APPLIED);
    expect(status()).toBe('Applied.');
  });

  it('shows a failure as an alert', async () => {
    jest.mocked(deleteRule).mockResolvedValue({ status: WriteStatus.Failed, text: 'Refused.' });
    show();
    await user.click(trash('203.0.113.130'));
    await user.click(confirm());
    expect(alerts()).toBe('Refused.');
  });
});
