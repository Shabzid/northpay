/**
 * End-to-end sandbox simulation against a RUNNING backend (pnpm dev):
 *   admin issues a terminal -> device activates (OTP + Play Integrity sandbox token + EC P-256 key)
 *   -> NFC tap card sale -> Bangla QR sale paid by a simulated bKash customer -> partial refund
 *   -> SMS receipt -> end-of-day batch -> T+1 card settlement -> ledger trial balance.
 *
 * Usage: pnpm --filter @northpay/backend simulate [baseUrl]
 * Requires SANDBOX_MODE=true and SANDBOX_FIXED_OTP on the server (see .env.example).
 */
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { formatBdt } from '@northpay/shared-types';
import { SandboxIntegrityVerifier } from '../src/attestation/integrity.js';
import { canonicalRequest } from '../src/auth/device-signature.js';

const BASE = process.argv[2] ?? process.env.NORTHPAY_URL ?? 'http://localhost:4000';
const OTP = process.env.SANDBOX_FIXED_OTP ?? '123456';
const PKG = process.env.ANDROID_PACKAGE_NAME ?? 'com.northpay.softpos';

type Json = Record<string, any>;
const step = (n: number, s: string) => console.log(`\n\x1b[1m[${n}] ${s}\x1b[0m`);
const ok = (s: string) => console.log(`    \x1b[32m✔\x1b[0m ${s}`);

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Json> {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(json)}`);
  return json;
}

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const devicePublicKey = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
let terminalToken = '';

/** Exactly what the Android app does for every terminal call. */
function terminal(method: 'GET' | 'POST', path: string, payload?: unknown) {
  const body = payload === undefined ? '' : JSON.stringify(payload);
  const ts = String(Date.now());
  const nonce = randomUUID().replace(/-/g, '');
  const signature = sign('sha256', Buffer.from(canonicalRequest(method, path, ts, nonce, body)), privateKey).toString('base64');
  return call(method, path, body || undefined, {
    authorization: `Bearer ${terminalToken}`,
    'x-np-timestamp': ts,
    'x-np-nonce': nonce,
    'x-np-signature': signature,
  });
}

const integrityToken = (nonce: string) =>
  SandboxIntegrityVerifier.makeToken({
    requestDetails: { requestPackageName: PKG, nonce, timestampMillis: String(Date.now()) },
    appIntegrity: { appRecognitionVerdict: 'PLAY_RECOGNIZED' },
    deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'] },
  });

async function main() {
  step(1, `Backend health (${BASE})`);
  const health = await call('GET', '/health');
  ok(`status=${health.status} acquirer=${health.acquirer} sandbox=${health.sandbox}`);

  step(2, 'Acquirer admin issues a terminal to the approved sandbox merchant');
  const admin = await call('POST', '/v1/auth/admin/login', { email: 'admin@northpay.local', password: 'NorthPay#Sandbox1' });
  const auth = { authorization: `Bearer ${admin.token}` };
  const merchants = (await call('GET', '/v1/admin/merchants?status=APPROVED', undefined, auth)) as unknown as Json[];
  const merchant = merchants.find((m) => m.mid === 'NP0000000000001') ?? merchants[0];
  if (!merchant) throw new Error('No approved merchant: run `pnpm db:seed` first');
  const issued = await call('POST', `/v1/admin/merchants/${merchant.id}/terminals`, { label: 'Simulator' }, auth);
  ok(`merchant ${merchant.tradeName} (${merchant.mid}) -> terminal ${issued.tid}, activation code ${issued.activationCode}`);

  step(3, 'Device activation: OTP + Play Integrity attestation + hardware-key binding');
  const otp = await call('POST', '/v1/terminals/activation/otp', { activationCode: issued.activationCode });
  ok(`OTP sent to ${otp.maskedMobile}`);
  const act = await call('POST', '/v1/terminals/activation', {
    activationCode: issued.activationCode,
    otp: OTP,
    deviceModel: 'NorthPay Simulator',
    osVersion: 'Android 15',
    appVersion: '0.0.0-sim',
    devicePublicKey,
    integrityToken: integrityToken(otp.attestationNonce),
  });
  terminalToken = act.token;
  ok(`terminal ${act.terminal.tid} ACTIVE, batch ${act.terminal.batchNumber}, CVM limit ${formatBdt(act.terminal.merchant.cvmLimitPoisha)}`);

  step(4, 'NFC tap: Visa contactless ৳1,500.00 (kernel output only: masked PAN + encrypted EMV blob)');
  const sale = await terminal('POST', '/v1/terminal/sales', {
    rail: 'CONTACTLESS',
    amountPoisha: 150_000,
    idempotencyKey: `sim-${randomUUID()}`,
    card: {
      scheme: 'VISA',
      maskedPan: '476173******0119',
      panToken: `tok_${randomUUID().replace(/-/g, '')}`,
      aid: 'A0000000031010',
      applicationLabel: 'VISA DEBIT',
      tvr: '0000000000',
      cvm: 'NO_CVM',
      encryptedEmvBlob: 'SANDBOX:9F2608A1B2C3D4E5F60718',
    },
  });
  const t = sale.transaction;
  ok(`${t.state} RRN ${t.rrn} AUTH ${t.authCode} | fee ${formatBdt(t.feePoisha)} + VAT ${formatBdt(t.vatPoisha)} -> net ${formatBdt(t.netPoisha)}`);

  step(5, 'Bangla QR: dynamic EMVCo QR for ৳2,500.00, customer pays from bKash');
  const qrSale = (await terminal('POST', '/v1/terminal/sales', { rail: 'BANGLA_QR', amountPoisha: 250_000, idempotencyKey: `sim-${randomUUID()}` })).transaction;
  ok(`QR ref ${qrSale.qrReference}\n      payload ${qrSale.qrPayload}`);
  await call('POST', `/v1/sandbox/qr/${qrSale.qrReference}/pay`, { payerInstitution: 'bKash' });
  let qr = qrSale;
  for (let i = 0; i < 10 && qr.state === 'INITIATED'; i++) qr = await terminal('GET', `/v1/terminal/transactions/${qrSale.id}`);
  ok(`${qr.state} via NPSB TSI, RRN ${qr.rrn}, payer ${qr.qrPayerInstitution}, settled immediately (settlement ${qr.settlementId})`);

  step(6, 'Partial refund ৳200.00 of the card sale');
  const refund = (await terminal('POST', '/v1/terminal/refunds', { originalTransactionId: t.id, amountPoisha: 20_000, idempotencyKey: `sim-${randomUUID()}` })).transaction;
  ok(`REFUND ${refund.state} RRN ${refund.rrn}`);

  step(7, 'Digital receipt (Bangla) for the card sale');
  const receipt = await terminal('GET', `/v1/terminal/transactions/${t.id}/receipt?locale=bn`);
  console.log(receipt.text.split('\n').map((l: string) => `      ${l}`).join('\n'));

  step(8, 'End-of-day batch');
  const batch = await terminal('GET', '/v1/terminal/batch');
  ok(`batch ${batch.batchNumber}: ${batch.sales.count} sales ${formatBdt(batch.sales.amountPoisha)}, ${batch.refunds.count} refunds, net ${formatBdt(batch.netAmountPoisha)}`);
  const closed = await terminal('POST', '/v1/terminal/batch/close');
  ok(`closed, next batch ${closed.nextBatchNumber}`);

  step(9, 'T+1 card settlement run + ledger trial balance');
  const today = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
  const run = await call('POST', '/v1/admin/settlements/run', { businessDate: today }, auth);
  for (const s of run.settlements) {
    ok(`${s.merchant?.tradeName ?? s.merchantId}: gross ${formatBdt(s.grossPoisha)} - refunds ${formatBdt(s.refundPoisha)} - fee ${formatBdt(s.feePoisha)} - VAT ${formatBdt(s.vatPoisha)} = net ${formatBdt(s.netPoisha)} [${s.status} ${s.payoutReference}]`);
  }
  const tb = await call('GET', '/v1/admin/ledger/trial-balance', undefined, auth);
  ok(`trial balance: debits ${formatBdt(tb.debits)} = credits ${formatBdt(tb.credits)} -> balanced=${tb.balanced}`);
  if (!tb.balanced) throw new Error('Ledger is unbalanced');
  console.log('\n\x1b[32mSimulation complete.\x1b[0m');
}

main().catch((e) => {
  console.error(`\n\x1b[31mSimulation failed:\x1b[0m ${e.message}`);
  process.exit(1);
});
