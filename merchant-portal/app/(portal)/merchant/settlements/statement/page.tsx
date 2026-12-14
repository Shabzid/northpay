'use client';

import { Printer } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Wordmark } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { Loading } from '@/components/ui/states';
import { merchantApi } from '@/lib/api';
import { formatBDT, formatDate, formatDateTime } from '@/lib/format';
import { useLoad } from '@/lib/portal';

export default function StatementPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Statement />
    </Suspense>
  );
}

/** Printable settlement statement: "Save as PDF" from the print dialog gives the PDF statement. */
function Statement() {
  const params = useSearchParams();
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const data = useLoad(() => Promise.all([merchantApi.me(), merchantApi.settlements()]), []);
  if (!data.data) return <Loading />;
  const [m, all] = data.data;
  const rows = all.filter((s) => s.businessDate.slice(0, 10) >= from && s.businessDate.slice(0, 10) <= to).sort((a, b) => a.businessDate.localeCompare(b.businessDate));
  const sum = (f: (s: (typeof rows)[number]) => number) => rows.reduce((a, s) => a + f(s), 0);
  const acct = m.settlementAccounts?.[0];

  return (
    <div className="mx-auto max-w-3xl bg-white text-sm">
      <div className="mb-6 flex justify-end gap-2 print:hidden">
        <Button onClick={() => history.back()}>Back</Button>
        <Button variant="primary" onClick={() => window.print()}>
          <Printer size={14} /> Print / Save as PDF
        </Button>
      </div>
      <div className="flex items-start justify-between border-b-2 border-ink pb-4">
        <div>
          <Wordmark className="h-8" />
          <div className="mt-1 text-xs text-ink-muted">Merchant settlement statement</div>
        </div>
        <div className="text-right text-xs">
          <div className="font-semibold">{m.legalName}</div>
          <div>MID {m.mid}</div>
          <div>
            {m.addressLine}, {m.city}
          </div>
          <div>TIN {m.tinNo} · BIN {m.binNo ?? '—'}</div>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-4 text-xs">
        <div>
          <div className="text-ink-muted">Period</div>
          <div className="font-medium">
            {formatDate(from)} – {formatDate(to)} (Asia/Dhaka)
          </div>
        </div>
        <div className="text-right">
          <div className="text-ink-muted">Payout account</div>
          <div className="font-medium">{acct ? `${acct.bankName ?? acct.mfsProvider} · ${acct.accountNumberMasked}` : '—'}</div>
        </div>
      </div>
      <table className="mt-6 w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-ink text-left">
            <th className="py-1.5">Date</th>
            <th>Cycle</th>
            <th className="text-right">Txns</th>
            <th className="text-right">Gross</th>
            <th className="text-right">Refunds</th>
            <th className="text-right">MDR</th>
            <th className="text-right">VAT</th>
            <th className="text-right">Net</th>
            <th className="pl-3">Reference</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id} className="border-b border-line tabular-nums">
              <td className="py-1.5">{s.businessDate.slice(0, 10)}</td>
              <td>{s.cycle === 'T_PLUS_1' ? 'T+1' : 'Instant'}</td>
              <td className="text-right">{s.txnCount}</td>
              <td className="text-right">{formatBDT(s.grossPoisha)}</td>
              <td className="text-right">{formatBDT(s.refundPoisha)}</td>
              <td className="text-right">{formatBDT(s.feePoisha)}</td>
              <td className="text-right">{formatBDT(s.vatPoisha)}</td>
              <td className="text-right font-medium">{formatBDT(s.netPoisha)}</td>
              <td className="pl-3 font-mono">{s.payoutReference ?? '—'}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-ink font-semibold tabular-nums">
            <td className="py-2" colSpan={2}>
              Total
            </td>
            <td className="text-right">{sum((s) => s.txnCount)}</td>
            <td className="text-right">{formatBDT(sum((s) => s.grossPoisha))}</td>
            <td className="text-right">{formatBDT(sum((s) => s.refundPoisha))}</td>
            <td className="text-right">{formatBDT(sum((s) => s.feePoisha))}</td>
            <td className="text-right">{formatBDT(sum((s) => s.vatPoisha))}</td>
            <td className="text-right">{formatBDT(sum((s) => s.netPoisha))}</td>
            <td />
          </tr>
        </tfoot>
      </table>
      <p className="mt-6 text-[11px] text-ink-muted">
        VAT is charged at 15% on the merchant discount rate (MDR) under the VAT and Supplementary Duty Act 2012. Cash sales are recorded for reporting only and are not settled. Generated {formatDateTime(new Date().toISOString())}.
      </p>
    </div>
  );
}
