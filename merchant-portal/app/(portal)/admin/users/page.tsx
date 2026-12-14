'use client';

import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Empty, ErrorNote, Loading, PageHeader } from '@/components/ui/states';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { adminApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useLoad, usePortal } from '@/lib/portal';
import type { AdminUser } from '@/lib/types';

const ROLE: Record<AdminUser['role'], string> = { ACQUIRER_ADMIN: 'Acquirer admin', OPERATIONS: 'Operations', RISK: 'Risk', SUPPORT: 'Support' };

export default function AdminUsersPage() {
  const { t, lang, toast, session } = usePortal();
  const me = session('admin')?.userId;
  const list = useLoad(() => adminApi.users(), []);
  const [reset, setReset] = useState<AdminUser | null>(null);

  return (
    <>
      <PageHeader title={t('nav.users')} subtitle="Every admin signs in with a password and an authenticator app. Reset an authenticator here when someone loses their phone." />
      {list.error && <ErrorNote onRetry={list.reload}>{list.error}</ErrorNote>}
      <Card>
        {!list.data ? (
          <Loading />
        ) : list.data.length === 0 ? (
          <Empty>No admin users.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Role</Th>
                <Th>Two-step verification</Th>
                <Th>Recovery codes</Th>
                <Th>Last sign-in</Th>
                <Th align="right">
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((u) => (
                <Tr key={u.id}>
                  <Td>
                    <div className="font-medium">{u.name}</div>
                    <div className="text-xs text-ink-muted">{u.email}</div>
                  </Td>
                  <Td className="text-xs">{ROLE[u.role]}</Td>
                  <Td>{u.mfaEnrolled ? <Badge tone="success">On</Badge> : <Badge tone="pending">Set up at next sign-in</Badge>}</Td>
                  <Td className="text-xs tabular-nums">
                    {u.mfaEnrolled ? <span className={u.recoveryCodesRemaining <= 3 ? 'font-medium text-warning-ink' : undefined}>{u.recoveryCodesRemaining} left</span> : '—'}
                  </Td>
                  <Td className="text-xs text-ink-muted">{u.lastLoginAt ? formatDateTime(u.lastLoginAt, lang) : 'Never'}</Td>
                  <Td align="right">
                    {u.id === me ? (
                      <span className="text-xs text-ink-faint">You</span>
                    ) : u.mfaEnrolled && (
                      <Button size="sm" onClick={() => setReset(u)}>
                        <RotateCcw size={13} /> Reset authenticator
                      </Button>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {reset && (
        <ResetDialog
          u={reset}
          onClose={() => setReset(null)}
          onDone={() => {
            toast(`${reset.name} will set up a new authenticator at next sign-in`);
            setReset(null);
            list.reload();
          }}
        />
      )}
    </>
  );
}

function ResetDialog({ u, onClose, onDone }: { u: AdminUser; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await adminApi.resetMfa(u.id);
      onDone();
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
      title="Reset authenticator?"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" onClick={run} disabled={busy}>
            {busy ? 'Resetting…' : 'Reset authenticator'}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-ink-muted">
        <p>
          <span className="font-medium text-ink">{u.name}</span>’s authenticator app and recovery codes stop working now. At their next sign-in they scan a new QR code.
        </p>
        <p>Confirm who is asking first (call them back on a known number). The reset is recorded in the audit log.</p>
        {error && (
          <p className="text-danger" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
