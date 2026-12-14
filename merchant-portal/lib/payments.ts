/** How a transaction is named and coloured across the portal (mirrors the Android receipt labels). */
import type { MixMethod, Transaction } from './types';

export const MIX_LABEL: Record<MixMethod, string> = {
  VISA: 'Visa',
  MASTERCARD: 'Mastercard',
  UNIONPAY: 'UnionPay',
  TAKAPAY: 'TakaPay (NPSB)',
  APPLE_PAY: 'Apple Pay',
  GOOGLE_PAY: 'Google Pay',
  SAMSUNG_PAY: 'Samsung Pay',
  BANGLA_QR: 'Bangla QR',
  CASH: 'Cash',
};

/** Categorical palette, one hue per method; validated for distinguishability on white. */
export const MIX_COLOR: Record<MixMethod, string> = {
  VISA: '#1A56DB',
  MASTERCARD: '#E8590C',
  UNIONPAY: '#0E9F6E',
  TAKAPAY: '#7E3AF2',
  APPLE_PAY: '#111827',
  GOOGLE_PAY: '#0891B2',
  SAMSUNG_PAY: '#C2410C',
  BANGLA_QR: '#006A4E',
  CASH: '#9CA3AF',
};

export const SCHEME_LABEL: Record<string, string> = { VISA: 'Visa', MASTERCARD: 'Mastercard', UNIONPAY: 'UnionPay', TAKAPAY: 'TakaPay (NPSB)', AMEX: 'Amex' };
export const WALLET_LABEL: Record<string, string> = { APPLE_PAY: 'Apple Pay', GOOGLE_PAY: 'Google Pay', SAMSUNG_PAY: 'Samsung Pay' };
export const SWITCH_LABEL: Record<string, string> = {
  VISA_NET: 'VisaNet',
  MASTERCARD_BANKNET: 'Mastercard Banknet',
  UNIONPAY_NET: 'UnionPay Network',
  NPSB: 'NPSB (Bangladesh Bank)',
  CASH_LOCAL: 'Cash (not switched)',
};
export const CVM_LABEL: Record<string, string> = { NO_CVM: 'No CVM (under limit)', ONLINE_PIN: 'Online PIN (PIN on glass)', CDCVM: 'CDCVM (device biometric)', SIGNATURE: 'Signature' };

export function mixOf(t: Pick<Transaction, 'rail' | 'walletType' | 'scheme'>): MixMethod {
  if (t.rail === 'CASH') return 'CASH';
  if (t.rail === 'BANGLA_QR') return 'BANGLA_QR';
  if (t.walletType) return t.walletType;
  if (t.scheme === 'MASTERCARD' || t.scheme === 'UNIONPAY' || t.scheme === 'TAKAPAY') return t.scheme;
  return 'VISA';
}

/** "Apple Pay • Visa •••• 4242", "TakaPay (NPSB) •••• 1029", "Bangla QR • bKash", "Payment link", "Cash". */
export function methodLabel(t: Transaction): string {
  if (t.rail === 'CASH') return 'Cash';
  if (t.rail === 'BANGLA_QR') {
    const base = t.paymentMethod === 'PAYMENT_LINK' ? 'Payment link' : 'Bangla QR';
    return t.qrPayerInstitution ? `${base} • ${t.qrPayerInstitution}` : base;
  }
  const scheme = t.scheme ? SCHEME_LABEL[t.scheme] ?? t.scheme : 'Card';
  const last4 = t.panLast4 ? ` •••• ${t.panLast4}` : '';
  return t.walletType ? `${WALLET_LABEL[t.walletType]} • ${scheme}${last4}` : `${scheme}${last4}`;
}

export type Tone = 'success' | 'pending' | 'danger' | 'neutral' | 'info';

/** Lifecycle pill: what a merchant needs to know about the money. */
export function lifecycle(t: Transaction): { label: string; tone: Tone } {
  if (t.type === 'REFUND') return { label: 'Refund', tone: 'info' };
  switch (t.state) {
    case 'INITIATED':
      return { label: t.rail === 'BANGLA_QR' ? 'Awaiting payment' : 'Pending', tone: 'pending' };
    case 'AUTHORIZED':
      return { label: 'Authorised', tone: 'pending' };
    case 'VOIDED':
      return { label: 'Voided', tone: 'neutral' };
    case 'FAILED':
      return { label: t.responseCode === '59' ? 'Declined (59 · risk)' : t.responseCode ? `Declined (${t.responseCode})` : t.failureReason === 'QR_EXPIRED' ? 'Expired' : 'Failed', tone: 'danger' };
    case 'REFUNDED':
      return { label: 'Refunded', tone: 'neutral' };
    case 'CAPTURED':
      if (t.rail === 'CASH') return { label: 'Cash', tone: 'success' };
      if (t.refundedAmountPoisha > 0) return { label: 'Partly refunded', tone: 'info' };
      if (t.settlementId) return { label: 'Settled', tone: 'success' };
      return { label: 'Captured', tone: 'success' };
  }
}

export const canVoid = (t: Transaction) => t.type === 'SALE' && (t.state === 'CAPTURED' || t.state === 'AUTHORIZED') && !t.settlementId && t.refundedAmountPoisha === 0;
export const refundable = (t: Transaction) => (t.type === 'SALE' && (t.state === 'CAPTURED' || t.state === 'REFUNDED') ? t.amountPoisha - t.refundedAmountPoisha : 0);
