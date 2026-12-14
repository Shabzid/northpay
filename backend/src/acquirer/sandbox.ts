/**
 * Deterministic acquirer/switch simulator.
 *
 * Magic amounts (poisha, last two digits = "paisa" part), so testers can drive every branch:
 *   xx.05 -> 05 Do not honour          xx.51 -> 51 Insufficient funds
 *   xx.54 -> 54 Expired card           xx.55 -> 55 Incorrect PIN
 *   xx.91 -> switch timeout (AcquirerTimeoutError; caller must reverse)
 *   xx.96 -> switch unavailable (AcquirerUnavailableError; nothing reached the issuer)
 *   anything else -> 00 Approved
 * Exact spec triggers (checked first): ৳9,999.00 (999900) -> 51, ৳8,888.00 (888800) -> 59.
 *
 * Sandbox kernels may also carry a response code in their `sandbox.` EMV envelope (`sbxRc`), so a
 * device's developer bar can force an issuer decline without changing the sale amount. Only the
 * sandbox switch reads it; a production switch never receives a `sandbox.` envelope.
 *
 * Bangla QR: registerQr() records a pending QR; simulatePayment() marks it paid as a payer bank/MFS
 * would via NPSB; qrStatusInquiry() answers like NPSB TSI.
 */
import { randomInt } from 'node:crypto';
import type { Poisha } from '@northpay/shared-types';
import {
  AcquirerTimeoutError,
  AcquirerUnavailableError,
  RESPONSE_MESSAGES,
  type AcquirerContext,
  type AcquirerSwitchAdapter,
  type AuthResponse,
  type CardAuthRequest,
  type QrStatusResult,
  type RefundSwitchRequest,
  type ReversalRequest,
} from './types.js';
import { toAuthorizationMessage } from './iso8583.js';

interface QrRecord {
  mid: string;
  amount: Poisha;
  status: 'PENDING' | 'PAID' | 'FAILED';
  rrn?: string;
  payerInstitution?: string;
  paidAt?: Date;
  paidAmount?: Poisha;
}

const FORCEABLE_CODES = new Set(['05', '51', '54', '55', '59']);

/** Whole-amount issuer triggers from the sandbox test plan. */
export const SANDBOX_AMOUNT_TRIGGERS: Readonly<Record<number, string>> = { 999_900: '51', 888_800: '59' };

/** Reads `sbxRc` from a sandbox kernel envelope; ignores anything else. */
export function sandboxResponseCode(blob: string): string | undefined {
  if (!blob.startsWith('sandbox.')) return undefined;
  try {
    const data = JSON.parse(Buffer.from(blob.slice('sandbox.'.length), 'base64url').toString('utf8')) as { sbxRc?: unknown };
    return typeof data.sbxRc === 'string' && FORCEABLE_CODES.has(data.sbxRc) ? data.sbxRc : undefined;
  } catch {
    return undefined;
  }
}

const AUTH_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';

export class SandboxAcquirerAdapter implements AcquirerSwitchAdapter {
  readonly name = 'sandbox';
  private readonly qrs = new Map<string, QrRecord>();
  private rrnSeq = 0;
  /** Every message "sent", for assertions in tests. */
  readonly sent: { mti: string; fields: Record<number, string> }[] = [];

  constructor(private readonly opts: { latencyMs?: number } = {}) {}

  private async latency() {
    if (this.opts.latencyMs) await new Promise((r) => setTimeout(r, this.opts.latencyMs));
  }

  /** RRN (DE 37): YDDDHH + 6-digit sequence = 12 digits. */
  private nextRrn(at = new Date()): string {
    const y = at.getUTCFullYear() % 10;
    const start = Date.UTC(at.getUTCFullYear(), 0, 0);
    const ddd = Math.floor((at.getTime() - start) / 86_400_000)
      .toString()
      .padStart(3, '0');
    const hh = at.getUTCHours().toString().padStart(2, '0');
    this.rrnSeq = (this.rrnSeq + 1) % 1_000_000;
    return `${y}${ddd}${hh}${this.rrnSeq.toString().padStart(6, '0')}`;
  }

  private authCode(): string {
    return Array.from({ length: 6 }, () => AUTH_CODE_CHARS[randomInt(AUTH_CODE_CHARS.length)]).join('');
  }

  private approve(): AuthResponse {
    const rrn = this.nextRrn();
    return { approved: true, responseCode: '00', rrn, authCode: this.authCode(), acquirerRef: `SBX-${rrn}` };
  }

  private outcomeFor(amount: number): AuthResponse | 'TIMEOUT' | 'UNAVAILABLE' {
    const exact = SANDBOX_AMOUNT_TRIGGERS[amount];
    if (exact) return { approved: false, responseCode: exact, message: RESPONSE_MESSAGES[exact]!, rrn: this.nextRrn() };
    const paisa = amount % 100;
    if (paisa === 91) return 'TIMEOUT';
    if (paisa === 96) return 'UNAVAILABLE';
    const code = { 5: '05', 51: '51', 54: '54', 55: '55' }[paisa];
    if (code) return { approved: false, responseCode: code, message: RESPONSE_MESSAGES[code]!, rrn: this.nextRrn() };
    return this.approve();
  }

  async authorize(req: CardAuthRequest): Promise<AuthResponse> {
    this.sent.push(toAuthorizationMessage(req));
    await this.latency();
    const forced = sandboxResponseCode(req.encryptedEmvBlob);
    if (forced) return { approved: false, responseCode: forced, message: RESPONSE_MESSAGES[forced]!, rrn: this.nextRrn() };
    const o = this.outcomeFor(req.amount);
    if (o === 'TIMEOUT') throw new AcquirerTimeoutError('Sandbox switch timeout');
    if (o === 'UNAVAILABLE') throw new AcquirerUnavailableError('Sandbox switch unavailable');
    return o;
  }

  async reverse(_req: ReversalRequest): Promise<AuthResponse> {
    await this.latency();
    return this.approve();
  }

  async refund(_req: RefundSwitchRequest): Promise<AuthResponse> {
    await this.latency();
    return this.approve();
  }

  async registerQr(req: AcquirerContext & { reference: string; amount: Poisha }): Promise<void> {
    this.qrs.set(req.reference, { mid: req.mid, amount: req.amount, status: 'PENDING' });
  }

  async qrStatusInquiry(req: { reference: string; mid: string }): Promise<QrStatusResult> {
    await this.latency();
    const q = this.qrs.get(req.reference);
    if (!q || q.mid !== req.mid) return { status: 'NOT_FOUND' };
    return {
      status: q.status,
      rrn: q.rrn,
      paidAmount: q.paidAmount,
      payerInstitution: q.payerInstitution,
      paidAt: q.paidAt,
    };
  }

  /** Sandbox-only: what a payer's bank/MFS app does when the customer scans and confirms. */
  simulateQrPayment(reference: string, opts: { payerInstitution?: string; amount?: Poisha; fail?: boolean } = {}): QrRecord {
    const q = this.qrs.get(reference);
    if (!q) throw new Error(`Unknown QR reference ${reference}`);
    if (q.status !== 'PENDING') return q;
    if (opts.fail) {
      q.status = 'FAILED';
      return q;
    }
    q.status = 'PAID';
    q.rrn = this.nextRrn();
    q.paidAt = new Date();
    q.paidAmount = opts.amount ?? q.amount;
    q.payerInstitution = opts.payerInstitution ?? 'Sandbox Payer Bank';
    return q;
  }
}
