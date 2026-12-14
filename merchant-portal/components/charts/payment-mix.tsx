import { formatBDT, formatCount, type Lang } from '@/lib/format';
import { MIX_COLOR, MIX_LABEL } from '@/lib/payments';
import type { Dashboard } from '@/lib/types';

/** Nine methods are too many slices for a donut: a ranked bar list reads exactly. */
export function PaymentMix({ mix, lang }: { mix: Dashboard['paymentMix']; lang: Lang }) {
  const total = mix.reduce((a, m) => a + m.amountPoisha, 0) || 1;
  const rows = [...mix].sort((a, b) => b.amountPoisha - a.amountPoisha);
  return (
    <ul className="space-y-3">
      {rows.map((m) => {
        const share = m.amountPoisha / total;
        return (
          <li key={m.method}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
              <span className="font-medium text-ink">{MIX_LABEL[m.method]}</span>
              <span className="tabular-nums text-ink-muted">
                {formatBDT(m.amountPoisha, { lang, compact: true })} · {formatCount(m.count, lang)} · {(share * 100).toFixed(1)}%
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
              <div className="h-full rounded-full" style={{ width: `${Math.max(share * 100, m.count ? 1 : 0)}%`, background: MIX_COLOR[m.method] }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
