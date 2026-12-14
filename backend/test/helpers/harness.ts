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
import { hashSecret } from '../../src/lib/crypto.js';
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
export async function createHarness(env: Record<string, string> = {}): Promise<Harness> {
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

export async function resetAndSeed(h: Harness) {
  await resetDb(h.db);
  await ensureSystemAccounts(h.db);
  await h.db.adminUser.create({
    data: { email: 'admin@test.local', name: 'Admin', role: 'ACQUIRER_ADMIN', passwordHash: await hashSecret('Admin#Pass123') },
  });
}

export async function adminToken(h: Harness): Promise<string> {
  const r = await h.app.inject({ method: 'POST', url: '/v1/auth/admin/login', payload: { email: 'admin@test.local', password: 'Admin#Pass123' } });
  if (r.statusCode !== 200) throw new Error(`admin login failed: ${r.body}`);
  return r.json().token;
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
