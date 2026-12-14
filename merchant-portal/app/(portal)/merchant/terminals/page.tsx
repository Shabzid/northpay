'use client';

import { Plus, Smartphone } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { Empty, ErrorNote, Loading, PageHeader } from '@/components/ui/states';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { merchantApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useLoad, usePortal } from '@/lib/portal';
import type { Terminal } from '@/lib/types';
import { Attestation, TERMINAL_LABEL, TERMINAL_TONE } from '@/components/terminal-status';

export default function TerminalsPage() {
  const { t, lang } = usePortal();
  const list = useLoad(() => merchantApi.terminals(), []);
  const [pairing, setPairing] = useState(false);

  return (
    <>
      <PageHeader
        title={t('nav.terminals')}
        subtitle="Phones that take Tap to Pay and Bangla QR for your shop."
        actions={
          <Button variant="primary" onClick={() => setPairing(true)}>
            <Plus size={14} /> Pair New Phone
          </Button>
        }
      />
      {list.error && <ErrorNote onRetry={list.reload}>{list.error}</ErrorNote>}
      <Card>
        {!list.data ? (
          <Loading />
        ) : list.data.length === 0 ? (
          <Empty>No phones paired yet.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Terminal</Th>
                <Th>Status</Th>
                <Th>Device</Th>
                <Th>Integrity</Th>
                <Th>Last seen</Th>
                <Th>Activation code</Th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((x) => (
                <Tr key={x.id}>
                  <Td>
                    <div className="flex items-center gap-2">
                      <Smartphone size={16} className="text-ink-muted" />
                      <div>
                        <div className="font-medium">{x.label ?? x.tid}</div>
                        <div className="font-mono text-xs text-ink-muted">{x.tid}</div>
                      </div>
                    </div>
                  </Td>
                  <Td>
                    <Badge tone={TERMINAL_TONE[x.status]}>{TERMINAL_LABEL[x.status]}</Badge>
                  </Td>
                  <Td className="text-xs text-ink-muted">{x.deviceModel ? `${x.deviceModel} · ${x.osVersion ?? ''}` : '—'}</Td>
                  <Td>
                    <Attestation t={x} />
                  </Td>
                  <Td className="whitespace-nowrap text-xs text-ink-muted">{formatDateTime(x.lastSeenAt, lang)}</Td>
                  <Td className="font-mono text-xs">{x.status === 'PENDING_ACTIVATION' ? x.activationCode ?? '—' : '—'}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {pairing && (
        <PairDialog
          onClose={() => {
            setPairing(false);
            list.reload();
          }}
        />
      )}
    </>
  );
}

function PairDialog({ onClose }: { onClose: () => void }) {
  const [label, setLabel] = useState('');
  const [created, setCreated] = useState<Terminal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      setCreated(await merchantApi.pairPhone(label.trim()));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Pair new phone"
      footer={
        created ? (
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" disabled={busy} onClick={create}>
              Create activation code
            </Button>
          </>
        )
      }
    >
      {!created ? (
        <div className="space-y-4">
          <p className="text-sm text-ink-muted">Give the phone a name so staff can tell counters apart. You get a one-time code and QR to activate it in the NorthPay app.</p>
          <Field label="Name">
            <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="e.g. Counter 2" />
          </Field>
          {error && <p className="text-sm text-danger">{error}</p>}
        </div>
      ) : (
        <div className="space-y-4 text-center">
          <div className="mx-auto w-fit rounded-lg border border-line p-3">
            <QRCodeSVG value={`northpay://activate?code=${created.activationCode}&tid=${created.tid}`} size={168} level="M" />
          </div>
          <div>
            <div className="text-xs text-ink-muted">Activation code for {created.tid}</div>
            <div className="mt-1 font-mono text-2xl font-semibold tracking-[0.25em]">{created.activationCode}</div>
            <div className="mt-1 text-xs text-ink-muted">Expires {formatDateTime(created.activationExpiresAt)}</div>
          </div>
          <ol className="space-y-1 text-left text-sm text-ink-muted">
            <li>1. Install NorthPay on the new phone and open it.</li>
            <li>2. Scan this QR or type the code.</li>
            <li>3. Enter the 6-digit OTP sent by SMS to the owner&apos;s registered mobile.</li>
            <li>4. The phone passes a Play Integrity check, then is ready for Tap to Pay.</li>
          </ol>
        </div>
      )}
    </Dialog>
  );
}
