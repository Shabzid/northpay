import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  AttestationSubmitRequest,
  CatalogItemInput,
  CreateCashSaleRequest,
  CreatePaymentLinkRequest,
  CreateSaleRequest,
  RefundRequest,
  SendReceiptRequest,
  TxnListQuery,
  VoidRequest,
} from '@northpay/shared-types';
import { notFound } from '../lib/errors.js';
import { terminalGuard } from '../auth/guards.js';
import type { Services } from '../container.js';
import { parse, txnDto } from './util.js';

const ctx = (req: FastifyRequest) => req.terminalCtx!;
const IdParam = z.object({ id: z.uuid() });

/** Routes called by the Android SoftPOS app. All are device-signed. */
export async function terminalRoutes(app: FastifyInstance, s: Services) {
  const signed = terminalGuard(s.deps, { requireAttestation: false });
  const payments = terminalGuard(s.deps, { requireAttestation: true });

  app.get('/v1/terminal/me', { preHandler: signed }, async (req) => s.terminals.config(ctx(req).terminal.id));

  app.post('/v1/terminal/attestation/nonce', { preHandler: signed }, async (req) => ({
    nonce: await s.terminals.issueAttestationNonce(ctx(req).terminal.id),
  }));

  app.post('/v1/terminal/attestation', { preHandler: signed }, async (req) =>
    s.terminals.attest(ctx(req).terminal, parse(AttestationSubmitRequest, req.body).integrityToken),
  );

  app.post('/v1/terminal/sales', { preHandler: payments }, async (req, reply) => {
    const { transaction, replayed } = await s.transactions.createSale(ctx(req), parse(CreateSaleRequest, req.body));
    reply.header('idempotent-replayed', String(replayed)).code(replayed ? 200 : 201);
    return { transaction: txnDto(transaction), replayed };
  });

  /** Cash is recorded (not authorised): it never touches the switch, so no attestation is needed. */
  app.post('/v1/terminal/cash-sales', { preHandler: signed }, async (req, reply) => {
    const { transaction, replayed } = await s.transactions.createCashSale(ctx(req), parse(CreateCashSaleRequest, req.body));
    reply.header('idempotent-replayed', String(replayed)).code(replayed ? 200 : 201);
    return { transaction: txnDto(transaction), replayed };
  });

  app.post('/v1/terminal/payment-links', { preHandler: payments }, async (req, reply) => {
    const { transaction, replayed, url } = await s.transactions.createPaymentLink(ctx(req), parse(CreatePaymentLinkRequest, req.body));
    reply.code(replayed ? 200 : 201);
    return { transaction: txnDto(transaction), replayed, url };
  });

  /** NPSB Transaction Status Inquiry for a pending Bangla QR / payment link (polled by the QR screen). */
  app.get('/v1/terminal/transactions/:id/tsi', { preHandler: signed }, async (req) => {
    const { id } = parse(IdParam, req.params);
    const t = await s.transactions.get(id, { terminalId: ctx(req).terminal.id });
    if (t.rail !== 'BANGLA_QR') throw notFound('QR transaction');
    const status = t.state === 'CAPTURED' || t.state === 'REFUNDED' ? 'PAID' : t.state === 'INITIATED' ? 'PENDING' : t.failureReason === 'QR_EXPIRED' ? 'EXPIRED' : 'FAILED';
    return {
      transactionId: t.id,
      reference: t.qrReference,
      status,
      state: t.state,
      rrn: t.rrn,
      payerInstitution: t.qrPayerInstitution,
      expiresAt: t.qrExpiresAt,
      qrIncentiveEligible: t.qrIncentiveEligible,
      checkedAt: new Date(),
    };
  });

  // ── Item library (synced with the portal) ──
  app.get('/v1/terminal/items', { preHandler: signed }, async (req) => s.catalog.list(ctx(req).merchant.id));
  app.post('/v1/terminal/items', { preHandler: signed }, async (req, reply) => {
    reply.code(201);
    return s.catalog.create(ctx(req).merchant.id, parse(CatalogItemInput, req.body));
  });
  app.put('/v1/terminal/items/:id', { preHandler: signed }, async (req) =>
    s.catalog.update(ctx(req).merchant.id, parse(IdParam, req.params).id, parse(CatalogItemInput.partial(), req.body)),
  );
  app.delete('/v1/terminal/items/:id', { preHandler: signed }, async (req) => s.catalog.remove(ctx(req).merchant.id, parse(IdParam, req.params).id));

  app.get('/v1/terminal/transactions', { preHandler: signed }, async (req) => {
    const r = await s.transactions.list({ terminalId: ctx(req).terminal.id }, parse(TxnListQuery, req.query));
    return { items: r.items.map(txnDto), nextCursor: r.nextCursor };
  });

  app.get('/v1/terminal/transactions/:id', { preHandler: signed }, async (req) => {
    const { id } = parse(IdParam, req.params);
    return txnDto(await s.transactions.get(id, { terminalId: ctx(req).terminal.id }));
  });

  app.post('/v1/terminal/voids', { preHandler: payments }, async (req) => {
    const b = parse(VoidRequest, req.body);
    const c = ctx(req);
    return txnDto(await s.transactions.voidSale(b.transactionId, { merchantId: c.merchant.id, terminalId: c.terminal.id }, `terminal:${c.terminal.tid}`, b.reason));
  });

  app.post('/v1/terminal/refunds', { preHandler: payments }, async (req, reply) => {
    const c = ctx(req);
    const { transaction, replayed } = await s.transactions.refund(parse(RefundRequest, req.body), { merchantId: c.merchant.id, terminalId: c.terminal.id }, `terminal:${c.terminal.tid}`);
    reply.code(replayed ? 200 : 201);
    return { transaction: txnDto(transaction), replayed };
  });

  app.get('/v1/terminal/batch', { preHandler: signed }, async (req) => s.transactions.batchSummary(ctx(req).terminal));
  app.post('/v1/terminal/batch/close', { preHandler: signed }, async (req) => s.transactions.closeBatch(ctx(req).terminal));

  app.get('/v1/terminal/transactions/:id/receipt', { preHandler: signed }, async (req) => {
    const { id } = parse(IdParam, req.params);
    const locale = parse(z.object({ locale: z.enum(['en', 'bn']).default('en') }), req.query).locale;
    return s.notifications.receiptShareText(id, { merchantId: ctx(req).merchant.id }, locale);
  });

  app.post('/v1/terminal/transactions/:id/receipt', { preHandler: signed }, async (req) => {
    const { id } = parse(IdParam, req.params);
    return s.notifications.sendReceipt(id, { merchantId: ctx(req).merchant.id }, parse(SendReceiptRequest, req.body));
  });
}
