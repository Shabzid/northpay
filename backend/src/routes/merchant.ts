import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { DisputeResponseRequest, RefundRequest, SendReceiptRequest, StatsQuery, TxnListQuery, VoidRequest } from '@northpay/shared-types';
import { merchantGuard } from '../auth/guards.js';
import type { Services } from '../container.js';
import { forbidden } from '../lib/errors.js';
import { parse, txnDto } from './util.js';

const mid = (req: FastifyRequest) => req.merchantUser!.merchantId;
const IdParam = z.object({ id: z.uuid() });

/** Merchant portal API. */
export async function merchantRoutes(app: FastifyInstance, s: Services) {
  const guard = merchantGuard(s.deps);
  const ownerOrManager = async (req: FastifyRequest) => {
    if (req.merchantUser!.role === 'CASHIER') throw forbidden('ROLE_FORBIDDEN', 'Owner or manager role required');
    const m = await s.deps.db.merchant.findUniqueOrThrow({ where: { id: mid(req) }, select: { status: true } });
    if (m.status !== 'APPROVED') throw forbidden('MERCHANT_NOT_ACTIVE', `Merchant is ${m.status}`);
  };

  app.get('/v1/merchant/me', { preHandler: guard }, async (req) => s.merchants.get(mid(req)));

  app.get('/v1/merchant/transactions', { preHandler: guard }, async (req) => {
    const r = await s.transactions.list({ merchantId: mid(req) }, parse(TxnListQuery, req.query));
    return { items: r.items.map(txnDto), nextCursor: r.nextCursor };
  });

  app.get('/v1/merchant/transactions/:id', { preHandler: guard }, async (req) =>
    txnDto(await s.transactions.get(parse(IdParam, req.params).id, { merchantId: mid(req) })),
  );

  app.post('/v1/merchant/voids', { preHandler: [guard, ownerOrManager] }, async (req) => {
    const b = parse(VoidRequest, req.body);
    return txnDto(await s.transactions.voidSale(b.transactionId, { merchantId: mid(req) }, `merchant-user:${req.merchantUser!.sub}`, b.reason));
  });

  app.post('/v1/merchant/refunds', { preHandler: [guard, ownerOrManager] }, async (req, reply) => {
    const { transaction, replayed } = await s.transactions.refund(parse(RefundRequest, req.body), { merchantId: mid(req) }, `merchant-user:${req.merchantUser!.sub}`);
    reply.code(replayed ? 200 : 201);
    return { transaction: txnDto(transaction), replayed };
  });

  app.post('/v1/merchant/transactions/:id/receipt', { preHandler: guard }, async (req) =>
    s.notifications.sendReceipt(parse(IdParam, req.params).id, { merchantId: mid(req) }, parse(SendReceiptRequest, req.body)),
  );

  app.get('/v1/merchant/settlements', { preHandler: guard }, async (req) => s.reporting.listSettlements(mid(req)));

  app.get('/v1/merchant/stats/daily', { preHandler: guard }, async (req) => {
    const q = parse(StatsQuery, req.query);
    return s.reporting.dailyStats(q.from, q.to, mid(req));
  });

  app.get('/v1/merchant/terminals', { preHandler: guard }, async (req) => s.terminals.list({ merchantId: mid(req) }));

  app.get('/v1/merchant/disputes', { preHandler: guard }, async (req) => s.reporting.listDisputes({ merchantId: mid(req) }));

  app.post('/v1/merchant/disputes/:id/response', { preHandler: [guard, ownerOrManager] }, async (req) =>
    s.reporting.respondDispute(parse(IdParam, req.params).id, mid(req), parse(DisputeResponseRequest, req.body).response),
  );
}
