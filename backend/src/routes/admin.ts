import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  CreateDisputeRequest,
  IssueTerminalRequest,
  MdrConfigUpdate,
  MerchantDecisionRequest,
  MerchantStatus,
  ResolveDisputeRequest,
  SettlementRunRequest,
  StatsQuery,
  TerminalStatus,
  TxnListQuery,
} from '@northpay/shared-types';
import { adminGuard } from '../auth/guards.js';
import type { Services } from '../container.js';
import { trialBalance } from '../ledger/ledger.js';
import { forbidden } from '../lib/errors.js';
import { parse, txnDto } from './util.js';

const IdParam = z.object({ id: z.uuid() });
const admin = (req: FastifyRequest) => req.admin!;

/** Acquirer / admin console API. */
export async function adminRoutes(app: FastifyInstance, s: Services) {
  const guard = adminGuard(s.deps);
  const role =
    (...roles: string[]) =>
    async (req: FastifyRequest) => {
      if (!roles.includes(admin(req).role)) throw forbidden('ROLE_FORBIDDEN', `Requires role: ${roles.join(' or ')}`);
    };
  const ops = [guard, role('ACQUIRER_ADMIN', 'OPERATIONS')];
  const risk = [guard, role('ACQUIRER_ADMIN', 'RISK')];
  const superAdmin = [guard, role('ACQUIRER_ADMIN')];

  app.get('/v1/admin/overview', { preHandler: guard }, async () => s.reporting.overview());

  // ── Merchants / eKYC ──
  app.get('/v1/admin/merchants', { preHandler: guard }, async (req) =>
    s.merchants.list(parse(z.object({ status: z.enum(MerchantStatus).optional() }), req.query).status),
  );
  app.get('/v1/admin/merchants/:id', { preHandler: guard }, async (req) => s.merchants.get(parse(IdParam, req.params).id));

  app.post('/v1/admin/merchants/:id/approve', { preHandler: ops }, async (req) =>
    s.merchants.changeStatus(parse(IdParam, req.params).id, 'approve', { id: admin(req).sub }),
  );
  app.post('/v1/admin/merchants/:id/request-info', { preHandler: ops }, async (req) =>
    s.merchants.changeStatus(parse(IdParam, req.params).id, 'requestInfo', { id: admin(req).sub }, parse(MerchantDecisionRequest, req.body).reason),
  );
  app.post('/v1/admin/merchants/:id/reject', { preHandler: ops }, async (req) =>
    s.merchants.changeStatus(parse(IdParam, req.params).id, 'reject', { id: admin(req).sub }, parse(MerchantDecisionRequest, req.body).reason),
  );
  app.post('/v1/admin/merchants/:id/suspend', { preHandler: risk }, async (req) =>
    s.merchants.changeStatus(parse(IdParam, req.params).id, 'suspend', { id: admin(req).sub }, parse(MerchantDecisionRequest, req.body).reason),
  );
  app.post('/v1/admin/merchants/:id/reinstate', { preHandler: risk }, async (req) =>
    s.merchants.changeStatus(parse(IdParam, req.params).id, 'reinstate', { id: admin(req).sub }),
  );
  app.put('/v1/admin/merchants/:id/mdr', { preHandler: superAdmin }, async (req) =>
    s.merchants.updateMdr(parse(IdParam, req.params).id, parse(MdrConfigUpdate, req.body), { id: admin(req).sub }),
  );
  app.post('/v1/admin/merchants/:id/terminals', { preHandler: ops }, async (req, reply) => {
    const t = await s.merchants.issueTerminal(parse(IdParam, req.params).id, `admin:${admin(req).sub}`, parse(IssueTerminalRequest, req.body ?? {}).label);
    reply.code(201);
    return t;
  });

  // ── Terminal fleet ──
  app.get('/v1/admin/terminals', { preHandler: guard }, async (req) =>
    s.terminals.list(parse(z.object({ merchantId: z.uuid().optional(), status: z.enum(TerminalStatus).optional() }), req.query)),
  );
  app.post('/v1/admin/terminals/:id/kill', { preHandler: risk }, async (req) =>
    s.terminals.kill(parse(IdParam, req.params).id, `admin:${admin(req).sub}`, parse(MerchantDecisionRequest, req.body).reason),
  );
  app.post('/v1/admin/terminals/:id/suspend', { preHandler: risk }, async (req) =>
    s.terminals.suspend(parse(IdParam, req.params).id, `admin:${admin(req).sub}`, parse(MerchantDecisionRequest, req.body).reason),
  );
  app.post('/v1/admin/terminals/:id/resume', { preHandler: risk }, async (req) =>
    s.terminals.resume(parse(IdParam, req.params).id, `admin:${admin(req).sub}`),
  );

  // ── Transactions, settlement, ledger ──
  app.get('/v1/admin/transactions', { preHandler: guard }, async (req) => {
    const r = await s.transactions.list({}, parse(TxnListQuery, req.query));
    return { items: r.items.map(txnDto), nextCursor: r.nextCursor };
  });
  app.post('/v1/admin/settlements/run', { preHandler: ops }, async (req) =>
    s.settlement.runCardSettlement(parse(SettlementRunRequest, req.body).businessDate),
  );
  /** Spec alias: clearing + T+1 card settlement for a business date. */
  app.post('/v1/admin/clearing/run', { preHandler: ops }, async (req) =>
    s.settlement.runCardSettlement(parse(SettlementRunRequest, req.body).businessDate),
  );
  app.get('/v1/admin/clearing/summary', { preHandler: guard }, async (req) => {
    const q = parse(StatsQuery.extend({ merchantId: z.uuid().optional() }), req.query);
    return s.analytics.clearingSummary(q, q.merchantId);
  });
  app.get('/v1/admin/risk/velocity-alerts', { preHandler: guard }, async (req) =>
    s.analytics.velocityAlerts(parse(z.object({ sinceHours: z.coerce.number().int().min(1).max(720).default(24) }), req.query).sinceHours),
  );
  app.post('/v1/admin/settlements/retry', { preHandler: ops }, async () => s.settlement.retryPayouts());
  app.get('/v1/admin/settlements', { preHandler: guard }, async (req) =>
    s.reporting.listSettlements(parse(z.object({ merchantId: z.uuid().optional() }), req.query).merchantId),
  );
  app.get('/v1/admin/ledger/trial-balance', { preHandler: guard }, async () => trialBalance(s.deps.db));
  app.get('/v1/admin/stats/daily', { preHandler: guard }, async (req) => {
    const q = parse(StatsQuery.extend({ merchantId: z.uuid().optional() }), req.query);
    return s.reporting.dailyStats(q.from, q.to, q.merchantId);
  });

  // ── Disputes / chargebacks ──
  app.get('/v1/admin/disputes', { preHandler: guard }, async () => s.reporting.listDisputes({}));
  app.post('/v1/admin/disputes', { preHandler: risk }, async (req, reply) => {
    const d = await s.reporting.createDispute(parse(CreateDisputeRequest, req.body), admin(req).sub);
    reply.code(201);
    return d;
  });
  app.post('/v1/admin/disputes/:id/resolve', { preHandler: risk }, async (req) =>
    s.reporting.resolveDispute(parse(IdParam, req.params).id, parse(ResolveDisputeRequest, req.body).outcome, admin(req).sub),
  );

  // ── Admin users / two-step verification ──
  app.get('/v1/admin/users', { preHandler: superAdmin }, async () => s.auth.listAdmins());
  /** Lost authenticator: clears it so the admin enrols again at next sign-in. Never for yourself. */
  app.post('/v1/admin/users/:id/mfa/reset', { preHandler: superAdmin }, async (req) =>
    s.auth.resetAdminMfa(parse(IdParam, req.params).id, admin(req).sub),
  );

  app.get('/v1/admin/audit', { preHandler: superAdmin }, async (req) => {
    const q = parse(z.object({ entity: z.string().optional(), entityId: z.string().optional() }), req.query);
    return s.reporting.auditLog({ entity: q.entity, entityId: q.entityId });
  });
}
