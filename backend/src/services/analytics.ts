/**
 * Read models for the merchant portal and acquirer console: dashboard KPIs, payment mix, clearing
 * fee split per switch, the Bangla QR incentive tracker, velocity alerts and CSV statements.
 * Everything is computed from captured transactions (the pricing snapshot taken at capture).
 */
import type { Prisma, Transaction } from '@prisma/client';
import { fromDbBigInt, qrIncentive } from '@northpay/shared-types';
import { dhakaDayBounds } from '../lib/time.js';
import type { Deps } from './deps.js';

export interface Range {
  from: string;
  to: string;
}

const n = (v: bigint | null | undefined) => (v == null ? 0 : fromDbBigInt(v));
const SETTLED_STATES = ['CAPTURED', 'REFUNDED'] as const;

/** Payment mix buckets shown in the portal donut (9 tenders). */
export const MIX_BUCKETS = [
  'VISA',
  'MASTERCARD',
  'UNIONPAY',
  'TAKAPAY',
  'APPLE_PAY',
  'GOOGLE_PAY',
  'SAMSUNG_PAY',
  'BANGLA_QR',
  'CASH',
] as const;
export type MixBucket = (typeof MIX_BUCKETS)[number];

export function mixBucket(t: Pick<Transaction, 'rail' | 'scheme' | 'walletType'>): MixBucket {
  if (t.rail === 'CASH') return 'CASH';
  if (t.rail === 'BANGLA_QR') return 'BANGLA_QR';
  if (t.walletType) return t.walletType;
  switch (t.scheme) {
    case 'MASTERCARD':
    case 'UNIONPAY':
    case 'TAKAPAY':
      return t.scheme;
    default:
      return 'VISA';
  }
}

function bounds(r: Range) {
  return { gte: dhakaDayBounds(r.from).start, lt: dhakaDayBounds(r.to).end };
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  // Neutralise spreadsheet formula injection and quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
const taka = (poisha: number) => (poisha / 100).toFixed(2);

export class AnalyticsService {
  constructor(private readonly d: Deps) {}

  /** Merchant home: KPIs, gross vs net series, 9-way payment mix, settlement status. */
  async merchantDashboard(merchantId: string, range: Range) {
    const capturedAt = bounds(range);
    const sales = await this.d.db.transaction.findMany({
      where: { merchantId, type: 'SALE', state: { in: [...SETTLED_STATES] }, capturedAt },
      select: { amountPoisha: true, netPoisha: true, feePoisha: true, vatPoisha: true, rail: true, scheme: true, walletType: true, capturedAt: true, refundedAmountPoisha: true },
    });
    const refunds = await this.d.db.transaction.aggregate({
      where: { merchantId, type: 'REFUND', state: 'CAPTURED', capturedAt },
      _sum: { amountPoisha: true },
      _count: { _all: true },
    });
    const failed = await this.d.db.transaction.count({ where: { merchantId, type: 'SALE', state: 'FAILED', initiatedAt: capturedAt } });

    const gross = sales.reduce((s, t) => s + n(t.amountPoisha), 0);
    const net = sales.reduce((s, t) => s + n(t.netPoisha), 0);
    const fees = sales.reduce((s, t) => s + n(t.feePoisha) + n(t.vatPoisha), 0);
    const refundTotal = n(refunds._sum.amountPoisha);

    const days = new Map<string, { date: string; grossPoisha: number; netPoisha: number; count: number }>();
    for (let d = new Date(`${range.from}T00:00:00Z`); d <= new Date(`${range.to}T00:00:00Z`); d = new Date(d.getTime() + 86_400_000)) {
      const k = d.toISOString().slice(0, 10);
      days.set(k, { date: k, grossPoisha: 0, netPoisha: 0, count: 0 });
    }
    const mix = new Map<MixBucket, { method: MixBucket; count: number; amountPoisha: number }>(MIX_BUCKETS.map((m) => [m, { method: m, count: 0, amountPoisha: 0 }]));
    for (const t of sales) {
      const day = days.get(new Date(t.capturedAt!.getTime() + 6 * 3600_000).toISOString().slice(0, 10));
      if (day) {
        day.grossPoisha += n(t.amountPoisha);
        day.netPoisha += n(t.netPoisha);
        day.count++;
      }
      const m = mix.get(mixBucket(t))!;
      m.count++;
      m.amountPoisha += n(t.amountPoisha);
    }

    const [pendingCard, lastPayout, processing] = await Promise.all([
      this.d.db.transaction.aggregate({
        where: { merchantId, type: 'SALE', settlementCycle: 'T_PLUS_1', settlementId: null, state: { in: [...SETTLED_STATES] } },
        _sum: { netPoisha: true },
        _count: { _all: true },
      }),
      this.d.db.settlement.findFirst({ where: { merchantId, status: 'PAID' }, orderBy: { paidAt: 'desc' } }),
      this.d.db.settlement.count({ where: { merchantId, status: { in: ['PENDING', 'PROCESSING', 'FAILED'] } } }),
    ]);

    return {
      range,
      kpis: {
        grossPoisha: gross,
        netPoisha: net,
        feesPoisha: fees,
        refundsPoisha: refundTotal,
        salesCount: sales.length,
        refundCount: refunds._count._all,
        failedCount: failed,
        averageTicketPoisha: sales.length ? Math.round(gross / sales.length) : 0,
      },
      series: [...days.values()],
      paymentMix: [...mix.values()],
      settlement: {
        pendingCardNetPoisha: n(pendingCard._sum.netPoisha),
        pendingCardCount: pendingCard._count._all,
        nextPayout: 'T+1 (next business day, BEFTN)',
        lastPayout: lastPayout && { id: lastPayout.id, netPoisha: n(lastPayout.netPoisha), paidAt: lastPayout.paidAt, cycle: lastPayout.cycle, reference: lastPayout.payoutReference },
        openBatches: processing,
      },
    };
  }

  /** Acquirer clearing view: volume and fee split per switch rail, plus the QR incentive tracker. */
  async clearingSummary(range: Range, merchantId?: string) {
    const capturedAt = bounds(range);
    const where: Prisma.TransactionWhereInput = { type: 'SALE', state: { in: [...SETTLED_STATES] }, capturedAt, merchantId };
    const rows = await this.d.db.transaction.groupBy({
      by: ['switchRail'],
      where,
      _count: { _all: true },
      _sum: { amountPoisha: true, feePoisha: true, vatPoisha: true, netPoisha: true, interchangePoisha: true, schemeFeePoisha: true },
    });
    const bySwitch = rows.map((r) => {
      const mdr = n(r._sum.feePoisha);
      const interchange = n(r._sum.interchangePoisha);
      const scheme = n(r._sum.schemeFeePoisha);
      return {
        switchRail: r.switchRail,
        count: r._count._all,
        grossPoisha: n(r._sum.amountPoisha),
        mdrPoisha: mdr,
        interchangePoisha: interchange,
        schemeFeePoisha: scheme,
        acquirerMarginPoisha: mdr - interchange - scheme,
        vatPoisha: n(r._sum.vatPoisha),
        netToMerchantsPoisha: n(r._sum.netPoisha),
      };
    });
    const incentive = await this.d.db.transaction.aggregate({
      where: { ...where, rail: 'BANGLA_QR', qrIncentiveEligible: true },
      _count: { _all: true },
      _sum: { amountPoisha: true },
    });
    const qrAll = await this.d.db.transaction.aggregate({ where: { ...where, rail: 'BANGLA_QR' }, _count: { _all: true }, _sum: { amountPoisha: true } });
    const eligibleGross = n(incentive._sum.amountPoisha);
    const inc = qrIncentive(eligibleGross);
    const unsettled = await this.d.db.transaction.aggregate({
      where: { type: 'SALE', settlementCycle: 'T_PLUS_1', settlementId: null, state: { in: [...SETTLED_STATES] }, merchantId },
      _count: { _all: true },
      _sum: { amountPoisha: true, netPoisha: true },
    });
    return {
      range,
      bySwitch,
      totals: bySwitch.reduce(
        (a, r) => ({
          count: a.count + r.count,
          grossPoisha: a.grossPoisha + r.grossPoisha,
          mdrPoisha: a.mdrPoisha + r.mdrPoisha,
          interchangePoisha: a.interchangePoisha + r.interchangePoisha,
          schemeFeePoisha: a.schemeFeePoisha + r.schemeFeePoisha,
          acquirerMarginPoisha: a.acquirerMarginPoisha + r.acquirerMarginPoisha,
          vatPoisha: a.vatPoisha + r.vatPoisha,
          netToMerchantsPoisha: a.netToMerchantsPoisha + r.netToMerchantsPoisha,
        }),
        { count: 0, grossPoisha: 0, mdrPoisha: 0, interchangePoisha: 0, schemeFeePoisha: 0, acquirerMarginPoisha: 0, vatPoisha: 0, netToMerchantsPoisha: 0 },
      ),
      pendingClearing: { count: unsettled._count._all, grossPoisha: n(unsettled._sum.amountPoisha), netPoisha: n(unsettled._sum.netPoisha) },
      qrIncentive: {
        thresholdPoisha: 200_000,
        qrCount: qrAll._count._all,
        qrGrossPoisha: n(qrAll._sum.amountPoisha),
        eligibleCount: incentive._count._all,
        eligibleGrossPoisha: eligibleGross,
        acquirerIncentivePoisha: inc.acquirer,
        issuerIncentivePoisha: inc.issuer,
      },
    };
  }

  /** Recent sales declined by the velocity rules, grouped per terminal, for the risk monitor. */
  async velocityAlerts(sinceHours = 24) {
    const since = new Date(Date.now() - sinceHours * 3600_000);
    const rows = await this.d.db.transaction.findMany({
      where: { state: 'FAILED', failureReason: { startsWith: 'VELOCITY_' }, initiatedAt: { gte: since } },
      include: { terminal: { select: { tid: true, label: true, status: true } }, merchant: { select: { mid: true, tradeName: true } } },
      orderBy: { initiatedAt: 'desc' },
      take: 500,
    });
    const byTerminal = new Map<string, { terminalId: string; tid: string; label: string | null; terminalStatus: string; merchant: string; mid: string; count: number; rules: Record<string, number>; lastAt: Date }>();
    for (const r of rows) {
      const e =
        byTerminal.get(r.terminalId) ??
        byTerminal
          .set(r.terminalId, { terminalId: r.terminalId, tid: r.terminal.tid, label: r.terminal.label, terminalStatus: r.terminal.status, merchant: r.merchant.tradeName, mid: r.merchant.mid, count: 0, rules: {}, lastAt: r.initiatedAt })
          .get(r.terminalId)!;
      e.count++;
      e.rules[r.failureReason!] = (e.rules[r.failureReason!] ?? 0) + 1;
    }
    return { sinceHours, alerts: [...byTerminal.values()].sort((a, b) => b.count - a.count) };
  }

  /** Transaction statement for a merchant (CSV): one row per sale / refund in the range. */
  async transactionsCsv(merchantId: string, range: Range): Promise<string> {
    const rows = await this.d.db.transaction.findMany({
      where: { merchantId, initiatedAt: bounds(range) },
      include: { terminal: { select: { tid: true } } },
      orderBy: { initiatedAt: 'asc' },
    });
    return toCsv([
      ['Date (UTC)', 'Type', 'Method', 'Scheme', 'Wallet', 'Switch', 'Card', 'TID', 'RRN', 'Auth code', 'State', 'Response', 'Gross (BDT)', 'MDR (BDT)', 'VAT (BDT)', 'Net (BDT)', 'Settlement'],
      ...rows.map((t) => [
        t.initiatedAt.toISOString(),
        t.type,
        t.paymentMethod,
        t.scheme ?? '',
        t.walletType ?? '',
        t.switchRail ?? '',
        t.maskedPan ?? '',
        t.terminal.tid,
        t.rrn ?? '',
        t.authCode ?? '',
        t.state,
        t.responseCode ?? '',
        taka(n(t.amountPoisha)),
        taka(n(t.feePoisha)),
        taka(n(t.vatPoisha)),
        taka(n(t.netPoisha)),
        t.settlementId ?? '',
      ]),
    ]);
  }

  /** Settlement statement (CSV): payouts in the range with fee and VAT totals. */
  async settlementStatementCsv(merchantId: string, range: Range): Promise<string> {
    const rows = await this.d.db.settlement.findMany({
      where: { merchantId, businessDate: { gte: new Date(`${range.from}T00:00:00Z`), lte: new Date(`${range.to}T00:00:00Z`) } },
      include: { settlementAccount: { select: { accountNumberMasked: true, bankName: true, mfsProvider: true } } },
      orderBy: { businessDate: 'asc' },
    });
    return toCsv([
      ['Business date', 'Cycle', 'Status', 'Transactions', 'Gross (BDT)', 'Refunds (BDT)', 'MDR (BDT)', 'VAT (BDT)', 'Net paid (BDT)', 'Account', 'Payout reference', 'Paid at (UTC)'],
      ...rows.map((s) => [
        s.businessDate.toISOString().slice(0, 10),
        s.cycle,
        s.status,
        s.txnCount,
        taka(n(s.grossPoisha)),
        taka(n(s.refundPoisha)),
        taka(n(s.feePoisha)),
        taka(n(s.vatPoisha)),
        taka(n(s.netPoisha)),
        `${s.settlementAccount.bankName ?? s.settlementAccount.mfsProvider ?? ''} ${s.settlementAccount.accountNumberMasked}`.trim(),
        s.payoutReference ?? '',
        s.paidAt?.toISOString() ?? '',
      ]),
    ]);
  }
}
