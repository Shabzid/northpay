/**
 * Terminal provisioning, device binding, attestation and fleet control (kill-switch).
 */
import type { Prisma, Terminal, TerminalStatus } from '@prisma/client';
import type { TerminalActivationRequest } from '@northpay/shared-types';
import { evaluateVerdict, type IntegrityPolicy } from '../attestation/integrity.js';
import { parseDevicePublicKey } from '../auth/device-signature.js';
import { MERCHANT_SAFE_OMIT } from '../db.js';
import { hashSecret, sha256Hex, verifySecret } from '../lib/crypto.js';
import { AppError, conflict, forbidden, notFound, unprocessable } from '../lib/errors.js';
import { newNonce, newOtp } from '../lib/ids.js';
import { maskRecipient } from '../notifications/notifier.js';
import type { Deps } from './deps.js';

const OTP_TTL_MS = 5 * 60_000;
const NONCE_TTL_S = 10 * 60;

export class TerminalService {
  constructor(private readonly d: Deps) {}

  private policy(): IntegrityPolicy {
    const c = this.d.config;
    return {
      packageName: c.ANDROID_PACKAGE_NAME,
      certificateDigests: c.ANDROID_CERT_DIGESTS,
      maxAgeMs: 10 * 60_000,
      requireStrong: c.REQUIRE_STRONG_INTEGRITY,
      allowUnrecognizedApp: c.SANDBOX_MODE,
    };
  }

  /** Single-use attestation nonce bound to a terminal (stored in Redis). */
  async issueAttestationNonce(terminalId: string): Promise<string> {
    const nonce = newNonce();
    await this.d.kv.setNx(`att:nonce:${terminalId}:${nonce}`, '1', NONCE_TTL_S);
    return nonce;
  }

  /** Decode + evaluate a Play Integrity token; consumes the nonce it claims. */
  private async verifyIntegrity(terminalId: string, token: string) {
    let verdict;
    try {
      verdict = await this.d.integrity.decode(token);
    } catch (e) {
      return { pass: false, reasons: ['TOKEN_INVALID'], summary: { error: (e as Error).message } };
    }
    const claimed = verdict.requestDetails?.nonce ?? '';
    const known = claimed ? await this.d.kv.getDel(`att:nonce:${terminalId}:${claimed}`) : null;
    const result = evaluateVerdict(verdict, known ? claimed : `<unissued:${claimed}>`, this.policy());
    if (!known && !result.reasons.includes('NONCE_MISMATCH')) result.reasons.unshift('NONCE_MISMATCH');
    return { ...result, pass: result.reasons.length === 0 };
  }

  private async findForActivation(activationCode: string) {
    const t = await this.d.db.terminal.findUnique({ where: { activationCode }, include: { merchant: { omit: MERCHANT_SAFE_OMIT } } });
    if (!t || t.status !== 'PENDING_ACTIVATION' || !t.activationExpiresAt || t.activationExpiresAt < new Date()) {
      throw unprocessable('INVALID_ACTIVATION_CODE', 'Activation code is invalid or expired');
    }
    if (t.merchant.status !== 'APPROVED') throw forbidden('MERCHANT_NOT_APPROVED', 'Merchant is not approved');
    return t;
  }

  /** Step 1: send an OTP to the merchant's registered mobile and hand out an attestation nonce. */
  async requestActivationOtp(activationCode: string) {
    const t = await this.findForActivation(activationCode);
    const recent = await this.d.db.otpChallenge.count({
      where: { terminalId: t.id, purpose: 'TERMINAL_ACTIVATION', createdAt: { gt: new Date(Date.now() - 60_000) } },
    });
    if (recent >= 3) throw new AppError(429, 'OTP_RATE_LIMITED', 'Too many OTP requests; wait a minute');

    const otp = this.d.config.SANDBOX_FIXED_OTP ?? newOtp();
    await this.d.db.otpChallenge.create({
      data: {
        purpose: 'TERMINAL_ACTIVATION',
        target: t.merchant.mobile,
        codeHash: await hashSecret(otp),
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
        terminalId: t.id,
      },
    });
    await this.d.notifier.send({
      channel: 'SMS',
      to: t.merchant.mobile,
      template: 'TERMINAL_ACTIVATION_OTP',
      body: `NorthPay: your terminal activation code is ${otp}. Valid 5 minutes. Never share it.\nনর্থপে: টার্মিনাল সক্রিয়করণ কোড ${otp}। কাউকে জানাবেন না।`,
    });
    return {
      tid: t.tid,
      maskedMobile: maskRecipient(t.merchant.mobile),
      otpExpiresInSeconds: OTP_TTL_MS / 1000,
      attestationNonce: await this.issueAttestationNonce(t.id),
    };
  }

  /** Step 2: verify OTP + attestation, bind the device key, issue the terminal token. */
  async activate(req: TerminalActivationRequest) {
    const t = await this.findForActivation(req.activationCode);
    try {
      parseDevicePublicKey(req.devicePublicKey);
    } catch {
      throw unprocessable('INVALID_DEVICE_KEY', 'devicePublicKey must be a base64 SPKI EC P-256 key');
    }

    const challenge = await this.d.db.otpChallenge.findFirst({
      where: { terminalId: t.id, purpose: 'TERMINAL_ACTIVATION', consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.expiresAt < new Date()) throw unprocessable('OTP_EXPIRED', 'OTP expired; request a new one');
    if (challenge.attempts >= challenge.maxAttempts) throw forbidden('OTP_LOCKED', 'Too many wrong attempts; request a new OTP');
    await this.d.db.otpChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
    if (!(await verifySecret(req.otp, challenge.codeHash))) throw unprocessable('OTP_INVALID', 'Incorrect OTP');

    const att = await this.verifyIntegrity(t.id, req.integrityToken);
    if (!att.pass) {
      await this.d.db.auditLog.create({
        data: { actor: `terminal:${t.tid}`, action: 'ACTIVATION_ATTESTATION_FAILED', entity: 'Terminal', entityId: t.id, metadata: att as unknown as Prisma.InputJsonValue },
      });
      throw forbidden('ATTESTATION_FAILED', `Device integrity check failed: ${att.reasons.join(', ')}`);
    }

    const dbh = sha256Hex(req.devicePublicKey);
    const now = new Date();
    const res = await this.d.db.$transaction(async (tx) => {
      await tx.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: now } });
      return tx.terminal.updateMany({
        where: { id: t.id, status: 'PENDING_ACTIVATION' },
        data: {
          status: 'ACTIVE',
          activationCode: null,
          activationExpiresAt: null,
          activatedAt: now,
          deviceBindingHash: dbh,
          devicePublicKey: req.devicePublicKey,
          deviceModel: req.deviceModel,
          osVersion: req.osVersion,
          appVersion: req.appVersion,
          attestationStatus: 'PASS',
          attestationVerdict: att.summary as Prisma.InputJsonValue,
          lastAttestedAt: now,
          lastSeenAt: now,
        },
      });
    });
    if (res.count !== 1) throw conflict('ALREADY_ACTIVATED', 'Terminal was activated concurrently');
    await this.d.db.auditLog.create({ data: { actor: `terminal:${t.tid}`, action: 'TERMINAL_ACTIVATED', entity: 'Terminal', entityId: t.id, metadata: { deviceModel: req.deviceModel } } });

    const token = await this.d.jwt.sign({ typ: 'terminal', sub: t.id, merchantId: t.merchantId, tid: t.tid, dbh });
    return { token, terminal: await this.config(t.id) };
  }

  /** Periodic re-attestation from an active terminal. */
  async attest(terminal: Terminal, integrityToken: string) {
    const att = await this.verifyIntegrity(terminal.id, integrityToken);
    const now = new Date();
    await this.d.db.terminal.update({
      where: { id: terminal.id },
      data: {
        attestationStatus: att.pass ? 'PASS' : 'FAIL',
        attestationVerdict: { ...att.summary, reasons: att.reasons } as Prisma.InputJsonValue,
        lastAttestedAt: now,
      },
    });
    if (!att.pass) {
      await this.d.db.auditLog.create({
        data: { actor: `terminal:${terminal.tid}`, action: 'ATTESTATION_FAILED', entity: 'Terminal', entityId: terminal.id, metadata: { reasons: att.reasons } },
      });
    }
    return { status: att.pass ? 'PASS' : 'FAIL', reasons: att.reasons, validUntil: new Date(now.getTime() + this.d.config.ATTESTATION_MAX_AGE_HOURS * 3600_000) };
  }

  /** What the app needs to render receipts and enforce limits. */
  async config(terminalId: string) {
    const t = await this.d.db.terminal.findUniqueOrThrow({ where: { id: terminalId }, include: { merchant: true } });
    return {
      terminalId: t.id,
      tid: t.tid,
      status: t.status,
      batchNumber: t.batchNumber,
      attestationStatus: t.attestationStatus,
      merchant: {
        id: t.merchant.id,
        mid: t.merchant.mid,
        tradeName: t.merchant.tradeName,
        city: t.merchant.city,
        mcc: t.merchant.mcc,
        cvmLimitPoisha: Number(t.merchant.cvmLimitPoisha),
      },
      currency: { code: 'BDT', numeric: '050', symbol: '৳' },
      qrTtlSeconds: this.d.config.QR_TTL_SECONDS,
    };
  }

  // ── Fleet control ──
  async list(filter: { merchantId?: string; status?: TerminalStatus }) {
    return this.d.db.terminal.findMany({
      where: filter,
      omit: { devicePublicKey: true },
      include: { merchant: { select: { mid: true, tradeName: true, status: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async setStatus(id: string, to: TerminalStatus, from: TerminalStatus[], actor: string, reason?: string) {
    const t = await this.d.db.terminal.findUnique({ where: { id } });
    if (!t) throw notFound('Terminal');
    if (!from.includes(t.status)) throw unprocessable('ILLEGAL_TERMINAL_TRANSITION', `Cannot move terminal ${t.status} -> ${to}`);
    const data: Prisma.TerminalUpdateInput = { status: to };
    if (to === 'KILLED') Object.assign(data, { killedAt: new Date(), killedReason: reason, activationCode: null });
    const updated = await this.d.db.terminal.update({ where: { id }, data, omit: { devicePublicKey: true } });
    await this.d.db.auditLog.create({ data: { actor, action: `TERMINAL_${to}`, entity: 'Terminal', entityId: id, metadata: { from: t.status, reason } } });
    return updated;
  }

  /** Remote kill-switch: permanent. The device must be re-provisioned as a new terminal. */
  kill(id: string, actor: string, reason: string) {
    return this.setStatus(id, 'KILLED', ['PENDING_ACTIVATION', 'ACTIVE', 'SUSPENDED'], actor, reason);
  }
  suspend(id: string, actor: string, reason: string) {
    return this.setStatus(id, 'SUSPENDED', ['ACTIVE'], actor, reason);
  }
  resume(id: string, actor: string) {
    return this.setStatus(id, 'ACTIVE', ['SUSPENDED'], actor);
  }
}
