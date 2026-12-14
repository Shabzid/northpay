'use client';

import { ArrowRight, Lock } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { signIn, type Role } from '@/lib/api';

const SANDBOX: Record<Role, { id: string; password: string }> = {
  merchant: { id: '+8801711000001', password: 'Merchant#Sandbox1' },
  admin: { id: 'admin@northpay.local', password: 'NorthPay#Sandbox1' },
};

export function LoginForm() {
  const params = useSearchParams();
  const router = useRouter();
  const [role, setRole] = useState<Role>(params.get('role') === 'admin' ? 'admin' : 'merchant');
  const [id, setId] = useState(SANDBOX[role].id);
  const [password, setPassword] = useState(SANDBOX[role].password);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const home = role === 'admin' ? '/admin/merchants' : '/merchant';
  const next = params.get('next');
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : home;

  const switchRole = (r: Role) => {
    setRole(r);
    setId(SANDBOX[r].id);
    setPassword(SANDBOX[r].password);
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(role, id.trim(), password);
      router.push(target);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full max-w-sm">
      <div className="mb-6 flex items-center gap-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-md bg-brand text-lg font-bold text-white">N</div>
        <div>
          <div className="text-base font-semibold">NorthPay</div>
          <div className="text-xs text-ink-muted">Merchant &amp; acquirer back office</div>
        </div>
      </div>
      <Card>
        <CardBody>
          <form onSubmit={submit} className="space-y-4">
            <Segmented label="Account type" value={role} onChange={switchRole} options={[{ value: 'merchant', label: 'Merchant' }, { value: 'admin', label: 'Admin / Acquirer' }]} />
            <Field label={role === 'admin' ? 'Work email' : 'Mobile number'}>
              <Input value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" inputMode={role === 'admin' ? 'email' : 'tel'} required />
            </Field>
            <Field label="Password">
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
            </Field>
            {error && <p className="text-sm text-danger" role="alert">{error}</p>}
            <Button type="submit" variant="primary" className="w-full" disabled={busy}>
              <Lock size={14} /> {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
        </CardBody>
      </Card>
      <Link href={home} className="mt-4 flex items-center justify-center gap-1 text-sm text-ink-muted hover:text-ink">
        Continue with sandbox data <ArrowRight size={14} />
      </Link>
      <p className="mt-6 text-center text-xs text-ink-faint">Sandbox credentials are prefilled. Never share production credentials.</p>
    </div>
  );
}
