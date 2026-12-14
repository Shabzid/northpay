import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  ActivationOtpRequest,
  AdminLoginRequest,
  MerchantLoginRequest,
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

  if (s.deps.config.SANDBOX_MODE && s.deps.acquirer instanceof SandboxAcquirerAdapter) {
    const acquirer = s.deps.acquirer;
    /** Simulates the customer paying a Bangla QR from their bank / MFS app. Sandbox only. */
    app.post('/v1/sandbox/qr/:reference/pay', async (req) => {
      const { reference } = req.params as { reference: string };
      const b = parse(
        z.object({ payerInstitution: z.string().max(60).optional(), amountPoisha: z.number().int().positive().optional(), fail: z.boolean().optional() }),
        req.body ?? {},
      );
      try {
        const q = acquirer.simulateQrPayment(reference, { payerInstitution: b.payerInstitution, amount: b.amountPoisha as never, fail: b.fail });
        return { reference, status: q.status, rrn: q.rrn ?? null };
      } catch {
        throw notFound('QR reference');
      }
    });
  }
}
