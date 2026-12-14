import { MARK_PATH, MARK_VIEWBOX, WORDMARK_BLUE_PATH, WORDMARK_ORTH_PATH, WORDMARK_VIEWBOX } from './paths';

/** Brand blue, as in the logo artwork. Also `--color-brand` in globals.css. */
export const BRAND_BLUE = '#0869F6';

/** "NorthPay" wordmark. Size it with a height class (e.g. `h-7`); the width follows. */
export function Wordmark({ className, tone = 'light' }: { className?: string; tone?: 'light' | 'dark' }) {
  return (
    <svg viewBox={WORDMARK_VIEWBOX} className={className} role="img" aria-label="NorthPay" style={{ aspectRatio: '1354 / 428', width: 'auto' }}>
      <path fill={BRAND_BLUE} fillRule="evenodd" d={WORDMARK_BLUE_PATH} />
      <path fill={tone === 'dark' ? '#FFFFFF' : '#111111'} fillRule="evenodd" d={WORDMARK_ORTH_PATH} />
    </svg>
  );
}

/** The N-arrow mark alone, in `currentColor` (brand blue by default). */
export function LogoMark({ className = 'text-brand', title = 'NorthPay' }: { className?: string; title?: string }) {
  return (
    <svg viewBox={MARK_VIEWBOX} className={className} role="img" aria-label={title} style={{ aspectRatio: '1052 / 1163', width: 'auto' }}>
      <path fill="currentColor" fillRule="evenodd" d={MARK_PATH} />
    </svg>
  );
}

/** The app icon: white mark on the blue rounded square. */
export function AppIcon({ className }: { className?: string }) {
  return (
    <span className={`inline-flex aspect-square items-center justify-center rounded-[22%] ${className ?? ''}`} style={{ background: 'linear-gradient(135deg, #016BFD, #0141C7)' }}>
      <LogoMark className="h-[66%] text-white" />
    </span>
  );
}
