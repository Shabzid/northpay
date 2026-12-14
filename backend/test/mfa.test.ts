import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { base32Encode, hotp, totp, totpStep, verifyTotp } from '../src/auth/totp.js';
import { encryptField, hashSecret } from '../src/lib/crypto.js';
import { MAX_PASSWORD_FAILURES } from '../src/services/auth.js';
import {
  adminToken,
  createHarness,
  lastLoginSms,
  merchantSession,
  registrationPayload,
  resetAndSeed,
  TEST_ADMIN_TOTP_SECRET,
  type Harness,
} from './helpers/harness.js';

describe('TOTP (RFC 6238 / RFC 4226)', () => {
  const rfcSecret = base32Encode(Buffer.from('12345678901234567890'));
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
  ])('T=%i -> %s (last 6 digits of the RFC vector)', (t, code) => {
    expect(totp(rfcSecret, t * 1000)).toBe(code);
  });

  it('HOTP RFC 4226 counter vectors', () => {
    const key = Buffer.from('12345678901234567890');
    expect([0, 1, 2, 9].map((c) => hotp(key, c))).toEqual(['755224', '287082', '359152', '520489']);
  });

  it('accepts one step of clock drift either way, not two', () => {
    const now = 1_700_000_000_000;
    const step = totpStep(now);
    expect(verifyTotp(rfcSecret, totp(rfcSecret, now - 30_000), now)).toBe(step - 1);
    expect(verifyTotp(rfcSecret, totp(rfcSecret, now + 30_000), now)).toBe(step + 1);
    expect(verifyTotp(rfcSecret, totp(rfcSecret, now - 60_000), now)).toBeNull();
    expect(verifyTotp(rfcSecret, 'abcdef', now)).toBeNull();
  });
});

describe('admin sign-in with an authenticator', () => {
  let h: Harness;
  // No fixed sandbox code here: only real authenticator codes may pass.
  beforeAll(async () => {
    h = await createHarness({ SANDBOX_FIXED_OTP: undefined });
  });
  beforeEach(() => resetAndSeed(h));
  afterAll(() => h.close());

  const login = (email = 'admin@test.local', password = 'Admin#Pass123') =>
    h.app.inject({ method: 'POST', url: '/v1/auth/admin/login', payload: { email, password } });
  const verify = (mfaToken: string, code: string) => h.app.inject({ method: 'POST', url: '/v1/auth/admin/mfa/verify', payload: { mfaToken, code } });
  const overview = (token: string) => h.app.inject({ method: 'GET', url: '/v1/admin/overview', headers: { authorization: `Bearer ${token}` } });

  it('the password alone gives no session, and the MFA token is not one', async () => {
    const r = await login();
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ mfaRequired: true, method: 'TOTP', expiresInSeconds: 300 });
    expect(r.json().token).toBeUndefined();
    expect((await overview(r.json().mfaToken)).statusCode).toBe(401);
  });

  it('password + authenticator code gives a session; the code cannot be replayed', async () => {
    const code = totp(TEST_ADMIN_TOTP_SECRET);
    const v = await verify((await login()).json().mfaToken, code);
    expect(v.statusCode).toBe(200);
    expect(v.json().user).toMatchObject({ email: 'admin@test.local', role: 'ACQUIRER_ADMIN' });
    expect((await overview(v.json().token)).statusCode).toBe(200);

    const again = await verify((await login()).json().mfaToken, code);
    expect(again.statusCode).toBe(422);
    expect(again.json().error.code).toBe('MFA_CODE_INVALID');
    const audit = await h.db.auditLog.findMany({ where: { action: 'ADMIN_LOGIN' } });
    expect(audit).toHaveLength(1);
    expect(audit[0]!.metadata).toEqual({ mfa: 'TOTP' });
  });

  it('a session minted before MFA (no mfa claim) is refused', async () => {
    const u = await h.db.adminUser.findUniqueOrThrow({ where: { email: 'admin@test.local' } });
    const legacy = await h.services.deps.jwt.sign({ typ: 'admin', sub: u.id, role: u.role } as never);
    const r = await overview(legacy);
    expect(r.statusCode).toBe(401);
    expect(r.json().error.message).toMatch(/two-step/);
  });

  it('an MFA token works once and only for its own kind', async () => {
    const mfaToken = (await login()).json().mfaToken;
    expect((await verify(mfaToken, totp(TEST_ADMIN_TOTP_SECRET))).statusCode).toBe(200);
    await h.db.adminUser.update({ where: { email: 'admin@test.local' }, data: { totpLastStep: null } });
    expect((await verify(mfaToken, totp(TEST_ADMIN_TOTP_SECRET))).statusCode).toBe(401);
    const m = await h.app.inject({ method: 'POST', url: '/v1/auth/merchant/mfa/verify', payload: { mfaToken: (await login()).json().mfaToken, code: '123456' } });
    expect(m.statusCode).toBe(401);
  });

  it('five wrong codes use up the MFA token', async () => {
    const mfaToken = (await login()).json().mfaToken;
    for (let i = 0; i < 5; i++) expect((await verify(mfaToken, '000000')).statusCode).toBe(422);
    const r = await verify(mfaToken, totp(TEST_ADMIN_TOTP_SECRET));
    expect(r.statusCode).toBe(403);
    expect(r.json().error.code).toBe('MFA_TOKEN_EXHAUSTED');
  });

  it('ten wrong codes lock the account for 15 minutes, even with fresh tokens', async () => {
    for (let i = 0; i < 10; i++) expect((await verify((await login()).json().mfaToken, '000000')).statusCode).toBe(422);
    const r = await verify((await login()).json().mfaToken, totp(TEST_ADMIN_TOTP_SECRET));
    expect(r.statusCode).toBe(429);
    expect(r.json().error.code).toBe('LOGIN_LOCKED');
    expect(await h.db.auditLog.count({ where: { action: 'LOGIN_LOCKED_MFA' } })).toBe(1);
  });

  it(`${MAX_PASSWORD_FAILURES} wrong passwords lock the account; the right password is refused too`, async () => {
    for (let i = 0; i < MAX_PASSWORD_FAILURES; i++) expect((await login(undefined, 'Wrong#Pass999')).statusCode).toBe(401);
    const r = await login();
    expect(r.statusCode).toBe(429);
    expect(r.json().error.code).toBe('LOGIN_LOCKED');
    // An unknown email never locks (and never reveals whether it exists).
    expect((await login('nobody@test.local', 'Wrong#Pass999')).statusCode).toBe(401);
  });

  it('first sign-in enrols an authenticator and returns ten single-use recovery codes', async () => {
    await h.db.adminUser.create({ data: { email: 'ops@test.local', name: 'Ops', role: 'OPERATIONS', passwordHash: await hashSecret('Ops#Pass1234') } });
    const first = await login('ops@test.local', 'Ops#Pass1234');
    expect(first.json()).toMatchObject({ method: 'TOTP_ENROLL' });
    const { secret, otpauthUrl } = first.json();
    expect(otpauthUrl).toBe(`otpauth://totp/NorthPay%3Aops%40test.local?secret=${secret}&issuer=NorthPay&algorithm=SHA1&digits=6&period=30`);

    // Signing in again before confirming shows the same secret (a scanned QR keeps working).
    expect((await login('ops@test.local', 'Ops#Pass1234')).json().secret).toBe(secret);
    // Recovery codes cannot confirm enrolment; a wrong code does not enrol.
    expect((await verify(first.json().mfaToken, 'ABCD-EFGH-JKLM')).statusCode).toBe(422);

    const done = await verify(first.json().mfaToken, totp(secret));
    expect(done.statusCode).toBe(200);
    const codes: string[] = done.json().recoveryCodes;
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    codes.forEach((c) => expect(c).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/));
    const stored = await h.db.adminUser.findUniqueOrThrow({ where: { email: 'ops@test.local' } });
    expect(stored.totpEnabledAt).not.toBeNull();
    expect(stored.mfaRecoveryCodeHashes).toHaveLength(10);
    expect(stored.mfaRecoveryCodeHashes).not.toContain(codes[0]); // hashes only
    expect(Buffer.from(stored.totpSecretEncrypted!).toString('latin1')).not.toContain(secret); // encrypted at rest

    // Next sign-in asks for a code, no enrolment.
    const next = await login('ops@test.local', 'Ops#Pass1234');
    expect(next.json().method).toBe('TOTP');
    // A recovery code works once (any case, with or without dashes)…
    const rec = await verify(next.json().mfaToken, codes[3]!.toLowerCase().replace(/-/g, ''));
    expect(rec.statusCode).toBe(200);
    expect(rec.json().recoveryCodesRemaining).toBe(9);
    expect((await overview(rec.json().token)).statusCode).toBe(200);
    // …and never again.
    expect((await verify((await login('ops@test.local', 'Ops#Pass1234')).json().mfaToken, codes[3]!)).statusCode).toBe(422);
    expect(await h.db.auditLog.count({ where: { action: 'ADMIN_MFA_ENROLLED' } })).toBe(1);
    expect(await h.db.auditLog.count({ where: { action: 'ADMIN_MFA_RECOVERY_CODE_USED' } })).toBe(1);
  });

  it('an ACQUIRER_ADMIN can reset another admin (lost phone), not themselves; others cannot', async () => {
    const opsSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const ops = await h.db.adminUser.create({
      data: { email: 'ops@test.local', name: 'Ops', role: 'OPERATIONS', passwordHash: await hashSecret('Ops#Pass1234'), totpSecretEncrypted: encryptField(opsSecret), totpEnabledAt: new Date() },
    });
    const me = await h.db.adminUser.findUniqueOrThrow({ where: { email: 'admin@test.local' } });
    const auth = { authorization: `Bearer ${await adminToken(h)}` };
    const opsAuth = { authorization: `Bearer ${await adminToken(h, 'ops@test.local', 'Ops#Pass1234', opsSecret)}` };

    expect((await h.app.inject({ method: 'POST', url: `/v1/admin/users/${me.id}/mfa/reset`, headers: opsAuth })).statusCode).toBe(403);
    const self = await h.app.inject({ method: 'POST', url: `/v1/admin/users/${me.id}/mfa/reset`, headers: auth });
    expect(self.json().error.code).toBe('MFA_SELF_RESET');

    const list = await h.app.inject({ method: 'GET', url: '/v1/admin/users', headers: auth });
    expect(list.json().find((u: { email: string }) => u.email === 'ops@test.local')).toMatchObject({ mfaEnrolled: true });

    const r = await h.app.inject({ method: 'POST', url: `/v1/admin/users/${ops.id}/mfa/reset`, headers: auth });
    expect(r.json()).toEqual({ id: ops.id, mfaEnrolled: false });
    const after = await login('ops@test.local', 'Ops#Pass1234');
    expect(after.json().method).toBe('TOTP_ENROLL');
    expect(after.json().secret).not.toBe(opsSecret);
    expect(await h.db.auditLog.count({ where: { action: 'ADMIN_MFA_RESET', entityId: ops.id } })).toBe(1);
  });
});

describe('merchant sign-in with an SMS code', () => {
  let h: Harness;
  let mobile: string; // as entered at registration
  let stored: string; // normalised (+880…), where the SMS goes
  beforeAll(async () => {
    h = await createHarness({ SANDBOX_FIXED_OTP: undefined });
  });
  beforeEach(async () => {
    await resetAndSeed(h);
    const p = registrationPayload();
    mobile = p.mobile;
    const reg = await h.app.inject({ method: 'POST', url: '/v1/onboarding/merchants', payload: p });
    expect(reg.statusCode).toBe(201);
    stored = (await h.db.merchant.findUniqueOrThrow({ where: { id: reg.json().id } })).mobile;
    h.notifier.outbox.length = 0;
  });
  afterAll(() => h.close());

  const login = (password = 'Merchant#Pass1') => h.app.inject({ method: 'POST', url: '/v1/auth/merchant/login', payload: { mobile, password } });
  const verify = (mfaToken: string, code: string) => h.app.inject({ method: 'POST', url: '/v1/auth/merchant/mfa/verify', payload: { mfaToken, code } });
  const resend = (mfaToken: string) => h.app.inject({ method: 'POST', url: '/v1/auth/merchant/mfa/resend', payload: { mfaToken } });

  it('sends a code to the registered mobile; password + code gives a session', async () => {
    const r = await login();
    expect(r.json()).toMatchObject({ mfaRequired: true, method: 'SMS' });
    expect(r.json().maskedMobile).not.toContain(stored.slice(5, 11));
    const sms = h.notifier.last('MERCHANT_LOGIN_OTP')!;
    expect(sms.to).toBe(stored);
    const v = await verify(r.json().mfaToken, lastLoginSms(h));
    expect(v.statusCode).toBe(200);
    const me = await h.app.inject({ method: 'GET', url: '/v1/merchant/me', headers: { authorization: `Bearer ${v.json().token}` } });
    expect(me.statusCode).toBe(200);
    // The code is single-use.
    expect((await verify((await login()).json().mfaToken, sms.body.match(/\d{6}/)![0])).statusCode).toBe(422);
  });

  it('a wrong password sends no SMS', async () => {
    expect((await login('Wrong#Pass999')).statusCode).toBe(401);
    expect(h.notifier.last('MERCHANT_LOGIN_OTP')).toBeUndefined();
  });

  it('a resent code replaces the old one; resends are rate limited', async () => {
    const t = (await login()).json().mfaToken;
    const first = lastLoginSms(h);
    expect((await resend(t)).statusCode).toBe(200);
    const second = lastLoginSms(h);
    if (first !== second) expect((await verify(t, first)).statusCode).toBe(422);
    expect((await resend(t)).statusCode).toBe(200);
    const limited = await resend(t);
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('OTP_RATE_LIMITED');
    expect((await verify(t, lastLoginSms(h))).statusCode).toBe(200);
  });

  it('five wrong codes lock the code; an expired code is refused', async () => {
    const t = (await login()).json().mfaToken;
    const good = lastLoginSms(h);
    const wrong = good === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect((await verify(t, wrong)).statusCode).toBe(422);
    expect((await verify(t, good)).statusCode).toBe(403);

    const t2 = (await login()).json().mfaToken;
    await h.db.otpChallenge.updateMany({ where: { target: stored, consumedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await verify(t2, lastLoginSms(h))).json().error.code).toBe('OTP_EXPIRED');
  });

  it('the helper signs in end to end', async () => {
    const s = await merchantSession(h, mobile);
    expect(s.merchant.id).toBeTruthy();
    expect(await h.db.auditLog.count({ where: { action: 'MERCHANT_LOGIN' } })).toBe(1);
  });
});

describe('sandbox fixed code', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness({ SANDBOX_FIXED_OTP: '123456' });
  });
  beforeEach(() => resetAndSeed(h));
  afterAll(() => h.close());

  it('SANDBOX_FIXED_OTP stands in for the authenticator code (sandbox only; production refuses the setting)', async () => {
    const r = await h.app.inject({ method: 'POST', url: '/v1/auth/admin/login', payload: { email: 'admin@test.local', password: 'Admin#Pass123' } });
    const v = await h.app.inject({ method: 'POST', url: '/v1/auth/admin/mfa/verify', payload: { mfaToken: r.json().mfaToken, code: '123456' } });
    expect(v.statusCode).toBe(200);
    expect((await h.db.auditLog.findFirstOrThrow({ where: { action: 'ADMIN_LOGIN' } })).metadata).toEqual({ mfa: 'SANDBOX_CODE' });
  });
});
