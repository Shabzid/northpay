import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  ActivationOtpRequest,
  AdminLoginRequest,
  MerchantLoginRequest,
  MfaResendRequest,
  MfaVerifyRequest,
  MerchantRegistrationRequest,
  TerminalActivationRequest,
} from '@northpay/shared-types';
import { SandboxAcquirerAdapter } from '../acquirer/sandbox.js';
import { notFound } from '../lib/errors.js';
import type { Services } from '../container.js';
import { parse } from './util.js';

export async function publicRoutes(app: FastifyInstance, s: Services) {
  app.get('/health', async (_req, reply) => {
    const [db, kv] = await Promise.all([
      s.deps.db.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
      s.deps.kv.ping(),
    ]);
    reply.code(db && kv ? 200 : 503);
    return { status: db && kv ? 'ok' : 'degraded', db, redis: kv, sandbox: s.deps.config.SANDBOX_MODE, acquirer: s.deps.acquirer.name };
  });

  app.post('/v1/auth/admin/login', async (req) => {
    const b = parse(AdminLoginRequest, req.body);
    return s.auth.adminLogin(b.email, b.password);
  });

  app.post('/v1/auth/merchant/login', async (req) => {
    const b = parse(MerchantLoginRequest, req.body);
    return s.auth.merchantLogin(b.mobile, b.password);
  });

  // Second step of sign-in: the `mfaToken` from the password step plus the code.
  app.post('/v1/auth/admin/mfa/verify', async (req) => {
    const b = parse(MfaVerifyRequest, req.body);
    return s.auth.adminVerifyMfa(b.mfaToken, b.code);
  });

  app.post('/v1/auth/merchant/mfa/verify', async (req) => {
    const b = parse(MfaVerifyRequest, req.body);
    return s.auth.merchantVerifyMfa(b.mfaToken, b.code);
  });

  app.post('/v1/auth/merchant/mfa/resend', async (req) => {
    return s.auth.merchantResendCode(parse(MfaResendRequest, req.body).mfaToken);
  });

  app.post('/v1/onboarding/merchants', async (req, reply) => {
    const m = await s.merchants.register(parse(MerchantRegistrationRequest, req.body));
    reply.code(201);
    return { id: m.id, mid: m.mid, status: m.status, tradeName: m.tradeName };
  });

  app.post('/v1/terminals/activation/otp', async (req) => {
    return s.terminals.requestActivationOtp(parse(ActivationOtpRequest, req.body).activationCode);
  });

  app.post('/v1/terminals/activation', async (req, reply) => {
    const res = await s.terminals.activate(parse(TerminalActivationRequest, req.body));
    reply.code(201);
    return res;
  });

  /** Customer-facing receipt, reached by scanning the receipt QR. Token is an HMAC-signed txn id. */
  app.get('/v1/public/receipts/:token', async (req) => {
    const { token } = req.params as { token: string };
    const id = s.notifications.signer.verify(token);
    if (!id) throw notFound('Receipt');
    const { receipt } = await s.notifications.receiptFor(id);
    return receipt;
  });

  /** Hosted payment-link page data (rendered by the portal at /pay/<reference>). No card data, no PII. */
  app.get('/v1/public/pay/:reference', async (req) => {
    const { reference } = parse(z.object({ reference: z.string().regex(/^[A-Za-z0-9]{6,25}$/) }), req.params);
    const t = await s.deps.db.transaction.findUnique({ where: { qrReference: reference }, include: { merchant: { select: { tradeName: true, city: true } } } });
    if (!t || t.paymentMethod !== 'PAYMENT_LINK') throw notFound('Payment link');
    const current = t.state === 'INITIATED' ? await s.transactions.refreshQrStatus(t.id) : t;
    return {
      reference,
      merchantName: t.merchant.tradeName,
      merchantCity: t.merchant.city,
      amountPoisha: t.amountPoisha,
      note: t.paymentLinkNote,
      status: current.state === 'INITIATED' ? 'PENDING' : current.state === 'CAPTURED' || current.state === 'REFUNDED' ? 'PAID' : 'EXPIRED',
      qrPayload: current.state === 'INITIATED' ? t.qrPayload : null,
      expiresAt: t.qrExpiresAt,
    };
  });

  if (s.deps.config.SANDBOX_MODE && s.deps.acquirer instanceof SandboxAcquirerAdapter) {
    const acquirer = s.deps.acquirer;
    /** Simulates the customer paying a Bangla QR from their bank / MFS app. Sandbox only. */
    app.post('/v1/sandbox/qr/:reference/pay', async (req) => {
      const { reference } = req.params as { reference: string };
      const b = parse(
        z.object({ payerInstitution: z.string().max(60).optional(), amountPoisha: z.number().int().positive().optional(), fail: z.boolean().optional() }),
        req.body ?? {},
      );
      let q;
      try {
        q = acquirer.simulateQrPayment(reference, { payerInstitution: b.payerInstitution, amount: b.amountPoisha as never, fail: b.fail });
      } catch {
        throw notFound('QR reference');
      }
      // Like NPSB's credit notification: run TSI now so the sale is captured, journalled and paid out
      // immediately instead of waiting for the terminal's next poll.
      const t = await s.deps.db.transaction.findUnique({ where: { qrReference: reference }, select: { id: true } });
      const txn = t ? await s.transactions.refreshQrStatus(t.id) : null;
      return {
        reference,
        status: q.status,
        rrn: q.rrn ?? null,
        transaction: txn && { id: txn.id, state: txn.state, settlementId: txn.settlementId, qrIncentiveEligible: txn.qrIncentiveEligible },
      };
    });
  }
}
