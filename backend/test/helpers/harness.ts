import { generateKeyPairSync, randomInt, randomUUID, sign, type KeyObject } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { buildApp } from '../../src/app.js';
import { SandboxAcquirerAdapter } from '../../src/acquirer/sandbox.js';
import { SandboxIntegrityVerifier, type IntegrityVerdict } from '../../src/attestation/integrity.js';
import { canonicalRequest } from '../../src/auth/device-signature.js';
import { loadConfig } from '../../src/config.js';
import { createDeps, createServices, type Services } from '../../src/container.js';
import { RedisKvStore } from '../../src/infra/kv.js';
import { ensureSystemAccounts } from '../../src/ledger/ledger.js';
import { totp } from '../../src/auth/totp.js';
import { encryptField, hashSecret } from '../../src/lib/crypto.js';
import { InMemoryNotifier } from '../../src/notifications/notifier.js';
import { SandboxPayoutAdapter } from '../../src/services/payout.js';
import { resetDb, testPrisma } from './db.js';

export interface Harness {
  app: FastifyInstance;
  services: Services;
  db: PrismaClient;
  acquirer: SandboxAcquirerAdapter;
  payout: SandboxPayoutAdapter;
  notifier: InMemoryNotifier;
  close(): Promise<void>;
}

const silent = { info() {}, warn() {}, error() {} };

/** Velocity rules are off by default so unrelated suites can tap freely; api-spec turns them on. */
export async function createHarness(env: Record<string, string | undefined> = {}): Promise<Harness> {
  const db = testPrisma();
  const config = loadConfig({ ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL, NODE_ENV: 'test', SANDBOX_MODE: 'true', VELOCITY_ENABLED: 'false', ...env });
  const acquirer = new SandboxAcquirerAdapter();
  const payout = new SandboxPayoutAdapter();
  const notifier = new InMemoryNotifier();
  // Unique Redis prefix per test file so runs never share nonces or locks.
  const kv = new RedisKvStore(config.REDIS_URL, `nptest:${randomUUID()}:`);
  const deps = createDeps(config, silent, { db, kv, acquirer, payout, notifier });
  const services = createServices(deps);
  const app = await buildApp(services);
  return {
    app,
    services,
    db,
    acquirer,
    payout,
    notifier,
    async close() {
      await app.close();
      await kv.close();
      await db.$disconnect();
    },
  };
}

/** Authenticator secret of the seeded test admin (already enrolled). */
export const TEST_ADMIN_TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

export async function resetAndSeed(h: Harness) {
  await resetDb(h.db);
  await ensureSystemAccounts(h.db);
  await h.db.adminUser.create({
    data: {
      email: 'admin@test.local',
      name: 'Admin',
      role: 'ACQUIRER_ADMIN',
      passwordHash: await hashSecret('Admin#Pass123'),
      totpSecretEncrypted: encryptField(TEST_ADMIN_TOTP_SECRET),
      totpEnabledAt: new Date(),
    },
  });
}

/**
 * Signs the test admin in through both steps with a real authenticator code. A code is single-use, so
 * the replay marker is cleared first: suites sign in many times inside one 30-second step.
 */
export async function adminToken(h: Harness, email = 'admin@test.local', password = 'Admin#Pass123', secret = TEST_ADMIN_TOTP_SECRET): Promise<string> {
  await h.db.adminUser.update({ where: { email }, data: { totpLastStep: null } });
  const r = await h.app.inject({ method: 'POST', url: '/v1/auth/admin/login', payload: { email, password } });
  if (r.statusCode !== 200) throw new Error(`admin login failed: ${r.body}`);
  const v = await h.app.inject({ method: 'POST', url: '/v1/auth/admin/mfa/verify', payload: { mfaToken: r.json().mfaToken, code: totp(secret) } });
  if (v.statusCode !== 200) throw new Error(`admin MFA failed: ${v.body}`);
  return v.json().token;
}

/** The code from the most recent sign-in SMS the in-memory notifier captured. */
export function lastLoginSms(h: Harness): string {
  return /sign-in code is (\d{6})/.exec(h.notifier.last('MERCHANT_LOGIN_OTP')!.body)![1]!;
}

/** Merchant portal sign-in through both steps (password, then the SMS code). Returns the verify response. */
export async function merchantSession(h: Harness, mobile: string, password = 'Merchant#Pass1') {
  const r = await h.app.inject({ method: 'POST', url: '/v1/auth/merchant/login', payload: { mobile, password } });
  if (r.statusCode !== 200) throw new Error(`merchant login failed: ${r.body}`);
  const v = await h.app.inject({ method: 'POST', url: '/v1/auth/merchant/mfa/verify', payload: { mfaToken: r.json().mfaToken, code: lastLoginSms(h) } });
  if (v.statusCode !== 200) throw new Error(`merchant MFA failed: ${v.body}`);
  return v.json() as { token: string; user: { id: string; name: string; role: string }; merchant: { id: string } };
}

export async function merchantAuthHeader(h: Harness, mobile: string, password = 'Merchant#Pass1') {
  return { authorization: `Bearer ${(await merchantSession(h, mobile, password)).token}` };
}

export function registrationPayload(overrides: Record<string, unknown> = {}) {
  return {
    legalName: 'Test Fresh Mart Ltd',
    tradeName: 'Test Fresh Mart',
    tradeLicenseNo: `TL/${randomUUID().slice(0, 13)}`,
    tinNo: '123456789012',
    ownerName: 'Rahim Uddin',
    ownerNid: '1234567890',
    mobile: `017${randomInt(10_000_000, 99_999_999)}`,
    mcc: '5411',
    addressLine: 'House 1, Road 2, Dhanmondi',
    city: 'Dhaka',
    district: 'Dhaka',
    postalCode: '1205',
    password: 'Merchant#Pass1',
    settlementAccount: {
      type: 'BANK',
      bankName: 'Sandbox Bank PLC',
      branchName: 'Dhanmondi',
      routingNumber: '123456789',
      accountName: 'Test Fresh Mart Ltd',
      accountNumber: '1101234567890',
    },
    ...overrides,
  };
}

export function verdict(nonce: string, o: Partial<IntegrityVerdict> = {}): IntegrityVerdict {
  return {
    requestDetails: { requestPackageName: 'com.northpay.softpos', nonce, timestampMillis: String(Date.now()) },
    appIntegrity: { appRecognitionVerdict: 'PLAY_RECOGNIZED' },
    deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'] },
    accountDetails: { appLicensingVerdict: 'LICENSED' },
    ...o,
  };
}

/** Simulates the Android app: a hardware-bound EC key that signs every request. */
export class TerminalClient {
  readonly privateKey: KeyObject;
  readonly publicKeySpki: string;
  token = '';
  terminalId = '';
  tid = '';
  merchantId = '';

  constructor(private readonly h: Harness) {
    const kp = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    this.privateKey = kp.privateKey;
    this.publicKeySpki = kp.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  }

  headers(method: string, url: string, body: string, over: Partial<Record<string, string>> = {}) {
    const ts = String(Date.now());
    const nonce = randomUUID().replace(/-/g, '');
    const signature = sign('sha256', Buffer.from(canonicalRequest(method, url, ts, nonce, body)), this.privateKey).toString('base64');
    return {
      authorization: `Bearer ${this.token}`,
      'content-type': 'application/json',
      'x-np-timestamp': ts,
      'x-np-nonce': nonce,
      'x-np-signature': signature,
      ...over,
    };
  }

  request(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) {
    const body = payload === undefined ? '' : JSON.stringify(payload);
    return this.h.app.inject({ method, url, headers: this.headers(method, url, body), payload: body || undefined });
  }

  async attest(o: Partial<IntegrityVerdict> = {}) {
    const n = await this.request('POST', '/v1/terminal/attestation/nonce');
    return this.request('POST', '/v1/terminal/attestation', { integrityToken: SandboxIntegrityVerifier.makeToken(verdict(n.json().nonce, o)) });
  }
}

/** Full onboarding over the API: register -> approve -> issue terminal -> OTP -> attest -> activate. */
export async function onboardTerminal(h: Harness, opts: { registration?: Record<string, unknown> } = {}) {
  const admin = await adminToken(h);
  const auth = { authorization: `Bearer ${admin}` };
  const reg = await h.app.inject({ method: 'POST', url: '/v1/onboarding/merchants', payload: registrationPayload(opts.registration) });
  if (reg.statusCode !== 201) throw new Error(`register failed: ${reg.body}`);
  const merchantId = reg.json().id as string;
  const ap = await h.app.inject({ method: 'POST', url: `/v1/admin/merchants/${merchantId}/approve`, headers: auth });
  if (ap.statusCode !== 200) throw new Error(`approve failed: ${ap.body}`);
  const term = await h.app.inject({ method: 'POST', url: `/v1/admin/merchants/${merchantId}/terminals`, headers: auth, payload: { label: 'Counter 1' } });
  const activationCode = term.json().activationCode as string;

  const otpRes = await h.app.inject({ method: 'POST', url: '/v1/terminals/activation/otp', payload: { activationCode } });
  if (otpRes.statusCode !== 200) throw new Error(`otp failed: ${otpRes.body}`);
  const otp = /code is (\d{6})/.exec(h.notifier.last('TERMINAL_ACTIVATION_OTP')!.body)![1]!;

  const client = new TerminalClient(h);
  const act = await h.app.inject({
    method: 'POST',
    url: '/v1/terminals/activation',
    payload: {
      activationCode,
      otp,
      deviceModel: 'Pixel 8',
      osVersion: 'Android 15',
      appVersion: '1.0.0',
      devicePublicKey: client.publicKeySpki,
      integrityToken: SandboxIntegrityVerifier.makeToken(verdict(otpRes.json().attestationNonce)),
    },
  });
  if (act.statusCode !== 201) throw new Error(`activation failed: ${act.body}`);
  client.token = act.json().token;
  client.terminalId = act.json().terminal.terminalId;
  client.tid = act.json().terminal.tid;
  client.merchantId = merchantId;
  return { client, merchantId, adminAuth: auth, activationCode };
}

export const card = (o: Record<string, unknown> = {}) => ({
  scheme: 'VISA',
  maskedPan: '411111******1111',
  panToken: 'tok_sandbox_0123456789',
  aid: 'A0000000031010',
  applicationLabel: 'VISA DEBIT',
  tvr: '0000000000',
  cvm: 'NO_CVM',
  encryptedEmvBlob: 'SANDBOX:9F2608...',
  ...o,
});

export const idem = () => `idem-${randomUUID()}`;
