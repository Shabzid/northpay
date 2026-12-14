'use client';

import { Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Chips } from '@/components/ui/segmented';
import { Dl, Empty, ErrorNote, Kpi, Loading, PageHeader } from '@/components/ui/states';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { adminApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatCount, formatDateTime, relativeTo } from '@/lib/format';
import type { Tone } from '@/lib/payments';
import { useLoad, usePortal } from '@/lib/portal';
import type { Dispute } from '@/lib/types';

const STATUS: Record<Dispute['status'], { label: string; tone: Tone }> = {
  OPEN: { label: 'Waiting on merchant', tone: 'pending' },
  RESPONDED: { label: 'Responded', tone: 'info' },
  WON: { label: 'Won', tone: 'success' },
  LOST: { label: 'Lost', tone: 'danger' },
  CLOSED: { label: 'Closed', tone: 'neutral' },
};

/** Ticks every 30 s so SLA countdowns stay current. */
function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function Sla({ d, now }: { d: Dispute; now: number }) {
  if (d.status !== 'OPEN') return <span className="text-xs text-ink-faint">—</span>;
  const left = new Date(d.respondBy).getTime() - now;
  const urgent = left < 24 * 3_600_000;
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium tabular-nums', left < 0 ? 'text-danger' : urgent ? 'text-warning-ink' : 'text-ink-muted')}>
      <Clock size={12} /> {left < 0 ? `Overdue ${relativeTo(d.respondBy, now).replace(' ago', '')}` : `${relativeTo(d.respondBy, now)} left`}
    </span>
  );
}

export default function DisputesPage() {
  const { t, money, lang, toast } = usePortal();
  const now = useNow();
  const list = useLoad(() => adminApi.disputes(), []);
  const [filter, setFilter] = useState<'ACTIVE' | 'ALL'>('ACTIVE');
  const [open, setOpen] = useState<Dispute | null>(null);
  const all = list.data ?? [];
  const rows = all
    .filter((d) => filter === 'ALL' || d.status === 'OPEN' || d.status === 'RESPONDED')
    .sort((a, b) => (a.status === 'OPEN' ? 0 : 1) - (b.status === 'OPEN' ? 0 : 1) || a.respondBy.localeCompare(b.respondBy));
  const openOnes = all.filter((d) => d.status === 'OPEN');

  return (
    <>
      <PageHeader title={t('nav.disputes')} subtitle="Card chargebacks and Bangla QR (NPSB) complaints, with response deadlines." />
      {list.error && <ErrorNote onRetry={list.reload}>{list.error}</ErrorNote>}
      <div className="mb-6 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi label="Open" value={formatCount(openOnes.length, lang)} />
        <Kpi label="Due within 24h" value={formatCount(openOnes.filter((d) => new Date(d.respondBy).getTime() - now < 86_400_000).length, lang)} />
        <Kpi label="Value at risk" value={money(all.filter((d) => d.status === 'OPEN' || d.status === 'RESPONDED').reduce((a, d) => a + d.amountPoisha, 0))} />
        <Kpi label="Won / lost" value={`${formatCount(all.filter((d) => d.status === 'WON').length, lang)} / ${formatCount(all.filter((d) => d.status === 'LOST').length, lang)}`} />
      </div>
      <Card>
        <div className="border-b border-line p-4">
          <Chips value={filter} onChange={setFilter} options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'ALL', label: 'All' }]} />
        </div>
        {!list.data ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty>No disputes.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Merchant</Th>
                <Th>Type</Th>
                <Th>Reason</Th>
                <Th>Status</Th>
                <Th>SLA</Th>
                <Th align="right">Amount</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <Tr key={d.id} onClick={() => setOpen(d)}>
                  <Td>
                    <div className="font-medium">{d.merchant?.tradeName ?? '—'}</div>
                    <div className="font-mono text-xs text-ink-muted">{d.merchant?.mid}</div>
                  </Td>
                  <Td className="text-xs">{d.rail === 'BANGLA_QR_NPSB' ? 'Bangla QR · NPSB' : 'Card chargeback'}</Td>
                  <Td className="max-w-72 text-xs">
                    <span className="font-mono">{d.reasonCode}</span> · {d.reason}
                  </Td>
                  <Td>
                    <Badge tone={STATUS[d.status].tone}>{STATUS[d.status].label}</Badge>
                  </Td>
                  <Td>
                    <Sla d={d} now={now} />
                  </Td>
                  <Td align="right" className="font-medium">{money(d.amountPoisha)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {open && (
        <ResolveDialog
          d={open}
          onClose={() => setOpen(null)}
          onDone={(o) => {
            toast(`Dispute marked ${o.toLowerCase()}`);
            setOpen(null);
            list.reload();
          }}
        />
      )}
    </>
  );
}

function ResolveDialog({ d, onClose, onDone }: { d: Dispute; onClose: () => void; onDone: (o: 'WON' | 'LOST' | 'CLOSED') => void }) {
  const { money, lang } = usePortal();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resolved = d.status === 'WON' || d.status === 'LOST' || d.status === 'CLOSED';
  const run = async (o: 'WON' | 'LOST' | 'CLOSED') => {
    setBusy(true);
    setError(null);
    try {
      await adminApi.resolveDispute(d.id, o);
      onDone(o);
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
      title={`${d.rail === 'BANGLA_QR_NPSB' ? 'NPSB complaint' : 'Chargeback'} · ${d.reasonCode}`}
      width="max-w-lg"
      footer={
        resolved ? (
          <Button onClick={onClose}>Close</Button>
        ) : (
          <>
            <Button disabled={busy} onClick={() => run('CLOSED')}>
              Close (no action)
            </Button>
            <Button variant="danger-outline" disabled={busy} onClick={() => run('LOST')}>
              Merchant lost
            </Button>
            <Button variant="primary" disabled={busy} onClick={() => run('WON')}>
              Merchant won
            </Button>
          </>
        )
      }
    >
      <Dl
        rows={[
          ['Merchant', d.merchant?.tradeName ?? '—'],
          ['Amount', money(d.amountPoisha)],
          ['Reason', d.reason],
          ['Original sale', `${formatDateTime(d.transaction?.capturedAt, lang)} · RRN ${d.transaction?.rrn ?? '—'}`],
          ['Card', d.transaction?.maskedPan ?? '—'],
          ['Respond by', formatDateTime(d.respondBy, lang)],
        ]}
      />
      <div className="mt-4">
        <div className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Merchant response</div>
        <p className="mt-1 text-sm">{d.merchantResponse ?? <span className="text-ink-muted">No response yet.</span>}</p>
      </div>
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
    </Dialog>
  );
}
