import { describe, expect, it } from 'vitest';
import {
  formatBdt,
  fromDbBigInt,
  groupBangladeshi,
  MoneyError,
  parseBdt,
  poisha,
  toDecimalString,
} from '../src/index.js';

describe('Bangladeshi grouping', () => {
  it.each([
    ['0', '0'],
    ['999', '999'],
    ['1000', '1,000'],
    ['100000', '1,00,000'],
    ['1234567', '12,34,567'],
    ['10000000', '1,00,00,000'],
  ])('%s -> %s', (input, expected) => expect(groupBangladeshi(input)).toBe(expected));
});

describe('formatBdt', () => {
  it('formats one lakh taka', () => expect(formatBdt(10_000_000)).toBe('৳1,00,000.00'));
  it('formats paisa', () => expect(formatBdt(150_050)).toBe('৳1,500.50'));
  it('formats small and zero amounts', () => {
    expect(formatBdt(5)).toBe('৳0.05');
    expect(formatBdt(0)).toBe('৳0.00');
  });
  it('formats negatives (refund lines)', () => expect(formatBdt(-250_000)).toBe('-৳2,500.00'));
  it('renders Bangla numerals', () => expect(formatBdt(10_000_000, { locale: 'bn' })).toBe('৳১,০০,০০০.০০'));
  it('omits symbol on request', () => expect(formatBdt(123_456, { symbol: false })).toBe('1,234.56'));
});

describe('parseBdt', () => {
  it.each([
    ['1500', 150_000],
    ['1,00,000.50', 10_000_050],
    ['৳ 12.5', 1_250],
    ['0.01', 1],
    ['BDT 99.99', 9_999],
  ])('%s -> %i poisha', (input, expected) => expect(parseBdt(input)).toBe(expected));

  it('avoids floating point drift', () => expect(parseBdt('0.29')).toBe(29));
  it.each(['', 'abc', '1.234', '1.2.3', '--5'])('rejects %j', (bad) => expect(() => parseBdt(bad)).toThrow(MoneyError));
});

describe('conversions', () => {
  it('rejects non-integer poisha', () => expect(() => poisha(1.5)).toThrow(MoneyError));
  it('EMVCo decimal string', () => {
    expect(toDecimalString(150_000)).toBe('1500.00');
    expect(toDecimalString(5)).toBe('0.05');
  });
  it('bigint round trip and overflow guard', () => {
    expect(fromDbBigInt(10_000_000n)).toBe(10_000_000);
    expect(() => fromDbBigInt(2n ** 60n)).toThrow(MoneyError);
  });
});
