import { ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';
import type { Tone } from '@/lib/payments';
import type { Terminal } from '@/lib/types';

export const TERMINAL_TONE: Record<Terminal['status'], Tone> = { ACTIVE: 'success', PENDING_ACTIVATION: 'pending', SUSPENDED: 'neutral', KILLED: 'danger' };
export const TERMINAL_LABEL: Record<Terminal['status'], string> = { ACTIVE: 'Active', PENDING_ACTIVATION: 'Waiting for phone', SUSPENDED: 'Suspended', KILLED: 'Killed' };

export function Attestation({ t }: { t: Terminal }) {
  if (t.attestationStatus === 'PASS') return <span className="inline-flex items-center gap-1 text-xs text-success"><ShieldCheck size={14} /> Pass</span>;
  if (t.attestationStatus === 'FAIL') return <span className="inline-flex items-center gap-1 text-xs text-danger"><ShieldAlert size={14} /> Fail</span>;
  return <span className="inline-flex items-center gap-1 text-xs text-ink-muted"><ShieldQuestion size={14} /> Not yet</span>;
}

