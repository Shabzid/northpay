'use client';

import { ArrowLeft, ArrowRight, Copy, KeyRound, Lock, MessageSquareText, ShieldCheck, Smartphone } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { resendSignInCode, startSignIn, verifySignIn, type MfaChallenge, type Role } from '@/lib/api';

const SANDBOX: Record<Role, { id: string; password: string }> = {
  merchant: { id: '+8801711000001', password: 'Merchant#Sandbox1' },
  admin: { id: 'admin@northpay.local', password: 'NorthPay#Sandbox1' },
};
/** SANDBOX_FIXED_OTP: the sandbox backend accepts it as the second factor (production refuses the setting). */
const SANDBOX_CODE = '123456';

type Step = { kind: 'password' } | { kind: 'code'; challenge: MfaChallenge } | { kind: 'recovery-codes'; codes: string[] };

/** Groups a base32 secret in fours so it can be typed into an authenticator app by hand. */
const groupSecret = (s: string) => s.replace(/(.{4})/g, '$1 ').trim();

export function LoginForm() {
  const params = useSearchParams();
  const router = useRouter();
  const [role, setRole] = useState<Role>(params.get('role') === 'admin' ? 'admin' : 'merchant');
  const [id, setId] = useState(SANDBOX[role].id);
  const [password, setPassword] = useState(SANDBOX[role].password);
  const [step, setStep] = useState<Step>({ kind: 'password' });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const home = role === 'admin' ? '/admin/merchants' : '/merchant';
  const next = params.get('next');
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : home;
  const isSandboxAccount = id.trim() === SANDBOX[role].id;

  const switchRole = (r: Role) => {
    setRole(r);
    setId(SANDBOX[r].id);
    setPassword(SANDBOX[r].password);
    setStep({ kind: 'password' });
    setError(null);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submitPassword = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const challenge = await startSignIn(role, id.trim(), password);
      setCode(isSandboxAccount ? SANDBOX_CODE : '');
      setStep({ kind: 'code', challenge });
    });
  };

  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    if (step.kind !== 'code') return;
    void run(async () => {
      const r = await verifySignIn(role, step.challenge.mfaToken, code);
      if (r.recoveryCodes?.length) {
        setStep({ kind: 'recovery-codes', codes: r.recoveryCodes });
        return;
      }
      if (r.recoveryCodesRemaining !== undefined && r.recoveryCodesRemaining <= 3) {
        window.alert(`You have ${r.recoveryCodesRemaining} recovery codes left. Ask an acquirer admin to reset your two-step verification to get new ones.`);
      }
      router.push(target);
    });
  };

  const resend = () => {
    if (step.kind !== 'code') return;
    void run(async () => {
      const r = await resendSignInCode(step.challenge.mfaToken);
      setInfo(`A new code was sent to ${r.maskedMobile}.`);
    });
  };

  const back = () => {
    setStep({ kind: 'password' });
    setCode('');
    setError(null);
    setInfo(null);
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
          {step.kind === 'password' && (
            <form onSubmit={submitPassword} className="space-y-4">
              <Segmented label="Account type" value={role} onChange={switchRole} options={[{ value: 'merchant', label: 'Merchant' }, { value: 'admin', label: 'Admin / Acquirer' }]} />
              <Field label={role === 'admin' ? 'Work email' : 'Mobile number'}>
                <Input value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" inputMode={role === 'admin' ? 'email' : 'tel'} required />
              </Field>
              <Field label="Password">
                <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
              </Field>
              {error && <p className="text-sm text-danger" role="alert">{error}</p>}
              <Button type="submit" variant="primary" className="w-full" disabled={busy}>
                <Lock size={14} /> {busy ? 'Checking…' : 'Continue'}
              </Button>
            </form>
          )}

          {step.kind === 'code' && (
            <form onSubmit={submitCode} className="space-y-4">
              <CodeStepHeader challenge={step.challenge} />
              {step.challenge.method === 'TOTP_ENROLL' && <EnrolPanel secret={step.challenge.secret} otpauthUrl={step.challenge.otpauthUrl} />}
              <Field
                label={step.challenge.method === 'SMS' ? 'Code from the SMS' : 'Code from your authenticator app'}
                hint={step.challenge.method === 'TOTP' ? 'Lost your phone? Enter one of your recovery codes instead.' : undefined}
              >
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  autoComplete="one-time-code"
                  inputMode={step.challenge.method === 'TOTP' ? 'text' : 'numeric'}
                  placeholder={step.challenge.method === 'TOTP' ? '123456 or XXXX-XXXX-XXXX' : '6-digit code'}
                  maxLength={step.challenge.method === 'TOTP' ? 14 : 6}
                  className="font-mono tracking-widest"
                  autoFocus
                  required
                />
              </Field>
              {error && <p className="text-sm text-danger" role="alert">{error}</p>}
              {info && <p className="text-sm text-ink-muted" role="status">{info}</p>}
              <Button type="submit" variant="primary" className="w-full" disabled={busy || code.trim().length < 6}>
                <ShieldCheck size={14} /> {busy ? 'Verifying…' : step.challenge.method === 'TOTP_ENROLL' ? 'Turn on and sign in' : 'Verify and sign in'}
              </Button>
              <div className="flex items-center justify-between text-sm">
                <button type="button" onClick={back} className="flex items-center gap-1 text-ink-muted hover:text-ink">
                  <ArrowLeft size={14} /> Back
                </button>
                {step.challenge.method === 'SMS' && (
                  <button type="button" onClick={resend} disabled={busy} className="text-brand hover:underline disabled:opacity-50">
                    Send a new code
                  </button>
                )}
              </div>
              {isSandboxAccount && <p className="text-xs text-ink-faint">Sandbox: the fixed code {SANDBOX_CODE} is prefilled.</p>}
            </form>
          )}

          {step.kind === 'recovery-codes' && <RecoveryCodes codes={step.codes} onDone={() => router.push(target)} />}
        </CardBody>
      </Card>
      <Link href={home} className="mt-4 flex items-center justify-center gap-1 text-sm text-ink-muted hover:text-ink">
        Continue with sandbox data <ArrowRight size={14} />
      </Link>
      <p className="mt-6 text-center text-xs text-ink-faint">Sandbox credentials are prefilled. Never share production credentials or codes.</p>
    </div>
  );
}

function CodeStepHeader({ challenge }: { challenge: MfaChallenge }) {
  const [Icon, title, text] =
    challenge.method === 'SMS'
      ? [MessageSquareText, 'Check your phone', `We sent a 6-digit code to ${challenge.maskedMobile}. It is valid for 5 minutes.`]
      : challenge.method === 'TOTP_ENROLL'
        ? [Smartphone, 'Set up two-step verification', 'Admin accounts need an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…).']
        : [KeyRound, 'Two-step verification', 'Open your authenticator app and enter the 6-digit code for NorthPay.'];
  return (
    <div className="flex gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand">
        <Icon size={18} />
      </div>
      <div>
        <div className="text-sm font-semibold">{title}</div>
        <p className="text-xs text-ink-muted">{text}</p>
      </div>
    </div>
  );
}

function EnrolPanel({ secret, otpauthUrl }: { secret: string; otpauthUrl: string }) {
  return (
    <div className="rounded-md border border-line bg-surface-muted p-3 text-xs text-ink-muted">
      <ol className="mb-3 list-decimal space-y-1 pl-4">
        <li>Scan this QR code with your authenticator app.</li>
        <li>Enter the 6-digit code it shows.</li>
      </ol>
      <div className="flex justify-center rounded bg-white p-2">
        <QRCodeSVG value={otpauthUrl} size={160} level="M" aria-label="Authenticator setup QR code" />
      </div>
      <p className="mt-3">Can’t scan? Enter this key by hand (time-based):</p>
      <code className="mt-1 block rounded bg-white px-2 py-1 text-center font-mono text-[13px] text-ink select-all">{groupSecret(secret)}</code>
    </div>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard?.writeText(codes.join('\n')).catch(() => undefined);
    setCopied(true);
  };
  return (
    <div className="space-y-4">
      <div className="flex gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-success/10 text-success">
          <ShieldCheck size={18} />
        </div>
        <div>
          <div className="text-sm font-semibold">Two-step verification is on</div>
          <p className="text-xs text-ink-muted">Save these recovery codes somewhere safe. Each works once if you lose your phone. They will not be shown again.</p>
        </div>
      </div>
      <ul className="grid grid-cols-2 gap-1 rounded-md border border-line bg-surface-muted p-3 font-mono text-[13px]">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <Button className="w-full" onClick={copy}>
        <Copy size={14} /> {copied ? 'Copied' : 'Copy codes'}
      </Button>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> I have saved my recovery codes
      </label>
      <Button variant="primary" className="w-full" disabled={!saved} onClick={onDone}>
        Continue <ArrowRight size={14} />
      </Button>
    </div>
  );
}
