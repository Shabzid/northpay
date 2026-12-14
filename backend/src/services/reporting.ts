import type { DisputeStatus, Prisma } from '@prisma/client';
import type { CreateDisputeRequest } from '@northpay/shared-types';
import { SETTLEMENT_ACCOUNT_SAFE_OMIT } from '../db.js';
import { conflict, notFound, unprocessable } from '../lib/errors.js';
import { dhakaDayBounds } from '../lib/time.js';
import type { Deps } from './deps.js';

export interface DailyStat {
  date: string;
  salesCount: number;
  salesPoisha: number;
  refundsPoisha: number;
  cardPoisha: number;
  qrPoisha: number;
  feePoisha: number;
}

export class ReportingService {
  constructor(private readonly d: Deps) {}

  /** Daily volume in Dhaka business dates (for dashboard charts). merchantId undefined = platform-wide. */
  async dailyStats(from: string, to: string, merchantId?: string): Promise<DailyStat[]> {
    const start = dhakaDayBounds(from).start;
    const end = dhakaDayBounds(to).end;
    const rows = await this.d.db.$queryRaw<
      { date: string; sales_count: bigint; sales: bigint; refunds: bigint; card: bigint; qr: bigint; fee: bigint }[]
    >`
      SELECT to_char(("capturedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD') AS date,
             COUNT(*) FILTER (WHERE type = 'SALE')                                         AS sales_count,
             COALESCE(SUM("amountPoisha") FILTER (WHERE type = 'SALE'), 0)::bigint          AS sales,
             COALESCE(SUM("amountPoisha") FILTER (WHERE type = 'REFUND'), 0)::bigint        AS refunds,
             COALESCE(SUM("amountPoisha") FILTER (WHERE type = 'SALE' AND rail = 'CONTACTLESS'), 0)::bigint AS card,
             COALESCE(SUM("amountPoisha") FILTER (WHERE type = 'SALE' AND rail = 'BANGLA_QR'), 0)::bigint   AS qr,
             COALESCE(SUM("feePoisha") FILTER (WHERE type = 'SALE'), 0)::bigint             AS fee
      FROM "Transaction"
      WHERE "capturedAt" >= ${start} AND "capturedAt" < ${end}
        AND state IN ('CAPTURED', 'REFUNDED')
        AND (${merchantId ?? null}::uuid IS NULL OR "merchantId" = ${merchantId ?? null}::uuid)
      GROUP BY 1 ORDER BY 1`;
    return rows.map((r) => ({
      date: r.date,
      salesCount: Number(r.sales_count),
      salesPoisha: Number(r.sales),
      refundsPoisha: Number(r.refunds),
      cardPoisha: Number(r.card),
      qrPoisha: Number(r.qr),
      feePoisha: Number(r.fee),
    }));
  }

  async overview() {
    const [merchants, terminals, pendingKyc, openDisputes] = await Promise.all([
      this.d.db.merchant.groupBy({ by: ['status'], _count: { _all: true } }),
      this.d.db.terminal.groupBy({ by: ['status', 'attestationStatus'], _count: { _all: true } }),
      this.d.db.merchant.count({ where: { status: 'PENDING' } }),
      this.d.db.dispute.count({ where: { status: { in: ['OPEN', 'MERCHANT_RESPONDED'] } } }),
    ]);
    return {
      merchants: Object.fromEntries(merchants.map((m) => [m.status, m._count._all])),
      terminals: terminals.map((t) => ({ status: t.status, attestation: t.attestationStatus, count: t._count._all })),
      pendingKyc,
      openDisputes,
    };
  }

  listSettlements(merchantId?: string) {
    return this.d.db.settlement.findMany({
      where: { merchantId },
      include: { settlementAccount: { omit: SETTLEMENT_ACCOUNT_SAFE_OMIT }, merchant: { select: { mid: true, tradeName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  // ── Disputes / chargebacks ──
  async createDispute(req: CreateDisputeRequest, adminId: string) {
    const t = await this.d.db.transaction.findUnique({ where: { id: req.transactionId } });
    if (!t) throw notFound('Transaction');
    if (t.type !== 'SALE' || !['CAPTURED', 'REFUNDED'].includes(t.state)) throw unprocessable('NOT_DISPUTABLE', 'Only captured sales can be disputed');
    if (BigInt(req.amountPoisha) > t.amountPoisha) throw unprocessable('AMOUNT_EXCEEDS_SALE', 'Dispute amount exceeds sale');
    const d = await this.d.db.dispute.create({
      data: {
        transactionId: t.id,
        merchantId: t.merchantId,
        rail: req.rail ?? (t.rail === 'BANGLA_QR' ? 'BANGLA_QR_NPSB' : 'CARD_CHARGEBACK'),
        reasonCode: req.reasonCode,
        reason: req.reason,
        amountPoisha: BigInt(req.amountPoisha),
        respondBy: new Date(req.respondBy),
      },
    });
    await this.d.db.auditLog.create({ data: { actor: `admin:${adminId}`, action: 'DISPUTE_OPENED', entity: 'Dispute', entityId: d.id } });
    return d;
  }

  listDisputes(filter: { merchantId?: string; status?: DisputeStatus }) {
    return this.d.db.dispute.findMany({
      where: filter,
      include: { transaction: { select: { rrn: true, maskedPan: true, amountPoisha: true, capturedAt: true, rail: true } }, merchant: { select: { mid: true, tradeName: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async respondDispute(id: string, merchantId: string, response: string) {
    const res = await this.d.db.dispute.updateMany({
      where: { id, merchantId, status: 'OPEN' },
      data: { status: 'MERCHANT_RESPONDED', merchantResponse: response },
    });
    if (res.count !== 1) throw conflict('NOT_OPEN', 'Dispute not found or not open');
    return this.d.db.dispute.findUniqueOrThrow({ where: { id } });
  }

  async resolveDispute(id: string, outcome: 'WON' | 'LOST' | 'CLOSED', adminId: string) {
    const res = await this.d.db.dispute.updateMany({
      where: { id, status: { in: ['OPEN', 'MERCHANT_RESPONDED'] } },
      data: { status: outcome, resolvedAt: new Date() },
    });
    if (res.count !== 1) throw conflict('NOT_OPEN', 'Dispute not found or already resolved');
    await this.d.db.auditLog.create({ data: { actor: `admin:${adminId}`, action: `DISPUTE_${outcome}`, entity: 'Dispute', entityId: id } });
    return this.d.db.dispute.findUniqueOrThrow({ where: { id } });
  }

  auditLog(filter: Prisma.AuditLogWhereInput, take = 100) {
    return this.d.db.auditLog.findMany({ where: filter, orderBy: { createdAt: 'desc' }, take });
  }
}
