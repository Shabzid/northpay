'use client';

import { CheckCircle2, MessageSquareWarning, PauseCircle, PlayCircle, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog, Drawer } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { Chips } from '@/components/ui/segmented';
import { Dl, Empty, ErrorNote, Kpi, Loading, PageHeader } from '@/components/ui/states';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { adminApi } from '@/lib/api';
import { bps, formatCount, formatDate, relativeTo } from '@/lib/format';
import type { Tone } from '@/lib/payments';
import { useLoad, usePortal } from '@/lib/portal';
import type { Merchant, MerchantStatus } from '@/lib/types';

const STATUS: Record<MerchantStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'eKYC review', tone: 'pending' },
  INFO_REQUESTED: { label: 'Info requested', tone: 'info' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  SUSPENDED: { label: 'Suspended', tone: 'danger' },
};
const MCC: Record<string, string> = { '5411': 'Grocery / supermarket', '5814': 'Fast food / café', '5912': 'Pharmacy', '5651': 'Clothing', '5732': 'Electronics' };

type Filter = 'QUEUE' | 'ALL' | MerchantStatus;

export default function MerchantsPage() {
  const { t, lang } = usePortal();
  const [filter, setFilter] = useState<Filter>('QUEUE');
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useLoad(() => adminApi.merchants(), []);
  const all = list.data ?? [];
  const rows = all.filter((m) => (filter === 'ALL' ? true : filter === 'QUEUE' ? m.status === 'PENDING' || m.status === 'INFO_REQUESTED' : m.status === filter));
  const count = (s: MerchantStatus) => all.filter((m) => m.status === s).length;

  return (
    <>
      <PageHeader title={t('nav.merchants')} subtitle="Onboarding queue, pricing and status for every merchant." />
      {list.error && <ErrorNote onRetry={list.reload}>{list.error}</ErrorNote>}
      <div className="mb-6 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi label="Waiting for review" value={formatCount(count('PENDING'), lang)} />
        <Kpi label="Waiting on merchant" value={formatCount(count('INFO_REQUESTED'), lang)} />
        <Kpi label="Live merchants" value={formatCount(count('APPROVED'), lang)} />
        <Kpi label="Suspended" value={formatCount(count('SUSPENDED'), lang)} />
      </div>
      <Card>
        <div className="border-b border-line p-4">
          <Chips
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'QUEUE', label: `eKYC queue (${count('PENDING') + count('INFO_REQUESTED')})` },
              { value: 'APPROVED', label: 'Approved' },
              { value: 'SUSPENDED', label: 'Suspended' },
              { value: 'REJECTED', label: 'Rejected' },
              { value: 'ALL', label: 'All' },
            ]}
          />
        </div>
        {!list.data ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty>No merchants in this view.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Merchant</Th>
                <Th>Status</Th>
                <Th>Category</Th>
                <Th>City</Th>
                <Th align="right">Card / TakaPay / QR MDR</Th>
                <Th align="right">Phones</Th>
                <Th>Applied</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <Tr key={m.id} onClick={() => setOpenId(m.id)}>
                  <Td>
                    <div className="font-medium">{m.tradeName}</div>
                    <div className="font-mono text-xs text-ink-muted">{m.mid}</div>
                  </Td>
                  <Td>
                    <Badge tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Badge>
                  </Td>
                  <Td className="text-xs text-ink-muted">
                    {m.mcc} · {MCC[m.mcc] ?? 'Other'}
                  </Td>
                  <Td className="text-ink-muted">{m.city}</Td>
                  <Td align="right" className="text-xs">
                    {bps(m.cardMdrBps)} / {bps(m.takapayMdrBps)} / {bps(m.qrMdrBps)}
                  </Td>
                  <Td align="right">{m._count?.terminals ?? '—'}</Td>
                  <Td className="whitespace-nowrap text-xs text-ink-muted">{relativeTo(m.createdAt)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {openId && (
        <MerchantDrawer
          id={openId}
          onClose={() => setOpenId(null)}
          onChanged={() => {
            list.reload();
          }}
        />
      )}
    </>
  );
}

type Action = 'approve' | 'request-info' | 'reject' | 'suspend' | 'reinstate';
const ACTION_TEXT: Record<Action, { title: string; done: string; reason: boolean }> = {
  approve: { title: 'Approve merchant', done: 'Merchant approved', reason: false },
  'request-info': { title: 'Request more information', done: 'Information requested', reason: true },
  reject: { title: 'Reject application', done: 'Application rejected', reason: true },
  suspend: { title: 'Suspend merchant', done: 'Merchant suspended', reason: true },
  reinstate: { title: 'Reinstate merchant', done: 'Merchant reinstated', reason: false },
};

function MerchantDrawer({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { money, lang, toast } = usePortal();
  const m = useLoad(() => adminApi.merchant(id), [id]);
  const [action, setAction] = useState<Action | null>(null);
  const d = m.data;

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        title={d?.tradeName ?? 'Merchant'}
        subtitle={d ? <span className="font-mono">{d.mid}</span> : null}
        footer={
          d && (
            <>
              {(d.status === 'PENDING' || d.status === 'INFO_REQUESTED') && (
                <>
                  <Button size="sm" variant="danger-outline" onClick={() => setAction('reject')}>
                    <XCircle size={14} /> Reject
                  </Button>
                  {d.status === 'PENDING' && (
                    <Button size="sm" onClick={() => setAction('request-info')}>
                      <MessageSquareWarning size={14} /> Request Info
                    </Button>
                  )}
                  <Button size="sm" variant="primary" onClick={() => setAction('approve')}>
                    <CheckCircle2 size={14} /> Approve
                  </Button>
                </>
              )}
              {d.status === 'APPROVED' && (
                <Button size="sm" variant="danger" onClick={() => setAction('suspend')}>
                  <PauseCircle size={14} /> Suspend
                </Button>
              )}
              {d.status === 'SUSPENDED' && (
                <Button size="sm" variant="primary" onClick={() => setAction('reinstate')}>
                  <PlayCircle size={14} /> Reinstate
                </Button>
              )}
            </>
          )
        }
      >
        {m.error && <ErrorNote>{m.error}</ErrorNote>}
        {!d ? (
          <Loading />
        ) : (
          <div className="space-y-5">
            <div className="flex items-center gap-2">
              <Badge tone={STATUS[d.status].tone}>{STATUS[d.status].label}</Badge>
              <span className="text-xs text-ink-muted">Applied {formatDate(d.createdAt, lang)}</span>
            </div>
            {d.infoRequestedReason && d.status === 'INFO_REQUESTED' && <Note tone="info">Asked the merchant: {d.infoRequestedReason}</Note>}
            {d.suspendedReason && d.status === 'SUSPENDED' && <Note tone="danger">Suspended: {d.suspendedReason}</Note>}
            {d.rejectionReason && d.status === 'REJECTED' && <Note tone="danger">Rejected: {d.rejectionReason}</Note>}

            <section>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-faint">eKYC</h3>
              <Dl
                rows={[
                  ['Legal name', d.legalName],
                  ['Owner', `${d.ownerName} · NID ••••${d.ownerNidLast4}`],
                  ['Mobile', d.mobile],
                  ['Trade licence', <span key="tl" className="font-mono text-xs">{d.tradeLicenseNo}</span>],
                  ['TIN / BIN', <span key="tin" className="font-mono text-xs">{`${d.tinNo} / ${d.binNo ?? '—'}`}</span>],
                  ['MCC', `${d.mcc} · ${MCC[d.mcc] ?? 'Other'}`],
                  ['Address', `${d.addressLine}, ${d.city} ${d.postalCode}`],
                  ['Payout account', d.settlementAccounts?.[0] ? `${d.settlementAccounts[0].bankName ?? d.settlementAccounts[0].mfsProvider} · ${d.settlementAccounts[0].accountNumberMasked}` : '—'],
                ]}
              />
              <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                {['NID (front/back)', 'Trade licence', 'Shop photo'].map((doc) => (
                  <div key={doc} className="rounded-md border border-dashed border-line p-2 text-center text-ink-muted">
                    {doc}
                    <div className="text-success">Verified via EC / RJSC</div>
                  </div>
                ))}
              </div>
            </section>

            <PricingCard m={d} money={money} onSaved={(next) => { toast('Pricing updated'); m.reload(); onChanged(); return next; }} />
          </div>
        )}
      </Drawer>
      {action && d && (
        <ActionDialog
          merchant={d}
          action={action}
          onClose={() => setAction(null)}
          onDone={() => {
            toast(ACTION_TEXT[action].done);
            setAction(null);
            m.reload();
            onChanged();
          }}
        />
      )}
    </>
  );
}

function Note({ tone, children }: { tone: 'info' | 'danger'; children: React.ReactNode }) {
  return <div className={tone === 'info' ? 'rounded-md bg-brand/5 px-3 py-2 text-sm text-brand' : 'rounded-md bg-danger/5 px-3 py-2 text-sm text-danger'}>{children}</div>;
}

function PricingCard({ m, money, onSaved }: { m: Merchant; money: (p: number) => string; onSaved: (m: Merchant) => void }) {
  const [card, setCard] = useState(String(m.cardMdrBps / 100));
  const [takapay, setTakapay] = useState(String(m.takapayMdrBps / 100));
  const [qr, setQr] = useState(String(m.qrMdrBps / 100));
  const [cvm, setCvm] = useState(String(m.cvmLimitPoisha / 100));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the form when another merchant loads
    setCard(String(m.cardMdrBps / 100));
    setTakapay(String(m.takapayMdrBps / 100));
    setQr(String(m.qrMdrBps / 100));
    setCvm(String(m.cvmLimitPoisha / 100));
  }, [m]);
  const toBps = (s: string) => Math.round(Number(s) * 100);
  const valid = [card, takapay, qr].every((v) => Number.isFinite(Number(v)) && toBps(v) >= 0 && toBps(v) <= 1000) && Number(cvm) >= 0;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await adminApi.updatePricing(m.id, { cardMdrBps: toBps(card), takapayMdrBps: toBps(takapay), qrMdrBps: toBps(qr), cvmLimitPoisha: Math.round(Number(cvm) * 100) }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title="Pricing and limits" subtitle="MDR in percent of the sale. VAT (15%) is added on top of MDR." />
      <CardBody className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Card MDR %" hint="Visa, Mastercard, UnionPay, wallets">
            <Input inputMode="decimal" value={card} onChange={(e) => setCard(e.target.value)} />
          </Field>
          <Field label="TakaPay MDR %" hint="NPSB domestic card">
            <Input inputMode="decimal" value={takapay} onChange={(e) => setTakapay(e.target.value)} />
          </Field>
          <Field label="Bangla QR MDR %" hint="Bangladesh Bank: 0% P2M">
            <Input inputMode="decimal" value={qr} onChange={(e) => setQr(e.target.value)} />
          </Field>
        </div>
        <Field label="Contactless CVM limit (৳)" hint={`Above ${money(Math.round(Number(cvm) * 100) || 0)} a physical card needs PIN on glass; wallets use CDCVM.`}>
          <Input inputMode="decimal" value={cvm} onChange={(e) => setCvm(e.target.value)} />
        </Field>
        {error && <p className="text-sm text-danger">{error}</p>}
        <div className="flex justify-end">
          <Button size="sm" variant="primary" disabled={!valid || busy} onClick={save}>
            Save pricing
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

function ActionDialog({ merchant, action, onClose, onDone }: { merchant: Merchant; action: Action; onClose: () => void; onDone: () => void }) {
  const cfg = ACTION_TEXT[action];
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = !cfg.reason || reason.trim().length >= 3;
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await adminApi.merchantAction(merchant.id, action, cfg.reason ? reason.trim() : undefined);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const danger = action === 'reject' || action === 'suspend';
  return (
    <Dialog
      open
      onClose={onClose}
      title={cfg.title}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} disabled={!valid || busy} onClick={run}>
            {cfg.title.split(' ')[0]}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-ink-muted">
          {action === 'approve' && `${merchant.tradeName} can start taking payments. Their phones activate with the issued codes.`}
          {action === 'request-info' && 'The merchant is told what to fix and can resubmit from their portal.'}
          {action === 'reject' && 'The application is closed. The merchant is told why.'}
          {action === 'suspend' && 'All payments from this merchant stop at once. Settlement of past sales continues.'}
          {action === 'reinstate' && 'Payments are allowed again.'}
        </p>
        {cfg.reason && (
          <Field label="Reason (sent to the merchant and recorded in the audit log)">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
          </Field>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
