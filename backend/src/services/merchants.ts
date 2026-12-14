import type { Merchant, MerchantStatus, Prisma } from '@prisma/client';
import type { MdrConfigUpdate, MerchantRegistrationRequest } from '@northpay/shared-types';
import { isUniqueViolation, MERCHANT_SAFE_OMIT, SETTLEMENT_ACCOUNT_SAFE_OMIT } from '../db.js';
import { ensureMerchantPayable } from '../ledger/ledger.js';
import { encryptField, hashSecret, maskTail } from '../lib/crypto.js';
import { conflict, notFound, unprocessable } from '../lib/errors.js';
import { newActivationCode, newMid, newTid } from '../lib/ids.js';
import type { Deps } from './deps.js';

const ACTIVATION_CODE_TTL_MS = 7 * 24 * 3600_000;

/**
 * eKYC lifecycle actions. Each action has exactly one allowed source state, so e.g. "reinstate"
 * can never be used to approve a merchant that skipped eKYC review.
 */
export const MERCHANT_ACTIONS = {
  approve: { from: ['PENDING', 'INFO_REQUESTED'], to: 'APPROVED' },
  requestInfo: { from: ['PENDING'], to: 'INFO_REQUESTED' },
  /** Merchant re-submits after uploading what was asked for. */
  resubmit: { from: ['INFO_REQUESTED'], to: 'PENDING' },
  reject: { from: ['PENDING', 'INFO_REQUESTED'], to: 'REJECTED' },
  suspend: { from: ['APPROVED'], to: 'SUSPENDED' },
  reinstate: { from: ['SUSPENDED'], to: 'APPROVED' },
} as const satisfies Record<string, { from: readonly MerchantStatus[]; to: MerchantStatus }>;
export type MerchantAction = keyof typeof MERCHANT_ACTIONS;

export class MerchantService {
  constructor(private readonly d: Deps) {}

  private audit(actor: string, action: string, entityId: string, metadata?: Prisma.InputJsonValue) {
    return this.d.db.auditLog.create({ data: { actor, action, entity: 'Merchant', entityId, metadata } });
  }

  async register(req: MerchantRegistrationRequest) {
    const sa = req.settlementAccount;
    const accountNumber = sa.type === 'BANK' ? sa.accountNumber : sa.walletNumber;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const merchant = await this.d.db.$transaction(async (tx) => {
          const m = await tx.merchant.create({
            omit: MERCHANT_SAFE_OMIT,
            data: {
              mid: newMid(),
              status: 'PENDING',
              legalName: req.legalName,
              tradeName: req.tradeName,
              tradeLicenseNo: req.tradeLicenseNo,
              tinNo: req.tinNo,
              binNo: req.binNo,
              ownerName: req.ownerName,
              ownerNidEncrypted: encryptField(req.ownerNid),
              ownerNidLast4: req.ownerNid.slice(-4),
              mobile: req.mobile,
              email: req.email,
              mcc: req.mcc,
              addressLine: req.addressLine,
              city: req.city,
              district: req.district,
              postalCode: req.postalCode,
              cardMdrBps: this.d.config.DEFAULT_CARD_MDR_BPS,
              qrMdrBps: this.d.config.DEFAULT_QR_MDR_BPS,
              takapayMdrBps: this.d.config.DEFAULT_TAKAPAY_MDR_BPS,
              settlementAccounts: {
                create: {
                  type: sa.type,
                  accountName: sa.accountName,
                  bankName: sa.type === 'BANK' ? sa.bankName : null,
                  branchName: sa.type === 'BANK' ? sa.branchName : null,
                  routingNumber: sa.type === 'BANK' ? sa.routingNumber : null,
                  mfsProvider: sa.type === 'MFS' ? sa.mfsProvider : null,
                  accountNumberEncrypted: encryptField(accountNumber),
                  accountNumberMasked: maskTail(accountNumber),
                },
              },
              users: {
                create: { name: req.ownerName, mobile: req.mobile, email: req.email, role: 'OWNER', passwordHash: await hashSecret(req.password) },
              },
            },
          });
          await ensureMerchantPayable(tx, m);
          return m;
        });
        await this.audit(`merchant:${merchant.id}`, 'MERCHANT_REGISTERED', merchant.id);
        return merchant;
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
        const target = String((e as { meta?: { target?: unknown } }).meta?.target ?? '');
        if (target.includes('tradeLicenseNo')) throw conflict('DUPLICATE_TRADE_LICENSE', 'A merchant with this trade license is already registered');
        if (target.includes('mobile') || target.includes('email')) throw conflict('DUPLICATE_USER', 'This mobile or email is already registered');
        // MID collision: retry with a fresh MID.
      }
    }
    throw conflict('MID_ALLOCATION_FAILED', 'Could not allocate a merchant ID; retry');
  }

  async list(status?: MerchantStatus) {
    return this.d.db.merchant.findMany({
      where: { status },
      omit: MERCHANT_SAFE_OMIT,
      orderBy: { createdAt: 'asc' },
      include: { _count: { select: { terminals: true } } },
    });
  }

  async get(id: string) {
    const m = await this.d.db.merchant.findUnique({
      where: { id },
      omit: MERCHANT_SAFE_OMIT,
      include: {
        settlementAccounts: { omit: SETTLEMENT_ACCOUNT_SAFE_OMIT },
        terminals: { omit: { devicePublicKey: true } },
      },
    });
    if (!m) throw notFound('Merchant');
    return m;
  }

  async changeStatus(id: string, action: MerchantAction, actor: { id: string; kind?: 'admin' | 'merchant-user' }, reason?: string): Promise<Omit<Merchant, 'ownerNidEncrypted'>> {
    const { from, to } = MERCHANT_ACTIONS[action];
    const m = await this.d.db.merchant.findUnique({ where: { id }, omit: MERCHANT_SAFE_OMIT });
    if (!m) throw notFound('Merchant');
    if (!(from as readonly MerchantStatus[]).includes(m.status)) throw unprocessable('ILLEGAL_MERCHANT_TRANSITION', `Cannot ${action} a ${m.status} merchant`);

    const data: Prisma.MerchantUpdateManyMutationInput & { approvedById?: string } = { status: to };
    if (action === 'approve') Object.assign(data, { approvedAt: new Date(), approvedById: actor.id, infoRequestedReason: null });
    if (action === 'requestInfo') Object.assign(data, { infoRequestedReason: reason });
    if (action === 'reinstate') Object.assign(data, { suspendedAt: null, suspendedReason: null });
    if (action === 'reject') Object.assign(data, { rejectionReason: reason });
    if (action === 'suspend') Object.assign(data, { suspendedAt: new Date(), suspendedReason: reason });

    const res = await this.d.db.merchant.updateMany({ where: { id, status: m.status }, data });
    if (res.count !== 1) throw conflict('STATE_CHANGED', 'Merchant status changed concurrently');
    await this.audit(`${actor.kind ?? 'admin'}:${actor.id}`, `MERCHANT_${action.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()}`, id, { from: m.status, to, reason });
    return this.d.db.merchant.findUniqueOrThrow({ where: { id }, omit: MERCHANT_SAFE_OMIT });
  }

  async updateMdr(id: string, cfg: MdrConfigUpdate, actor: { id: string }) {
    const before = await this.d.db.merchant.findUnique({
      where: { id },
      select: { cardMdrBps: true, takapayMdrBps: true, qrMdrBps: true, schemeMdrOverrides: true, cvmLimitPoisha: true },
    });
    if (!before) throw notFound('Merchant');
    const m = await this.d.db.merchant.update({
      where: { id },
      omit: MERCHANT_SAFE_OMIT,
      data: {
        cardMdrBps: cfg.cardMdrBps,
        takapayMdrBps: cfg.takapayMdrBps,
        qrMdrBps: cfg.qrMdrBps,
        schemeMdrOverrides: cfg.schemeOverrides ?? undefined,
        cvmLimitPoisha: cfg.cvmLimitPoisha !== undefined ? BigInt(cfg.cvmLimitPoisha) : undefined,
      },
    });
    const beforeJson = { ...before, cvmLimitPoisha: Number(before.cvmLimitPoisha) };
    await this.audit(`admin:${actor.id}`, 'MERCHANT_MDR_UPDATED', id, { before: beforeJson, after: cfg } as unknown as Prisma.InputJsonValue);
    return m;
  }

  /**
   * Issue a terminal slot + one-time activation code for an approved merchant. Used by the admin
   * console and by the merchant portal's "Pair new phone" (actor "merchant-user:<id>").
   */
  async issueTerminal(merchantId: string, actor: string, label?: string) {
    const m = await this.d.db.merchant.findUnique({ where: { id: merchantId }, select: { status: true } });
    if (!m) throw notFound('Merchant');
    if (m.status !== 'APPROVED') throw unprocessable('MERCHANT_NOT_APPROVED', 'Terminals can only be issued to approved merchants');
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const t = await this.d.db.terminal.create({
          data: {
            merchantId,
            tid: newTid(),
            label,
            activationCode: newActivationCode(),
            activationExpiresAt: new Date(Date.now() + ACTIVATION_CODE_TTL_MS),
          },
          omit: { devicePublicKey: true },
        });
        await this.d.db.auditLog.create({ data: { actor, action: 'TERMINAL_ISSUED', entity: 'Terminal', entityId: t.id } });
        return t;
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
      }
    }
    throw conflict('TID_ALLOCATION_FAILED', 'Could not allocate a terminal ID; retry');
  }
}
