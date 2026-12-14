'use client';

import { Download, FileText } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Empty, ErrorNote, Kpi, Loading, PageHeader } from '@/components/ui/states';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { merchantApi } from '@/lib/api';
import { formatCount, formatDate, formatDateTime } from '@/lib/format';
import { useLoad, usePortal } from '@/lib/portal';
import type { Settlement } from '@/lib/types';

const statusTone = (s: Settlement['status']): 'success' | 'danger' | 'pending' => (s === 'PAID' ? 'success' : s === 'FAILED' ? 'danger' : 'pending');

export default function SettlementsPage() {
  const { t, money, range, lang, toast } = usePortal();
  const all = useLoad(() => merchantApi.settlements(), []);
  const rows = (all.data ?? []).filter((s) => s.businessDate.slice(0, 10) >= range.from && s.businessDate.slice(0, 10) <= range.to);
  const card = rows.filter((s) => s.cycle === 'T_PLUS_1');
  const sum = (f: (s: Settlement) => number) => rows.reduce((a, s) => a + f(s), 0);

  return (
    <>
      <PageHeader
        title={t('nav.settlements')}
        subtitle="Cards pay out T+1 by BEFTN; Bangla QR settles instantly through NPSB; cash stays in your drawer."
        actions={
          <>
            <Button onClick={() => merchantApi.exportStatementCsv(range.from, range.to).then(() => toast('Statement CSV downloaded'), (e: Error) => toast(e.message, 'danger'))}>
              <Download size={14} /> {t('action.export')}
            </Button>
            <Link href={`/merchant/settlements/statement?from=${range.from}&to=${range.to}`}>
              <Button variant="primary">
                <FileText size={14} /> {t('action.exportPdf')}
              </Button>
            </Link>
          </>
        }
      />
      {all.error && <ErrorNote onRetry={all.reload}>{all.error}</ErrorNote>}
      {!all.data ? (
        <Loading />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Paid out (net)" value={money(sum((s) => (s.status === 'PAID' ? s.netPoisha : 0)))} sub={`${formatCount(rows.filter((s) => s.status === 'PAID').length, lang)} payouts`} />
            <Kpi label="Gross settled" value={money(sum((s) => s.grossPoisha))} />
            <Kpi label="MDR + VAT" value={money(sum((s) => s.feePoisha + s.vatPoisha))} />
            <Kpi label="Card batches (T+1)" value={formatCount(card.length, lang)} sub={`${formatCount(rows.length - card.length, lang)} instant QR settlements`} />
          </div>
          <Card>
            {rows.length === 0 ? (
              <Empty>{t('empty.none')}</Empty>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Business date</Th>
                    <Th>Cycle</Th>
                    <Th>Status</Th>
                    <Th align="right">Txns</Th>
                    <Th align="right">Gross</Th>
                    <Th align="right">Refunds</Th>
                    <Th align="right">MDR + VAT</Th>
                    <Th align="right">Net</Th>
                    <Th>Payout</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <Tr key={s.id}>
                      <Td className="whitespace-nowrap">{formatDate(s.businessDate.slice(0, 10), lang)}</Td>
                      <Td className="text-xs text-ink-muted">{s.cycle === 'T_PLUS_1' ? 'T+1 · BEFTN' : 'Instant · NPSB'}</Td>
                      <Td>
                        <Badge tone={statusTone(s.status)}>{s.status === 'PAID' ? 'Paid' : s.status === 'FAILED' ? 'Failed' : 'Processing'}</Badge>
                      </Td>
                      <Td align="right">{formatCount(s.txnCount, lang)}</Td>
                      <Td align="right">{money(s.grossPoisha)}</Td>
                      <Td align="right" className="text-ink-muted">{s.refundPoisha ? money(-s.refundPoisha) : '—'}</Td>
                      <Td align="right" className="text-ink-muted">{money(-(s.feePoisha + s.vatPoisha))}</Td>
                      <Td align="right" className="font-medium">{money(s.netPoisha)}</Td>
                      <Td className="text-xs">
                        <div className="font-mono">{s.payoutReference ?? '—'}</div>
                        <div className="text-ink-muted">{s.paidAt ? formatDateTime(s.paidAt, lang) : ''}</div>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
