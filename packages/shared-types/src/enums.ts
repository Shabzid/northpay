/**
 * Domain enums shared by backend, merchant portal and (mirrored in Kotlin) the Android app.
 * Values are kept identical to the Prisma enums so they can cross API boundaries unchanged.
 */
const values = <T extends string>(...v: T[]) => v;

export const MerchantStatus = values('PENDING', 'INFO_REQUESTED', 'APPROVED', 'SUSPENDED', 'REJECTED');
export type MerchantStatus = (typeof MerchantStatus)[number];

export const TerminalStatus = values('PENDING_ACTIVATION', 'ACTIVE', 'SUSPENDED', 'KILLED');
export type TerminalStatus = (typeof TerminalStatus)[number];

export const AttestationStatus = values('UNKNOWN', 'PASS', 'FAIL');
export type AttestationStatus = (typeof AttestationStatus)[number];

export const TxnState = values('INITIATED', 'AUTHORIZED', 'CAPTURED', 'VOIDED', 'REFUNDED', 'FAILED');
export type TxnState = (typeof TxnState)[number];

export const TxnType = values('SALE', 'REFUND');
export type TxnType = (typeof TxnType)[number];

export const PaymentRail = values('CONTACTLESS', 'BANGLA_QR', 'CASH');
export type PaymentRail = (typeof PaymentRail)[number];

/** How the customer paid, as merchants see it. */
export const PaymentMethod = values('NFC_CARD', 'NFC_WALLET', 'BANGLA_QR', 'CASH', 'PAYMENT_LINK');
export type PaymentMethod = (typeof PaymentMethod)[number];

/** Network an authorisation is routed over (by AID / BIN); a wallet keeps its card's network. */
export const SwitchRail = values('VISA_NET', 'MASTERCARD_BANKNET', 'UNIONPAY_NET', 'NPSB', 'CASH_LOCAL');
export type SwitchRail = (typeof SwitchRail)[number];

export const DisputeRail = values('CARD_CHARGEBACK', 'BANGLA_QR_NPSB');
export type DisputeRail = (typeof DisputeRail)[number];

export const CardScheme = values('VISA', 'MASTERCARD', 'UNIONPAY', 'TAKAPAY', 'AMEX', 'UNKNOWN');
export type CardScheme = (typeof CardScheme)[number];

/** Tokenised device wallets presented over NFC (HCE / secure element). */
export const WalletType = values('GOOGLE_PAY', 'APPLE_PAY', 'SAMSUNG_PAY');
export type WalletType = (typeof WalletType)[number];

export const CvmMethod = values('NO_CVM', 'ONLINE_PIN', 'CDCVM', 'SIGNATURE');
export type CvmMethod = (typeof CvmMethod)[number];

export const SettlementCycle = values('IMMEDIATE', 'T_PLUS_1', 'NONE');
export type SettlementCycle = (typeof SettlementCycle)[number];

export const SettlementStatus = values('PENDING', 'PROCESSING', 'PAID', 'FAILED');
export type SettlementStatus = (typeof SettlementStatus)[number];

export const SettlementAccountType = values('BANK', 'MFS');
export type SettlementAccountType = (typeof SettlementAccountType)[number];

export const MfsProvider = values('BKASH', 'NAGAD', 'ROCKET', 'UPAY', 'TAP');
export type MfsProvider = (typeof MfsProvider)[number];

export const DisputeStatus = values('OPEN', 'MERCHANT_RESPONDED', 'WON', 'LOST', 'CLOSED');
export type DisputeStatus = (typeof DisputeStatus)[number];

export const LedgerAccountType = values('ASSET', 'LIABILITY', 'REVENUE', 'EXPENSE', 'EQUITY');
export type LedgerAccountType = (typeof LedgerAccountType)[number];

export const LedgerDirection = values('DEBIT', 'CREDIT');
export type LedgerDirection = (typeof LedgerDirection)[number];

/** Settlement cycle is a function of the rail: Bangla QR settles immediately, cards T+1. */
export function settlementCycleFor(rail: PaymentRail): SettlementCycle {
  if (rail === 'CASH') return 'NONE';
  return rail === 'BANGLA_QR' ? 'IMMEDIATE' : 'T_PLUS_1';
}

/**
 * Switch routing. AMEX / UNKNOWN fall back to VISA_NET in the sandbox (no separate network is
 * configured); a production router resolves them from the acquirer's BIN table.
 */
export function switchRailFor(rail: PaymentRail, scheme?: CardScheme | null): SwitchRail {
  if (rail === 'CASH') return 'CASH_LOCAL';
  if (rail === 'BANGLA_QR') return 'NPSB';
  switch (scheme) {
    case 'TAKAPAY':
      return 'NPSB';
    case 'MASTERCARD':
      return 'MASTERCARD_BANKNET';
    case 'UNIONPAY':
      return 'UNIONPAY_NET';
    default:
      return 'VISA_NET';
  }
}
