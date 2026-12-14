import type { CardScheme, Merchant, PaymentRail } from '@prisma/client';
import { computeClearing, type ClearingBreakdown, type FeeProfile, switchRailFor } from '@northpay/shared-types';

type PricedMerchant = Pick<Merchant, 'cardMdrBps' | 'takapayMdrBps' | 'qrMdrBps' | 'schemeMdrOverrides'>;

/** Per-merchant MDR: Bangla QR -> qrMdrBps; cash -> 0; cards -> scheme override, else TakaPay / card default. */
export function mdrBpsFor(merchant: PricedMerchant, rail: PaymentRail, scheme?: CardScheme | null): number {
  if (rail === 'CASH') return 0;
  if (rail === 'BANGLA_QR') return merchant.qrMdrBps;
  const overrides = (merchant.schemeMdrOverrides ?? {}) as Partial<Record<CardScheme, number>>;
  const override = scheme ? overrides[scheme] : undefined;
  if (override !== undefined) return override;
  return scheme === 'TAKAPAY' ? merchant.takapayMdrBps : merchant.cardMdrBps;
}

export function feeProfileFor(rail: PaymentRail, scheme?: CardScheme | null): FeeProfile {
  if (rail !== 'CONTACTLESS') return 'NONE';
  const sw = switchRailFor(rail, scheme);
  return sw === 'NPSB' ? 'NPSB_CARD' : sw === 'CASH_LOCAL' ? 'NONE' : sw;
}

export function feesFor(amount: number, merchant: PricedMerchant, rail: PaymentRail, scheme: CardScheme | null | undefined, vatBps: number): ClearingBreakdown {
  return computeClearing(amount, mdrBpsFor(merchant, rail, scheme), vatBps, feeProfileFor(rail, scheme));
}
