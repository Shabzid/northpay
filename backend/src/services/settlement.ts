/**
 * Settlement engine.
 *
 *   Bangla QR  -> IMMEDIATE: a settlement is opened in the same DB transaction as the capture and paid
 *                 out right after commit (Bangladesh Bank expects near real-time merchant credit for QR).
 *   Cards      -> T+1: runCardSettlement(businessDate) batches every unsettled captured card sale up to
 *                 the end of that Dhaka business date, nets unsettled refunds, and pays out.
 *
 * Ledger: the payout journal (Dr MERCHANT_PAYABLE / Cr SETTLEMENT_BANK) is posted only when the payout
 * rail confirms (status PAID). A failed payout leaves the payable intact for a retry.
 */
import type { Merchant, Settlement, Transaction } from '@prisma/client';
import { fromDbBigInt } from '@northpay/shared-types';
import type { Tx } from '../db.js';
import { merchantPayableCode } from '../ledger/accounts.js';
import { postJournal } from '../ledger/ledger.js';
import { decryptField } from '../lib/crypto.js';
import { AppError, notFound } from '../lib/errors.js';
import { dhakaBusinessDate, dhakaDayBounds, toDbDate } from '../lib/time.js';
import type { Deps } from './deps.js';

async function primaryAccount(tx: Tx, merchantId: string) {
  const acct = await tx.settlementAccount.findFirst({
    where: { merchantId },
    orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
  });
  if (!acct) throw new AppError(409, 'NO_SETTLEMENT_ACCOUNT', 'Merchant has no settlement account');
  return acct;
}

/** Called inside the capture transaction of a Bangla QR sale. */
export async function openImmediateSettlement(tx: Tx, txn: Transaction, merchant: Merchant): Promise<Settlement> {
  const acct = await primaryAccount(tx, merchant.id);
  const settlement = await tx.settlement.create({
    data: {
      merchantId: merchant.id,
      settlementAccountId: acct.id,
      cycle: 'IMMEDIATE',
      status: 'PROCESSING',
      businessDate: toDbDate(dhakaBusinessDate(txn.capturedAt ?? new Date())),
      txnCount: 1,
      grossPoisha: txn.amountPoisha,
      refundPoisha: 0n,
      feePoisha: txn.feePoisha ?? 0n,
      vatPoisha: txn.vatPoisha ?? 0n,
      netPoisha: txn.netPoisha ?? txn.amountPoisha,
    },
  });
  await tx.transaction.update({ where: { id: txn.id }, data: { settlementId: settlement.id } });
  return settlement;
}

export class SettlementService {
  constructor(private readonly d: Deps) {}

  /** Disburse a PROCESSING settlement and post the payout journal. Safe to retry. */
  async completePayout(settlementId: string): Promise<Settlement> {
    const s = await this.d.db.settlement.findUnique({
      where: { id: settlementId },
      include: { settlementAccount: true, merchant: { select: { mid: true } } },
    });
    if (!s) throw notFound('Settlement');
    if (s.status === 'PAID') return s;
    const net = fromDbBigInt(s.netPoisha);

    let reference: string;
    try {
      ({ reference } = await this.d.payout.disburse({
        settlementId: s.id,
        amount: net,
        accountType: s.settlementAccount.type,
        accountNumber: decryptField(s.settlementAccount.accountNumberEncrypted),
        routingNumber: s.settlementAccount.routingNumber,
        mfsProvider: s.settlementAccount.mfsProvider,
        immediate: s.cycle === 'IMMEDIATE',
      }));
    } catch (e) {
      this.d.log.error({ settlementId: s.id, err: (e as Error).message }, 'payout failed');
      return this.d.db.settlement.update({ where: { id: s.id }, data: { status: 'FAILED', failureReason: (e as Error).message } });
    }

    return this.d.db.$transaction(async (tx) => {
      await postJournal(tx, {
        kind: 'SETTLEMENT_PAYOUT',
        idempotencyKey: `settlement:${s.id}`,
        description: `${s.cycle} payout to ${s.merchant.mid}`,
        settlementId: s.id,
        lines: [
          { account: merchantPayableCode(s.merchant.mid) as `MERCHANT_PAYABLE:${string}`, direction: 'DEBIT', amount: net },
          { account: 'SETTLEMENT_BANK', direction: 'CREDIT', amount: net },
        ],
      });
      return tx.settlement.update({
        where: { id: s.id },
        data: { status: 'PAID', paidAt: new Date(), payoutReference: reference, failureReason: null },
      });
    });
  }

  /** Retry every FAILED / stuck PROCESSING settlement. */
  async retryPayouts(): Promise<Settlement[]> {
    const pending = await this.d.db.settlement.findMany({
      where: { status: { in: ['FAILED', 'PROCESSING'] }, updatedAt: { lt: new Date(Date.now() - 30_000) } },
      select: { id: true },
    });
    const out: Settlement[] = [];
    for (const p of pending) out.push(await this.completePayout(p.id));
    return out;
  }

  /**
   * T+1 card settlement for a Dhaka business date. Idempotent: transactions already linked to a
   * settlement are never picked up again. Merchants whose refunds exceed sales carry forward.
   */
  async runCardSettlement(businessDate: string): Promise<{ settlements: Settlement[]; carriedForward: string[] }> {
    const { end } = dhakaDayBounds(businessDate);
    const { settlementIds, carriedForward } = await this.d.db.$transaction(async (tx) => {
      // Serialise concurrent runs.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('northpay:card-settlement'))`;

      const sales = await tx.transaction.findMany({
        where: {
          type: 'SALE',
          settlementCycle: 'T_PLUS_1',
          settlementId: null,
          state: { in: ['CAPTURED', 'REFUNDED'] },
          capturedAt: { lt: end },
        },
      });
      const refunds = await tx.transaction.findMany({
        where: { type: 'REFUND', settlementCycle: 'T_PLUS_1', settlementId: null, state: 'CAPTURED', capturedAt: { lt: end } },
      });

      const byMerchant = new Map<string, { sales: Transaction[]; refunds: Transaction[] }>();
      for (const t of sales) (byMerchant.get(t.merchantId) ?? byMerchant.set(t.merchantId, { sales: [], refunds: [] }).get(t.merchantId)!).sales.push(t);
      for (const t of refunds) (byMerchant.get(t.merchantId) ?? byMerchant.set(t.merchantId, { sales: [], refunds: [] }).get(t.merchantId)!).refunds.push(t);

      const ids: string[] = [];
      const carried: string[] = [];
      for (const [merchantId, group] of byMerchant) {
        const sum = (ts: Transaction[], f: (t: Transaction) => bigint | null) => ts.reduce((s, t) => s + (f(t) ?? 0n), 0n);
        const gross = sum(group.sales, (t) => t.amountPoisha);
        const fee = sum(group.sales, (t) => t.feePoisha);
        const vat = sum(group.sales, (t) => t.vatPoisha);
        const refund = sum(group.refunds, (t) => t.amountPoisha);
        const net = gross - refund - fee - vat;
        if (net <= 0n) {
          carried.push(merchantId);
          continue;
        }
        const acct = await primaryAccount(tx, merchantId);
        const s = await tx.settlement.create({
          data: {
            merchantId,
            settlementAccountId: acct.id,
            cycle: 'T_PLUS_1',
            status: 'PROCESSING',
            businessDate: toDbDate(businessDate),
            txnCount: group.sales.length + group.refunds.length,
            grossPoisha: gross,
            refundPoisha: refund,
            feePoisha: fee,
            vatPoisha: vat,
            netPoisha: net,
          },
        });
        await tx.transaction.updateMany({
          where: { id: { in: [...group.sales, ...group.refunds].map((t) => t.id) }, settlementId: null },
          data: { settlementId: s.id },
        });
        ids.push(s.id);
      }
      return { settlementIds: ids, carriedForward: carried };
    });

    const settlements: Settlement[] = [];
    for (const id of settlementIds) settlements.push(await this.completePayout(id));
    this.d.log.info({ businessDate, settlements: settlements.length, carriedForward: carriedForward.length }, 'card settlement run');
    return { settlements, carriedForward };
  }
}
