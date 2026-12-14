import type { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export function Table({ className, ...p }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto">
      <table className={cn('w-full border-collapse text-sm', className)} {...p} />
    </div>
  );
}
export function Th({ className, align, ...p }: ThHTMLAttributes<HTMLTableCellElement> & { align?: 'right' }) {
  return <th className={cn('border-b border-line bg-surface-sidebar px-4 py-2.5 text-left text-xs font-medium text-ink-muted', align === 'right' && 'text-right', className)} {...p} />;
}
export function Td({ className, align, ...p }: TdHTMLAttributes<HTMLTableCellElement> & { align?: 'right' }) {
  return <td className={cn('border-b border-line px-4 py-3 align-middle text-ink', align === 'right' && 'text-right tabular-nums', className)} {...p} />;
}
export function Tr({ className, onClick, ...p }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr onClick={onClick} className={cn(onClick && 'cursor-pointer hover:bg-surface-muted/60', className)} {...p} />;
}
