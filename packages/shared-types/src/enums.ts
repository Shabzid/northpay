/**
 * Domain enums shared by backend, merchant portal and (mirrored in Kotlin) the Android app.
 * Values are kept identical to the Prisma enums so they can cross API boundaries unchanged.
 */
const values = <T extends string>(...v: T[]) => v;

export const MerchantStatus = values('PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED');
export type MerchantStatus = (typeof MerchantStatus)[number];

export const TerminalStatus = values('PENDING_ACTIVATION', 'ACTIVE', 'SUSPENDED', 'KILLED');
export type TerminalStatus = (typeof TerminalStatus)[number];

export const AttestationStatus = values('UNKNOWN', 'PASS', 'FAIL');
export type AttestationStatus = (typeof AttestationStatus)[number];

export const TxnState = values('INITIATED', 'AUTHORIZED', 'CAPTURED', 'VOIDED', 'REFUNDED', 'FAILED');
export type TxnState = (typeof TxnState)[number];

export const TxnType = values('SALE', 'REFUND');
export type TxnType = (typeof TxnType)[number];

export const PaymentRail = values('CONTACTLESS', 'BANGLA_QR');
export type PaymentRail = (typeof PaymentRail)[number];

export const CardScheme = values('VISA', 'MASTERCARD', 'UNIONPAY', 'TAKAPAY', 'AMEX', 'UNKNOWN');
export type CardScheme = (typeof CardScheme)[number];

/** Tokenised device wallets presented over NFC (HCE / secure element). */
export const WalletType = values('GOOGLE_PAY', 'APPLE_PAY', 'SAMSUNG_PAY');
export type WalletType = (typeof WalletType)[number];

export const CvmMethod = values('NO_CVM', 'ONLINE_PIN', 'CDCVM', 'SIGNATURE');
export type CvmMethod = (typeof CvmMethod)[number];

export const SettlementCycle = values('IMMEDIATE', 'T_PLUS_1');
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
  return rail === 'BANGLA_QR' ? 'IMMEDIATE' : 'T_PLUS_1';
}
