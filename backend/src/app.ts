import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { ZodError } from 'zod';
import { IllegalTransitionError, redactCardData } from '@northpay/shared-types';
import type { Services } from './container.js';
import { AppError } from './lib/errors.js';
import { adminRoutes } from './routes/admin.js';
import { merchantRoutes } from './routes/merchant.js';
import { publicRoutes } from './routes/public.js';
import { terminalRoutes } from './routes/terminal.js';

/** Logger config: secrets redacted by path, card-like data scrubbed from every string. */
export const loggerOptions = {
  level: process.env.LOG_LEVEL ?? 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-np-signature"]',
      '*.password',
      '*.otp',
      '*.ownerNid',
      '*.accountNumber',
      '*.walletNumber',
      '*.integrityToken',
      '*.encryptedEmvBlob',
      '*.token',
    ],
    censor: '[REDACTED]',
  },
  hooks: {
    logMethod(this: unknown, args: unknown[], method: (...a: unknown[]) => void) {
      method.apply(this, args.map((a) => (typeof a === 'string' ? redactCardData(a) : a)));
    },
  },
} satisfies FastifyServerOptions['logger'];

export async function buildApp(services: Services, opts: { logger?: FastifyServerOptions['logger'] } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger ?? false,
    bodyLimit: 64 * 1024,
    trustProxy: true,
    genReqId: () => crypto.randomUUID(),
  });

  // Keep the raw body: terminal request signatures are computed over the exact bytes sent.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    req.rawBody = body as string;
    if (!body) return done(null, undefined);
    try {
      done(null, JSON.parse(body as string));
    } catch {
      done(new AppError(400, 'INVALID_JSON', 'Request body is not valid JSON'), undefined);
    }
  });

  // BigInt (poisha columns) -> number. All amounts are < 2^53 (enforced by DB checks and fromDbBigInt).
  app.setReplySerializer((payload) => JSON.stringify(payload, (_k, v) => (typeof v === 'bigint' ? Number(v) : v)));

  app.addHook('onSend', async (_req, reply, payload) => {
    reply.header('cache-control', 'no-store');
    reply.header('x-content-type-options', 'nosniff');
    reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    return payload;
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) {
      return reply.code(err.statusCode).send({ error: { code: err.code, message: err.message, details: err.details } });
    }
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Request validation failed', details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) },
      });
    }
    if (err instanceof IllegalTransitionError) {
      return reply.code(409).send({ error: { code: 'ILLEGAL_TRANSITION', message: err.message } });
    }
    const fe = err as { statusCode?: number; code?: string; message: string };
    if (fe.statusCode && fe.statusCode < 500) {
      return reply.code(fe.statusCode).send({ error: { code: fe.code ?? 'BAD_REQUEST', message: fe.message } });
    }
    req.log.error({ err }, 'unhandled error');
    return reply.code(500).send({ error: { code: 'INTERNAL', message: 'Internal server error' } });
  });

  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Route not found' } }));

  await publicRoutes(app, services);
  await terminalRoutes(app, services);
  await merchantRoutes(app, services);
  await adminRoutes(app, services);
  return app;
}
