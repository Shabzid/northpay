/** Asia/Dhaka is UTC+06:00 with no daylight saving. Business dates are Dhaka calendar dates. */
export const DHAKA_OFFSET_MS = 6 * 3600_000;

/** "2026-12-14" for the Dhaka calendar day containing `at`. */
export function dhakaBusinessDate(at: Date = new Date()): string {
  return new Date(at.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC instants bounding a Dhaka business date: [start, end). */
export function dhakaDayBounds(businessDate: string): { start: Date; end: Date } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) throw new Error(`Invalid business date ${businessDate}`);
  const start = new Date(Date.parse(`${businessDate}T00:00:00Z`) - DHAKA_OFFSET_MS);
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

/** Value for a Postgres DATE column (UTC midnight of the calendar date). */
export const toDbDate = (businessDate: string) => new Date(`${businessDate}T00:00:00Z`);

export function previousBusinessDate(at: Date = new Date()): string {
  return dhakaBusinessDate(new Date(at.getTime() - 86_400_000));
}

/** "14 Dec 2026, 15:04:05" in Dhaka time, for receipts. */
export function formatDhaka(at: Date): string {
  const d = new Date(at.getTime() + DHAKA_OFFSET_MS);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const p = (n: number) => n.toString().padStart(2, '0');
  return `${p(d.getUTCDate())} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}
