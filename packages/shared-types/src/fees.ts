import { poisha, type Poisha } from './money.js';

/** Basis points: 130 bps = 1.30%. 10_000 bps = 100%. */
export type Bps = number;

export const DEFAULT_CARD_MDR_BPS: Bps = 130;
export const DEFAULT_QR_MDR_BPS: Bps = 0;
export const DEFAULT_VAT_ON_FEE_BPS: Bps = 1500;

/** Round-half-up integer division for non-negative operands (banker-free, deterministic). */
function mulBpsHalfUp(amount: number, bps: number): number {
  if (amount < 0 || bps < 0) throw new RangeError('mulBpsHalfUp expects non-negative operands');
  return Math.floor((amount * bps + 5_000) / 10_000);
}

export interface FeeBreakdown {
  gross: Poisha;
  mdrBps: Bps;
  fee: Poisha;
  vatBps: Bps;
  vat: Poisha;
  /** Amount owed to the merchant: gross - fee - vat. */
  net: Poisha;
}

/**
 * Merchant Discount Rate + VAT on the fee. The merchant bears both.
 * Invariant: gross === fee + vat + net (enforced, and relied on by the double-entry ledger).
 */
export function computeFees(gross: Poisha | number, mdrBps: Bps, vatBps: Bps = DEFAULT_VAT_ON_FEE_BPS): FeeBreakdown {
  const g = poisha(gross);
  if (g < 0) throw new RangeError('Gross amount must be non-negative');
  if (!Number.isInteger(mdrBps) || mdrBps < 0 || mdrBps > 10_000) throw new RangeError(`Invalid MDR bps ${mdrBps}`);
  if (!Number.isInteger(vatBps) || vatBps < 0 || vatBps > 10_000) throw new RangeError(`Invalid VAT bps ${vatBps}`);
  const fee = mulBpsHalfUp(g, mdrBps);
  const vat = mulBpsHalfUp(fee, vatBps);
  const net = g - fee - vat;
  return { gross: g, mdrBps, fee: poisha(fee), vatBps, vat: poisha(vat), net: poisha(net) };
}
