/**
 * Transaction engine.
 *
 * Guarantees
 *  - Idempotency: (terminalId, idempotencyKey) is unique. A retry with the same body returns the
 *    original transaction (replayed=true) and NEVER re-contacts the switch. Same key + different body
 *    is rejected (422 IDEMPOTENCY_KEY_REUSED).
 *  - Only the request that wins the INSERT talks to the switch, so concurrent duplicates cannot
 *    double-charge.
 *  - Every state change goes through the shared transition table, is guarded by an optimistic
 *    `WHERE state = <from>` update and is written to the append-only TransactionEvent trail.
 *  - Money movements are posted to the double-entry ledger in the same DB transaction as the state
 *    change that causes them.
 *  - Unknown outcomes (switch timeout) are reversed and failed; stale INITIATED card transactions
 *    are reconciled by {@link TransactionService.reconcileStale}.
 *  - Replay protection: SHA-256(ARQC || unpredictable number) is unique, so a captured cryptogram
 *    sent again under a new idempotency key is refused (409 REPLAY_DETECTED).
 *  - Risk before the switch: no-CVM taps above the CVM limit are declined 55; Redis velocity rules
 *    (taps per terminal per minute, same card + amount inside the duplicate window) decline 59.
 *    Both are recorded as FAILED transactions so they show in the merchant's history and the fleet
 *    risk monitor, and neither reaches the issuer.
 */
import type { Merchant, PaymentMethod, Prisma, Terminal, Transaction, TxnState } from '@prisma/client';
import {
  assertTransition,
  type CreateCashSaleRequest,
  type CreatePaymentLinkRequest,
  type CreateSaleRequest,
  QR_INCENTIVE_MAX_POISHA,
  switchRailFor,
  fromDbBigInt,
  poisha,
  type RefundRequest,
  settlementCycleFor,
  type TxnListQuery,
} from '@northpay/shared-types';
import { AcquirerTimeoutError, AcquirerUnavailableError, type AcquirerContext, type AuthResponse } from '../acquirer/types.js';
import { isUniqueViolation, type Tx } from '../db.js';
import { withLock } from '../infra/kv.js';
import { merchantPayableCode } from '../ledger/accounts.js';
import { postJournal, reversalLines } from '../ledger/ledger.js';
import { sha256Hex } from '../lib/crypto.js';
import { AppError, conflict, notFound, unprocessable } from '../lib/errors.js';
import { newQrReference } from '../lib/ids.js';
import { buildMerchantQr } from '../qr/emvco.js';
import type { Deps } from './deps.js';
import { feesFor } from './pricing.js';
import { openImmediateSettlement, SettlementService } from './settlement.js';

export interface TerminalContext {
  terminal: Terminal;
  merchant: Merchant;
}

export interface SaleResult {
  transaction: Transaction;
  replayed: boolean;
}

/** Deterministic JSON (sorted keys) so the request hash is independent of key order. */
export function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

const payable = (mid: string) => merchantPayableCode(mid) as `MERCHANT_PAYABLE:${string}`;

async function move(
  tx: Tx,
  txn: Pick<Transaction, 'id' | 'state'>,
  to: TxnState,
  actor: string,
  data: Prisma.TransactionUpdateManyMutationInput = {},
  reason?: string,
  metadata?: Prisma.InputJsonValue,
): Promise<void> {
  assertTransition(txn.state, to);
  const res = await tx.transaction.updateMany({ where: { id: txn.id, state: txn.state }, data: { ...data, state: to } });
  if (res.count !== 1) throw conflict('STATE_CHANGED', `Transaction ${txn.id} is no longer ${txn.state}`);
  await tx.transactionEvent.create({
    data: { transactionId: txn.id, fromState: txn.state, toState: to, actor, reason, metadata },
  });
}

export class TransactionService {
  private readonly settlement: SettlementService;

  constructor(private readonly d: Deps) {
    this.settlement = new SettlementService(d);
  }

  // ───────────────────────────── helpers ─────────────────────────────

  private async nextStan(terminalId: string): Promise<string> {
    const t = await this.d.db.terminal.update({ where: { id: terminalId }, data: { stanCounter: { increment: 1 } } });
    return (t.stanCounter % 1_000_000).toString().padStart(6, '0');
  }

  private switchCtx(ctx: TerminalContext, stan: string): AcquirerContext {
    return { mid: ctx.merchant.mid, tid: ctx.terminal.tid, mcc: ctx.merchant.mcc, stan, transmittedAt: new Date() };
  }

  private async findByKey(terminalId: string, idempotencyKey: string) {
    return this.d.db.transaction.findUnique({ where: { terminalId_idempotencyKey: { terminalId, idempotencyKey } } });
  }

  private replayOrReject(existing: Transaction, requestHash: string): SaleResult {
    if (existing.requestHash !== requestHash) {
      throw unprocessable('IDEMPOTENCY_KEY_REUSED', 'Idempotency key was already used with a different request');
    }
    return { transaction: existing, replayed: true };
  }

  /** INSERT the INITIATED row; on a duplicate-key race return the winner's row instead. */
  private async insertInitiated(
    data: Prisma.TransactionUncheckedCreateInput,
    requestHash: string,
  ): Promise<SaleResult | { created: Transaction }> {
    try {
      const created = await this.d.db.$transaction(async (tx) => {
        const t = await tx.transaction.create({ data: { ...data, requestHash, state: 'INITIATED' } });
        await tx.transactionEvent.create({
          data: { transactionId: t.id, toState: 'INITIATED', actor: `terminal:${data.terminalId}` },
        });
        return t;
      });
      return { created };
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      const winner = await this.findByKey(data.terminalId, data.idempotencyKey);
      if (!winner) {
        if (String((e as { meta?: { target?: unknown } }).meta?.target ?? '').includes('arqcNonce')) {
          throw conflict('REPLAY_DETECTED', 'This card cryptogram was already used; tap again');
        }
        throw e;
      }
      return this.replayOrReject(winner, requestHash);
    }
  }

  /** INITIATED -> AUTHORIZED -> CAPTURED + capture journal (+ immediate settlement for QR). */
  private async authorizeAndCapture(
    txnId: string,
    merchant: Merchant,
    actor: string,
    auth: { rrn: string; authCode?: string; acquirerRef?: string; responseCode: string; qrPayerInstitution?: string },
  ): Promise<{ txn: Transaction; settlementId?: string }> {
    return this.d.db.$transaction(async (tx) => {
      const t = await tx.transaction.findUniqueOrThrow({ where: { id: txnId } });
      const now = new Date();
      await move(tx, t, 'AUTHORIZED', actor, {
        rrn: auth.rrn,
        authCode: auth.authCode,
        acquirerRef: auth.acquirerRef,
        responseCode: auth.responseCode,
        qrPayerInstitution: auth.qrPayerInstitution,
        authorizedAt: now,
      });

      const amount = fromDbBigInt(t.amountPoisha);
      const fees = feesFor(amount, merchant, t.rail, t.scheme, this.d.config.VAT_ON_FEE_BPS);
      await move(tx, { id: t.id, state: 'AUTHORIZED' }, 'CAPTURED', actor, {
        mdrBps: fees.mdrBps,
        vatBps: fees.vatBps,
        feePoisha: BigInt(fees.fee),
        vatPoisha: BigInt(fees.vat),
        netPoisha: BigInt(fees.net),
        interchangePoisha: BigInt(fees.interchange),
        schemeFeePoisha: BigInt(fees.schemeFee),
        qrIncentiveEligible: t.rail === 'BANGLA_QR' && amount <= QR_INCENTIVE_MAX_POISHA,
        capturedAt: now,
      });

      // Clearing: gross from the network, net to the merchant, MDR split into interchange, scheme
      // fee and the acquirer's margin, VAT on the MDR to NBR.
      await postJournal(tx, {
        kind: 'SALE_CAPTURE',
        idempotencyKey: `capture:${t.id}`,
        description: `${t.rail} sale ${auth.rrn} @ ${merchant.mid}`,
        transactionId: t.id,
        lines: [
          { account: t.rail === 'BANGLA_QR' ? 'NPSB_QR_RECEIVABLE' : 'SCHEME_RECEIVABLE', direction: 'DEBIT', amount },
          { account: payable(merchant.mid), direction: 'CREDIT', amount: fees.net },
          { account: 'INTERCHANGE_PAYABLE', direction: 'CREDIT', amount: fees.interchange },
          { account: 'SCHEME_FEE_PAYABLE', direction: 'CREDIT', amount: fees.schemeFee },
          { account: 'MDR_FEE_INCOME', direction: fees.acquirerMargin >= 0 ? 'CREDIT' : 'DEBIT', amount: Math.abs(fees.acquirerMargin) },
          { account: 'VAT_PAYABLE', direction: 'CREDIT', amount: fees.vat },
        ],
      });

      const captured = await tx.transaction.findUniqueOrThrow({ where: { id: t.id } });
      if (captured.rail === 'BANGLA_QR') {
        const s = await openImmediateSettlement(tx, captured, merchant);
        return { txn: { ...captured, settlementId: s.id }, settlementId: s.id };
      }
      return { txn: captured };
    });
  }

  private async fail(txnId: string, from: TxnState, actor: string, reason: string, data: Prisma.TransactionUpdateManyMutationInput = {}, metadata?: Prisma.InputJsonValue) {
    await this.d.db.$transaction((tx) => move(tx, { id: txnId, state: from }, 'FAILED', actor, { ...data, failureReason: reason, failedAt: new Date() }, reason, metadata));
    return this.d.db.transaction.findUniqueOrThrow({ where: { id: txnId } });
  }

  /** Record a sale the platform declines before the switch (CVM, velocity). */
  private async declineLocally(txnId: string, responseCode: string, reason: string, metadata?: Prisma.InputJsonValue): Promise<SaleResult> {
    return { transaction: await this.fail(txnId, 'INITIATED', 'system:risk', reason, { responseCode }, metadata), replayed: false };
  }

  /** Velocity rules. Returns the breached rule, or null. The duplicate-tap key is released on decline. */
  private async velocityBreach(ctx: TerminalContext, panToken: string, amount: number): Promise<{ rule: string; dupKey?: string } | { rule: null; dupKey?: string }> {
    const cfg = this.d.config;
    if (!cfg.VELOCITY_ENABLED) return { rule: null };
    const minute = Math.floor(Date.now() / 60_000);
    const taps = await this.d.kv.incrWindow(`vel:rate:${ctx.terminal.id}:${minute}`, 90);
    if (taps > cfg.VELOCITY_MAX_TAPS_PER_MINUTE) return { rule: 'VELOCITY_TERMINAL_RATE' };
    const dupKey = `vel:dup:${ctx.terminal.id}:${sha256Hex(panToken)}:${amount}`;
    if (!(await this.d.kv.setNx(dupKey, '1', cfg.VELOCITY_DUPLICATE_WINDOW_SECONDS))) return { rule: 'VELOCITY_DUPLICATE_TAP' };
    return { rule: null, dupKey };
  }

  // ───────────────────────────── sales ─────────────────────────────

  async createSale(ctx: TerminalContext, req: CreateSaleRequest): Promise<SaleResult> {
    const requestHash = sha256Hex(stableStringify(req));
    const existing = await this.findByKey(ctx.terminal.id, req.idempotencyKey);
    if (existing) return this.replayOrReject(existing, requestHash);

    return req.rail === 'CONTACTLESS' ? this.contactlessSale(ctx, req, requestHash) : this.qrSale(ctx, req, requestHash);
  }

  private async contactlessSale(
    ctx: TerminalContext,
    req: Extract<CreateSaleRequest, { rail: 'CONTACTLESS' }>,
    requestHash: string,
  ): Promise<SaleResult> {
    const { card } = req;
    const arqcNonce = card.arqc && card.unpredictableNumber ? sha256Hex(`${card.arqc}:${card.unpredictableNumber}`) : null;
    if (arqcNonce && (await this.d.db.transaction.findUnique({ where: { arqcNonce }, select: { id: true } }))) {
      throw conflict('REPLAY_DETECTED', 'This card cryptogram was already used; tap again');
    }

    const stan = await this.nextStan(ctx.terminal.id);
    const inserted = await this.insertInitiated(
      {
        type: 'SALE',
        rail: 'CONTACTLESS',
        merchantId: ctx.merchant.id,
        terminalId: ctx.terminal.id,
        idempotencyKey: req.idempotencyKey,
        amountPoisha: BigInt(req.amountPoisha),
        stan,
        batchNumber: ctx.terminal.batchNumber,
        scheme: card.scheme,
        walletType: card.walletType,
        maskedPan: card.maskedPan,
        panLast4: card.maskedPan.slice(-4),
        panToken: card.panToken,
        aid: card.aid,
        applicationLabel: card.applicationLabel,
        tvr: card.tvr,
        cvm: card.cvm,
        arqcNonce,
        paymentMethod: card.walletType ? 'NFC_WALLET' : 'NFC_CARD',
        switchRail: switchRailFor('CONTACTLESS', card.scheme),
        settlementCycle: settlementCycleFor('CONTACTLESS'),
        requestHash,
      },
      requestHash,
    );
    if (!('created' in inserted)) return inserted;
    const txn = inserted.created;
    const switchCtx = this.switchCtx(ctx, stan);

    // Above the contactless CVM limit the kernel must have performed a CVM (PIN-on-glass or CDCVM).
    if (BigInt(req.amountPoisha) > ctx.merchant.cvmLimitPoisha && card.cvm === 'NO_CVM') {
      return this.declineLocally(txn.id, '55', 'CVM_REQUIRED', { cvmLimitPoisha: Number(ctx.merchant.cvmLimitPoisha) });
    }
    const velocity = await this.velocityBreach(ctx, card.panToken, req.amountPoisha);
    if (velocity.rule) return this.declineLocally(txn.id, '59', velocity.rule);
    const releaseDup = () => (velocity.dupKey ? this.d.kv.del(velocity.dupKey) : Promise.resolve());

    let resp: AuthResponse;
    try {
      resp = await this.d.acquirer.authorize({
        ...switchCtx,
        amount: poisha(req.amountPoisha),
        scheme: card.scheme,
        walletType: card.walletType,
        maskedPan: card.maskedPan,
        panToken: card.panToken,
        aid: card.aid,
        tvr: card.tvr,
        cvm: card.cvm,
        encryptedEmvBlob: card.encryptedEmvBlob,
      });
    } catch (e) {
      if (e instanceof AcquirerTimeoutError) {
        // Outcome unknown: the issuer may have approved. Reverse, then fail.
        const reversal = await this.d.acquirer
          .reverse({ ...switchCtx, amount: poisha(req.amountPoisha), originalStan: stan, reason: 'TIMEOUT' })
          .then((r) => r.responseCode)
          .catch((err: Error) => `REVERSAL_ERROR:${err.message}`);
        await releaseDup();
        return { transaction: await this.fail(txn.id, 'INITIATED', 'switch', 'ISSUER_TIMEOUT', { responseCode: '91' }, { reversal }), replayed: false };
      }
      if (e instanceof AcquirerUnavailableError) {
        await releaseDup();
        return { transaction: await this.fail(txn.id, 'INITIATED', 'switch', 'SWITCH_UNAVAILABLE', { responseCode: '96' }), replayed: false };
      }
      throw e;
    }

    if (!resp.approved) {
      await releaseDup();
      return {
        transaction: await this.fail(txn.id, 'INITIATED', 'switch', `DECLINED_${resp.responseCode}`, {
          responseCode: resp.responseCode,
          rrn: resp.rrn,
        }),
        replayed: false,
      };
    }

    const { txn: captured } = await this.authorizeAndCapture(txn.id, ctx.merchant, 'switch', resp);
    return { transaction: captured, replayed: false };
  }

  /** A shareable hosted-QR payment link. Settles like a Bangla QR sale once the customer pays. */
  async createPaymentLink(ctx: TerminalContext, req: CreatePaymentLinkRequest): Promise<SaleResult & { url: string }> {
    const requestHash = sha256Hex(stableStringify({ ...req, kind: 'PAYMENT_LINK' }));
    const existing = await this.findByKey(ctx.terminal.id, req.idempotencyKey);
    const res = existing
      ? this.replayOrReject(existing, requestHash)
      : await this.qrSale(ctx, { rail: 'BANGLA_QR', amountPoisha: req.amountPoisha, idempotencyKey: req.idempotencyKey }, requestHash, {
          method: 'PAYMENT_LINK',
          ttlSeconds: this.d.config.PAYMENT_LINK_TTL_SECONDS,
          note: req.note,
        });
    return { ...res, url: `${this.d.config.PUBLIC_PAY_BASE_URL}/${res.transaction.qrReference}` };
  }

  /** Cash: recorded for the merchant's books only (no switch, no fees, no acquirer settlement). */
  async createCashSale(ctx: TerminalContext, req: CreateCashSaleRequest): Promise<SaleResult> {
    const requestHash = sha256Hex(stableStringify({ ...req, kind: 'CASH' }));
    const existing = await this.findByKey(ctx.terminal.id, req.idempotencyKey);
    if (existing) return this.replayOrReject(existing, requestHash);
    if (req.tenderedPoisha !== undefined && req.tenderedPoisha < req.amountPoisha) {
      throw unprocessable('TENDER_TOO_LOW', 'Cash tendered is less than the amount due');
    }
    const inserted = await this.insertInitiated(
      {
        type: 'SALE',
        rail: 'CASH',
        paymentMethod: 'CASH',
        switchRail: 'CASH_LOCAL',
        merchantId: ctx.merchant.id,
        terminalId: ctx.terminal.id,
        idempotencyKey: req.idempotencyKey,
        amountPoisha: BigInt(req.amountPoisha),
        batchNumber: ctx.terminal.batchNumber,
        settlementCycle: 'NONE',
        requestHash,
      },
      requestHash,
    );
    if (!('created' in inserted)) return inserted;
    const t = inserted.created;
    const actor = `terminal:${ctx.terminal.tid}`;
    const done = await this.d.db.$transaction(async (tx) => {
      const now = new Date();
      await move(tx, t, 'AUTHORIZED', actor, { responseCode: '00', authorizedAt: now });
      await move(tx, { id: t.id, state: 'AUTHORIZED' }, 'CAPTURED', actor, {
        capturedAt: now,
        mdrBps: 0,
        vatBps: 0,
        feePoisha: 0n,
        vatPoisha: 0n,
        netPoisha: BigInt(req.amountPoisha),
        interchangePoisha: 0n,
        schemeFeePoisha: 0n,
      }, 'CASH_TENDERED', req.tenderedPoisha !== undefined ? { tenderedPoisha: req.tenderedPoisha, changePoisha: req.tenderedPoisha - req.amountPoisha } : undefined);
      return tx.transaction.findUniqueOrThrow({ where: { id: t.id } });
    });
    return { transaction: done, replayed: false };
  }

  private async qrSale(
    ctx: TerminalContext,
    req: Extract<CreateSaleRequest, { rail: 'BANGLA_QR' }>,
    requestHash: string,
    opts: { method: PaymentMethod; ttlSeconds?: number; note?: string } = { method: 'BANGLA_QR' },
  ): Promise<SaleResult> {
    const cfg = this.d.config;
    const reference = newQrReference();
    const qrPayload = buildMerchantQr({
      template: { templateTag: cfg.BANGLA_QR_TEMPLATE_TAG, guid: cfg.BANGLA_QR_GUID, acquirerId: cfg.BANGLA_QR_ACQUIRER_ID },
      mid: ctx.merchant.mid,
      tid: ctx.terminal.tid,
      mcc: ctx.merchant.mcc,
      merchantName: ctx.merchant.tradeName,
      merchantCity: ctx.merchant.city,
      postalCode: ctx.merchant.postalCode ?? undefined,
      amount: poisha(req.amountPoisha),
      reference,
    });
    const stan = await this.nextStan(ctx.terminal.id);
    const inserted = await this.insertInitiated(
      {
        type: 'SALE',
        rail: 'BANGLA_QR',
        merchantId: ctx.merchant.id,
        terminalId: ctx.terminal.id,
        idempotencyKey: req.idempotencyKey,
        amountPoisha: BigInt(req.amountPoisha),
        stan,
        batchNumber: ctx.terminal.batchNumber,
        qrPayload,
        qrReference: reference,
        qrExpiresAt: new Date(Date.now() + (opts.ttlSeconds ?? cfg.QR_TTL_SECONDS) * 1000),
        paymentLinkNote: opts.note,
        paymentMethod: opts.method,
        switchRail: 'NPSB',
        settlementCycle: settlementCycleFor('BANGLA_QR'),
        requestHash,
      },
      requestHash,
    );
    if (!('created' in inserted)) return inserted;

    try {
      await this.d.acquirer.registerQr({ ...this.switchCtx(ctx, stan), reference, amount: poisha(req.amountPoisha) });
    } catch (e) {
      return { transaction: await this.fail(inserted.created.id, 'INITIATED', 'switch', 'QR_REGISTRATION_FAILED', {}, { error: (e as Error).message }), replayed: false };
    }
    return { transaction: inserted.created, replayed: false };
  }

  /**
   * NPSB Transaction Status Inquiry for a pending Bangla QR sale. Captures + settles on PAID,
   * fails on FAILED / amount mismatch / expiry. No-op for anything that is not a pending QR.
   */
  async refreshQrStatus(txnId: string): Promise<Transaction> {
    const t = await this.d.db.transaction.findUnique({ where: { id: txnId }, include: { merchant: true } });
    if (!t) throw notFound('Transaction');
    if (t.rail !== 'BANGLA_QR' || t.type !== 'SALE' || t.state !== 'INITIATED' || !t.qrReference) return t;

    const result = await withLock(this.d.kv, `qr:${t.id}`, 30, async () => {
      const r = await this.d.acquirer.qrStatusInquiry({ reference: t.qrReference!, mid: t.merchant.mid });
      if (r.status === 'PAID') {
        if (r.paidAmount !== undefined && BigInt(r.paidAmount) !== t.amountPoisha) {
          return this.fail(t.id, 'INITIATED', 'switch:tsi', 'AMOUNT_MISMATCH', { rrn: r.rrn }, { paidAmount: r.paidAmount });
        }
        const { txn, settlementId } = await this.authorizeAndCapture(t.id, t.merchant, 'switch:tsi', {
          rrn: r.rrn!,
          responseCode: '00',
          acquirerRef: `NPSB-${r.rrn}`,
          qrPayerInstitution: r.payerInstitution,
        });
        if (settlementId) await this.settlement.completePayout(settlementId);
        return this.d.db.transaction.findUniqueOrThrow({ where: { id: txn.id } });
      }
      if (r.status === 'FAILED') return this.fail(t.id, 'INITIATED', 'switch:tsi', 'QR_PAYMENT_FAILED');
      if (t.qrExpiresAt && t.qrExpiresAt.getTime() < Date.now()) return this.fail(t.id, 'INITIATED', 'system', 'QR_EXPIRED');
      return t;
    });
    // Another worker is inquiring right now: return the current row.
    return result ?? this.d.db.transaction.findUniqueOrThrow({ where: { id: txnId } });
  }

  /** Background poller entry point: refresh every pending QR. */
  async pollPendingQr(): Promise<number> {
    const pending = await this.d.db.transaction.findMany({
      where: { rail: 'BANGLA_QR', type: 'SALE', state: 'INITIATED' },
      select: { id: true },
      take: 500,
    });
    for (const p of pending) await this.refreshQrStatus(p.id).catch((e) => this.d.log.warn({ txnId: p.id, err: String(e) }, 'qr refresh failed'));
    return pending.length;
  }

  /**
   * Crash recovery: a CONTACTLESS sale left INITIATED (process died mid-authorisation) has an unknown
   * outcome. Reverse it at the switch and fail it, so the customer is never charged without a record.
   */
  async reconcileStale(olderThanMs = 60_000): Promise<number> {
    const stale = await this.d.db.transaction.findMany({
      where: { rail: 'CONTACTLESS', state: 'INITIATED', initiatedAt: { lt: new Date(Date.now() - olderThanMs) } },
      include: { merchant: true, terminal: true },
    });
    for (const t of stale) {
      const reversal = await this.d.acquirer
        .reverse({
          mid: t.merchant.mid,
          tid: t.terminal.tid,
          mcc: t.merchant.mcc,
          stan: t.stan ?? '000000',
          transmittedAt: new Date(),
          amount: fromDbBigInt(t.amountPoisha),
          originalStan: t.stan ?? '000000',
          reason: 'SYSTEM_ERROR',
        })
        .then((r) => r.responseCode)
        .catch((e: Error) => `REVERSAL_ERROR:${e.message}`);
      await this.fail(t.id, 'INITIATED', 'system:reconciler', 'STALE_REVERSED', {}, { reversal }).catch(() => undefined);
    }
    return stale.length;
  }

  // ───────────────────────────── void ─────────────────────────────

  /** Void an AUTHORIZED/CAPTURED sale in the open batch, before settlement. Idempotent. */
  async voidSale(txnId: string, scope: { merchantId: string; terminalId?: string }, actor: string, reason?: string): Promise<Transaction> {
    const res = await withLock(this.d.kv, `txn:${txnId}`, 30, async () => {
      const t = await this.d.db.transaction.findUnique({ where: { id: txnId }, include: { merchant: true, terminal: true } });
      if (!t || t.merchantId !== scope.merchantId || (scope.terminalId && t.terminalId !== scope.terminalId)) throw notFound('Transaction');
      if (t.state === 'VOIDED') return t;
      if (t.type !== 'SALE') throw unprocessable('NOT_VOIDABLE', 'Only sales can be voided');
      if (t.state !== 'AUTHORIZED' && t.state !== 'CAPTURED') throw unprocessable('NOT_VOIDABLE', `Cannot void a ${t.state} transaction`);
      if (t.settlementId) throw unprocessable('ALREADY_SETTLED', 'Transaction is settled: use a refund instead');
      if (t.refundedAmountPoisha > 0n) throw unprocessable('PARTIALLY_REFUNDED', 'Transaction has refunds: refund the remainder instead');
      if (t.batchNumber !== t.terminal.batchNumber) throw unprocessable('BATCH_CLOSED', 'Batch is closed: use a refund instead');

      const amount = fromDbBigInt(t.amountPoisha);
      if (t.rail === 'CASH') {
        await this.d.db.$transaction((tx) => move(tx, t, 'VOIDED', actor, { voidedAt: new Date() }, reason ?? 'VOID'));
        return this.d.db.transaction.findUniqueOrThrow({ where: { id: t.id } });
      }
      const resp = await this.d.acquirer.reverse({
        mid: t.merchant.mid,
        tid: t.terminal.tid,
        mcc: t.merchant.mcc,
        stan: await this.nextStan(t.terminalId),
        transmittedAt: new Date(),
        amount: poisha(amount),
        originalRrn: t.rrn ?? undefined,
        originalStan: t.stan ?? '000000',
        reason: 'VOID',
      });
      if (!resp.approved) throw new AppError(502, 'VOID_DECLINED', `Switch declined reversal (${resp.responseCode})`);

      await this.d.db.$transaction(async (tx) => {
        const fromState = t.state;
        await move(tx, t, 'VOIDED', actor, { voidedAt: new Date() }, reason ?? 'VOID');
        if (fromState === 'CAPTURED') {
          await postJournal(tx, {
            kind: 'SALE_VOID',
            idempotencyKey: `void:${t.id}`,
            description: `Void of ${t.rrn}`,
            transactionId: t.id,
            lines: await reversalLines(tx, `capture:${t.id}`),
          });
        }
      });
      return this.d.db.transaction.findUniqueOrThrow({ where: { id: t.id } });
    });
    if (!res) throw conflict('IN_PROGRESS', 'Another operation on this transaction is in progress; retry');
    return res;
  }

  // ───────────────────────────── refund ─────────────────────────────

  async refund(req: RefundRequest, scope: { merchantId: string; terminalId?: string }, actor: string): Promise<SaleResult> {
    const original = await this.d.db.transaction.findUnique({
      where: { id: req.originalTransactionId },
      include: { merchant: true, terminal: true },
    });
    if (!original || original.merchantId !== scope.merchantId) throw notFound('Transaction');
    const terminalId = scope.terminalId ?? original.terminalId;
    const requestHash = sha256Hex(stableStringify({ ...req, kind: 'REFUND' }));

    const existing = await this.findByKey(terminalId, req.idempotencyKey);
    if (existing) return this.replayOrReject(existing, requestHash);

    const res = await withLock(this.d.kv, `txn:${original.id}`, 30, async (): Promise<SaleResult> => {
      const o = await this.d.db.transaction.findUniqueOrThrow({ where: { id: original.id } });
      if (o.type !== 'SALE' || o.state !== 'CAPTURED') throw unprocessable('NOT_REFUNDABLE', `Cannot refund a ${o.state} ${o.type}`);
      const remaining = o.amountPoisha - o.refundedAmountPoisha;
      if (BigInt(req.amountPoisha) > remaining) {
        throw unprocessable('REFUND_EXCEEDS_REMAINING', `Refund exceeds refundable amount (${remaining} poisha)`);
      }
      const terminal = await this.d.db.terminal.findUniqueOrThrow({ where: { id: terminalId } });
      const stan = await this.nextStan(terminalId);

      const inserted = await this.insertInitiated(
        {
          type: 'REFUND',
          rail: o.rail,
          merchantId: o.merchantId,
          terminalId,
          idempotencyKey: req.idempotencyKey,
          amountPoisha: BigInt(req.amountPoisha),
          stan,
          batchNumber: terminal.batchNumber,
          scheme: o.scheme,
          walletType: o.walletType,
          maskedPan: o.maskedPan,
          panLast4: o.panLast4,
          panToken: o.panToken,
          aid: o.aid,
          applicationLabel: o.applicationLabel,
          originalTransactionId: o.id,
          paymentMethod: o.paymentMethod,
          switchRail: o.switchRail,
          settlementCycle: o.rail === 'CASH' ? 'NONE' : 'T_PLUS_1',
          requestHash,
        },
        requestHash,
      );
      if (!('created' in inserted)) return inserted;
      const refundTxn = inserted.created;

      let resp: AuthResponse;
      if (o.rail === 'CASH') {
        resp = { approved: true, responseCode: '00', rrn: '', authCode: '', acquirerRef: '' };
      } else try {
        resp = await this.d.acquirer.refund({
          mid: original.merchant.mid,
          tid: terminal.tid,
          mcc: original.merchant.mcc,
          stan,
          transmittedAt: new Date(),
          amount: poisha(req.amountPoisha),
          rail: o.rail as 'CONTACTLESS' | 'BANGLA_QR',
          originalRrn: o.rrn ?? '',
          panToken: o.panToken ?? undefined,
        });
      } catch (e) {
        return { transaction: await this.fail(refundTxn.id, 'INITIATED', 'switch', 'REFUND_SWITCH_ERROR', {}, { error: (e as Error).message }), replayed: false };
      }
      if (!resp.approved) {
        return { transaction: await this.fail(refundTxn.id, 'INITIATED', 'switch', `DECLINED_${resp.responseCode}`, { responseCode: resp.responseCode }), replayed: false };
      }

      const amount = req.amountPoisha;
      const done = await this.d.db.$transaction(async (tx) => {
        const now = new Date();
        await move(tx, refundTxn, 'AUTHORIZED', actor, {
          rrn: resp.rrn || null,
          authCode: resp.authCode || null,
          acquirerRef: resp.acquirerRef || null,
          responseCode: '00',
          authorizedAt: now,
        });
        await move(tx, { id: refundTxn.id, state: 'AUTHORIZED' }, 'CAPTURED', actor, { capturedAt: now, refundedAt: now }, req.reason);
        if (o.rail !== 'CASH') await postJournal(tx, {
          kind: 'REFUND',
          idempotencyKey: `refund:${refundTxn.id}`,
          description: `Refund of ${o.rrn}`,
          transactionId: refundTxn.id,
          lines: [
            { account: payable(original.merchant.mid), direction: 'DEBIT', amount },
            { account: o.rail === 'BANGLA_QR' ? 'NPSB_QR_RECEIVABLE' : 'SCHEME_RECEIVABLE', direction: 'CREDIT', amount },
          ],
        });
        const updated = await tx.transaction.update({
          where: { id: o.id },
          data: { refundedAmountPoisha: { increment: BigInt(amount) } },
        });
        if (updated.refundedAmountPoisha === updated.amountPoisha) {
          await move(tx, { id: o.id, state: 'CAPTURED' }, 'REFUNDED', actor, { refundedAt: now }, 'FULLY_REFUNDED', { refundTransactionId: refundTxn.id });
        }
        return tx.transaction.findUniqueOrThrow({ where: { id: refundTxn.id } });
      });
      return { transaction: done, replayed: false };
    });
    if (!res) throw conflict('IN_PROGRESS', 'Another operation on this transaction is in progress; retry');
    return res;
  }

  // ───────────────────────────── queries ─────────────────────────────

  async get(txnId: string, scope: { merchantId?: string; terminalId?: string }) {
    let t = await this.d.db.transaction.findUnique({ where: { id: txnId } });
    if (!t || (scope.merchantId && t.merchantId !== scope.merchantId) || (scope.terminalId && t.terminalId !== scope.terminalId)) {
      throw notFound('Transaction');
    }
    if (t.rail === 'BANGLA_QR' && t.state === 'INITIATED') t = await this.refreshQrStatus(t.id);
    return t;
  }

  async list(scope: { merchantId?: string; terminalId?: string }, q: TxnListQuery) {
    const where: Prisma.TransactionWhereInput = {
      merchantId: scope.merchantId ?? q.merchantId,
      terminalId: scope.terminalId,
      state: q.state,
      rail: q.rail,
      paymentMethod: q.paymentMethod,
      switchRail: q.switchRail,
      scheme: q.scheme,
      walletType: q.walletType,
      type: q.type,
      OR: q.q
        ? [{ panLast4: q.q }, { rrn: q.q }, { authCode: q.q.toUpperCase() }, { stan: q.q }, { qrReference: q.q }]
        : undefined,
      initiatedAt: q.from || q.to ? { gte: q.from ? new Date(q.from) : undefined, lt: q.to ? new Date(q.to) : undefined } : undefined,
    };
    const rows = await this.d.db.transaction.findMany({
      where,
      orderBy: [{ initiatedAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > q.limit;
    const items = hasMore ? rows.slice(0, q.limit) : rows;
    return { items, nextCursor: hasMore ? items[items.length - 1]!.id : null };
  }

  /** Current open batch totals for a terminal (end-of-day screen). */
  async batchSummary(terminal: Terminal) {
    const rows = await this.d.db.transaction.groupBy({
      by: ['type', 'rail', 'state'],
      where: { terminalId: terminal.id, batchNumber: terminal.batchNumber },
      _count: { _all: true },
      _sum: { amountPoisha: true },
    });
    const pick = (type: 'SALE' | 'REFUND', states: TxnState[]) =>
      rows
        .filter((r) => r.type === type && states.includes(r.state))
        .reduce((a, r) => ({ count: a.count + r._count._all, amountPoisha: a.amountPoisha + fromDbBigInt(r._sum.amountPoisha ?? 0n) }), {
          count: 0,
          amountPoisha: 0,
        });
    const byRail = (rail: 'CONTACTLESS' | 'BANGLA_QR' | 'CASH') =>
      rows
        .filter((r) => r.type === 'SALE' && r.rail === rail && (r.state === 'CAPTURED' || r.state === 'REFUNDED'))
        .reduce((a, r) => ({ count: a.count + r._count._all, amountPoisha: a.amountPoisha + fromDbBigInt(r._sum.amountPoisha ?? 0n) }), {
          count: 0,
          amountPoisha: 0,
        });
    const sales = pick('SALE', ['CAPTURED', 'REFUNDED']);
    const refunds = pick('REFUND', ['CAPTURED']);
    return {
      tid: terminal.tid,
      batchNumber: terminal.batchNumber,
      sales,
      refunds,
      voids: pick('SALE', ['VOIDED']),
      failed: pick('SALE', ['FAILED']),
      byRail: { CONTACTLESS: byRail('CONTACTLESS'), BANGLA_QR: byRail('BANGLA_QR'), CASH: byRail('CASH') },
      netAmountPoisha: sales.amountPoisha - refunds.amountPoisha,
    };
  }

  /** Close the batch: returns the closed batch summary and opens the next one. */
  async closeBatch(terminal: Terminal) {
    const pending = await this.d.db.transaction.count({ where: { terminalId: terminal.id, batchNumber: terminal.batchNumber, state: 'INITIATED' } });
    if (pending > 0) throw conflict('PENDING_TRANSACTIONS', `${pending} transaction(s) still pending; resolve before closing the batch`);
    const summary = await this.batchSummary(terminal);
    const updated = await this.d.db.terminal.updateMany({
      where: { id: terminal.id, batchNumber: terminal.batchNumber },
      data: { batchNumber: { increment: 1 } },
    });
    if (updated.count !== 1) throw conflict('BATCH_CHANGED', 'Batch was already closed');
    return { closed: summary, nextBatchNumber: terminal.batchNumber + 1 };
  }
}
