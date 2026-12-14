import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import type { Tone } from '@/lib/payments';

const TONE: Record<Tone, string> = {
  success: 'bg-success/10 text-success',
  pending: 'bg-warning/15 text-warning-ink',
  danger: 'bg-danger/10 text-danger',
  neutral: 'bg-surface-muted text-ink-muted',
  info: 'bg-brand/10 text-brand',
};

export function Badge({ tone = 'neutral', children, dot = true, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', TONE[tone], className)}>
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden /> : null}
      {children}
    </span>
  );
}
