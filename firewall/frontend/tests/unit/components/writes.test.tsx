/** @jest-environment jsdom */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
    expect(status()).toBe('2 values: applied.');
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
    expect(status()).toBe('100 values: applied.2 duplicates are counted once.');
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
    expect(alerts()).toBe('Rule 1.1.1.1: No broker.');
    expect(status()).toBe('');
    expect(values()).toHaveValue('1.1.1.1');
  });

  it('keeps the input when its own server does not answer', async () => {
    jest.mocked(addRules).mockRejectedValue(new TypeError('Failed to fetch'));
    show();
    await type('1.1.1.1');
    await add();
    expect(alerts()).toBe(
      'Rule 1.1.1.1: The page could not reach its own server. Check the list before you try again.'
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
    expect(status()).toBe('Rule 1.1.1.1: accepted, but not applied yet. Operation ID: op-9Refresh');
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

  /** The button once the write has ended: until then it says "Sending…" and takes no click. */
  const idle = (): Promise<HTMLElement> => screen.findByRole('button', { name: 'Add' });

  // The API can refuse before the second click: the button is enabled again by then.
  it.each([2, 3])('does not send again on click %i of a row of clicks', async detail => {
    jest.mocked(addRules).mockResolvedValue({ status: WriteStatus.Failed, text: 'No broker.' });
    show();
    await type('1.1.1.1');
    await add();
    const button = await idle();
    await act(async () => {
      fireEvent.click(button, { detail });
    });
    expect(addRules).toHaveBeenCalledTimes(1);
  });

  it('sends again for a later click and for Enter on the button', async () => {
    jest.mocked(addRules).mockResolvedValue({ status: WriteStatus.Failed, text: 'No broker.' });
    show();
    await type('1.1.1.1');
    await add();
    await idle();
    await add();
    expect(addRules).toHaveBeenCalledTimes(2);
    (await idle()).focus();
    await user.keyboard('{Enter}');
    expect(addRules).toHaveBeenCalledTimes(3);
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
    expect(toggle('59200')).not.toBeChecked();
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
    expect(status()).toBe('Rule 203.0.113.130: applied.');
  });

  // jsdom has no layout: what the second click of a double click lands on is only seen in a browser.
  describe('the second click of a double click', () => {
    const secondClick = (element: HTMLElement): boolean => fireEvent.click(element, { detail: 2 });
    const cancel = (): HTMLElement => screen.getByRole('button', { name: 'Cancel' });
    const question = (): HTMLElement | null =>
      screen.queryByRole('group', { name: /^Delete rule / });

    it('does not switch a rule', () => {
      show();
      secondClick(toggle('59200'));
      expect(setRuleActive).not.toHaveBeenCalled();
    });

    it('does not open the delete question', () => {
      show();
      secondClick(trash('203.0.113.130'));
      expect(question()).not.toBeInTheDocument();
    });

    it('does not answer the delete question', async () => {
      show();
      await user.click(trash('203.0.113.130'));
      secondClick(confirm());
      secondClick(cancel());
      expect(deleteRule).not.toHaveBeenCalled();
      expect(question()).toBeInTheDocument();
    });

    it('nor does a third click', () => {
      show();
      fireEvent.click(toggle('59200'), { detail: 3 });
      fireEvent.click(trash('203.0.113.130'), { detail: 3 });
      expect(setRuleActive).not.toHaveBeenCalled();
      expect(question()).not.toBeInTheDocument();
    });
  });

  it('disables Delete in the question while a request of that rule runs', async () => {
    const end = held(setRuleActive);
    show();
    await user.click(trash('203.0.113.130'));
    await user.click(toggle('203.0.113.130'));
    expect(confirm()).toBeDisabled();
    await end(APPLIED);
    expect(confirm()).toBeEnabled();
  });

  it('shows a failure as an alert', async () => {
    jest.mocked(deleteRule).mockResolvedValue({ status: WriteStatus.Failed, text: 'Refused.' });
    show();
    await user.click(trash('203.0.113.130'));
    await user.click(confirm());
    expect(alerts()).toBe('Rule 203.0.113.130: Refused.');
  });
});

/** What a browser does when the focused control is disabled. jsdom keeps the focus there. */
function dropFocus(): void {
  const other = document.body.appendChild(document.createElement('button'));
  act(() => other.focus());
  act(() => other.remove());
}

const addButton = (): HTMLElement => screen.getByRole('button', { name: 'Add' });
const switchOf = (value: string): HTMLElement =>
  screen.getByRole('switch', { name: `Rule ${value} active` });
const deleteOf = (value: string): HTMLElement =>
  screen.getByRole('button', { name: `Delete rule ${value}` });

async function deleteFirst(): Promise<void> {
  await user.click(deleteOf('203.0.113.130'));
  await user.click(screen.getByRole('button', { name: 'Yes, delete rule 203.0.113.130' }));
}

describe('while the next write runs', () => {
  it('does not show the result of the one before', async () => {
    show();
    await user.click(switchOf('203.0.113.130'));
    expect(status()).toBe('Rule 203.0.113.130: applied.');
    const end = held(deleteRule);
    await deleteFirst();
    expect(status()).toBe('');
    await end(APPLIED);
    expect(status()).toBe('Rule 203.0.113.130: applied.');
  });

  it('does not show the failure of the one before', async () => {
    jest.mocked(setRuleActive).mockResolvedValue({ status: WriteStatus.Failed, text: 'Refused.' });
    show();
    await user.click(switchOf('203.0.113.130'));
    expect(alerts()).toBe('Rule 203.0.113.130: Refused.');
    const end = held(addRules);
    await type('1.1.1.1');
    await add();
    expect(alerts()).toBe('');
    await end(APPLIED);
  });

  it.each([
    ['status', APPLIED],
    ['alert', { status: WriteStatus.Failed, text: 'Refused.' } satisfies WriteResult],
  ])('changes the %s region again for an equal result', async (role, result) => {
    // Both writes start before the first one ends, so nothing is cleared between the two results.
    const endFirst = held(setRuleActive);
    const endSecond = held(deleteRule);
    show();
    await user.click(switchOf('59200'));
    await deleteFirst();
    await endFirst(result);
    const region = screen.getByRole(role);
    let changes = 0;
    // The callback takes the records, so they are counted there.
    const observer = new MutationObserver(records => (changes += records.length));
    observer.observe(region, { childList: true, subtree: true, characterData: true });
    await endSecond(result);
    expect(changes).toBeGreaterThan(0);
    observer.disconnect();
  });
});

describe('the messages', () => {
  const REFUSED: WriteResult = { status: WriteStatus.Failed, text: 'Refused.' };

  it.each([
    ['results', APPLIED, status, 'applied.'],
    ['failures', REFUSED, alerts, 'Refused.'],
  ])('name their own rule when two writes overlap: %s', async (_case, result, shown, outcome) => {
    const endFirst = held(setRuleActive);
    const endSecond = held(deleteRule);
    show();
    await user.click(switchOf('59200'));
    await deleteFirst();
    await endFirst(result);
    expect(shown()).toBe(`Rule 59200: ${outcome}`);
    await endSecond(result);
    expect(shown()).toBe(`Rule 203.0.113.130: ${outcome}`);
  });

  it.each([
    ['status', APPLIED],
    ['alert', REFUSED],
  ])('change the %s region again for an equal message about one rule', async (role, result) => {
    // An add and a delete of the same value overlap, so nothing is cleared between the two messages.
    const endFirst = held(addRules);
    const endSecond = held(deleteRule);
    show();
    await type('203.0.113.130');
    await add();
    await deleteFirst();
    await endFirst(result);
    const region = screen.getByRole(role);
    const first = region.textContent;
    expect(first).toMatch(/^Rule 203\.0\.113\.130: /);
    let changes = 0;
    const observer = new MutationObserver(records => (changes += records.length));
    observer.observe(region, { childList: true, subtree: true, characterData: true });
    await endSecond(result);
    expect(region.textContent).toBe(first);
    expect(changes).toBeGreaterThan(0);
    observer.disconnect();
  });

  it('name the one value that was sent when the other exists already', async () => {
    jest.mocked(addRules).mockResolvedValue({
      ...APPLIED,
      existing: [{ value: '1.1.1.1', mode: RuleMode.Blacklist, active: true }],
    });
    show();
    await type('1.1.1.1 2.2.2.2');
    await add();
    expect(status()).toBe(
      'Rule 2.2.2.2: applied.1.1.1.1 already exists as blacklist. It was not changed.'
    );
  });

  it('give the number of values when an add of several fails', async () => {
    jest.mocked(addRules).mockResolvedValue(REFUSED);
    show();
    await type('1.1.1.1 2.2.2.2');
    await add();
    expect(alerts()).toBe('2 values: Refused.');
  });

  // jsdom has no layout, so this pins what keeps the list in its place: the double click that switched the next rule too.
  it.each([
    ['result', APPLIED, status],
    ['failure', REFUSED, alerts],
  ])('leave the list where it is: %s', async (_case, result, shown) => {
    jest.mocked(setRuleActive).mockResolvedValue(result);
    show();
    const box = screen.getByRole('status').parentElement as HTMLElement;
    expect(box).toContainElement(screen.getByRole('alert'));
    expect(box).toHaveClass('h-32', 'sm:h-20', 'shrink-0', 'overflow-y-auto');
    /** Everything on the page except what is inside the box. */
    const around = (): string => document.body.innerHTML.replace(box.innerHTML, '');
    const before = around();
    expect(before).not.toBe(document.body.innerHTML);
    await user.click(switchOf('59200'));
    expect(shown()).not.toBe('');
    // The message can show before the write has ended, with the row's controls still disabled.
    await waitFor(() => expect(switchOf('59200')).toBeEnabled());
    await waitFor(() => expect(deleteOf('59200')).toBeEnabled());
    expect(around()).toBe(before);
  });
});

describe('the focus after a write', () => {
  it('returns to the switch', async () => {
    const end = held(setRuleActive);
    show();
    await user.click(switchOf('59200'));
    dropFocus();
    await end(APPLIED);
    expect(switchOf('59200')).toHaveFocus();
  });

  it('returns to the delete button after Cancel', async () => {
    show();
    await user.click(deleteOf('203.0.113.130'));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(deleteOf('203.0.113.130')).toHaveFocus();
  });

  it.each([
    ['accepted', APPLIED],
    ['refused', { status: WriteStatus.Failed, text: 'Refused.' } satisfies WriteResult],
  ])('returns to the values after an add that was %s', async (_case, result) => {
    const end = held(addRules);
    show();
    await type('1.1.1.1');
    await user.click(addButton());
    dropFocus();
    await end(result);
    expect(values()).toHaveFocus();
  });

  it('is not taken from a user who has moved on', async () => {
    const end = held(setRuleActive);
    show();
    await user.click(switchOf('59200'));
    await user.click(values());
    await end(APPLIED);
    expect(values()).toHaveFocus();
  });

  it('returns to the delete button when the rule is still there', async () => {
    const end = held(deleteRule);
    show();
    await deleteFirst();
    await end(APPLIED);
    expect(deleteOf('203.0.113.130')).toHaveFocus();
  });

  /** The list as the server sends it again after a delete. */
  const listWith = (hasRule: boolean): React.ReactElement => (
    <RuleWrites>
      {hasRule && <RuleControls key="4" id={4} value="203.0.113.130" active />}
      <RuleControls key="5" id={5} value={59200} active={false} />
    </RuleWrites>
  );

  it('goes to the result when the row is gone before the request ends', async () => {
    const end = held(deleteRule);
    const { rerender } = render(listWith(true));
    await deleteFirst();
    await act(async () => rerender(listWith(false)));
    await end(APPLIED);
    expect(screen.getByRole('status')).toHaveFocus();
  });

  it('goes to the result when the row goes after the request ends', async () => {
    const { rerender } = render(listWith(true));
    await deleteFirst();
    await act(async () => rerender(listWith(false)));
    expect(screen.getByRole('status')).toHaveFocus();
  });

  it('stays where it is when a row goes that the user did not delete', async () => {
    const { rerender } = render(listWith(true));
    await act(async () => rerender(listWith(false)));
    expect(document.body).toHaveFocus();
  });
});
