import contract from '../../../../contracts/value-object-cases.json';
import { normalizeRuleValue, parseValues } from '@/config/ruleValues';
import { RuleType } from '@/config/rules';

interface Case {
  readonly input: unknown;
  readonly valid: boolean;
  readonly normalized: unknown;
  readonly note: string;
}

const GROUPS: readonly (readonly [RuleType, readonly Case[]])[] = [
  [RuleType.Ip, contract.ipv4],
  [RuleType.Domain, contract.domain],
  [RuleType.Port, contract.port],
];

describe.each(GROUPS)("the form's check of %s values agrees with the API", (type, cases) => {
  it.each(cases.map(one => [one.note, one] as const))(
    '%s',
    (_note, { input, valid, normalized }) => {
      expect(normalizeRuleValue(type, input)).toBe(valid ? normalized : undefined);
    }
  );
});

it('has cases of all three types', () => {
  expect(GROUPS.map(([, cases]) => cases.length > 10)).toEqual([true, true, true]);
});

describe('parseValues', () => {
  it('takes commas, spaces and new lines as separators', () => {
    expect(parseValues(RuleType.Ip, ' 1.1.1.1,2.2.2.2 3.3.3.3\n4.4.4.4,, \r\n').values).toEqual([
      '1.1.1.1',
      '2.2.2.2',
      '3.3.3.3',
      '4.4.4.4',
    ]);
  });

  it('counts a repeated value once, in its stored form', () => {
    expect(parseValues(RuleType.Domain, 'A.com a.COM b.com a.com')).toEqual({
      values: ['a.com', 'b.com'],
      invalid: [],
      duplicates: 2,
    });
  });

  it('names each wrong entry once', () => {
    expect(parseValues(RuleType.Ip, 'x 1.1.1.1 y x').invalid).toEqual(['x', 'y']);
  });

  it.each(['-1', '8080.5', '0x50', '1e3', '80a', '0', '65536'])('refuses the port %s', entry => {
    expect(parseValues(RuleType.Port, entry)).toEqual({
      values: [],
      invalid: [entry],
      duplicates: 0,
    });
  });

  it('turns typed digits into a port number', () => {
    expect(parseValues(RuleType.Port, '80 080 443')).toEqual({
      values: [80, 443],
      invalid: [],
      duplicates: 1,
    });
  });
});

it.each([RuleType.Ip, RuleType.Domain])('refuses a number as a value of type %s', type => {
  expect(normalizeRuleValue(type, 80)).toBeUndefined();
});
