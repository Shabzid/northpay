/**
 * Acquirer / switch abstraction. NorthPay talks to exactly one interface; the concrete adapter is
 * chosen by config:
 *   - SandboxAcquirerAdapter  (this repo)   — deterministic simulator for dev, CI and demos
 *   - <Bank>Iso8583Adapter    (integration) — TCP/ISO 8583 to the acquiring bank's host / NPSB
 *   - <Bank>RestAdapter       (integration) — REST/JSON gateways
 *
 * Card data crossing this boundary is ONLY the kernel's opaque encrypted EMV blob plus masked
 * references. No clear PAN / Track 2 ever reaches NorthPay's backend.
 */
import type { CardScheme, CvmMethod, Poisha, WalletType } from '@northpay/shared-types';

export interface AcquirerContext {
  mid: string;
  tid: string;
  mcc: string;
  /** System Trace Audit Number (ISO 8583 DE 11), 6 digits, per terminal. */
  stan: string;
  /** Local transaction time in Asia/Dhaka. */
  transmittedAt: Date;
}

export interface CardAuthRequest extends AcquirerContext {
  amount: Poisha;
  scheme: CardScheme;
  walletType?: WalletType;
  maskedPan: string;
  panToken: string;
  aid: string;
  tvr: string;
  cvm: CvmMethod;
  /** Kernel-encrypted EMV data (DE 55 / ARQC); decrypted only inside the acquirer HSM. */
  encryptedEmvBlob: string;
}

export interface ApprovedResponse {
  approved: true;
  responseCode: '00';
  rrn: string;
  authCode: string;
  acquirerRef: string;
}

export interface DeclinedResponse {
  approved: false;
  responseCode: string;
  message: string;
  rrn?: string;
}

export type AuthResponse = ApprovedResponse | DeclinedResponse;

export interface ReversalRequest extends AcquirerContext {
  amount: Poisha;
  originalRrn?: string;
  originalStan: string;
  reason: 'VOID' | 'TIMEOUT' | 'SYSTEM_ERROR';
}

export interface RefundSwitchRequest extends AcquirerContext {
  amount: Poisha;
  rail: 'CONTACTLESS' | 'BANGLA_QR';
  originalRrn: string;
  panToken?: string;
}

export type QrInquiryStatus = 'PENDING' | 'PAID' | 'FAILED' | 'NOT_FOUND';

export interface QrStatusResult {
  status: QrInquiryStatus;
  rrn?: string;
  paidAmount?: Poisha;
  payerInstitution?: string;
  paidAt?: Date;
}

export interface AcquirerSwitchAdapter {
  readonly name: string;
  /** Online authorisation + capture (SoftPOS "purchase"). */
  authorize(req: CardAuthRequest): Promise<AuthResponse>;
  /** Full reversal of an authorised/captured, not-yet-settled transaction (void or timeout). */
  reverse(req: ReversalRequest): Promise<AuthResponse>;
  refund(req: RefundSwitchRequest): Promise<AuthResponse>;
  /** Registers a dynamic Bangla QR with the switch so payer banks can resolve it (no-op on some switches). */
  registerQr(req: AcquirerContext & { reference: string; amount: Poisha }): Promise<void>;
  /** NPSB Transaction Status Inquiry (TSI) for a Bangla QR reference. */
  qrStatusInquiry(req: { reference: string; mid: string }): Promise<QrStatusResult>;
}

/** Raised when the switch does not answer in time: outcome unknown, caller must reverse. */
export class AcquirerTimeoutError extends Error {}
/** Raised for transport / protocol failures where the request definitely did not reach the issuer. */
export class AcquirerUnavailableError extends Error {}

/** ISO 8583 response codes used by the platform. */
export const RESPONSE_MESSAGES: Record<string, string> = {
  '00': 'Approved',
  '05': 'Do not honour',
  '12': 'Invalid transaction',
  '13': 'Invalid amount',
  '51': 'Insufficient funds',
  '54': 'Expired card',
  '55': 'Incorrect PIN',
  '57': 'Transaction not permitted to cardholder',
  '59': 'Suspected fraud',
  '61': 'Exceeds withdrawal amount limit',
  '65': 'Exceeds frequency limit / CVM required',
  '91': 'Issuer or switch inoperative',
  '96': 'System malfunction',
};
