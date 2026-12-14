'use client';

import { CheckCircle2, Send, Undo2, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, Drawer } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { Dl } from '@/components/ui/states';
import { ApiError, merchantApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { CVM_LABEL, SWITCH_LABEL, WALLET_LABEL, canVoid, lifecycle, methodLabel, refundable } from '@/lib/payments';
import { usePortal } from '@/lib/portal';
import type { Transaction } from '@/lib/types';

export function ReceiptDrawer({ txn, onClose, onChanged }: { txn: Transaction | null; onClose: () => void; onChanged: (t: Transaction) => void }) {
  const { money, lang, t, toast } = usePortal();
  const [dialog, setDialog] = useState<'refund' | 'void' | 'resend' | null>(null);
  if (!txn) return null;
  const lc = lifecycle(txn);
  const isCard = txn.rail === 'CONTACTLESS';
  const fee = txn.feePoisha ?? 0;
  const vat = txn.vatPoisha ?? 0;

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        title={methodLabel(txn)}
        subtitle={<span className="font-mono">{txn.id}</span>}
        footer={
          txn.type === 'SALE' && (
            <>
              <Button size="sm" onClick={() => setDialog('resend')} disabled={txn.state === 'FAILED' || txn.state === 'INITIATED'}>
                <Send size={14} /> {t('action.resend')}
              </Button>
              <Button size="sm" variant="danger-outline" onClick={() => setDialog('void')} disabled={!canVoid(txn)} title={txn.settlementId ? 'Already settled: refund instead' : undefined}>
                <XCircle size={14} /> {t('action.void')}
              </Button>
              <Button size="sm" variant="primary" onClick={() => setDialog('refund')} disabled={refundable(txn) <= 0}>
                <Undo2 size={14} /> {t('action.refund')}
              </Button>
            </>
          )
        }
      >
        <div className="mb-5 rounded-lg border border-line bg-surface-sidebar p-4 text-center">
          <div className="text-xs text-ink-muted">{txn.type === 'REFUND' ? 'Refund' : 'Sale'} · {formatDateTime(txn.capturedAt ?? txn.initiatedAt, lang)}</div>
          <div className="mt-1 text-3xl font-semibold tabular-nums">{money(txn.amountPoisha)}</div>
          <div className="mt-2">
            <Badge tone={lc.tone}>{lc.label}</Badge>
          </div>
          {txn.refundedAmountPoisha > 0 && <div className="mt-2 text-xs text-ink-muted">Refunded {money(txn.refundedAmountPoisha)} of {money(txn.amountPoisha)}</div>}
        </div>

        <Section title="Authorisation">
          <Dl
            rows={[
              ['RRN', <Mono key="rrn">{txn.rrn}</Mono>],
              ['Auth code', <Mono key="a">{txn.authCode}</Mono>],
              ['Response', <Mono key="rc">{txn.responseCode ? `${txn.responseCode}${txn.failureReason ? ` · ${txn.failureReason}` : ''}` : txn.failureReason}</Mono>],
              ['STAN / batch', <Mono key="s">{`${txn.stan ?? '—'} / ${txn.batchNumber ?? '—'}`}</Mono>],
              ['Switch rail', txn.switchRail ? SWITCH_LABEL[txn.switchRail] : '—'],
            ]}
          />
        </Section>

        {isCard && (
          <Section title="Card">
            <Dl
              rows={[
                ['Card', <Mono key="pan">{txn.maskedPan}</Mono>],
                ['AID', <Mono key="aid">{txn.aid}</Mono>],
                ['Application', txn.applicationLabel ?? '—'],
                ['Wallet', txn.walletType ? WALLET_LABEL[txn.walletType] : 'Physical card'],
                ['CVM', txn.cvm ? CVM_LABEL[txn.cvm] : '—'],
              ]}
            />
          </Section>
        )}
        {txn.rail === 'BANGLA_QR' && (
          <Section title="Bangla QR">
            <Dl
              rows={[
                ['Reference', <Mono key="ref">{txn.qrReference}</Mono>],
                ['Paid from', txn.qrPayerInstitution ?? '—'],
                ['Channel', txn.paymentMethod === 'PAYMENT_LINK' ? 'Payment link' : 'Counter QR'],
                ['P2M incentive', txn.qrIncentiveEligible ? 'Eligible (≤ ৳2,000)' : 'Not eligible'],
                ...(txn.paymentLinkNote ? ([['Note', txn.paymentLinkNote]] as [string, string][]) : []),
              ]}
            />
          </Section>
        )}

        <Section title="Money">
          <Dl
            rows={[
              ['Gross', money(txn.amountPoisha)],
              [`MDR${txn.mdrBps !== null ? ` (${(txn.mdrBps / 100).toFixed(2)}%)` : ''}`, money(-fee)],
              ['VAT on MDR (15%)', money(-vat)],
              ['Net to you', <span key="n" className="text-base">{money(txn.netPoisha ?? (txn.rail === 'CASH' ? txn.amountPoisha : null))}</span>],
              ['Settlement', txn.rail === 'CASH' ? 'Cash in drawer (not settled)' : txn.settlementId ? `Paid (${txn.settlementCycle === 'IMMEDIATE' ? 'instant' : 'T+1'})` : txn.settlementCycle === 'T_PLUS_1' ? 'Next T+1 payout' : '—'],
            ]}
          />
        </Section>
        <p className="mt-4 text-[11px] text-ink-faint">Card numbers are masked by the terminal. NorthPay never stores full PAN, track data, CVV or PIN.</p>
      </Drawer>

      {dialog === 'refund' && <RefundDialog txn={txn} onClose={() => setDialog(null)} onDone={(r) => { toast(`Refunded ${money(r.amountPoisha)}`); setDialog(null); onChanged(r); }} />}
      {dialog === 'void' && <VoidDialog txn={txn} onClose={() => setDialog(null)} onDone={(r) => { toast('Sale voided'); setDialog(null); onChanged(r); }} />}
      {dialog === 'resend' && <ResendDialog txn={txn} onClose={() => setDialog(null)} onDone={() => { toast('Receipt sent'); setDialog(null); }} />}
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-faint">{title}</h3>
      {children}
    </section>
  );
}

function Mono({ children }: { children: React.ReactNode }) {
  return <span className="font-mono text-xs">{children || '—'}</span>;
}

function useAction<T>(fn: () => Promise<T>, onDone: (r: T) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await fn());
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Failed');
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function RefundDialog({ txn, onClose, onDone }: { txn: Transaction; onClose: () => void; onDone: (t: Transaction) => void }) {
  const { money } = usePortal();
  const max = refundable(txn);
  const [amount, setAmount] = useState((max / 100).toFixed(2));
  const [reason, setReason] = useState('');
  const poisha = Math.round(Number(amount) * 100);
  const valid = Number.isFinite(poisha) && poisha > 0 && poisha <= max;
  const a = useAction(() => merchantApi.refund(txn, poisha, reason || undefined), onDone);
  return (
    <Dialog
      open
      onClose={onClose}
      title="Refund"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!valid || a.busy} onClick={a.run}>
            <CheckCircle2 size={14} /> Refund {valid ? money(poisha) : ''}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-muted">
          Up to {money(max)} can be refunded. {txn.rail === 'CASH' ? 'Give the cash back at the counter.' : txn.rail === 'BANGLA_QR' ? 'Sent back to the payer account through NPSB.' : 'Sent back to the card through the scheme.'}
        </p>
        <Field label="Amount (৳)">
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Reason (optional)">
          <Input value={reason} maxLength={140} onChange={(e) => setReason(e.target.value)} placeholder="e.g. returned item" />
        </Field>
        {a.error && <p className="text-sm text-danger">{a.error}</p>}
      </div>
    </Dialog>
  );
}

function VoidDialog({ txn, onClose, onDone }: { txn: Transaction; onClose: () => void; onDone: (t: Transaction) => void }) {
  const { money } = usePortal();
  const a = useAction(() => merchantApi.void(txn, 'Voided from portal'), onDone);
  return (
    <Dialog
      open
      onClose={onClose}
      title="Void sale"
      footer={
        <>
          <Button onClick={onClose}>Keep sale</Button>
          <Button variant="danger" disabled={a.busy} onClick={a.run}>
            Void {money(txn.amountPoisha)}
          </Button>
        </>
      }
    >
      <p className="text-sm text-ink-muted">The authorisation is reversed before settlement, so no money moves and no MDR is charged. This cannot be undone.</p>
      {a.error && <p className="mt-3 text-sm text-danger">{a.error}</p>}
    </Dialog>
  );
}

function ResendDialog({ txn, onClose, onDone }: { txn: Transaction; onClose: () => void; onDone: () => void }) {
  const { lang } = usePortal();
  const [channel, setChannel] = useState<'SMS' | 'WHATSAPP' | 'EMAIL'>('SMS');
  const [to, setTo] = useState('');
  const [locale, setLocale] = useState<'en' | 'bn'>(lang);
  const a = useAction(() => merchantApi.resendReceipt(txn.id, channel, to.trim(), locale), onDone);
  const valid = channel === 'EMAIL' ? /.+@.+\..+/.test(to) : /^\+?8801[3-9]\d{8}$/.test(to.replace(/[\s-]/g, ''));
  return (
    <Dialog
      open
      onClose={onClose}
      title="Resend receipt"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!valid || a.busy} onClick={a.run}>
            <Send size={14} /> Send
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Channel">
            <Select value={channel} onChange={(e) => setChannel(e.target.value as typeof channel)}>
              <option value="SMS">SMS</option>
              <option value="WHATSAPP">WhatsApp</option>
              <option value="EMAIL">Email</option>
            </Select>
          </Field>
          <Field label="Language">
            <Select value={locale} onChange={(e) => setLocale(e.target.value as 'en' | 'bn')}>
              <option value="en">English</option>
              <option value="bn">বাংলা</option>
            </Select>
          </Field>
        </div>
        <Field label={channel === 'EMAIL' ? 'Email' : 'Mobile number'} hint={channel === 'EMAIL' ? undefined : 'Bangladesh mobile, e.g. +8801711000001'}>
          <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder={channel === 'EMAIL' ? 'customer@example.com' : '+8801…'} />
        </Field>
        {a.error && <p className="text-sm text-danger">{a.error}</p>}
      </div>
    </Dialog>
  );
}
