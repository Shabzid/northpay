'use client';

import { ArrowRight, Play } from 'lucide-react';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { Dl, Empty, ErrorNote, Kpi, Loading, PageHeader } from '@/components/ui/states';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { adminApi } from '@/lib/api';
import { addDays, dhakaDate, formatBDT, formatCount, formatDate } from '@/lib/format';
import { SWITCH_LABEL } from '@/lib/payments';
import { useLoad, usePortal } from '@/lib/portal';

const SPLIT = [
  { key: 'interchangePoisha', label: 'Interchange (issuer)', color: '#0891b2' },
  { key: 'schemeFeePoisha', label: 'Scheme / switch fee', color: '#7e3af2' },
  { key: 'acquirerMarginPoisha', label: 'Acquirer margin', color: '#0869f6' },
  { key: 'vatPoisha', label: 'VAT (NBR)', color: '#d97706' },
] as const;

export default function ClearingPage() {
  const { t, money, range, lang, toast, refresh } = usePortal();
  const data = useLoad(() => adminApi.clearing(range.from, range.to), [range.from, range.to]);
  const [runOpen, setRunOpen] = useState(false);
  const d = data.data;
  const cardRows = d?.bySwitch.filter((r) => r.switchRail !== 'CASH_LOCAL') ?? [];

  return (
    <>
      <PageHeader
        title={t('nav.clearing')}
        subtitle={`${formatDate(range.from, lang)} – ${formatDate(range.to, lang)} · captured sales by switch`}
        actions={
          <Button variant="primary" onClick={() => setRunOpen(true)}>
            <Play size={14} /> Run Clearing Batch
          </Button>
        }
      />
      {data.error && <ErrorNote onRetry={data.reload}>{data.error}</ErrorNote>}
      {!d ? (
        <Loading />
      ) : (
        <div className="space-y-6">
          <Pipeline pending={d.pendingClearing} cleared={d.totals.count} money={money} lang={lang} />

          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Kpi label="Gross processed" value={money(d.totals.grossPoisha)} sub={`${formatCount(d.totals.count, lang)} sales`} />
            <Kpi label="MDR collected" value={money(d.totals.mdrPoisha)} sub={`+ VAT ${money(d.totals.vatPoisha)}`} />
            <Kpi label="Acquirer margin" value={money(d.totals.acquirerMarginPoisha)} sub="MDR − interchange − scheme fees" />
            <Kpi label="Net to merchants" value={money(d.totals.netToMerchantsPoisha)} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader title="Fee split by switch" subtitle="Where each Taka of MDR goes: issuer interchange, scheme / NPSB fee, NorthPay margin, and VAT." />
              <CardBody>
                {cardRows.length === 0 ? (
                  <Empty>No card or QR sales in this period.</Empty>
                ) : (
                  <>
                    <div className="mb-3 flex flex-wrap gap-4 text-xs text-ink-muted">
                      {SPLIT.map((s) => (
                        <span key={s.key} className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} /> {s.label}
                        </span>
                      ))}
                    </div>
                    <div className="h-64" role="img" aria-label="Stacked fee split per switch">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={cardRows.map((r) => ({ name: SWITCH_LABEL[r.switchRail].replace(' (Bangladesh Bank)', ''), ...Object.fromEntries(SPLIT.map((s) => [s.key, Math.max(r[s.key], 0) / 100])) }))} layout="vertical" margin={{ left: 8, right: 16 }}>
                          <CartesianGrid stroke="#e5e7eb" horizontal={false} />
                          <XAxis type="number" tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
                          <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11, fill: '#374151' }} axisLine={false} tickLine={false} />
                          <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e5e7eb', fontSize: 12 }} formatter={(v, k) => [formatBDT(Math.round(Number(v) * 100), { lang }), SPLIT.find((s) => s.key === k)?.label ?? String(k)]} />
                          {SPLIT.map((s, i) => (
                            <Bar key={s.key} dataKey={s.key} stackId="fees" fill={s.color} radius={i === SPLIT.length - 1 ? [0, 3, 3, 0] : 0} />
                          ))}
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </>
                )}
              </CardBody>
            </Card>
            <QrIncentive d={d.qrIncentive} money={money} lang={lang} />
          </div>

          <Card>
            <CardHeader title="Per-switch settlement file" />
            <Table>
              <thead>
                <tr>
                  <Th>Switch</Th>
                  <Th align="right">Sales</Th>
                  <Th align="right">Gross</Th>
                  <Th align="right">MDR</Th>
                  <Th align="right">Interchange</Th>
                  <Th align="right">Scheme fee</Th>
                  <Th align="right">Margin</Th>
                  <Th align="right">VAT</Th>
                  <Th align="right">Net to merchants</Th>
                </tr>
              </thead>
              <tbody>
                {d.bySwitch.map((r) => (
                  <Tr key={r.switchRail}>
                    <Td className="font-medium">{SWITCH_LABEL[r.switchRail]}</Td>
                    <Td align="right">{formatCount(r.count, lang)}</Td>
                    <Td align="right">{money(r.grossPoisha)}</Td>
                    <Td align="right">{money(r.mdrPoisha)}</Td>
                    <Td align="right">{money(r.interchangePoisha)}</Td>
                    <Td align="right">{money(r.schemeFeePoisha)}</Td>
                    <Td align="right" className={r.acquirerMarginPoisha < 0 ? 'text-danger' : undefined}>{money(r.acquirerMarginPoisha)}</Td>
                    <Td align="right">{money(r.vatPoisha)}</Td>
                    <Td align="right" className="font-medium">{money(r.netToMerchantsPoisha)}</Td>
                  </Tr>
                ))}
                <Tr className="bg-surface-sidebar font-semibold">
                  <Td>Total</Td>
                  <Td align="right">{formatCount(d.totals.count, lang)}</Td>
                  <Td align="right">{money(d.totals.grossPoisha)}</Td>
                  <Td align="right">{money(d.totals.mdrPoisha)}</Td>
                  <Td align="right">{money(d.totals.interchangePoisha)}</Td>
                  <Td align="right">{money(d.totals.schemeFeePoisha)}</Td>
                  <Td align="right">{money(d.totals.acquirerMarginPoisha)}</Td>
                  <Td align="right">{money(d.totals.vatPoisha)}</Td>
                  <Td align="right">{money(d.totals.netToMerchantsPoisha)}</Td>
                </Tr>
              </tbody>
            </Table>
          </Card>
        </div>
      )}
      {runOpen && (
        <RunDialog
          onClose={() => setRunOpen(false)}
          onDone={(msg) => {
            toast(msg);
            setRunOpen(false);
            refresh();
          }}
        />
      )}
    </>
  );
}

function Pipeline({ pending, cleared, money, lang }: { pending: { count: number; grossPoisha: number; netPoisha: number }; cleared: number; money: (p: number) => string; lang: 'en' | 'bn' }) {
  const steps = [
    { title: 'Captured', body: `${formatCount(cleared, lang)} sales in period` },
    { title: 'Awaiting clearing', body: `${formatCount(pending.count, lang)} card sales · ${money(pending.grossPoisha)}`, highlight: pending.count > 0 },
    { title: 'Cleared with switches', body: 'VisaNet · Banknet · UnionPay · NPSB' },
    { title: 'Paid out', body: 'Cards T+1 BEFTN · QR instant' },
  ];
  return (
    <Card>
      <CardBody className="flex flex-wrap items-stretch gap-2">
        {steps.map((s, i) => (
          <div key={s.title} className="flex flex-1 items-center gap-2">
            <div className={`flex-1 rounded-md border px-4 py-3 ${s.highlight ? 'border-warning/40 bg-warning/5' : 'border-line bg-surface-sidebar'}`}>
              <div className="text-xs font-semibold text-ink">{s.title}</div>
              <div className="mt-0.5 text-xs text-ink-muted">{s.body}</div>
            </div>
            {i < steps.length - 1 && <ArrowRight size={14} className="shrink-0 text-ink-faint" />}
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

function QrIncentive({ d, money, lang }: { d: { thresholdPoisha: number; qrCount: number; qrGrossPoisha: number; eligibleCount: number; eligibleGrossPoisha: number; acquirerIncentivePoisha: number; issuerIncentivePoisha: number }; money: (p: number) => string; lang: 'en' | 'bn' }) {
  const share = d.qrCount ? d.eligibleCount / d.qrCount : 0;
  return (
    <Card>
      <CardHeader title="Bangla QR Incentive Tracker" subtitle={`Bangladesh Bank P2M incentive on payments up to ${money(d.thresholdPoisha)}`} />
      <CardBody>
        <div className="text-xs text-ink-muted">Eligible payments</div>
        <div className="mt-1 text-2xl font-semibold tabular-nums">
          {formatCount(d.eligibleCount, lang)} <span className="text-sm font-normal text-ink-muted">of {formatCount(d.qrCount, lang)}</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-muted">
          <div className="h-full rounded-full bg-brand" style={{ width: `${share * 100}%` }} />
        </div>
        <div className="mt-4">
          <Dl
            rows={[
              ['Eligible value', money(d.eligibleGrossPoisha)],
              ['All Bangla QR value', money(d.qrGrossPoisha)],
              ['Acquirer incentive (0.10%)', money(d.acquirerIncentivePoisha)],
              ['Issuer incentive (0.20%)', money(d.issuerIncentivePoisha)],
              ['Claim total', <span key="c" className="text-base">{money(d.acquirerIncentivePoisha + d.issuerIncentivePoisha)}</span>],
            ]}
          />
        </div>
      </CardBody>
    </Card>
  );
}

function RunDialog({ onClose, onDone }: { onClose: () => void; onDone: (msg: string) => void }) {
  const [date, setDate] = useState(addDays(dhakaDate(), -1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await adminApi.runClearing(date));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title="Run clearing batch"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy || !date} onClick={run}>
            <Play size={14} /> Run for {date}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-ink-muted">Clears every captured, unsettled card sale up to the end of this business date (Asia/Dhaka), nets refunds, posts the ledger journals and sends BEFTN payouts. Running twice for the same date is safe.</p>
        <Field label="Business date">
          <Input type="date" value={date} max={dhakaDate()} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
