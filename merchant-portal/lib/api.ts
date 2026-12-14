/**
 * Portal API client. Every call goes to the NorthPay backend through the `/np-api` proxy with the
 * signed-in role's bearer token. When nobody is signed in for that role, or the backend cannot be
 * reached, it answers from the sandbox seed store instead and reports `source: 'sandbox'`, so the
 * portal is always demonstrable. Business errors from a live backend (4xx) are surfaced, never masked.
 */
import { addDays, dayEndIso, dayStartIso, dhakaDate } from './format';
import { SANDBOX_MERCHANT_ID, sandbox, sandboxClearing, sandboxDashboard, sandboxNewId } from './seed';
import type {
  AdminUser,
  CatalogItem,
  CatalogItemInput,
  ClearingSummary,
  Dashboard,
  Dispute,
  Merchant,
  MerchantStatus,
  Page,
  PublicPayLink,
  Session,
  Settlement,
  Terminal,
  Transaction,
  VelocityAlert,
} from './types';

export type Role = 'merchant' | 'admin';
export type Source = 'live' | 'sandbox';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const BASE = '/np-api';
const KEY = (r: Role) => `np.session.${r}`;

// ── session ──
export function getSession(role: Role): Session | null {
  if (typeof window === 'undefined') return null;
  const raw = window.sessionStorage.getItem(KEY(role));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Session;
  } catch {
    return null;
  }
}

export function signOut(role: Role) {
  window.sessionStorage.removeItem(KEY(role));
  notify();
}

/** The password step's answer: a second factor is always required before a session exists. */
export type MfaChallenge =
  | { method: 'TOTP'; mfaToken: string; expiresInSeconds: number }
  | { method: 'TOTP_ENROLL'; mfaToken: string; expiresInSeconds: number; secret: string; otpauthUrl: string }
  | { method: 'SMS'; mfaToken: string; expiresInSeconds: number; maskedMobile: string };

async function authPost(path: string, body: unknown) {
  let res: Response;
  try {
    res = await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'NETWORK', 'The NorthPay API is not reachable. Use sandbox data instead.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? `HTTP_${res.status}`, json?.error?.message ?? 'Sign-in failed');
  return json;
}

/** Step 1: password. Returns the second-factor challenge; nothing is stored yet. */
export async function startSignIn(role: Role, idOrMobile: string, password: string): Promise<MfaChallenge> {
  const path = role === 'admin' ? '/v1/auth/admin/login' : '/v1/auth/merchant/login';
  const body = role === 'admin' ? { email: idOrMobile, password } : { mobile: idOrMobile, password };
  return (await authPost(path, body)) as MfaChallenge;
}

/** Step 2: the authenticator, recovery or SMS code. Stores the session. `recoveryCodes` only on first enrolment. */
export async function verifySignIn(role: Role, mfaToken: string, code: string): Promise<{ session: Session; recoveryCodes?: string[]; recoveryCodesRemaining?: number }> {
  const json = await authPost(`/v1/auth/${role}/mfa/verify`, { mfaToken, code: code.trim() });
  const session: Session =
    role === 'admin'
      ? { role, token: json.token, userId: json.user?.id, name: json.user?.name ?? json.user?.email ?? 'Admin', detail: json.user?.role ?? 'ACQUIRER_ADMIN' }
      : { role, token: json.token, userId: json.user?.id, name: json.user?.name ?? 'Merchant', detail: `${json.merchant?.tradeName ?? ''} · ${json.merchant?.mid ?? ''}` };
  window.sessionStorage.setItem(KEY(role), JSON.stringify(session));
  notify();
  return { session, recoveryCodes: json.recoveryCodes, recoveryCodesRemaining: json.recoveryCodesRemaining };
}

/** Merchant only: send a new SMS code (the previous one stops working). */
export async function resendSignInCode(mfaToken: string): Promise<{ maskedMobile: string }> {
  return authPost('/v1/auth/merchant/mfa/resend', { mfaToken });
}

// ── backend mode (sandbox or production), read once from /health ──
export type BackendMode = 'sandbox' | 'production' | 'unknown';
let modePromise: Promise<BackendMode> | null = null;
/** Asks the backend whether it runs in sandbox mode. Anything but an explicit `sandbox: false` counts as not production. */
export function backendMode(): Promise<BackendMode> {
  modePromise ??= fetch(`${BASE}/health`, { cache: 'no-store' })
    .then((r) => r.json())
    .then((j: { sandbox?: unknown }) => (j.sandbox === false ? 'production' : j.sandbox === true ? 'sandbox' : 'unknown'))
    .catch(() => 'unknown' as const);
  return modePromise;
}

// ── data source tracking (shown as a badge in the top bar) ──
let lastSource: Source = 'sandbox';
const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((l) => l());
}
function mark(s: Source) {
  if (s !== lastSource) {
    lastSource = s;
    notify();
  }
}
export function currentSource(): Source {
  return lastSource;
}
export function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

const SANDBOX = Symbol('sandbox');

async function live<T>(role: Role, path: string, init: RequestInit = {}): Promise<T | typeof SANDBOX> {
  const s = getSession(role);
  if (!s) {
    mark('sandbox');
    return SANDBOX;
  }
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      ...init,
      headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), authorization: `Bearer ${s.token}`, ...(init.headers ?? {}) },
      cache: 'no-store',
    });
  } catch {
    mark('sandbox');
    return SANDBOX;
  }
  // The proxy answers 500/502/504 when the backend is down.
  if (res.status >= 500 && res.status !== 501) {
    const text = await res.text();
    if (!text.includes('"error"')) {
      mark('sandbox');
      return SANDBOX;
    }
    throw new ApiError(res.status, 'SERVER_ERROR', 'The server had a problem. Try again.');
  }
  if (res.status === 401) {
    signOut(role);
    mark('sandbox');
    return SANDBOX;
  }
  mark('live');
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new ApiError(res.status, json?.error?.code ?? `HTTP_${res.status}`, json?.error?.message ?? `Request failed (${res.status})`);
  }
  const type = res.headers.get('content-type') ?? '';
  return (type.includes('application/json') ? await res.json() : await res.text()) as T;
}

const post = (body?: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body ?? {}) });
const put = (body: unknown): RequestInit => ({ method: 'PUT', body: JSON.stringify(body) });
const qs = (o: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  });
  const s = p.toString();
  return s ? `?${s}` : '';
};
const idem = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `np-${Date.now()}-${Math.random().toString(16).slice(2)}`);
const nowIso = () => new Date().toISOString();

// ── transaction filters ──
export interface TxnFilters {
  from: string;
  to: string;
  method?: string; // mix bucket or PAYMENT_LINK
  state?: string;
  type?: 'SALE' | 'REFUND';
  q?: string;
  cursor?: string | null;
  limit?: number;
  merchantId?: string;
}

/** Maps a portal "method" chip to backend list filters. */
function methodQuery(method?: string): Record<string, string> {
  switch (method) {
    case 'VISA':
    case 'MASTERCARD':
    case 'UNIONPAY':
    case 'TAKAPAY':
      return { paymentMethod: 'NFC_CARD', scheme: method };
    case 'APPLE_PAY':
    case 'GOOGLE_PAY':
    case 'SAMSUNG_PAY':
      return { walletType: method };
    case 'WALLETS':
      return { paymentMethod: 'NFC_WALLET' };
    case 'BANGLA_QR':
      return { paymentMethod: 'BANGLA_QR' };
    case 'PAYMENT_LINK':
      return { paymentMethod: 'PAYMENT_LINK' };
    case 'CASH':
      return { rail: 'CASH' };
    default:
      return {};
  }
}

function sandboxMethodMatch(t: Transaction, method?: string) {
  if (!method) return true;
  const q = methodQuery(method);
  if (q.paymentMethod && t.paymentMethod !== q.paymentMethod) return false;
  if (q.scheme && t.scheme !== q.scheme) return false;
  if (q.walletType && t.walletType !== q.walletType) return false;
  if (q.rail && t.rail !== q.rail) return false;
  return true;
}

function sandboxList(f: TxnFilters): Page<Transaction> {
  const from = dayStartIso(f.from);
  const to = dayEndIso(f.to);
  const q = f.q?.trim().toLowerCase();
  const all = sandbox().transactions.filter(
    (t) =>
      (!f.merchantId || t.merchantId === f.merchantId) &&
      t.initiatedAt >= from &&
      t.initiatedAt <= to &&
      sandboxMethodMatch(t, f.method) &&
      (!f.state || t.state === f.state) &&
      (!f.type || t.type === f.type) &&
      (!q || [t.panLast4, t.rrn, t.authCode, t.stan, t.qrReference].some((v) => v?.toLowerCase().includes(q))),
  );
  const start = f.cursor ? all.findIndex((t) => t.id === f.cursor) + 1 : 0;
  const limit = f.limit ?? 50;
  const items = all.slice(start, start + limit);
  return { items, nextCursor: start + limit < all.length ? items[items.length - 1].id : null };
}

function txnQuery(f: TxnFilters) {
  return qs({ from: dayStartIso(f.from), to: dayEndIso(f.to), state: f.state, type: f.type, q: f.q?.trim(), cursor: f.cursor, limit: f.limit ?? 50, merchantId: f.merchantId, ...methodQuery(f.method) });
}

function download(name: string, body: string) {
  const blob = new Blob([body], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** CSV cell that spreadsheet apps will not evaluate as a formula. */
function cell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\n') + '\n';
}
const taka = (p: number | null | undefined) => (p === null || p === undefined ? '' : (p / 100).toFixed(2));

function findTxn(id: string) {
  const t = sandbox().transactions.find((x) => x.id === id);
  if (!t) throw new ApiError(404, 'NOT_FOUND', 'Transaction not found');
  return t;
}

// ───────────────────────────── merchant ─────────────────────────────
export const merchantApi = {
  async me(): Promise<Merchant> {
    const r = await live<Merchant>('merchant', '/v1/merchant/me');
    return r === SANDBOX ? { ...sandbox().merchants[0], terminals: sandbox().terminals.filter((t) => t.merchantId === SANDBOX_MERCHANT_ID) } : r;
  },

  async dashboard(from: string, to: string): Promise<Dashboard> {
    const r = await live<Dashboard>('merchant', `/v1/merchant/dashboard${qs({ from, to })}`);
    return r === SANDBOX ? sandboxDashboard(from, to) : r;
  },

  async transactions(f: TxnFilters): Promise<Page<Transaction>> {
    const r = await live<Page<Transaction>>('merchant', `/v1/merchant/transactions${txnQuery(f)}`);
    return r === SANDBOX ? sandboxList({ ...f, merchantId: SANDBOX_MERCHANT_ID }) : r;
  },

  async transaction(id: string): Promise<Transaction> {
    const r = await live<Transaction>('merchant', `/v1/merchant/transactions/${id}`);
    return r === SANDBOX ? findTxn(id) : r;
  },

  async refund(t: Transaction, amountPoisha: number, reason?: string): Promise<Transaction> {
    const r = await live<{ transaction: Transaction }>('merchant', '/v1/merchant/refunds', post({ originalTransactionId: t.id, amountPoisha, idempotencyKey: idem(), reason }));
    if (r !== SANDBOX) return r.transaction;
    const o = findTxn(t.id);
    if (amountPoisha <= 0 || amountPoisha > o.amountPoisha - o.refundedAmountPoisha) throw new ApiError(422, 'REFUND_EXCEEDS', 'Refund is more than what is left to refund');
    o.refundedAmountPoisha += amountPoisha;
    if (o.refundedAmountPoisha === o.amountPoisha) o.state = 'REFUNDED';
    const refund: Transaction = { ...o, id: sandboxNewId('txn'), type: 'REFUND', state: 'CAPTURED', amountPoisha, originalTransactionId: o.id, refundedAmountPoisha: 0, initiatedAt: nowIso(), capturedAt: nowIso(), refundedAt: nowIso(), feePoisha: null, vatPoisha: null, netPoisha: null, settlementId: null, rrn: o.rrn ? `6349${String(Date.now()).slice(-8)}` : null };
    sandbox().transactions.unshift(refund);
    return refund;
  },

  async void(t: Transaction, reason?: string): Promise<Transaction> {
    const r = await live<Transaction>('merchant', '/v1/merchant/voids', post({ transactionId: t.id, idempotencyKey: idem(), reason }));
    if (r !== SANDBOX) return r;
    const o = findTxn(t.id);
    if (o.settlementId) throw new ApiError(409, 'ALREADY_SETTLED', 'Settled sales cannot be voided; refund instead');
    Object.assign(o, { state: 'VOIDED', voidedAt: nowIso(), feePoisha: 0, vatPoisha: 0, netPoisha: 0 });
    return o;
  },

  async resendReceipt(id: string, channel: 'SMS' | 'WHATSAPP' | 'EMAIL', to: string, locale: 'en' | 'bn'): Promise<void> {
    const r = await live<unknown>('merchant', `/v1/merchant/transactions/${id}/receipt`, post({ channel, to, locale }));
    if (r === SANDBOX) findTxn(id);
  },

  async exportTransactionsCsv(from: string, to: string): Promise<void> {
    const r = await live<string>('merchant', `/v1/merchant/transactions.csv${qs({ from, to })}`);
    if (r !== SANDBOX) return download(`northpay-transactions-${from}-${to}.csv`, r);
    const rows = sandboxList({ from, to, limit: 10_000, merchantId: SANDBOX_MERCHANT_ID }).items;
    download(
      `northpay-transactions-${from}-${to}.csv`,
      toCsv(
        ['initiated_at', 'type', 'state', 'method', 'switch', 'scheme', 'wallet', 'pan_last4', 'rrn', 'auth_code', 'amount_bdt', 'mdr_bdt', 'vat_bdt', 'net_bdt', 'settlement_cycle'],
        rows.map((t) => [t.initiatedAt, t.type, t.state, t.paymentMethod, t.switchRail, t.scheme, t.walletType, t.panLast4, t.rrn, t.authCode, taka(t.amountPoisha), taka(t.feePoisha), taka(t.vatPoisha), taka(t.netPoisha), t.settlementCycle]),
      ),
    );
  },

  async settlements(): Promise<Settlement[]> {
    const r = await live<Settlement[]>('merchant', '/v1/merchant/settlements');
    return r === SANDBOX ? sandbox().settlements.filter((s) => s.merchantId === SANDBOX_MERCHANT_ID) : r;
  },

  async exportStatementCsv(from: string, to: string): Promise<void> {
    const r = await live<string>('merchant', `/v1/merchant/settlements/statement.csv${qs({ from, to })}`);
    if (r !== SANDBOX) return download(`northpay-statement-${from}-${to}.csv`, r);
    const rows = sandbox().settlements.filter((s) => s.businessDate.slice(0, 10) >= from && s.businessDate.slice(0, 10) <= to);
    download(
      `northpay-statement-${from}-${to}.csv`,
      toCsv(['business_date', 'cycle', 'status', 'txn_count', 'gross_bdt', 'refunds_bdt', 'mdr_bdt', 'vat_bdt', 'net_bdt', 'payout_reference', 'paid_at'], rows.map((s) => [s.businessDate.slice(0, 10), s.cycle, s.status, s.txnCount, taka(s.grossPoisha), taka(s.refundPoisha), taka(s.feePoisha), taka(s.vatPoisha), taka(s.netPoisha), s.payoutReference, s.paidAt])),
    );
  },

  async items(): Promise<CatalogItem[]> {
    const r = await live<CatalogItem[]>('merchant', '/v1/merchant/items');
    return r === SANDBOX ? sandbox().items.filter((i) => i.active) : r;
  },

  async saveItem(input: CatalogItemInput, id?: string): Promise<CatalogItem> {
    const r = await live<CatalogItem>('merchant', id ? `/v1/merchant/items/${id}` : '/v1/merchant/items', id ? put(input) : post(input));
    if (r !== SANDBOX) return r;
    const items = sandbox().items;
    if (id) {
      const i = items.findIndex((x) => x.id === id);
      items[i] = { ...items[i], ...input, updatedAt: nowIso() };
      return items[i];
    }
    const item = { ...input, id: sandboxNewId('itm'), updatedAt: nowIso() };
    items.push(item);
    return item;
  },

  async deleteItem(id: string): Promise<void> {
    const r = await live<unknown>('merchant', `/v1/merchant/items/${id}`, { method: 'DELETE' });
    if (r === SANDBOX) {
      const it = sandbox().items.find((x) => x.id === id);
      if (it) it.active = false;
    }
  },

  async terminals(): Promise<Terminal[]> {
    const r = await live<Terminal[]>('merchant', '/v1/merchant/terminals');
    return r === SANDBOX ? sandbox().terminals.filter((t) => t.merchantId === SANDBOX_MERCHANT_ID) : r;
  },

  /** "+ Pair New Phone": a terminal slot with a one-time activation code (OTP is sent to the owner on entry). */
  async pairPhone(label: string): Promise<Terminal> {
    const r = await live<Terminal>('merchant', '/v1/merchant/terminals', post({ label: label || undefined }));
    if (r !== SANDBOX) return r;
    const n = sandbox().terminals.length;
    const code = Array.from({ length: 8 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
    const t: Terminal = {
      id: sandboxNewId('term'), tid: `NPT${String(n).padStart(5, '0')}`, merchantId: SANDBOX_MERCHANT_ID, status: 'PENDING_ACTIVATION', label: label || null, activationCode: code,
      activationExpiresAt: new Date(Date.now() + 72 * 3_600_000).toISOString(), activatedAt: null, deviceModel: null, osVersion: null, appVersion: null, attestationStatus: 'UNKNOWN',
      lastAttestedAt: null, lastSeenAt: null, killedAt: null, killedReason: null, batchNumber: 1,
    };
    sandbox().terminals.push(t);
    return t;
  },

  async disputes(): Promise<Dispute[]> {
    const r = await live<Dispute[]>('merchant', '/v1/merchant/disputes');
    return r === SANDBOX ? sandbox().disputes.filter((d) => d.merchantId === SANDBOX_MERCHANT_ID) : r;
  },
};

// ───────────────────────────── admin / acquirer ─────────────────────────────
type MerchantAction = 'approve' | 'request-info' | 'reject' | 'suspend' | 'reinstate';
const NEXT_STATUS: Record<MerchantAction, { from: MerchantStatus[]; to: MerchantStatus }> = {
  approve: { from: ['PENDING', 'INFO_REQUESTED'], to: 'APPROVED' },
  'request-info': { from: ['PENDING'], to: 'INFO_REQUESTED' },
  reject: { from: ['PENDING', 'INFO_REQUESTED'], to: 'REJECTED' },
  suspend: { from: ['APPROVED'], to: 'SUSPENDED' },
  reinstate: { from: ['SUSPENDED'], to: 'APPROVED' },
};

export const adminApi = {
  async merchants(status?: MerchantStatus): Promise<Merchant[]> {
    const r = await live<Merchant[]>('admin', `/v1/admin/merchants${qs({ status })}`);
    if (r !== SANDBOX) return r;
    const s = sandbox();
    return s.merchants.filter((m) => !status || m.status === status).map((m) => ({ ...m, _count: { terminals: s.terminals.filter((t) => t.merchantId === m.id).length } }));
  },

  async merchant(id: string): Promise<Merchant> {
    const r = await live<Merchant>('admin', `/v1/admin/merchants/${id}`);
    if (r !== SANDBOX) return r;
    const m = sandbox().merchants.find((x) => x.id === id);
    if (!m) throw new ApiError(404, 'NOT_FOUND', 'Merchant not found');
    return { ...m, terminals: sandbox().terminals.filter((t) => t.merchantId === id) };
  },

  async merchantAction(id: string, action: MerchantAction, reason?: string): Promise<Merchant> {
    const needsReason = action === 'request-info' || action === 'reject' || action === 'suspend';
    const r = await live<Merchant>('admin', `/v1/admin/merchants/${id}/${action}`, post(needsReason ? { reason } : {}));
    if (r !== SANDBOX) return r;
    const m = sandbox().merchants.find((x) => x.id === id)!;
    const rule = NEXT_STATUS[action];
    if (!rule.from.includes(m.status)) throw new ApiError(409, 'INVALID_STATE', `Cannot ${action} a ${m.status.toLowerCase()} merchant`);
    m.status = rule.to;
    if (action === 'approve') m.approvedAt = nowIso();
    if (action === 'request-info') m.infoRequestedReason = reason ?? null;
    if (action === 'reject') m.rejectionReason = reason ?? null;
    if (action === 'suspend') Object.assign(m, { suspendedAt: nowIso(), suspendedReason: reason ?? null });
    if (action === 'reinstate') Object.assign(m, { suspendedAt: null, suspendedReason: null });
    return m;
  },

  async updatePricing(id: string, p: { cardMdrBps: number; takapayMdrBps: number; qrMdrBps: number; cvmLimitPoisha: number }): Promise<Merchant> {
    const r = await live<Merchant>('admin', `/v1/admin/merchants/${id}/mdr`, put(p));
    if (r !== SANDBOX) return r;
    const m = sandbox().merchants.find((x) => x.id === id)!;
    Object.assign(m, p);
    return m;
  },

  async terminals(): Promise<Terminal[]> {
    const r = await live<Terminal[]>('admin', '/v1/admin/terminals');
    return r === SANDBOX ? sandbox().terminals : r;
  },

  async terminalAction(id: string, action: 'kill' | 'suspend' | 'resume', reason?: string): Promise<Terminal> {
    const r = await live<Terminal>('admin', `/v1/admin/terminals/${id}/${action}`, post(action === 'resume' ? {} : { reason }));
    if (r !== SANDBOX) return r;
    const t = sandbox().terminals.find((x) => x.id === id)!;
    if (t.status === 'KILLED') throw new ApiError(409, 'TERMINAL_KILLED', 'A killed terminal cannot be changed; pair a new phone');
    if (action === 'kill') Object.assign(t, { status: 'KILLED', killedAt: nowIso(), killedReason: reason ?? null });
    if (action === 'suspend') t.status = 'SUSPENDED';
    if (action === 'resume') t.status = 'ACTIVE';
    return t;
  },

  async velocityAlerts(sinceHours = 24): Promise<VelocityAlert[]> {
    const r = await live<{ alerts: VelocityAlert[] }>('admin', `/v1/admin/risk/velocity-alerts${qs({ sinceHours })}`);
    return r === SANDBOX ? sandbox().velocity.filter((a) => Date.now() - new Date(a.lastAt).getTime() <= sinceHours * 3_600_000) : r.alerts;
  },

  async clearing(from: string, to: string): Promise<ClearingSummary> {
    const r = await live<ClearingSummary>('admin', `/v1/admin/clearing/summary${qs({ from, to })}`);
    return r === SANDBOX ? sandboxClearing(from, to) : r;
  },

  /** Clears and settles card sales of a business date (T+1 BEFTN batch). Returns a short summary. */
  async runClearing(businessDate: string = addDays(dhakaDate(), -1)): Promise<string> {
    const r = await live<Record<string, unknown>>('admin', '/v1/admin/clearing/run', post({ businessDate }));
    if (r !== SANDBOX) {
      const created = Array.isArray(r.settlements) ? r.settlements.length : (r.created as number | undefined);
      return created !== undefined ? `${created} settlement(s) created for ${businessDate}` : `Clearing ran for ${businessDate}`;
    }
    const s = sandbox();
    const pending = s.transactions.filter((t) => t.type === 'SALE' && t.state === 'CAPTURED' && t.settlementCycle === 'T_PLUS_1' && !t.settlementId && dhakaDate(new Date(t.capturedAt!)) <= businessDate);
    if (pending.length === 0) return `Nothing to clear for ${businessDate}`;
    const id = sandboxNewId('stl');
    pending.forEach((t) => (t.settlementId = id));
    const sum = (f: (t: Transaction) => number) => pending.reduce((a, t) => a + f(t), 0);
    s.settlements.unshift({
      id, merchantId: SANDBOX_MERCHANT_ID, cycle: 'T_PLUS_1', status: 'PAID', businessDate: `${businessDate}T00:00:00.000Z`, txnCount: pending.length,
      grossPoisha: sum((t) => t.amountPoisha), refundPoisha: 0, feePoisha: sum((t) => t.feePoisha ?? 0), vatPoisha: sum((t) => t.vatPoisha ?? 0), netPoisha: sum((t) => t.netPoisha ?? 0),
      payoutReference: `BEFTN-SBX-${id.slice(4, 12).toUpperCase()}`, paidAt: nowIso(), failureReason: null, merchant: { mid: 'NP0000000000001', tradeName: 'Dhaka Fresh Mart' },
    });
    return `1 settlement created for ${businessDate} (${pending.length} card sales)`;
  },

  async disputes(): Promise<Dispute[]> {
    const r = await live<Dispute[]>('admin', '/v1/admin/disputes');
    return r === SANDBOX ? sandbox().disputes : r;
  },

  async resolveDispute(id: string, outcome: 'WON' | 'LOST' | 'CLOSED'): Promise<Dispute> {
    const r = await live<Dispute>('admin', `/v1/admin/disputes/${id}/resolve`, post({ outcome }));
    if (r !== SANDBOX) return r;
    const d = sandbox().disputes.find((x) => x.id === id)!;
    Object.assign(d, { status: outcome, resolvedAt: nowIso() });
    return d;
  },

  async users(): Promise<AdminUser[]> {
    const r = await live<AdminUser[]>('admin', '/v1/admin/users');
    return r === SANDBOX ? sandboxAdmins : r;
  },

  /** Lost phone: the admin sets up a new authenticator at next sign-in. Never for yourself. */
  async resetMfa(id: string): Promise<void> {
    const r = await live<{ id: string; mfaEnrolled: boolean }>('admin', `/v1/admin/users/${id}/mfa/reset`, post());
    if (r !== SANDBOX) return;
    Object.assign(sandboxAdmins.find((u) => u.id === id)!, { mfaEnrolled: false, recoveryCodesRemaining: 0 });
  },
};

const sandboxAdmins: AdminUser[] = [
  { id: 'adm-1', email: 'admin@northpay.local', name: 'Sandbox Acquirer Admin', role: 'ACQUIRER_ADMIN', isActive: true, lastLoginAt: new Date(Date.now() - 3_600_000).toISOString(), mfaEnrolled: true, recoveryCodesRemaining: 10 },
  { id: 'adm-2', email: 'ops@northpay.local', name: 'Nusrat Jahan', role: 'OPERATIONS', isActive: true, lastLoginAt: new Date(Date.now() - 86_400_000).toISOString(), mfaEnrolled: true, recoveryCodesRemaining: 2 },
  { id: 'adm-3', email: 'risk@northpay.local', name: 'Tanvir Hasan', role: 'RISK', isActive: true, lastLoginAt: null, mfaEnrolled: false, recoveryCodesRemaining: 0 },
];

// ───────────────────────────── public (no auth) ─────────────────────────────
export const publicApi = {
  async payLink(reference: string): Promise<{ link: PublicPayLink; source: Source }> {
    try {
      const res = await fetch(`${BASE}/v1/public/pay/${encodeURIComponent(reference)}`, { cache: 'no-store' });
      if (res.ok) return { link: (await res.json()) as PublicPayLink, source: 'live' };
      if (res.status === 404 || res.status === 400) {
        const sb = sandboxPayLink(reference);
        if (sb) return { link: sb, source: 'sandbox' };
        throw new ApiError(404, 'NOT_FOUND', 'This payment link does not exist or has been withdrawn.');
      }
    } catch (e) {
      if (e instanceof ApiError) throw e;
    }
    const sb = sandboxPayLink(reference);
    if (sb) return { link: sb, source: 'sandbox' };
    throw new ApiError(404, 'NOT_FOUND', 'This payment link does not exist or has been withdrawn.');
  },

  /** SANDBOX ONLY: what the customer's bank / MFS app does after scanning. */
  async sandboxPay(reference: string, source: Source): Promise<void> {
    if (source === 'live') {
      const res = await fetch(`${BASE}/v1/sandbox/qr/${encodeURIComponent(reference)}/pay`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ payerInstitution: 'bKash' }) });
      if (!res.ok) throw new ApiError(res.status, 'SANDBOX_PAY_FAILED', 'Simulated payment failed');
      return;
    }
    const t = sandbox().transactions.find((x) => x.qrReference === reference);
    if (t) Object.assign(t, { state: 'CAPTURED', capturedAt: nowIso(), qrPayerInstitution: 'bKash', rrn: `6348${String(Date.now()).slice(-8)}`, feePoisha: 0, vatPoisha: 0, netPoisha: t.amountPoisha });
  },
};

function sandboxPayLink(reference: string): PublicPayLink | null {
  const t = sandbox().transactions.find((x) => x.qrReference === reference && x.paymentMethod === 'PAYMENT_LINK');
  if (!t) return null;
  const status = t.state === 'INITIATED' ? 'PENDING' : t.state === 'CAPTURED' || t.state === 'REFUNDED' ? 'PAID' : 'EXPIRED';
  return {
    reference,
    merchantName: 'Dhaka Fresh Mart',
    merchantCity: 'Dhaka',
    amountPoisha: t.amountPoisha,
    note: t.paymentLinkNote,
    status,
    qrPayload: status === 'PENDING' ? sandboxQrPayload(t) : null,
    expiresAt: new Date(new Date(t.initiatedAt).getTime() + 86_400_000).toISOString(),
  };
}

/** EMVCo merchant-presented QR (Bangla QR profile) with a CRC-16/CCITT checksum, for the sandbox link page. */
function sandboxQrPayload(t: Transaction): string {
  const f = (id: string, v: string) => `${id}${String(v.length).padStart(2, '0')}${v}`;
  const amount = (t.amountPoisha / 100).toFixed(2);
  const mai = f('00', 'bd.org.bb.npsb') + f('01', '000000') + f('02', 'NP0000000000001');
  const add = f('05', t.qrReference ?? '') + f('07', 'NPT00000');
  const body = f('00', '01') + f('01', '12') + f('26', mai) + f('52', '5411') + f('53', '050') + f('54', amount) + f('58', 'BD') + f('59', 'Dhaka Fresh Mart') + f('60', 'Dhaka') + f('62', add) + '6304';
  let crc = 0xffff;
  for (let i = 0; i < body.length; i++) {
    crc ^= body.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return body + crc.toString(16).toUpperCase().padStart(4, '0');
}
