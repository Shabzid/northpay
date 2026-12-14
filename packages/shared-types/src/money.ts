/**
 * Money is ALWAYS an integer number of poisha (1 BDT = 100 poisha). Never floats.
 * JS numbers are exact up to 2^53 poisha (~90 trillion BDT), far beyond any single balance.
 * The database stores BIGINT; the backend converts with {@link fromDbBigInt}.
 */
export type Poisha = number & { readonly __brand: 'Poisha' };

export const BDT_CURRENCY_CODE = 'BDT';
/** ISO 4217 numeric code, used in EMV tag 5F2A and EMVCo QR tag 53. */
export const BDT_NUMERIC_CODE = '050';
export const BDT_SYMBOL = '৳';

export class MoneyError extends Error {}

export function poisha(value: number): Poisha {
  if (!Number.isSafeInteger(value)) throw new MoneyError(`Poisha must be a safe integer, got ${value}`);
  return value as Poisha;
}

/** Parse a decimal BDT string ("1500", "1,00,000.50", "৳ 12.5") into poisha without float math. */
export function parseBdt(input: string): Poisha {
  const cleaned = input.replace(/[৳,\s]/g, '').replace(/^BDT/i, '');
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!m) throw new MoneyError(`Invalid BDT amount: "${input}"`);
  const [, sign, whole, frac = ''] = m;
  const value = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return poisha(sign ? -value : value);
}

/** Group an integer digit string the Bangladeshi/South-Asian way: 1,00,00,000. */
export function groupBangladeshi(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}`;
}

const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
export function toBanglaDigits(s: string): string {
  return s.replace(/\d/g, (d) => BANGLA_DIGITS[Number(d)]!);
}

export interface FormatBdtOptions {
  /** Prefix with ৳ (default true). */
  symbol?: boolean;
  /** Render with Bangla numerals (default 'en'). */
  locale?: 'en' | 'bn';
}

/** 10000000 poisha -> "৳1,00,000.00" (en) or "৳১,০০,০০০.০০" (bn). */
export function formatBdt(amount: Poisha | number, opts: FormatBdtOptions = {}): string {
  const { symbol = true, locale = 'en' } = opts;
  const v = poisha(amount);
  const neg = v < 0;
  const abs = Math.abs(v);
  const whole = Math.floor(abs / 100).toString();
  const frac = (abs % 100).toString().padStart(2, '0');
  let out = `${groupBangladeshi(whole)}.${frac}`;
  if (locale === 'bn') out = toBanglaDigits(out);
  return `${neg ? '-' : ''}${symbol ? BDT_SYMBOL : ''}${out}`;
}

/** Plain decimal string with no grouping, as used in EMVCo QR tag 54 ("1500.00"). */
export function toDecimalString(amount: Poisha | number): string {
  const v = poisha(amount);
  const abs = Math.abs(v);
  return `${v < 0 ? '-' : ''}${Math.floor(abs / 100)}.${(abs % 100).toString().padStart(2, '0')}`;
}

/** Convert a DB BIGINT to Poisha, refusing values that would lose precision. */
export function fromDbBigInt(value: bigint): Poisha {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new MoneyError(`Amount ${value} exceeds safe integer range`);
  }
  return poisha(Number(value));
}

export function toDbBigInt(amount: Poisha | number): bigint {
  return BigInt(poisha(amount));
}
