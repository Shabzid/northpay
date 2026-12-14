import { z } from 'zod';
import { CardScheme, CvmMethod, MfsProvider, PaymentMethod, SwitchRail, WalletType } from './enums.js';
import { isMaskedPan, isForbiddenCardField } from './pci.js';

/** Maximum single transaction: ৳10,00,000.00 (sandbox policy; acquirer-configurable in prod). */
export const MAX_TXN_POISHA = 100_000_000;

export const PoishaAmount = z.number().int().positive().max(MAX_TXN_POISHA);

/** Bangladesh mobile: 01[3-9]XXXXXXXX, optional +880 / 880 prefix. */
export const BdMobile = z
  .string()
  .regex(/^(?:\+?880|0)1[3-9]\d{8}$/, 'Invalid Bangladesh mobile number')
  .transform((s) => `+880${s.replace(/^(?:\+?880|0)/, '')}`);

/** NID: 10-digit smart card or 13/17-digit legacy. */
export const NidNumber = z.string().regex(/^(\d{10}|\d{13}|\d{17})$/, 'NID must be 10, 13 or 17 digits');
/** e-TIN is 12 digits. */
export const TinNumber = z.string().regex(/^\d{12}$/, 'TIN must be 12 digits');
/** VAT BIN is 9 digits (13 with branch suffix in some formats). */
export const BinNumber = z.string().regex(/^(\d{9}|\d{13})$/, 'BIN must be 9 or 13 digits');

export const IdempotencyKey = z.string().min(16).max(128).regex(/^[A-Za-z0-9_-]+$/);

/**
 * Rejects payloads that carry fields named like raw card data, at any depth.
 * Inspects the RAW input (before object parsing strips unknown keys), so a leaking client is
 * rejected loudly rather than silently sanitised.
 */
export const noRawCardData = <T extends z.ZodType>(schema: T) =>
  z
    .unknown()
    .superRefine((val, ctx) => {
      const walk = (v: unknown, path: PropertyKey[]) => {
        if (v && typeof v === 'object') {
          for (const [k, child] of Object.entries(v)) {
            if (isForbiddenCardField(k)) {
              ctx.addIssue({ code: 'custom', message: `Forbidden card-data field "${k}"`, path: [...path, k] });
            }
            walk(child, [...path, k]);
          }
        }
      };
      walk(val, []);
    })
    .pipe(schema);

export const SettlementAccountInput = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('BANK'),
    bankName: z.string().min(2),
    branchName: z.string().min(2),
    routingNumber: z.string().regex(/^\d{9}$/, 'Routing number must be 9 digits'),
    accountName: z.string().min(2),
    accountNumber: z.string().regex(/^\d{10,20}$/),
  }),
  z.object({
    type: z.literal('MFS'),
    mfsProvider: z.enum(MfsProvider),
    accountName: z.string().min(2),
    walletNumber: BdMobile,
  }),
]);
export type SettlementAccountInput = z.infer<typeof SettlementAccountInput>;

export const MerchantRegistrationRequest = z.object({
  legalName: z.string().min(2).max(140),
  tradeName: z.string().min(2).max(25), // EMVCo QR tag 59 limit is 25 chars
  tradeLicenseNo: z.string().min(4).max(40),
  tinNo: TinNumber,
  binNo: BinNumber.optional(),
  ownerName: z.string().min(2).max(100),
  ownerNid: NidNumber,
  mobile: BdMobile,
  email: z.email().optional(),
  mcc: z.string().regex(/^\d{4}$/, 'MCC must be 4 digits'),
  addressLine: z.string().min(4).max(200),
  city: z.string().min(2).max(15), // EMVCo QR tag 60 limit
  district: z.string().min(2).max(40),
  postalCode: z.string().regex(/^\d{4}$/).optional(),
  settlementAccount: SettlementAccountInput,
  /** Portal password for the owner account (min 10 chars, letters + digits). */
  password: z
    .string()
    .min(10)
    .max(128)
    .regex(/[A-Za-z]/, 'Password needs a letter')
    .regex(/\d/, 'Password needs a digit'),
});
export type MerchantRegistrationRequest = z.infer<typeof MerchantRegistrationRequest>;

export const TerminalActivationRequest = z.object({
  activationCode: z.string().regex(/^[A-Z0-9]{8}$/),
  otp: z.string().regex(/^\d{6}$/),
  deviceModel: z.string().max(80),
  osVersion: z.string().max(40),
  appVersion: z.string().max(40),
  /** Base64 SPKI of a hardware-backed (StrongBox/TEE) Keystore key used to sign terminal requests. */
  devicePublicKey: z.string().min(40),
  /** Play Integrity token; verified server-side, never trusted on the device. */
  integrityToken: z.string().min(1),
});
export type TerminalActivationRequest = z.infer<typeof TerminalActivationRequest>;

/** EMV data the kernel is allowed to release outside the PCI MPoC boundary. */
export const KernelCardResult = z.strictObject({
  scheme: z.enum(CardScheme),
  walletType: z.enum(WalletType).optional(),
  maskedPan: z.string().refine(isMaskedPan, 'maskedPan must be first-6/last-4 masked'),
  panToken: z.string().min(16).max(128),
  aid: z.string().regex(/^[0-9A-F]{10,32}$/),
  applicationLabel: z.string().max(16).optional(),
  tvr: z.string().regex(/^[0-9A-F]{10}$/),
  cvm: z.enum(CvmMethod),
  /** Opaque, kernel-encrypted online authorisation blob (EMV tag 55 / ARQC), forwarded to the acquirer as-is. */
  encryptedEmvBlob: z.string().min(1),
  /**
   * Application cryptogram (EMV 9F26) and terminal unpredictable number (9F37), hex. Not card data:
   * the backend hashes them into a single-use nonce so a captured cryptogram cannot be replayed.
   */
  arqc: z.string().regex(/^[0-9A-F]{16}$/).optional(),
  unpredictableNumber: z.string().regex(/^[0-9A-F]{8}$/).optional(),
});
export type KernelCardResult = z.infer<typeof KernelCardResult>;

export const CreateSaleRequest = noRawCardData(
  z.discriminatedUnion('rail', [
    z.strictObject({
      rail: z.literal('CONTACTLESS'),
      amountPoisha: PoishaAmount,
      idempotencyKey: IdempotencyKey,
      card: KernelCardResult,
    }),
    z.strictObject({
      rail: z.literal('BANGLA_QR'),
      amountPoisha: PoishaAmount,
      idempotencyKey: IdempotencyKey,
    }),
  ]),
);
export type CreateSaleRequest = z.infer<typeof CreateSaleRequest>;

/** Cash recorded on the terminal so the day's books and the portal include it. */
export const CreateCashSaleRequest = z.strictObject({
  amountPoisha: PoishaAmount,
  idempotencyKey: IdempotencyKey,
  tenderedPoisha: PoishaAmount.optional(),
});
export type CreateCashSaleRequest = z.infer<typeof CreateCashSaleRequest>;

/** A shareable link to a hosted Bangla QR page; settles exactly like a QR sale. */
export const CreatePaymentLinkRequest = z.strictObject({
  amountPoisha: PoishaAmount,
  idempotencyKey: IdempotencyKey,
  note: z.string().max(120).optional(),
});
export type CreatePaymentLinkRequest = z.infer<typeof CreatePaymentLinkRequest>;

export const CatalogItemInput = z.object({
  nameEn: z.string().trim().min(1).max(80),
  nameBn: z.string().trim().max(80).optional().nullable(),
  pricePaisa: z.number().int().min(0).max(MAX_TXN_POISHA),
  category: z.string().trim().max(40).optional().nullable(),
  vatBps: z.number().int().min(0).max(10_000).default(0),
  tileColorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().nullable(),
  imageUrl: z.url().max(500).optional().nullable(),
  isFavorite: z.boolean().default(false),
  active: z.boolean().default(true),
});
export type CatalogItemInput = z.infer<typeof CatalogItemInput>;

export const RefundRequest = z.object({
  originalTransactionId: z.uuid(),
  amountPoisha: PoishaAmount,
  idempotencyKey: IdempotencyKey,
  reason: z.string().max(200).optional(),
});
export type RefundRequest = z.infer<typeof RefundRequest>;

export const VoidRequest = z.object({
  transactionId: z.uuid(),
  idempotencyKey: IdempotencyKey,
  reason: z.string().max(200).optional(),
});
export type VoidRequest = z.infer<typeof VoidRequest>;

export const MdrConfigUpdate = z.object({
  cardMdrBps: z.number().int().min(0).max(1000),
  takapayMdrBps: z.number().int().min(0).max(1000).optional(),
  qrMdrBps: z.number().int().min(0).max(1000),
  /** Contactless CVM limit; above it PIN-on-glass or CDCVM is required. */
  cvmLimitPoisha: z.number().int().min(0).max(100_000_000).optional(),
  schemeOverrides: z.partialRecord(z.enum(CardScheme), z.number().int().min(0).max(1000)).optional(),
});
export type MdrConfigUpdate = z.infer<typeof MdrConfigUpdate>;


// ─────────────────────────── Auth ───────────────────────────
export const AdminLoginRequest = z.object({ email: z.email(), password: z.string().min(1).max(128) });
export type AdminLoginRequest = z.infer<typeof AdminLoginRequest>;

export const MerchantLoginRequest = z.object({ mobile: BdMobile, password: z.string().min(1).max(128) });
export type MerchantLoginRequest = z.infer<typeof MerchantLoginRequest>;

/**
 * Second login step. `code` is a 6-digit authenticator / SMS code, or (admins only) a single-use
 * recovery code such as `7KQM-2XWD-HP4N`.
 */
export const MfaVerifyRequest = z.strictObject({
  mfaToken: z.string().min(20).max(2048),
  code: z.string().trim().regex(/^(\d{6}|[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}-?[A-Za-z0-9]{4})$/, 'Enter the 6-digit code or a recovery code'),
});
export type MfaVerifyRequest = z.infer<typeof MfaVerifyRequest>;

export const MfaResendRequest = z.strictObject({ mfaToken: z.string().min(20).max(2048) });
export type MfaResendRequest = z.infer<typeof MfaResendRequest>;

// ─────────────────────────── Terminal provisioning ───────────────────────────
export const ActivationOtpRequest = z.object({ activationCode: z.string().regex(/^[A-Z0-9]{8}$/) });
export type ActivationOtpRequest = z.infer<typeof ActivationOtpRequest>;

export const AttestationSubmitRequest = z.object({ integrityToken: z.string().min(1) });
export type AttestationSubmitRequest = z.infer<typeof AttestationSubmitRequest>;

export const IssueTerminalRequest = z.object({ label: z.string().min(1).max(60).optional() });
export type IssueTerminalRequest = z.infer<typeof IssueTerminalRequest>;

// ─────────────────────────── Receipts & notifications ───────────────────────────
export const ReceiptChannel = z.enum(['SMS', 'WHATSAPP', 'EMAIL']);
export const SendReceiptRequest = z
  .object({ channel: ReceiptChannel, to: z.string().min(3).max(254), locale: z.enum(['en', 'bn']).default('en') })
  .superRefine((v, ctx) => {
    const ok = v.channel === 'EMAIL' ? z.email().safeParse(v.to).success : BdMobile.safeParse(v.to).success;
    if (!ok) ctx.addIssue({ code: 'custom', path: ['to'], message: `Invalid recipient for ${v.channel}` });
  })
  // SMS / WhatsApp gateways get E.164 (+8801XXXXXXXXX).
  .transform((v) => (v.channel === 'EMAIL' ? v : { ...v, to: BdMobile.parse(v.to) }));
export type SendReceiptRequest = z.infer<typeof SendReceiptRequest>;

// ─────────────────────────── Merchant / admin operations ───────────────────────────
export const MerchantDecisionRequest = z.object({ reason: z.string().min(3).max(500) });
export type MerchantDecisionRequest = z.infer<typeof MerchantDecisionRequest>;

export const TxnListQuery = z.object({
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  state: z.enum(['INITIATED', 'AUTHORIZED', 'CAPTURED', 'VOIDED', 'REFUNDED', 'FAILED']).optional(),
  rail: z.enum(['CONTACTLESS', 'BANGLA_QR', 'CASH']).optional(),
  paymentMethod: z.enum(PaymentMethod).optional(),
  switchRail: z.enum(SwitchRail).optional(),
  scheme: z.enum(CardScheme).optional(),
  walletType: z.enum(WalletType).optional(),
  /** Free text: last 4, RRN, auth code or STAN. */
  q: z.string().trim().min(1).max(40).optional(),
  type: z.enum(['SALE', 'REFUND']).optional(),
  merchantId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.uuid().optional(),
});
export type TxnListQuery = z.infer<typeof TxnListQuery>;

export const SettlementRunRequest = z.object({
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type SettlementRunRequest = z.infer<typeof SettlementRunRequest>;

export const CreateDisputeRequest = z.object({
  transactionId: z.uuid(),
  rail: z.enum(['CARD_CHARGEBACK', 'BANGLA_QR_NPSB']).optional(),
  reasonCode: z.string().min(1).max(10),
  reason: z.string().min(3).max(200),
  amountPoisha: PoishaAmount,
  respondBy: z.iso.datetime(),
});
export type CreateDisputeRequest = z.infer<typeof CreateDisputeRequest>;

export const DisputeResponseRequest = z.object({ response: z.string().min(3).max(2000) });
export type DisputeResponseRequest = z.infer<typeof DisputeResponseRequest>;

export const ResolveDisputeRequest = z.object({ outcome: z.enum(['WON', 'LOST', 'CLOSED']) });
export type ResolveDisputeRequest = z.infer<typeof ResolveDisputeRequest>;

export const StatsQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type StatsQuery = z.infer<typeof StatsQuery>;
