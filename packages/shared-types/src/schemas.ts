import { z } from 'zod';
import { CardScheme, CvmMethod, MfsProvider, WalletType } from './enums.js';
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
  qrMdrBps: z.number().int().min(0).max(1000),
  schemeOverrides: z.partialRecord(z.enum(CardScheme), z.number().int().min(0).max(1000)).optional(),
});
export type MdrConfigUpdate = z.infer<typeof MdrConfigUpdate>;

