import { randomUUID } from 'node:crypto';
import { MFA_TOKEN_TTL_SECONDS } from '../auth/jwt.js';
import {
  hashRecoveryCode,
  looksLikeRecoveryCode,
  newRecoveryCodes,
  newTotpSecret,
  otpauthUrl,
  verifyTotp,
} from '../auth/totp.js';
import { decryptField, encryptField, hashSecret, verifySecret } from '../lib/crypto.js';
import { AppError, forbidden, notFound, unauthorized, unprocessable } from '../lib/errors.js';
import { newOtp } from '../lib/ids.js';
import { maskRecipient } from '../notifications/notifier.js';
import type { Deps } from './deps.js';

// Constant-time-ish defence against user enumeration: always run one scrypt verify.
let dummyHash: Promise<string> | undefined;
const dummy = () => (dummyHash ??= hashSecret('northpay-dummy-password'));

/** Wrong passwords per account before a temporary lock (per 15 minutes). */
export const MAX_PASSWORD_FAILURES = 10;
/** Wrong second-factor codes per account before a temporary lock (per 15 minutes), across all challenges. */
export const MAX_MFA_FAILURES = 10;
/** Wrong codes allowed on one MFA token. */
export const MAX_MFA_ATTEMPTS_PER_TOKEN = 5;
const LOCK_WINDOW_SECONDS = 15 * 60;
const SMS_OTP_TTL_MS = 5 * 60_000;

type Kind = 'admin' | 'merchant';

export type MfaChallenge =
  | { mfaRequired: true; method: 'TOTP'; mfaToken: string; expiresInSeconds: number }
  | { mfaRequired: true; method: 'TOTP_ENROLL'; mfaToken: string; expiresInSeconds: number; secret: string; otpauthUrl: string }
  | { mfaRequired: true; method: 'SMS'; mfaToken: string; expiresInSeconds: number; maskedMobile: string };

const tooMany = (what: string) =>
  new AppError(429, 'LOGIN_LOCKED', `Too many wrong ${what}. Wait 15 minutes, then try again.`);

/**
 * Two-step login for people (terminals authenticate with device keys instead):
 *   1. password  -> MFA challenge + a 5-minute `mfa` token (not a session)
 *   2. code      -> session token carrying `mfa: true`, which the admin and merchant guards require
 * Admins use an authenticator app (TOTP) with recovery codes; merchant users get an SMS code on their
 * registered mobile. In sandbox mode SANDBOX_FIXED_OTP is also accepted, as for terminal activation;
 * production refuses to start with it set.
 */
export class AuthService {
  constructor(private readonly d: Deps) {}

  // ── throttling ──
  private async assertNotLocked(kind: Kind, what: 'pwd' | 'mfa', id: string) {
    const n = Number((await this.d.kv.get(`login:${what}:${kind}:${id}`)) ?? 0);
    const max = what === 'pwd' ? MAX_PASSWORD_FAILURES : MAX_MFA_FAILURES;
    if (n >= max) throw tooMany(what === 'pwd' ? 'passwords' : 'codes');
  }
  private async recordFailure(kind: Kind, what: 'pwd' | 'mfa', id: string) {
    const n = await this.d.kv.incrWindow(`login:${what}:${kind}:${id}`, LOCK_WINDOW_SECONDS);
    const max = what === 'pwd' ? MAX_PASSWORD_FAILURES : MAX_MFA_FAILURES;
    if (n === max) {
      await this.d.db.auditLog.create({
        data: { actor: `${kind}:${id}`, action: what === 'pwd' ? 'LOGIN_LOCKED_PASSWORD' : 'LOGIN_LOCKED_MFA', entity: kind === 'admin' ? 'AdminUser' : 'MerchantUser', entityId: id },
      });
    }
  }
  private async clearFailures(kind: Kind, id: string) {
    await this.d.kv.del(`login:pwd:${kind}:${id}`);
    await this.d.kv.del(`login:mfa:${kind}:${id}`);
  }

  private sandboxCode(code: string) {
    const fixed = this.d.config.SANDBOX_FIXED_OTP;
    return this.d.config.SANDBOX_MODE && !!fixed && code === fixed;
  }

  private async mfaToken(kind: Kind, sub: string, stage: 'verify' | 'enroll') {
    return this.d.jwt.sign({ typ: 'mfa', sub, kind, stage, jti: randomUUID() });
  }

  /** Verifies an `mfa` token for this kind and counts an attempt against it. */
  private async openChallenge(token: string, kind: Kind) {
    const p = await this.d.jwt.verify(token, 'mfa');
    if (p.kind !== kind) throw unauthorized('Invalid or expired sign-in step; start again');
    await this.assertNotLocked(kind, 'mfa', p.sub);
    const attempts = await this.d.kv.incrWindow(`mfa:attempts:${p.jti}`, MFA_TOKEN_TTL_SECONDS);
    if (attempts > MAX_MFA_ATTEMPTS_PER_TOKEN) throw forbidden('MFA_TOKEN_EXHAUSTED', 'Too many wrong codes; sign in again');
    return p;
  }

  /** A used `mfa` token cannot mint a second session. */
  private async consumeChallenge(jti: string) {
    if (!(await this.d.kv.setNx(`mfa:used:${jti}`, '1', MFA_TOKEN_TTL_SECONDS))) throw unauthorized('This sign-in step was already used; start again');
  }

  // ── admin ──
  async adminLogin(email: string, password: string): Promise<MfaChallenge> {
    const u = await this.d.db.adminUser.findUnique({ where: { email: email.toLowerCase() } });
    if (u) await this.assertNotLocked('admin', 'pwd', u.id);
    const ok = await verifySecret(password, u?.passwordHash ?? (await dummy()));
    if (!u || !ok || !u.isActive) {
      if (u) await this.recordFailure('admin', 'pwd', u.id);
      throw unauthorized('Invalid email or password');
    }

    if (u.totpEnabledAt && u.totpSecretEncrypted) {
      return { mfaRequired: true, method: 'TOTP', mfaToken: await this.mfaToken('admin', u.id, 'verify'), expiresInSeconds: MFA_TOKEN_TTL_SECONDS };
    }
    // First sign-in since MFA became mandatory (or after a reset): enrol an authenticator. A pending
    // secret is reused so a QR code already scanned keeps working if the admin signs in again.
    let secret: string;
    if (u.totpSecretEncrypted) {
      secret = decryptField(u.totpSecretEncrypted);
    } else {
      secret = newTotpSecret();
      await this.d.db.adminUser.update({ where: { id: u.id }, data: { totpSecretEncrypted: encryptField(secret), totpEnabledAt: null, totpLastStep: null } });
    }
    return {
      mfaRequired: true,
      method: 'TOTP_ENROLL',
      mfaToken: await this.mfaToken('admin', u.id, 'enroll'),
      expiresInSeconds: MFA_TOKEN_TTL_SECONDS,
      secret,
      otpauthUrl: otpauthUrl(secret, u.email),
    };
  }

  async adminVerifyMfa(mfaToken: string, code: string) {
    const p = await this.openChallenge(mfaToken, 'admin');
    const u = await this.d.db.adminUser.findUnique({ where: { id: p.sub } });
    if (!u || !u.isActive || !u.totpSecretEncrypted) throw unauthorized('Invalid or expired sign-in step; start again');
    if (p.stage === 'verify' && !u.totpEnabledAt) throw unauthorized('Two-step verification was reset; sign in again');

    const secret = decryptField(u.totpSecretEncrypted);
    let step = verifyTotp(secret, code);
    if (step !== null && u.totpLastStep !== null && step <= u.totpLastStep) step = null; // replayed code
    const sandbox = step === null && this.sandboxCode(code);

    // Recovery code (verify stage only: enrolment must prove the authenticator works).
    let usedRecovery = false;
    if (step === null && !sandbox && p.stage === 'verify' && looksLikeRecoveryCode(code)) {
      const h = hashRecoveryCode(code);
      if (u.mfaRecoveryCodeHashes.includes(h)) {
        const res = await this.d.db.adminUser.updateMany({
          where: { id: u.id, mfaRecoveryCodeHashes: { has: h } },
          data: { mfaRecoveryCodeHashes: u.mfaRecoveryCodeHashes.filter((x) => x !== h) },
        });
        usedRecovery = res.count === 1;
      }
    }

    if (step === null && !sandbox && !usedRecovery) {
      await this.recordFailure('admin', 'mfa', u.id);
      throw unprocessable('MFA_CODE_INVALID', 'That code is not right. Check your authenticator app and try again.');
    }
    await this.consumeChallenge(p.jti);

    let recoveryCodes: string[] | undefined;
    const data: { lastLoginAt: Date; totpLastStep?: number; totpEnabledAt?: Date; mfaRecoveryCodeHashes?: string[] } = { lastLoginAt: new Date() };
    if (step !== null) data.totpLastStep = step;
    if (p.stage === 'enroll') {
      recoveryCodes = newRecoveryCodes();
      data.totpEnabledAt = new Date();
      data.mfaRecoveryCodeHashes = recoveryCodes.map(hashRecoveryCode);
    }
    await this.d.db.adminUser.update({ where: { id: u.id }, data });
    await this.clearFailures('admin', u.id);

    const actor = `admin:${u.id}`;
    if (p.stage === 'enroll') await this.d.db.auditLog.create({ data: { actor, action: 'ADMIN_MFA_ENROLLED', entity: 'AdminUser', entityId: u.id } });
    if (usedRecovery) {
      await this.d.db.auditLog.create({
        data: { actor, action: 'ADMIN_MFA_RECOVERY_CODE_USED', entity: 'AdminUser', entityId: u.id, metadata: { remaining: u.mfaRecoveryCodeHashes.length - 1 } },
      });
    }
    await this.d.db.auditLog.create({ data: { actor, action: 'ADMIN_LOGIN', entity: 'AdminUser', entityId: u.id, metadata: { mfa: usedRecovery ? 'RECOVERY_CODE' : sandbox ? 'SANDBOX_CODE' : 'TOTP' } } });

    return {
      token: await this.d.jwt.sign({ typ: 'admin', sub: u.id, role: u.role, mfa: true }),
      user: { id: u.id, name: u.name, email: u.email, role: u.role },
      ...(recoveryCodes ? { recoveryCodes } : {}),
      ...(usedRecovery ? { recoveryCodesRemaining: u.mfaRecoveryCodeHashes.length - 1 } : {}),
    };
  }

  /** Lost phone: another ACQUIRER_ADMIN clears the authenticator; the admin enrols again at next sign-in. */
  async resetAdminMfa(targetId: string, actorId: string) {
    if (targetId === actorId) throw forbidden('MFA_SELF_RESET', 'Ask another administrator to reset your two-step verification');
    const u = await this.d.db.adminUser.findUnique({ where: { id: targetId } });
    if (!u) throw notFound('Admin user');
    await this.d.db.adminUser.update({ where: { id: targetId }, data: { totpSecretEncrypted: null, totpEnabledAt: null, totpLastStep: null, mfaRecoveryCodeHashes: [] } });
    await this.clearFailures('admin', targetId);
    await this.d.db.auditLog.create({ data: { actor: `admin:${actorId}`, action: 'ADMIN_MFA_RESET', entity: 'AdminUser', entityId: targetId } });
    return { id: targetId, mfaEnrolled: false };
  }

  async listAdmins() {
    const rows = await this.d.db.adminUser.findMany({ orderBy: { createdAt: 'asc' } });
    return rows.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      isActive: u.isActive,
      lastLoginAt: u.lastLoginAt,
      mfaEnrolled: !!u.totpEnabledAt,
      recoveryCodesRemaining: u.mfaRecoveryCodeHashes.length,
    }));
  }

  // ── merchant ──
  async merchantLogin(mobile: string, password: string): Promise<MfaChallenge> {
    const u = await this.d.db.merchantUser.findUnique({ where: { mobile } });
    if (u) await this.assertNotLocked('merchant', 'pwd', u.id);
    const ok = await verifySecret(password, u?.passwordHash ?? (await dummy()));
    if (!u || !ok || !u.isActive) {
      if (u) await this.recordFailure('merchant', 'pwd', u.id);
      throw unauthorized('Invalid mobile or password');
    }
    await this.sendMerchantCode(u.mobile);
    return {
      mfaRequired: true,
      method: 'SMS',
      mfaToken: await this.mfaToken('merchant', u.id, 'verify'),
      expiresInSeconds: MFA_TOKEN_TTL_SECONDS,
      maskedMobile: maskRecipient(u.mobile),
    };
  }

  private async sendMerchantCode(mobile: string) {
    const recent = await this.d.db.otpChallenge.count({
      where: { target: mobile, purpose: 'MERCHANT_LOGIN', createdAt: { gt: new Date(Date.now() - 60_000) } },
    });
    if (recent >= 3) throw new AppError(429, 'OTP_RATE_LIMITED', 'Too many codes requested; wait a minute');
    // Older unused codes stop working as soon as a new one is sent.
    await this.d.db.otpChallenge.updateMany({ where: { target: mobile, purpose: 'MERCHANT_LOGIN', consumedAt: null }, data: { consumedAt: new Date() } });
    const otp = this.d.config.SANDBOX_FIXED_OTP ?? newOtp();
    await this.d.db.otpChallenge.create({
      data: { purpose: 'MERCHANT_LOGIN', target: mobile, codeHash: await hashSecret(otp), expiresAt: new Date(Date.now() + SMS_OTP_TTL_MS) },
    });
    await this.d.notifier.send({
      channel: 'SMS',
      to: mobile,
      template: 'MERCHANT_LOGIN_OTP',
      body: `NorthPay: your sign-in code is ${otp}. Valid 5 minutes. NorthPay staff will never ask for it.\nনর্থপে: সাইন-ইন কোড ${otp}। কাউকে জানাবেন না।`,
    });
  }

  async merchantResendCode(mfaToken: string) {
    const p = await this.d.jwt.verify(mfaToken, 'mfa');
    if (p.kind !== 'merchant') throw unauthorized('Invalid or expired sign-in step; start again');
    const u = await this.d.db.merchantUser.findUnique({ where: { id: p.sub } });
    if (!u || !u.isActive) throw unauthorized('Invalid or expired sign-in step; start again');
    await this.sendMerchantCode(u.mobile);
    return { maskedMobile: maskRecipient(u.mobile), expiresInSeconds: SMS_OTP_TTL_MS / 1000 };
  }

  async merchantVerifyMfa(mfaToken: string, code: string) {
    const p = await this.openChallenge(mfaToken, 'merchant');
    const u = await this.d.db.merchantUser.findUnique({ where: { id: p.sub }, include: { merchant: { select: { id: true, status: true, tradeName: true, mid: true } } } });
    if (!u || !u.isActive) throw unauthorized('Invalid or expired sign-in step; start again');

    const challenge = await this.d.db.otpChallenge.findFirst({
      where: { target: u.mobile, purpose: 'MERCHANT_LOGIN', consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.expiresAt < new Date()) throw unprocessable('OTP_EXPIRED', 'The code expired; send a new one');
    if (challenge.attempts >= challenge.maxAttempts) throw forbidden('OTP_LOCKED', 'Too many wrong codes; send a new one');
    await this.d.db.otpChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
    if (!/^\d{6}$/.test(code) || !(await verifySecret(code, challenge.codeHash))) {
      await this.recordFailure('merchant', 'mfa', u.id);
      throw unprocessable('MFA_CODE_INVALID', 'That code is not right. Check the SMS and try again.');
    }
    // Consume atomically: two parallel requests with the same code cannot both succeed.
    const consumed = await this.d.db.otpChallenge.updateMany({ where: { id: challenge.id, consumedAt: null }, data: { consumedAt: new Date() } });
    if (consumed.count !== 1) throw unprocessable('OTP_EXPIRED', 'The code was already used; send a new one');
    await this.consumeChallenge(p.jti);

    await this.d.db.merchantUser.update({ where: { id: u.id }, data: { lastLoginAt: new Date() } });
    await this.clearFailures('merchant', u.id);
    await this.d.db.auditLog.create({ data: { actor: `merchant-user:${u.id}`, action: 'MERCHANT_LOGIN', entity: 'MerchantUser', entityId: u.id, metadata: { mfa: 'SMS' } } });
    return {
      token: await this.d.jwt.sign({ typ: 'merchant', sub: u.id, merchantId: u.merchantId, role: u.role, mfa: true }),
      user: { id: u.id, name: u.name, role: u.role },
      merchant: u.merchant,
    };
  }
}
