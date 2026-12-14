import type { Merchant, Terminal } from '@prisma/client';
import type { FastifyRequest } from 'fastify';
import { forbidden, unauthorized } from '../lib/errors.js';
import type { Deps } from '../services/deps.js';
import { verifyDeviceSignature } from './device-signature.js';
import type { Principal } from './jwt.js';

declare module 'fastify' {
  interface FastifyRequest {
    rawBody?: string;
    admin?: Extract<Principal, { typ: 'admin' }>;
    merchantUser?: Extract<Principal, { typ: 'merchant' }>;
    terminalCtx?: { terminal: Terminal; merchant: Merchant };
  }
}

function bearer(req: FastifyRequest): string {
  const h = req.headers.authorization;
  if (!h || !h.startsWith('Bearer ')) throw unauthorized();
  return h.slice(7);
}

export const adminGuard = (d: Deps) => async (req: FastifyRequest) => {
  const p = await d.jwt.verify(bearer(req), 'admin');
  if (p.mfa !== true) throw unauthorized('Sign in again: two-step verification is required');
  const u = await d.db.adminUser.findUnique({ where: { id: p.sub }, select: { isActive: true } });
  if (!u?.isActive) throw unauthorized('Account disabled');
  req.admin = p;
};

export const merchantGuard = (d: Deps) => async (req: FastifyRequest) => {
  const p = await d.jwt.verify(bearer(req), 'merchant');
  if (p.mfa !== true) throw unauthorized('Sign in again: two-step verification is required');
  const u = await d.db.merchantUser.findUnique({ where: { id: p.sub }, select: { isActive: true, merchantId: true } });
  if (!u?.isActive || u.merchantId !== p.merchantId) throw unauthorized('Account disabled');
  req.merchantUser = p;
};

const header = (req: FastifyRequest, name: string) => {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
};

/**
 * Terminal requests: JWT + kill-switch + device-bound signature + single-use nonce, and (for payment
 * routes) a fresh PASS attestation. Every check runs on every request so a kill-switch or failed
 * attestation takes effect immediately, not when a token expires.
 */
export const terminalGuard =
  (d: Deps, opts: { requireAttestation: boolean }) =>
  async (req: FastifyRequest) => {
    const p = await d.jwt.verify(bearer(req), 'terminal');
    const terminal = await d.db.terminal.findUnique({ where: { id: p.sub }, include: { merchant: true } });
    if (!terminal) throw unauthorized('Unknown terminal');
    const { merchant, ...term } = terminal;

    if (term.status === 'KILLED' || term.killedAt) throw forbidden('TERMINAL_KILLED', 'This terminal has been disabled by the acquirer');
    if (term.status !== 'ACTIVE') throw forbidden('TERMINAL_INACTIVE', `Terminal is ${term.status}`);
    if (!term.deviceBindingHash || term.deviceBindingHash !== p.dbh || !term.devicePublicKey) {
      throw forbidden('DEVICE_MISMATCH', 'Token is not bound to this device');
    }
    if (merchant.status !== 'APPROVED') throw forbidden('MERCHANT_NOT_ACTIVE', `Merchant is ${merchant.status}`);

    const sig = verifyDeviceSignature({
      publicKeySpki: term.devicePublicKey,
      method: req.method,
      path: req.url,
      rawBody: req.rawBody ?? '',
      timestamp: header(req, 'x-np-timestamp'),
      nonce: header(req, 'x-np-nonce'),
      signature: header(req, 'x-np-signature'),
    });
    if (!sig.ok) throw unauthorized(`Device signature rejected: ${sig.reason}`);
    if (!(await d.kv.setNx(`sig:nonce:${term.id}:${header(req, 'x-np-nonce')}`, '1', 600))) {
      throw unauthorized('Device signature rejected: REPLAYED_NONCE');
    }

    if (opts.requireAttestation) {
      const maxAge = d.config.ATTESTATION_MAX_AGE_HOURS * 3600_000;
      if (term.attestationStatus !== 'PASS') throw forbidden('ATTESTATION_FAILED', 'Device failed integrity attestation');
      if (!term.lastAttestedAt || Date.now() - term.lastAttestedAt.getTime() > maxAge) {
        throw forbidden('ATTESTATION_REQUIRED', 'Device attestation expired; re-attest');
      }
    }

    if (!term.lastSeenAt || Date.now() - term.lastSeenAt.getTime() > 60_000) {
      await d.db.terminal.update({ where: { id: term.id }, data: { lastSeenAt: new Date() } });
    }
    req.terminalCtx = { terminal: term as Terminal, merchant };
  };
