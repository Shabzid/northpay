/** Shapes returned by the NorthPay backend (see backend `txnDto`, analytics and reporting services). */

export type TxnType = 'SALE' | 'REFUND';
export type TxnState = 'INITIATED' | 'AUTHORIZED' | 'CAPTURED' | 'VOIDED' | 'REFUNDED' | 'FAILED';
export type PaymentRail = 'CONTACTLESS' | 'BANGLA_QR' | 'CASH';
export type PaymentMethod = 'NFC_CARD' | 'NFC_WALLET' | 'BANGLA_QR' | 'CASH' | 'PAYMENT_LINK';
export type SwitchRail = 'VISA_NET' | 'MASTERCARD_BANKNET' | 'UNIONPAY_NET' | 'NPSB' | 'CASH_LOCAL';
export type CardScheme = 'VISA' | 'MASTERCARD' | 'UNIONPAY' | 'TAKAPAY' | 'AMEX';
export type WalletType = 'APPLE_PAY' | 'GOOGLE_PAY' | 'SAMSUNG_PAY';
export type CvmMethod = 'NO_CVM' | 'ONLINE_PIN' | 'CDCVM' | 'SIGNATURE';
export type SettlementCycle = 'T_PLUS_1' | 'IMMEDIATE' | 'NONE';

/** The nine buckets of the payment-mix chart. */
export type MixMethod = 'VISA' | 'MASTERCARD' | 'UNIONPAY' | 'TAKAPAY' | 'APPLE_PAY' | 'GOOGLE_PAY' | 'SAMSUNG_PAY' | 'BANGLA_QR' | 'CASH';

export interface Transaction {
  id: string;
  type: TxnType;
  rail: PaymentRail;
  paymentMethod: PaymentMethod;
  switchRail: SwitchRail | null;
  state: TxnState;
  merchantId: string;
  terminalId: string;
  amountPoisha: number;
  stan: string | null;
  rrn: string | null;
  authCode: string | null;
  responseCode: string | null;
  batchNumber: number | null;
  scheme: CardScheme | null;
  walletType: WalletType | null;
  maskedPan: string | null;
  panLast4: string | null;
  aid: string | null;
  applicationLabel: string | null;
  cvm: CvmMethod | null;
  qrReference: string | null;
  qrPayerInstitution: string | null;
  qrIncentiveEligible: boolean;
  paymentLinkNote: string | null;
  originalTransactionId: string | null;
  refundedAmountPoisha: number;
  mdrBps: number | null;
  vatBps: number | null;
  feePoisha: number | null;
  vatPoisha: number | null;
  netPoisha: number | null;
  interchangePoisha: number | null;
  schemeFeePoisha: number | null;
  settlementCycle: SettlementCycle | null;
  settlementId: string | null;
  failureReason: string | null;
  initiatedAt: string;
  capturedAt: string | null;
  voidedAt: string | null;
  refundedAt: string | null;
  failedAt: string | null;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface Dashboard {
  range: { from: string; to: string };
  kpis: {
    grossPoisha: number;
    netPoisha: number;
    feesPoisha: number;
    refundsPoisha: number;
    salesCount: number;
    refundCount: number;
    failedCount: number;
    averageTicketPoisha: number;
  };
  series: { date: string; grossPoisha: number; netPoisha: number; count: number }[];
  paymentMix: { method: MixMethod; count: number; amountPoisha: number }[];
  settlement: {
    pendingCardNetPoisha: number;
    pendingCardCount: number;
    nextPayout: string;
    lastPayout: { id: string; netPoisha: number; paidAt: string | null; cycle: SettlementCycle; reference: string | null } | null;
    openBatches: number;
  };
}

export interface SettlementAccount {
  type: 'BANK' | 'MFS';
  accountName: string;
  bankName: string | null;
  branchName: string | null;
  mfsProvider: string | null;
  accountNumberMasked: string;
}

export interface Settlement {
  id: string;
  merchantId: string;
  cycle: SettlementCycle;
  status: 'PENDING' | 'PROCESSING' | 'PAID' | 'FAILED';
  businessDate: string;
  txnCount: number;
  grossPoisha: number;
  refundPoisha: number;
  feePoisha: number;
  vatPoisha: number;
  netPoisha: number;
  payoutReference: string | null;
  paidAt: string | null;
  failureReason: string | null;
  settlementAccount?: SettlementAccount | null;
  merchant?: { mid: string; tradeName: string };
}

export interface CatalogItem {
  id: string;
  nameEn: string;
  nameBn: string | null;
  pricePaisa: number;
  category: string | null;
  vatBps: number;
  tileColorHex: string | null;
  isFavorite: boolean;
  active: boolean;
  updatedAt?: string;
}

export type CatalogItemInput = Omit<CatalogItem, 'id' | 'updatedAt'>;

export type TerminalStatus = 'PENDING_ACTIVATION' | 'ACTIVE' | 'SUSPENDED' | 'KILLED';
export type AttestationStatus = 'UNKNOWN' | 'PASS' | 'FAIL';

export interface Terminal {
  id: string;
  tid: string;
  merchantId: string;
  status: TerminalStatus;
  label: string | null;
  activationCode: string | null;
  activationExpiresAt: string | null;
  activatedAt: string | null;
  deviceModel: string | null;
  osVersion: string | null;
  appVersion: string | null;
  attestationStatus: AttestationStatus;
  lastAttestedAt: string | null;
  lastSeenAt: string | null;
  killedAt: string | null;
  killedReason: string | null;
  batchNumber: number;
  merchant?: { mid: string; tradeName: string; status: MerchantStatus };
}

export type MerchantStatus = 'PENDING' | 'INFO_REQUESTED' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export interface Merchant {
  id: string;
  mid: string;
  status: MerchantStatus;
  legalName: string;
  tradeName: string;
  tradeLicenseNo: string;
  tinNo: string;
  binNo: string | null;
  ownerName: string;
  ownerNidLast4: string;
  mobile: string;
  email: string | null;
  mcc: string;
  addressLine: string;
  city: string;
  district: string;
  postalCode: string;
  cardMdrBps: number;
  takapayMdrBps: number;
  qrMdrBps: number;
  cvmLimitPoisha: number;
  approvedAt: string | null;
  rejectionReason: string | null;
  infoRequestedReason: string | null;
  suspendedAt: string | null;
  suspendedReason: string | null;
  createdAt: string;
  settlementAccounts?: SettlementAccount[];
  terminals?: Terminal[];
  _count?: { terminals: number };
}

export interface Dispute {
  id: string;
  transactionId: string;
  merchantId: string;
  rail: 'CARD_CHARGEBACK' | 'BANGLA_QR_NPSB';
  reasonCode: string;
  reason: string;
  status: 'OPEN' | 'RESPONDED' | 'WON' | 'LOST' | 'CLOSED';
  amountPoisha: number;
  respondBy: string;
  merchantResponse: string | null;
  resolvedAt: string | null;
  createdAt: string;
  transaction?: { rrn: string | null; maskedPan: string | null; amountPoisha: number; capturedAt: string | null; rail: PaymentRail };
  merchant?: { mid: string; tradeName: string };
}

export interface ClearingRow {
  switchRail: SwitchRail;
  count: number;
  grossPoisha: number;
  mdrPoisha: number;
  interchangePoisha: number;
  schemeFeePoisha: number;
  acquirerMarginPoisha: number;
  vatPoisha: number;
  netToMerchantsPoisha: number;
}

export interface ClearingSummary {
  range: { from: string; to: string };
  bySwitch: ClearingRow[];
  totals: Omit<ClearingRow, 'switchRail'>;
  pendingClearing: { count: number; grossPoisha: number; netPoisha: number };
  qrIncentive: {
    thresholdPoisha: number;
    qrCount: number;
    qrGrossPoisha: number;
    eligibleCount: number;
    eligibleGrossPoisha: number;
    acquirerIncentivePoisha: number;
    issuerIncentivePoisha: number;
  };
}

export interface VelocityAlert {
  terminalId: string;
  tid: string;
  label: string | null;
  terminalStatus: TerminalStatus;
  merchant: string;
  mid: string;
  count: number;
  rules: Record<string, number>;
  lastAt: string;
}

export interface SettlementRunResult {
  businessDate?: string;
  settlements?: unknown[];
  [k: string]: unknown;
}

export interface PublicPayLink {
  reference: string;
  merchantName: string;
  merchantCity: string;
  amountPoisha: number;
  note: string | null;
  status: 'PENDING' | 'PAID' | 'EXPIRED';
  qrPayload: string | null;
  expiresAt: string | null;
}

/** GET /v1/admin/users */
export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: 'ACQUIRER_ADMIN' | 'OPERATIONS' | 'RISK' | 'SUPPORT';
  isActive: boolean;
  lastLoginAt: string | null;
  mfaEnrolled: boolean;
  recoveryCodesRemaining: number;
}

export interface Session {
  role: 'merchant' | 'admin';
  token: string;
  /** Signed-in user's id (sessions saved before two-step sign-in may lack it). */
  userId?: string;
  name: string;
  detail: string;
}
