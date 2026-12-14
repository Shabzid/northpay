'use client';

import { CheckCircle2, Clock, ShieldCheck, XCircle } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useEffect, useState } from 'react';
import { Wordmark } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Loading } from '@/components/ui/states';
import { publicApi, type Source } from '@/lib/api';
import { formatBDT, formatDateTime } from '@/lib/format';
import type { PublicPayLink } from '@/lib/types';

export function PayLinkView({ reference }: { reference: string }) {
  const [link, setLink] = useState<PublicPayLink | null>(null);
  const [source, setSource] = useState<Source>('live');
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await publicApi.payLink(reference);
      setLink(r.link);
      setSource(r.source);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [reference]);

  useEffect(() => {
    let alive = true;
    const tick = () => alive && void load();
    tick();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') tick();
    }, 3000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [load]);

  const simulate = async () => {
    setPaying(true);
    try {
      await publicApi.sandboxPay(reference, source);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPaying(false);
    }
  };

  if (error && !link)
    return (
      <Card className="w-full max-w-sm">
        <CardBody className="py-10 text-center">
          <XCircle className="mx-auto text-danger" size={36} />
          <h1 className="mt-3 text-base font-semibold">Payment link not found</h1>
          <p className="mt-1 text-sm text-ink-muted">{error}</p>
        </CardBody>
      </Card>
    );
  if (!link) return <Loading />;

  return (
    <div className="w-full max-w-sm">
      <Card>
        <CardBody className="text-center">
          <div className="text-xs uppercase tracking-wide text-ink-faint">Pay to</div>
          <h1 className="mt-1 text-lg font-semibold">{link.merchantName}</h1>
          <div className="text-xs text-ink-muted">{link.merchantCity}</div>
          <div className="mt-4 text-3xl font-semibold tabular-nums">{formatBDT(link.amountPoisha)}</div>
          {link.note && <p className="mt-1 text-sm text-ink-muted">{link.note}</p>}

          {link.status === 'PENDING' && link.qrPayload && (
            <>
              <div className="mx-auto mt-5 w-fit rounded-lg border border-line bg-white p-3">
                <QRCodeSVG value={link.qrPayload} size={208} level="M" marginSize={0} title="Bangla QR code" />
              </div>
              <p className="mt-3 text-sm text-ink-muted">Scan with bKash, Nagad, Rocket, or any bank app that supports Bangla QR.</p>
              <div className="mt-3 inline-flex items-center gap-1.5 text-xs text-ink-muted">
                <Clock size={12} /> Waiting for payment{link.expiresAt ? ` · expires ${formatDateTime(link.expiresAt)}` : ''}
              </div>
            </>
          )}
          {link.status === 'PAID' && (
            <div className="mt-6 rounded-md bg-success/10 px-4 py-5">
              <CheckCircle2 className="mx-auto text-success" size={36} />
              <div className="mt-2 font-semibold">Payment received</div>
              <div className="text-sm text-ink-muted">You can close this page.</div>
            </div>
          )}
          {link.status === 'EXPIRED' && (
            <div className="mt-6 rounded-md bg-surface-muted px-4 py-5">
              <XCircle className="mx-auto text-ink-faint" size={36} />
              <div className="mt-2 font-semibold">This link has expired</div>
              <div className="text-sm text-ink-muted">Ask the merchant for a new payment link.</div>
            </div>
          )}
          <div className="mt-5 font-mono text-[11px] text-ink-faint">Ref {link.reference}</div>
        </CardBody>
      </Card>
      {link.status === 'PENDING' && (
        <div className="mt-4 rounded-md border border-dashed border-line bg-white p-3 text-center">
          <div className="text-xs text-ink-muted">Sandbox only: no real money moves.</div>
          <Button size="sm" className="mt-2" disabled={paying} onClick={simulate}>
            {paying ? 'Paying…' : 'Simulate payment'}
          </Button>
        </div>
      )}
      <div className="mt-4 flex items-center justify-center gap-1.5 text-xs text-ink-faint">
        <ShieldCheck size={12} /> Secured by <Wordmark className="h-3.5" /> · NPSB Bangla QR
      </div>
    </div>
  );
}
