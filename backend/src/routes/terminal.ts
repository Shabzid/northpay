import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AttestationSubmitRequest, CreateSaleRequest, RefundRequest, SendReceiptRequest, TxnListQuery, VoidRequest } from '@northpay/shared-types';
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
