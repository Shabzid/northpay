import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SandboxIntegrityVerifier } from '../src/attestation/integrity.js';
import { decryptField } from '../src/lib/crypto.js';
import { adminToken, card, createHarness, idem, onboardTerminal, registrationPayload, resetAndSeed, TerminalClient, verdict, type Harness } from './helpers/harness.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
beforeEach(() => resetAndSeed(h));
afterAll(() => h.close());

describe('merchant eKYC onboarding', () => {
  it('registers a merchant as PENDING with encrypted NID and account number', async () => {
    const r = await h.app.inject({ method: 'POST', url: '/v1/onboarding/merchants', payload: registrationPayload() });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ status: 'PENDING', mid: expect.stringMatching(/^NP\d{13}$/) });

    const m = await h.db.merchant.findUniqueOrThrow({ where: { id: r.json().id }, include: { settlementAccounts: true } });
    expect(m.ownerNidLast4).toBe('7890');
    expect(decryptField(m.ownerNidEncrypted)).toBe('1234567890');
    expect(Buffer.from(m.ownerNidEncrypted).includes(Buffer.from('1234567890'))).toBe(false);
    expect(m.settlementAccounts[0]!.accountNumberMasked).toBe('*********7890');
    expect(await h.db.ledgerAccount.count({ where: { code: `MERCHANT_PAYABLE:${m.mid}` } })).toBe(1);
  });

  it('validates Bangladesh identifiers', async () => {
    const r = await h.app.inject({
      method: 'POST',
      url: '/v1/onboarding/merchants',
      payload: registrationPayload({ ownerNid: '123', tinNo: '12', mobile: '0123', mcc: 'ABCD' }),
    });
    expect(r.statusCode).toBe(400);
    const paths = r.json().error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['ownerNid', 'tinNo', 'mobile', 'mcc']));
  });

  it('accepts an MFS (bKash) settlement wallet', async () => {
    const r = await h.app.inject({
      method: 'POST',
      url: '/v1/onboarding/merchants',
      payload: registrationPayload({ settlementAccount: { type: 'MFS', mfsProvider: 'BKASH', accountName: 'Owner', walletNumber: '01811000002' } }),
    });
    expect(r.statusCode).toBe(201);
  });

  it('rejects a duplicate trade license', async () => {
    const p = registrationPayload();
    await h.app.inject({ method: 'POST', url: '/v1/onboarding/merchants', payload: p });
    const r = await h.app.inject({ method: 'POST', url: '/v1/onboarding/merchants', payload: { ...p, mobile: '01999999999' } });
    expect(r.statusCode).toBe(409);
    expect(r.json().error.code).toBe('DUPLICATE_TRADE_LICENSE');
  });

  it('admin queue: approve, suspend, reinstate; illegal moves rejected; all audited', async () => {
    const auth = { authorization: `Bearer ${await adminToken(h)}` };
    const id = (await h.app.inject({ method: 'POST', url: '/v1/onboarding/merchants', payload: registrationPayload() })).json().id;

    const queue = await h.app.inject({ method: 'GET', url: '/v1/admin/merchants?status=PENDING', headers: auth });
    expect(queue.json().map((m: { id: string }) => m.id)).toContain(id);
    expect(JSON.stringify(queue.json())).not.toContain('ownerNidEncrypted');

    expect((await h.app.inject({ method: 'POST', url: `/v1/admin/merchants/${id}/reinstate`, headers: auth })).statusCode).toBe(422);
    expect((await h.app.inject({ method: 'POST', url: `/v1/admin/merchants/${id}/approve`, headers: auth })).json().status).toBe('APPROVED');
    expect((await h.app.inject({ method: 'POST', url: `/v1/admin/merchants/${id}/suspend`, headers: auth, payload: { reason: 'AML review' } })).json().status).toBe('SUSPENDED');
    expect((await h.app.inject({ method: 'POST', url: `/v1/admin/merchants/${id}/reinstate`, headers: auth })).json().status).toBe('APPROVED');

    const actions = (await h.db.auditLog.findMany({ where: { entityId: id }, orderBy: { createdAt: 'asc' } })).map((a) => a.action);
    expect(actions).toEqual(['MERCHANT_REGISTERED', 'MERCHANT_APPROVE', 'MERCHANT_SUSPEND', 'MERCHANT_REINSTATE']);
  });

  it('configures per-merchant MDR with scheme overrides', async () => {
    const auth = { authorization: `Bearer ${await adminToken(h)}` };
    const id = (await h.app.inject({ method: 'POST', url: '/v1/onboarding/merchants', payload: registrationPayload() })).json().id;
    const r = await h.app.inject({
      method: 'PUT',
      url: `/v1/admin/merchants/${id}/mdr`,
      headers: auth,
      payload: { cardMdrBps: 150, qrMdrBps: 50, schemeOverrides: { UNIONPAY: 100 } },
    });
    expect(r.json()).toMatchObject({ cardMdrBps: 150, qrMdrBps: 50, schemeMdrOverrides: { UNIONPAY: 100 } });
  });

  it('cannot issue terminals to unapproved merchants', async () => {
    const auth = { authorization: `Bearer ${await adminToken(h)}` };
    const id = (await h.app.inject({ method: 'POST', url: '/v1/onboarding/merchants', payload: registrationPayload() })).json().id;
    const r = await h.app.inject({ method: 'POST', url: `/v1/admin/merchants/${id}/terminals`, headers: auth, payload: {} });
    expect(r.json().error.code).toBe('MERCHANT_NOT_APPROVED');
  });

  it('merchant can log in to the portal', async () => {
    const p = registrationPayload();
    await h.app.inject({ method: 'POST', url: '/v1/onboarding/merchants', payload: p });
    const ok = await h.app.inject({ method: 'POST', url: '/v1/auth/merchant/login', payload: { mobile: p.mobile, password: p.password } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ mfaRequired: true, method: 'SMS' });
    expect(ok.json().token).toBeUndefined();
    const bad = await h.app.inject({ method: 'POST', url: '/v1/auth/merchant/login', payload: { mobile: p.mobile, password: 'wrong-password1' } });
    expect(bad.statusCode).toBe(401);
  });
});

describe('terminal provisioning & device security', () => {
  it('activates via OTP + attestation and binds the device key', async () => {
    const { client } = await onboardTerminal(h);
    const t = await h.db.terminal.findUniqueOrThrow({ where: { id: client.terminalId } });
    expect(t).toMatchObject({ status: 'ACTIVE', attestationStatus: 'PASS', activationCode: null, devicePublicKey: client.publicKeySpki });
    const me = await client.request('GET', '/v1/terminal/me');
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ tid: client.tid, currency: { code: 'BDT', symbol: '৳' } });
    // OTP is never stored in clear
    const otp = await h.db.otpChallenge.findFirstOrThrow();
    expect(otp.codeHash.startsWith('scrypt$')).toBe(true);
  });

  async function activationContext() {
    const auth = { authorization: `Bearer ${await adminToken(h)}` };
    const id = (await h.app.inject({ method: 'POST', url: '/v1/onboarding/merchants', payload: registrationPayload() })).json().id;
    await h.app.inject({ method: 'POST', url: `/v1/admin/merchants/${id}/approve`, headers: auth });
    const code = (await h.app.inject({ method: 'POST', url: `/v1/admin/merchants/${id}/terminals`, headers: auth, payload: {} })).json().activationCode;
    const otpRes = await h.app.inject({ method: 'POST', url: '/v1/terminals/activation/otp', payload: { activationCode: code } });
    const otp = /code is (\d{6})/.exec(h.notifier.last('TERMINAL_ACTIVATION_OTP')!.body)![1]!;
    const client = new TerminalClient(h);
    const body = (o: Record<string, unknown> = {}) => ({
      activationCode: code,
      otp,
      deviceModel: 'Pixel',
      osVersion: '15',
      appVersion: '1.0.0',
      devicePublicKey: client.publicKeySpki,
      integrityToken: SandboxIntegrityVerifier.makeToken(verdict(otpRes.json().attestationNonce)),
      ...o,
    });
    return { body, nonce: otpRes.json().attestationNonce as string, otp };
  }

  it('rejects a wrong OTP and locks after 5 attempts', async () => {
    const { body, otp } = await activationContext();
    const wrong = otp === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const r = await h.app.inject({ method: 'POST', url: '/v1/terminals/activation', payload: body({ otp: wrong }) });
      expect(r.json().error.code).toBe('OTP_INVALID');
    }
    const locked = await h.app.inject({ method: 'POST', url: '/v1/terminals/activation', payload: body() });
    expect(locked.json().error.code).toBe('OTP_LOCKED');
  });

  it('refuses to activate a rooted / failing device', async () => {
    const { body, nonce } = await activationContext();
    const r = await h.app.inject({
      method: 'POST',
      url: '/v1/terminals/activation',
      payload: body({ integrityToken: SandboxIntegrityVerifier.makeToken(verdict(nonce, { deviceIntegrity: { deviceRecognitionVerdict: [] } })) }),
    });
    expect(r.statusCode).toBe(403);
    expect(r.json().error.code).toBe('ATTESTATION_FAILED');
  });

  it('refuses attestation tokens built on an unissued nonce', async () => {
    const { body } = await activationContext();
    const r = await h.app.inject({
      method: 'POST',
      url: '/v1/terminals/activation',
      payload: body({ integrityToken: SandboxIntegrityVerifier.makeToken(verdict('attacker-chosen-nonce')) }),
    });
    expect(r.json().error.message).toContain('NONCE_MISMATCH');
  });

  it('activation code is single use', async () => {
    const { activationCode } = await onboardTerminal(h);
    const r = await h.app.inject({ method: 'POST', url: '/v1/terminals/activation/otp', payload: { activationCode } });
    expect(r.json().error.code).toBe('INVALID_ACTIVATION_CODE');
  });

  it('rejects unsigned, tampered, replayed and foreign-device requests', async () => {
    const { client } = await onboardTerminal(h);
    const url = '/v1/terminal/me';

    const unsigned = await h.app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${client.token}` } });
    expect(unsigned.statusCode).toBe(401);

    const headers = client.headers('GET', url, '');
    expect((await h.app.inject({ method: 'GET', url, headers })).statusCode).toBe(200);
    const replay = await h.app.inject({ method: 'GET', url, headers });
    expect(replay.json().error.message).toContain('REPLAYED_NONCE');

    const body = JSON.stringify({ rail: 'BANGLA_QR', amountPoisha: 100, idempotencyKey: idem() });
    const tampered = await h.app.inject({
      method: 'POST',
      url: '/v1/terminal/sales',
      headers: client.headers('POST', '/v1/terminal/sales', body),
      payload: body.replace('100', '999999'),
    });
    expect(tampered.json().error.message).toContain('BAD_SIGNATURE');

    const thief = new TerminalClient(h);
    thief.token = client.token; // stolen JWT, different device key
    expect((await thief.request('GET', url)).statusCode).toBe(401);
  });

  it('kill-switch takes effect immediately and permanently', async () => {
    const { client, adminAuth } = await onboardTerminal(h);
    expect((await client.request('GET', '/v1/terminal/me')).statusCode).toBe(200);
    const k = await h.app.inject({ method: 'POST', url: `/v1/admin/terminals/${client.terminalId}/kill`, headers: adminAuth, payload: { reason: 'Device reported stolen' } });
    expect(k.json().status).toBe('KILLED');
    const after = await client.request('POST', '/v1/terminal/sales', { rail: 'BANGLA_QR', amountPoisha: 10_000, idempotencyKey: idem() });
    expect(after.statusCode).toBe(403);
    expect(after.json().error.code).toBe('TERMINAL_KILLED');
    const resume = await h.app.inject({ method: 'POST', url: `/v1/admin/terminals/${client.terminalId}/resume`, headers: adminAuth });
    expect(resume.statusCode).toBe(422);
  });

  it('a failed re-attestation blocks payments but not the attestation endpoint', async () => {
    const { client } = await onboardTerminal(h);
    const bad = await client.attest({ environmentDetails: { appAccessRiskVerdict: { appsDetected: ['UNKNOWN_OVERLAYS'] } } });
    expect(bad.json()).toMatchObject({ status: 'FAIL', reasons: ['RISKY_APPS_PRESENT'] });
    const sale = await client.request('POST', '/v1/terminal/sales', { rail: 'CONTACTLESS', amountPoisha: 10_000, idempotencyKey: idem(), card: card() });
    expect(sale.json().error.code).toBe('ATTESTATION_FAILED');
    expect((await client.attest()).json().status).toBe('PASS');
    const ok = await client.request('POST', '/v1/terminal/sales', { rail: 'CONTACTLESS', amountPoisha: 10_000, idempotencyKey: idem(), card: card() });
    expect(ok.statusCode).toBe(201);
  });

  it('suspending the merchant disables its terminals', async () => {
    const { client, adminAuth, merchantId } = await onboardTerminal(h);
    await h.app.inject({ method: 'POST', url: `/v1/admin/merchants/${merchantId}/suspend`, headers: adminAuth, payload: { reason: 'Fraud alert' } });
    expect((await client.request('GET', '/v1/terminal/me')).json().error.code).toBe('MERCHANT_NOT_ACTIVE');
  });

  it('role-based admin access', async () => {
    const r = await h.app.inject({ method: 'GET', url: '/v1/admin/overview' });
    expect(r.statusCode).toBe(401);
  });
});
