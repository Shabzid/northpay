import { poisha, type Poisha } from './money.js';

/** Basis points: 130 bps = 1.30%. 10_000 bps = 100%. */
export type Bps = number;

export const DEFAULT_CARD_MDR_BPS: Bps = 130;
export const DEFAULT_TAKAPAY_MDR_BPS: Bps = 90;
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

/**
 * Pass-through costs inside the MDR, per switch rail (sandbox fee schedule):
 *   international schemes: interchange 0.80% to the issuer + 0.15% scheme fee
 *   NPSB (TakaPay cards):  interchange 0.50% + 0.05% NPSB switch fee
 *   Bangla QR / cash:      none (QR interchange is zero by Bangladesh Bank circular)
 */
export const FEE_PROFILES = {
  VISA_NET: { interchangeBps: 80, schemeFeeBps: 15 },
  MASTERCARD_BANKNET: { interchangeBps: 80, schemeFeeBps: 15 },
  UNIONPAY_NET: { interchangeBps: 80, schemeFeeBps: 15 },
  NPSB_CARD: { interchangeBps: 50, schemeFeeBps: 5 },
  NONE: { interchangeBps: 0, schemeFeeBps: 0 },
} as const satisfies Record<string, { interchangeBps: Bps; schemeFeeBps: Bps }>;
export type FeeProfile = keyof typeof FEE_PROFILES;

export interface ClearingBreakdown extends FeeBreakdown {
  interchange: Poisha;
  schemeFee: Poisha;
  /** Acquirer's own revenue: fee - interchange - schemeFee. Negative means the MDR is below cost. */
  acquirerMargin: number;
}

export function computeClearing(gross: Poisha | number, mdrBps: Bps, vatBps: Bps, profile: FeeProfile): ClearingBreakdown {
  const base = computeFees(gross, mdrBps, vatBps);
  const p = FEE_PROFILES[profile];
  const interchange = mulBpsHalfUp(base.gross, p.interchangeBps);
  const schemeFee = mulBpsHalfUp(base.gross, p.schemeFeeBps);
  return { ...base, interchange: poisha(interchange), schemeFee: poisha(schemeFee), acquirerMargin: base.fee - interchange - schemeFee };
}

/** Bangla QR P2M incentive (Bangladesh Bank): payments of at most 2,000 BDT. */
export const QR_INCENTIVE_MAX_POISHA = 200_000;
export const QR_INCENTIVE_ACQUIRER_BPS: Bps = 10;
export const QR_INCENTIVE_ISSUER_BPS: Bps = 20;

export function qrIncentive(gross: number): { acquirer: number; issuer: number } {
  return { acquirer: mulBpsHalfUp(gross, QR_INCENTIVE_ACQUIRER_BPS), issuer: mulBpsHalfUp(gross, QR_INCENTIVE_ISSUER_BPS) };
}
