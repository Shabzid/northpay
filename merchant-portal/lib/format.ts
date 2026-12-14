/** Formatting for Bangladesh: Taka with lakh/crore grouping, Asia/Dhaka dates, optional Bangla digits. */

export type Lang = 'en' | 'bn';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBnDigits(s: string): string {
  return s.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

export function digits(s: string, lang: Lang = 'en'): string {
  return lang === 'bn' ? toBnDigits(s) : s;
}

/** 12345678 -> "1,23,45,678" (South Asian grouping: last 3, then pairs). */
export function groupIndian(n: bigint | number): string {
  const s = (typeof n === 'bigint' ? n : BigInt(Math.trunc(n))).toString();
  if (s.length <= 3) return s;
  const head = s.slice(0, -3);
  const tail = s.slice(-3);
  return head.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + tail;
}

/**
 * Poisha (1/100 Taka) -> "৳ 1,25,000.00". Integer maths only, so large ledger totals never pick up
 * floating-point error.
 */
export function formatBDT(poisha: number | bigint | null | undefined, opts: { lang?: Lang; signed?: boolean; compact?: boolean } = {}): string {
  if (poisha === null || poisha === undefined) return '—';
  let p = BigInt(poisha);
  const neg = p < BigInt(0);
  if (neg) p = -p;
  const whole = p / BigInt(100);
  const frac = (p % BigInt(100)).toString().padStart(2, '0');
  let body: string;
  if (opts.compact && whole >= BigInt(100_000)) {
    const lakh = Number(whole) / 100_000;
    body = lakh >= 100 ? `${(lakh / 100).toFixed(2)} Cr` : `${lakh.toFixed(2)} L`;
  } else {
    body = `${groupIndian(whole)}.${frac}`;
  }
  const sign = neg ? '−' : opts.signed ? '+' : '';
  return digits(`${sign}৳ ${body}`, opts.lang);
}

export function formatCount(n: number, lang: Lang = 'en'): string {
  return digits(groupIndian(n), lang);
}

export function bps(b: number | null | undefined): string {
  if (b === null || b === undefined) return '—';
  return `${(b / 100).toFixed(2)}%`;
}

const DHAKA = 'Asia/Dhaka';

export function formatDateTime(iso: string | null | undefined, lang: Lang = 'en'): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const s = new Intl.DateTimeFormat('en-GB', { timeZone: DHAKA, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return digits(s, lang);
}

export function formatDate(iso: string | null | undefined, lang: Lang = 'en'): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00+06:00` : iso);
  return digits(new Intl.DateTimeFormat('en-GB', { timeZone: DHAKA, day: '2-digit', month: 'short', year: 'numeric' }).format(d), lang);
}

export function formatTime(iso: string | null | undefined, lang: Lang = 'en'): string {
  if (!iso) return '—';
  return digits(new Intl.DateTimeFormat('en-GB', { timeZone: DHAKA, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(iso)), lang);
}

/** Business date (YYYY-MM-DD) in Asia/Dhaka. */
export function dhakaDate(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: DHAKA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00+06:00`);
  d.setUTCDate(d.getUTCDate() + n);
  return dhakaDate(d);
}

/** Start / end of a Dhaka business date as ISO instants, for the transactions API. */
export function dayStartIso(date: string): string {
  return new Date(`${date}T00:00:00+06:00`).toISOString();
}
export function dayEndIso(date: string): string {
  return new Date(`${date}T23:59:59.999+06:00`).toISOString();
}

export function relativeTo(iso: string, now: number = Date.now()): string {
  const ms = new Date(iso).getTime() - now;
  const abs = Math.abs(ms);
  const h = Math.floor(abs / 3_600_000);
  const m = Math.floor((abs % 3_600_000) / 60_000);
  const body = h >= 48 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h}h ${String(m).padStart(2, '0')}m`;
  return ms >= 0 ? body : `${body} ago`;
}
