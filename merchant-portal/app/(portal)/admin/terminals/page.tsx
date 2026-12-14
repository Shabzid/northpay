'use client';

import { AlertTriangle, PauseCircle, PlayCircle, Power } from 'lucide-react';
import { useState } from 'react';
import { Attestation, TERMINAL_LABEL, TERMINAL_TONE } from '@/components/terminal-status';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Empty, ErrorNote, Kpi, Loading, PageHeader } from '@/components/ui/states';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { adminApi } from '@/lib/api';
import { formatCount, formatDateTime, relativeTo } from '@/lib/format';
import { useLoad, usePortal } from '@/lib/portal';
import type { Terminal } from '@/lib/types';

const RULE_LABEL: Record<string, string> = { VELOCITY_TERMINAL_RATE: 'Too many taps per minute', VELOCITY_DUPLICATE_TAP: 'Same card, same amount, twice' };

export default function FleetPage() {
  const { t, lang, toast } = usePortal();
  const [hours, setHours] = useState<'24' | '168' | '720'>('168');
  const fleet = useLoad(() => adminApi.terminals(), []);
  const alerts = useLoad(() => adminApi.velocityAlerts(Number(hours)), [hours]);
  const [target, setTarget] = useState<{ t: Terminal; action: 'kill' | 'suspend' | 'resume' } | null>(null);
  const list = fleet.data ?? [];
  const n = (f: (x: Terminal) => boolean) => formatCount(list.filter(f).length, lang);

  return (
    <>
      <PageHeader title={t('nav.fleet')} subtitle="Device integrity, risk alerts and the kill switch for every SoftPOS phone." />
      {fleet.error && <ErrorNote onRetry={fleet.reload}>{fleet.error}</ErrorNote>}
      <div className="mb-6 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi label="Active phones" value={n((x) => x.status === 'ACTIVE')} />
        <Kpi label="Attestation failing" value={n((x) => x.attestationStatus === 'FAIL' && x.status !== 'KILLED')} sub="Payments refused until it passes" />
        <Kpi label="Waiting for activation" value={n((x) => x.status === 'PENDING_ACTIVATION')} />
        <Kpi label="Killed" value={n((x) => x.status === 'KILLED')} />
      </div>

      <Card className="mb-6">
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <AlertTriangle size={14} className="text-warning" /> Velocity alerts
            </span>
          }
          subtitle="Declines with code 59 from the velocity rules (max taps per minute, duplicate tap window)."
          action={<Segmented size="sm" label="Alert window" value={hours} onChange={setHours} options={[{ value: '24', label: '24h' }, { value: '168', label: '7d' }, { value: '720', label: '30d' }]} />}
        />
        {!alerts.data ? (
          <Loading />
        ) : alerts.data.length === 0 ? (
          <Empty>No velocity declines in this window.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Terminal</Th>
                <Th>Merchant</Th>
                <Th>Rules hit</Th>
                <Th align="right">Declines</Th>
                <Th>Last</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {alerts.data.map((a) => {
                const term = list.find((x) => x.id === a.terminalId);
                return (
                  <Tr key={a.terminalId}>
                    <Td>
                      <div className="font-medium">{a.label ?? a.tid}</div>
                      <div className="font-mono text-xs text-ink-muted">{a.tid}</div>
                    </Td>
                    <Td>
                      <div>{a.merchant}</div>
                      <div className="font-mono text-xs text-ink-muted">{a.mid}</div>
                    </Td>
                    <Td className="text-xs">
                      {Object.entries(a.rules).map(([rule, c]) => (
                        <div key={rule}>
                          {RULE_LABEL[rule] ?? rule} × {c}
                        </div>
                      ))}
                    </Td>
                    <Td align="right" className="font-medium">{a.count}</Td>
                    <Td className="whitespace-nowrap text-xs text-ink-muted">{relativeTo(a.lastAt)}</Td>
                    <Td align="right">
                      {term && term.status !== 'KILLED' && (
                        <Button size="sm" variant="danger-outline" onClick={() => setTarget({ t: term, action: 'kill' })}>
                          <Power size={14} /> Kill
                        </Button>
                      )}
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader title="All terminals" />
        {!fleet.data ? (
          <Loading />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Terminal</Th>
                <Th>Merchant</Th>
                <Th>Status</Th>
                <Th>Play Integrity</Th>
                <Th>Device / app</Th>
                <Th>Last seen</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.map((x) => (
                <Tr key={x.id}>
                  <Td>
                    <div className="font-medium">{x.label ?? x.tid}</div>
                    <div className="font-mono text-xs text-ink-muted">{x.tid}</div>
                  </Td>
                  <Td className="text-sm">{x.merchant?.tradeName ?? '—'}</Td>
                  <Td>
                    <Badge tone={TERMINAL_TONE[x.status]}>{TERMINAL_LABEL[x.status]}</Badge>
                    {x.killedReason && <div className="mt-1 max-w-48 text-xs text-ink-muted">{x.killedReason}</div>}
                  </Td>
                  <Td>
                    <Attestation t={x} />
                    {x.lastAttestedAt && <div className="text-xs text-ink-faint">{relativeTo(x.lastAttestedAt)}</div>}
                  </Td>
                  <Td className="text-xs text-ink-muted">{x.deviceModel ? `${x.deviceModel} · ${x.osVersion} · v${x.appVersion}` : '—'}</Td>
                  <Td className="whitespace-nowrap text-xs text-ink-muted">{formatDateTime(x.lastSeenAt, lang)}</Td>
                  <Td align="right">
                    <div className="flex justify-end gap-1">
                      {x.status === 'ACTIVE' && (
                        <Button size="sm" variant="ghost" onClick={() => setTarget({ t: x, action: 'suspend' })}>
                          <PauseCircle size={14} /> Suspend
                        </Button>
                      )}
                      {x.status === 'SUSPENDED' && (
                        <Button size="sm" variant="ghost" onClick={() => setTarget({ t: x, action: 'resume' })}>
                          <PlayCircle size={14} /> Resume
                        </Button>
                      )}
                      {x.status !== 'KILLED' && (
                        <Button size="sm" variant="danger-outline" onClick={() => setTarget({ t: x, action: 'kill' })}>
                          <Power size={14} /> Kill
                        </Button>
                      )}
                    </div>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {target && (
        <TerminalActionDialog
          terminal={target.t}
          action={target.action}
          onClose={() => setTarget(null)}
          onDone={(msg) => {
            toast(msg);
            setTarget(null);
            fleet.reload();
            alerts.reload();
          }}
        />
      )}
    </>
  );
}

/** The kill switch is permanent: the operator must type the TID to confirm. */
function TerminalActionDialog({ terminal, action, onClose, onDone }: { terminal: Terminal; action: 'kill' | 'suspend' | 'resume'; onClose: () => void; onDone: (msg: string) => void }) {
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsReason = action !== 'resume';
  const valid = (!needsReason || reason.trim().length >= 3) && (action !== 'kill' || confirm.trim().toUpperCase() === terminal.tid);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await adminApi.terminalAction(terminal.id, action, needsReason ? reason.trim() : undefined);
      onDone(action === 'kill' ? `${terminal.tid} killed` : action === 'suspend' ? `${terminal.tid} suspended` : `${terminal.tid} resumed`);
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
      title={action === 'kill' ? `Kill ${terminal.tid}?` : action === 'suspend' ? `Suspend ${terminal.tid}?` : `Resume ${terminal.tid}?`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={action === 'resume' ? 'primary' : 'danger'} disabled={!valid || busy} onClick={run}>
            {action === 'kill' ? 'Kill terminal' : action === 'suspend' ? 'Suspend' : 'Resume'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-ink-muted">
          {action === 'kill' && 'The phone is signed out immediately, its device key is revoked and it can never take payments again. The merchant must pair a new phone. This cannot be undone.'}
          {action === 'suspend' && 'Payments from this phone are refused until it is resumed.'}
          {action === 'resume' && 'The phone can take payments again (after a passing attestation).'}
        </p>
        {needsReason && (
          <Field label="Reason (audit log)">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
          </Field>
        )}
        {action === 'kill' && (
          <Field label={`Type ${terminal.tid} to confirm`}>
            <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} className="font-mono" autoComplete="off" />
          </Field>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
