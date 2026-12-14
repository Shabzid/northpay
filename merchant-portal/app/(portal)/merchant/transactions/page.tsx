'use client';

import { Download, Search } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { ReceiptDrawer } from '@/components/merchant/receipt-drawer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Chips } from '@/components/ui/segmented';
import { Empty, ErrorNote, Loading, PageHeader } from '@/components/ui/states';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { merchantApi } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import { SWITCH_LABEL, lifecycle, methodLabel } from '@/lib/payments';
import { useLoad, usePortal } from '@/lib/portal';
import type { Transaction } from '@/lib/types';

const METHODS = ['', 'VISA', 'MASTERCARD', 'TAKAPAY', 'UNIONPAY', 'WALLETS', 'BANGLA_QR', 'PAYMENT_LINK', 'CASH'] as const;
type Method = (typeof METHODS)[number];
const METHOD_LABEL: Record<Method, string> = { '': 'All', VISA: 'Visa', MASTERCARD: 'Mastercard', TAKAPAY: 'TakaPay', UNIONPAY: 'UnionPay', WALLETS: 'Wallets', BANGLA_QR: 'Bangla QR', PAYMENT_LINK: 'Payment links', CASH: 'Cash' };

export default function TransactionsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Transactions />
    </Suspense>
  );
}

function Transactions() {
  const params = useSearchParams();
  const router = useRouter();
  const { t, money, range, lang, toast } = usePortal();
  const [method, setMethod] = useState<Method>('');
  const [state, setState] = useState('');
  const [q, setQ] = useState(params.get('q') ?? '');
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [extra, setExtra] = useState<Transaction[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Transaction | null>(null);

  const page = useLoad(() => merchantApi.transactions({ from: range.from, to: range.to, method: method || undefined, state: state || undefined, q: query || undefined, limit: 50 }), [range.from, range.to, method, state, query]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset pagination when the first page changes
    setExtra([]);
    setCursor(page.data?.nextCursor ?? null);
  }, [page.data]);

  // Deep link from the overview / search: ?id=<txn>
  const linkId = params.get('id');
  useEffect(() => {
    if (!linkId) return;
    merchantApi.transaction(linkId).then(setSelected, () => undefined);
  }, [linkId]);

  const rows = [...(page.data?.items ?? []), ...extra];
  const loadMore = async () => {
    if (!cursor) return;
    const next = await merchantApi.transactions({ from: range.from, to: range.to, method: method || undefined, state: state || undefined, q: query || undefined, limit: 50, cursor });
    setExtra((e) => [...e, ...next.items]);
    setCursor(next.nextCursor);
  };
  const closeDrawer = () => {
    setSelected(null);
    if (linkId) router.replace('/merchant/transactions');
  };

  return (
    <>
      <PageHeader
        title={t('nav.transactions')}
        subtitle={`${formatDate(range.from, lang)} – ${formatDate(range.to, lang)}`}
        actions={
          <Button onClick={() => merchantApi.exportTransactionsCsv(range.from, range.to).then(() => toast('CSV downloaded'), (e: Error) => toast(e.message, 'danger'))}>
            <Download size={14} /> {t('action.export')}
          </Button>
        }
      />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <Chips value={method} onChange={setMethod} options={METHODS.map((m) => ({ value: m, label: m === '' ? t('filter.all') : m === 'WALLETS' ? t('filter.wallets') : METHOD_LABEL[m] }))} />
          <div className="ml-auto flex items-center gap-2">
            <Select aria-label="Status" className="h-8 w-40" value={state} onChange={(e) => setState(e.target.value)}>
              <option value="">Any status</option>
              <option value="CAPTURED">Captured</option>
              <option value="INITIATED">Pending</option>
              <option value="REFUNDED">Refunded</option>
              <option value="VOIDED">Voided</option>
              <option value="FAILED">Declined / failed</option>
            </Select>
            <form
              className="relative"
              onSubmit={(e) => {
                e.preventDefault();
                setQuery(q.trim());
              }}
            >
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint" />
              <Input aria-label="Search transactions" className="h-8 w-56 pl-8" placeholder="Last 4, RRN, auth code" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => setQuery(q.trim())} />
            </form>
          </div>
        </div>
        {page.error && (
          <div className="p-4">
            <ErrorNote onRetry={page.reload}>{page.error}</ErrorNote>
          </div>
        )}
        {page.loading && !page.data ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty>{t('empty.none')}</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Method</Th>
                <Th>Status</Th>
                <Th>RRN</Th>
                <Th>Switch</Th>
                <Th align="right">Amount</Th>
                <Th align="right">Net</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => {
                const lc = lifecycle(x);
                return (
                  <Tr key={x.id} onClick={() => setSelected(x)}>
                    <Td className="whitespace-nowrap text-ink-muted">{formatDateTime(x.initiatedAt, lang)}</Td>
                    <Td className="font-medium">{methodLabel(x)}</Td>
                    <Td>
                      <Badge tone={lc.tone}>{lc.label}</Badge>
                    </Td>
                    <Td className="font-mono text-xs text-ink-muted">{x.rrn ?? '—'}</Td>
                    <Td className="whitespace-nowrap text-xs text-ink-muted">{x.switchRail ? SWITCH_LABEL[x.switchRail] : '—'}</Td>
                    <Td align="right" className="font-medium">{money(x.type === 'REFUND' ? -x.amountPoisha : x.amountPoisha)}</Td>
                    <Td align="right" className="text-ink-muted">{x.netPoisha !== null ? money(x.netPoisha) : '—'}</Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
        {cursor && (
          <div className="flex justify-center p-4">
            <Button size="sm" onClick={loadMore}>
              Load more
            </Button>
          </div>
        )}
      </Card>
      <ReceiptDrawer
        txn={selected}
        onClose={closeDrawer}
        onChanged={() => {
          closeDrawer();
          page.reload();
        }}
      />
    </>
  );
}
