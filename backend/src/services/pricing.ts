import type { CardScheme, Merchant, PaymentRail } from '@prisma/client';
import { computeFees, type FeeBreakdown } from '@northpay/shared-types';

/** Per-merchant MDR: scheme override -> card default; Bangla QR uses qrMdrBps. */
export function mdrBpsFor(
  merchant: Pick<Merchant, 'cardMdrBps' | 'qrMdrBps' | 'schemeMdrOverrides'>,
  rail: PaymentRail,
  scheme?: CardScheme | null,
): number {
  if (rail === 'BANGLA_QR') return merchant.qrMdrBps;
  const overrides = (merchant.schemeMdrOverrides ?? {}) as Partial<Record<CardScheme, number>>;
  return (scheme && overrides[scheme]) ?? merchant.cardMdrBps;
}

export function feesFor(
  amount: number,
  merchant: Pick<Merchant, 'cardMdrBps' | 'qrMdrBps' | 'schemeMdrOverrides'>,
  rail: PaymentRail,
  scheme: CardScheme | null | undefined,
  vatBps: number,
): FeeBreakdown {
  return computeFees(amount, mdrBpsFor(merchant, rail, scheme), vatBps);
}
