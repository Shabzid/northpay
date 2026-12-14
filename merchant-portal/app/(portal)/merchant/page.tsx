'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { GrossNetChart } from '@/components/charts/gross-net';
import { PaymentMix } from '@/components/charts/payment-mix';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dl, Empty, ErrorNote, Kpi, Loading, PageHeader } from '@/components/ui/states';
import { merchantApi } from '@/lib/api';
import { formatCount, formatDate, formatDateTime } from '@/lib/format';
import { lifecycle, methodLabel } from '@/lib/payments';
import { useLoad, usePortal } from '@/lib/portal';

export default function MerchantOverview() {
  const { t, money, range, lang } = usePortal();
  const dash = useLoad(() => merchantApi.dashboard(range.from, range.to), [range.from, range.to]);
  const recent = useLoad(() => merchantApi.transactions({ from: range.from, to: range.to, limit: 8 }), [range.from, range.to]);
  const d = dash.data;

  return (
    <>
      <PageHeader title={t('nav.overview')} subtitle={`${formatDate(range.from, lang)} – ${formatDate(range.to, lang)} · Asia/Dhaka`} />
      {dash.error && <ErrorNote onRetry={dash.reload}>{dash.error}</ErrorNote>}
      {!d ? (
        <Loading />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label={t('kpi.gross')} value={money(d.kpis.grossPoisha)} sub={`${t('kpi.refunds')} ${money(d.kpis.refundsPoisha)}`} />
            <Kpi label={t('kpi.net')} value={money(d.kpis.netPoisha)} sub={`${t('kpi.fees')} ${money(d.kpis.feesPoisha)}`} />
            <Kpi label={t('kpi.count')} value={formatCount(d.kpis.salesCount, lang)} sub={`${formatCount(d.kpis.failedCount, lang)} ${t('kpi.failed')}`} />
            <Kpi label={t('kpi.avg')} value={money(d.kpis.averageTicketPoisha)} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader title={t('chart.grossNet')} />
              <CardBody>
                <GrossNetChart series={d.series} lang={lang} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title={t('chart.mix')} subtitle="Cards, wallets (CDCVM), Bangla QR and cash" />
              <CardBody>
                <PaymentMix mix={d.paymentMix} lang={lang} />
              </CardBody>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Card>
              <CardHeader title={t('settle.title')} action={<Link href="/merchant/settlements" className="text-xs font-medium text-brand">{t('action.viewAll')}</Link>} />
              <CardBody>
                <div className="text-xs text-ink-muted">{t('settle.pending')}</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">{money(d.settlement.pendingCardNetPoisha)}</div>
                <div className="mt-1 text-xs text-ink-muted">{formatCount(d.settlement.pendingCardCount, lang)} card sales · Bangla QR settles instantly</div>
                <div className="mt-4">
                  <Dl
                    rows={[
                      [t('settle.next'), d.settlement.nextPayout],
                      [t('settle.last'), d.settlement.lastPayout ? money(d.settlement.lastPayout.netPoisha) : '—'],
                      ['Paid', d.settlement.lastPayout?.paidAt ? formatDateTime(d.settlement.lastPayout.paidAt, lang) : '—'],
                      ['Reference', <span key="r" className="font-mono text-xs">{d.settlement.lastPayout?.reference ?? '—'}</span>],
                    ]}
                  />
                </div>
              </CardBody>
            </Card>
            <Card className="xl:col-span-2">
              <CardHeader
                title={t('recent.title')}
                action={
                  <Link href="/merchant/transactions" className="inline-flex items-center gap-1 text-xs font-medium text-brand">
                    {t('action.viewAll')} <ArrowRight size={12} />
                  </Link>
                }
              />
              {!recent.data ? (
                <Loading />
              ) : recent.data.items.length === 0 ? (
                <Empty>{t('empty.none')}</Empty>
              ) : (
                <ul className="divide-y divide-line">
                  {recent.data.items.map((x) => {
                    const lc = lifecycle(x);
                    return (
                      <li key={x.id}>
                        <Link href={`/merchant/transactions?id=${x.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-surface-muted/60">
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium text-ink">{methodLabel(x)}</div>
                            <div className="text-xs text-ink-muted">{formatDateTime(x.initiatedAt, lang)}</div>
                          </div>
                          <Badge tone={lc.tone}>{lc.label}</Badge>
                          <div className="w-32 text-right text-sm font-medium tabular-nums">{money(x.type === 'REFUND' ? -x.amountPoisha : x.amountPoisha)}</div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
