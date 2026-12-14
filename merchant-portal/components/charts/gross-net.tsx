'use client';

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatBDT, formatDate, type Lang } from '@/lib/format';
import type { Dashboard } from '@/lib/types';

const GROSS = '#0869f6'; // brand blue
const NET = '#0d9488'; // teal, dashed, so the blue gross line shows through

export function GrossNetChart({ series, lang }: { series: Dashboard['series']; lang: Lang }) {
  const data = series.map((s) => ({ date: s.date, gross: s.grossPoisha / 100, net: s.netPoisha / 100, count: s.count }));
  return (
    <div className="h-72" role="img" aria-label="Daily gross and net sales">
      <div className="mb-2 flex gap-4 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ background: GROSS }} /> Gross
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0 w-3 border-t-2 border-dashed" style={{ borderColor: NET }} /> Net (after MDR, VAT, refunds)
        </span>
      </div>
      <ResponsiveContainer width="100%" height="90%">
        <AreaChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="g-gross" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={GROSS} stopOpacity={0.18} />
              <stop offset="100%" stopColor={GROSS} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#e5e7eb" vertical={false} />
          <XAxis dataKey="date" tickFormatter={(d: string) => formatDate(d, lang).slice(0, 6)} tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis tickFormatter={(v: number) => (v >= 100_000 ? `${(v / 100_000).toFixed(1)}L` : v >= 1_000 ? `${Math.round(v / 1_000)}k` : String(v))} tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} width={44} />
          <Tooltip
            cursor={{ stroke: '#9ca3af', strokeDasharray: '3 3' }}
            contentStyle={{ borderRadius: 8, border: '1px solid #e5e7eb', fontSize: 12 }}
            labelFormatter={(d) => formatDate(String(d), lang)}
            formatter={(v, name) => [formatBDT(Math.round(Number(v) * 100), { lang }), name === 'gross' ? 'Gross' : 'Net']}
          />
          <Area type="monotone" dataKey="gross" stroke={GROSS} strokeWidth={2} fill="url(#g-gross)" />
          <Area type="monotone" dataKey="net" stroke={NET} strokeWidth={1.5} strokeDasharray="5 3" fill="none" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
