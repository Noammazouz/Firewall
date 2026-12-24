import { isWholeNumberUpTo, MAX_PORT, wholeNumberRule } from '@/config/wholeNumber.mjs';

describe('wholeNumber', () => {
  it.each(['1', '3001', '65535', '080'])('accepts %j as a port', text => {
    expect(isWholeNumberUpTo(text, MAX_PORT)).toBe(true);
  });

  it.each([
    undefined,
    '',
    '0',
    '-1',
    '65536',
    '3001.5',
    '1e3',
    '0x10',
    ' 3001',
    '3001 ',
    'abc',
    '٣',
  ])('refuses %j as a port', text => {
    expect(isWholeNumberUpTo(text, MAX_PORT)).toBe(false);
  });

  it('puts the limit in the text of the rule', () => {
    expect(wholeNumberRule(MAX_PORT)).toBe('must be a whole number from 1 to 65535');
  });
});
