/**
 * End-to-end sandbox simulation against a RUNNING backend (pnpm dev):
 *   admin issues a terminal -> device activates (OTP + Play Integrity sandbox token + EC P-256 key)
 *   -> NFC taps on every rail (Visa, Mastercard, UnionPay, TakaPay/NPSB; Apple, Google and Samsung Pay with
 *   CDCVM), replay rejection, CVM limit vs PIN-on-Glass -> Bangla QR paid by a simulated bKash customer
 *   with NPSB TSI -> partial refund -> Bangla receipt -> end-of-day batch -> clearing fee split and QR
 *   incentive -> T+1 card settlement -> ledger trial balance.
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
  // Two-step sign-in: password, then the second factor (the sandbox fixed code stands in for the authenticator).
  const challenge = await call('POST', '/v1/auth/admin/login', { email: 'admin@northpay.local', password: 'NorthPay#Sandbox1' });
  const admin = await call('POST', '/v1/auth/admin/mfa/verify', { mfaToken: challenge.mfaToken, code: OTP });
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

  // Kernel output for one tap. Mirrors android-app/core/nfc/sandbox/TestCards.kt: no full PAN ever exists,
  // only first-6/last-4, a network token reference, the ARQC (9F26) and the unpredictable number (9F37).
  const hex = (bytes: number) => randomUUID().replace(/-/g, '').slice(0, bytes * 2).toUpperCase();
  const tap = (p: { scheme: string; aid: string; label: string; bin: string; last4: string; wallet?: string; cvm: string; arqc?: string; un?: string }) => ({
    scheme: p.scheme,
    ...(p.wallet ? { walletType: p.wallet } : {}),
    maskedPan: `${p.bin}******${p.last4}`,
    panToken: `tok_${randomUUID().replace(/-/g, '')}`,
    aid: p.aid,
    applicationLabel: p.label,
    tvr: '0000000000',
    cvm: p.cvm,
    encryptedEmvBlob: `SANDBOX:${hex(8)}`,
    arqc: p.arqc ?? hex(8),
    unpredictableNumber: p.un ?? hex(4),
  });
  // The server's velocity rule allows VELOCITY_MAX_TAPS_PER_MINUTE (default 5) taps per terminal per clock
  // minute and declines the rest with 59. A real counter never sees a burst like this demo, so before a group
  // of taps that would break the limit we wait for the next minute instead of tripping fraud control.
  const MAX_TAPS = Number(process.env.VELOCITY_MAX_TAPS_PER_MINUTE ?? 5);
  let window = { minute: -1, taps: 0 };
  const reserveTaps = async (n: number) => {
    const minute = () => Math.floor(Date.now() / 60_000);
    if (window.minute === minute() && window.taps + n > MAX_TAPS) {
      const wait = 60_000 - (Date.now() % 60_000) + 250;
      console.log(`    … velocity rule: max ${MAX_TAPS} taps per terminal per minute, waiting ${Math.ceil(wait / 1000)}s for the next window`);
      await new Promise((r) => setTimeout(r, wait));
    }
    if (window.minute !== minute()) window = { minute: minute(), taps: 0 };
    window.taps += n;
  };
  const sell = async (amountPoisha: number, card: Json) =>
    (await terminal('POST', '/v1/terminal/sales', { rail: 'CONTACTLESS', amountPoisha, idempotencyKey: `sim-${randomUUID()}`, card })).transaction;
  const show = (t: Json) =>
    `${t.state} ${t.responseCode ?? ''} via ${t.switchRail}${t.walletType ? ` [${t.walletType}]` : ''} RRN ${t.rrn ?? '-'}` +
    (t.state === 'CAPTURED' ? ` | MDR ${formatBdt(t.feePoisha)} + VAT ${formatBdt(t.vatPoisha)} -> net ${formatBdt(t.netPoisha)}` : ` | ${t.failureReason ?? ''}`);

  const VISA = { scheme: 'VISA', aid: 'A0000000031010', bin: '476173' };
  const MC = { scheme: 'MASTERCARD', aid: 'A0000000041010', bin: '541333' };

  step(4, 'NFC tap: physical Visa ৳1,500.00, no CVM needed under the ৳5,000 contactless limit');
  await reserveTaps(2);
  const arqc = hex(8);
  const un = hex(4);
  const t = await sell(150_000, tap({ ...VISA, label: 'VISA CREDIT', last4: '0119', cvm: 'NO_CVM', arqc, un }));
  ok(show(t));

  step(5, 'Replay: the same ARQC + unpredictable number sent again under a new idempotency key');
  try {
    await sell(150_000, tap({ ...VISA, label: 'VISA CREDIT', last4: '0119', cvm: 'NO_CVM', arqc, un }));
    throw new Error('replayed cryptogram was accepted');
  } catch (e) {
    if (!String((e as Error).message).includes('REPLAY_DETECTED')) throw e;
    ok('rejected 409 REPLAY_DETECTED');
  }

  step(6, 'Physical Mastercard ৳7,500.00 above the CVM limit: no CVM is declined, PIN-on-Glass is approved');
  await reserveTaps(2);
  ok(show(await sell(750_000, tap({ ...MC, label: 'DEBIT MASTERCARD', last4: '4111', cvm: 'NO_CVM' }))));
  ok(show(await sell(750_000, tap({ ...MC, label: 'DEBIT MASTERCARD', last4: '4111', cvm: 'ONLINE_PIN' }))));

  step(7, 'Wallets above the limit with CDCVM (Face ID / device unlock), so no PIN prompt');
  await reserveTaps(3);
  ok(show(await sell(900_000, tap({ ...VISA, label: 'VISA', last4: '4242', wallet: 'APPLE_PAY', cvm: 'CDCVM' }))));
  ok(show(await sell(620_000, tap({ ...MC, label: 'MASTERCARD', last4: '3344', wallet: 'GOOGLE_PAY', cvm: 'CDCVM' }))));
  ok(show(await sell(310_000, tap({ ...MC, label: 'MASTERCARD', last4: '6612', wallet: 'SAMSUNG_PAY', cvm: 'CDCVM' }))));

  step(8, 'Domestic and Asian schemes: TakaPay routes over NPSB, UnionPay over UnionPay Network');
  await reserveTaps(2);
  ok(show(await sell(80_000, tap({ scheme: 'TAKAPAY', aid: 'F04E50544B0101', label: 'TAKAPAY', bin: '999901', last4: '1029', cvm: 'NO_CVM' }))));
  ok(show(await sell(220_000, tap({ scheme: 'UNIONPAY', aid: 'A000000333010101', label: 'UnionPay Debit', bin: '622126', last4: '8888', cvm: 'NO_CVM' }))));

  step(9, 'Bangla QR ৳1,800.00 (incentive-eligible, ≤ ৳2,000): customer pays from bKash');
  const qrSale = (await terminal('POST', '/v1/terminal/sales', { rail: 'BANGLA_QR', amountPoisha: 180_000, idempotencyKey: `sim-${randomUUID()}` })).transaction;
  ok(`QR ref ${qrSale.qrReference}\n      payload ${qrSale.qrPayload}`);
  await call('POST', `/v1/sandbox/qr/${qrSale.qrReference}/pay`, { payerInstitution: 'bKash' });
  let tsi = await terminal('GET', `/v1/terminal/transactions/${qrSale.id}/tsi`);
  for (let i = 0; i < 10 && tsi.status === 'PENDING'; i++) {
    await new Promise((r) => setTimeout(r, 500));
    tsi = await terminal('GET', `/v1/terminal/transactions/${qrSale.id}/tsi`);
  }
  ok(`NPSB Transaction Status Inquiry: ${tsi.status}`);
  const qr = await terminal('GET', `/v1/terminal/transactions/${qrSale.id}`);
  ok(`${qr.state} via NPSB TSI, RRN ${qr.rrn}, payer ${qr.qrPayerInstitution}, incentive-eligible=${qr.qrIncentiveEligible}, settled immediately (settlement ${qr.settlementId})`);

  step(10, 'Partial refund ৳200.00 of the Visa sale');
  const refund = (await terminal('POST', '/v1/terminal/refunds', { originalTransactionId: t.id, amountPoisha: 20_000, idempotencyKey: `sim-${randomUUID()}` })).transaction;
  ok(`REFUND ${refund.state} RRN ${refund.rrn}`);

  step(11, 'Digital receipt (Bangla) for the Visa sale');
  const receipt = await terminal('GET', `/v1/terminal/transactions/${t.id}/receipt?locale=bn`);
  console.log(receipt.text.split('\n').map((l: string) => `      ${l}`).join('\n'));

  step(12, 'End-of-day batch');
  const batch = await terminal('GET', '/v1/terminal/batch');
  ok(`batch ${batch.batchNumber}: ${batch.sales.count} sales ${formatBdt(batch.sales.amountPoisha)}, ${batch.refunds.count} refunds, net ${formatBdt(batch.netAmountPoisha)}`);
  const closed = await terminal('POST', '/v1/terminal/batch/close');
  ok(`closed, next batch ${closed.nextBatchNumber}`);

  step(13, 'Clearing: fee split per switch (interchange + scheme fee + acquirer margin + 15% VAT)');
  const today = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
  const summary = await call('GET', `/v1/admin/clearing/summary?from=${today}&to=${today}&merchantId=${merchant.id}`, undefined, auth);
  for (const r of summary.bySwitch) {
    ok(`${r.switchRail.padEnd(18)} ${String(r.count).padStart(3)} sales  gross ${formatBdt(r.grossPoisha)}  interchange ${formatBdt(r.interchangePoisha)}  scheme ${formatBdt(r.schemeFeePoisha)}  margin ${formatBdt(r.acquirerMarginPoisha)}  VAT ${formatBdt(r.vatPoisha)}`);
  }
  const inc = summary.qrIncentive;
  ok(`Bangla QR incentive: ${inc.eligibleCount}/${inc.qrCount} eligible, acquirer ${formatBdt(inc.acquirerIncentivePoisha)} + issuer ${formatBdt(inc.issuerIncentivePoisha)}`);

  step(14, 'Settlement: T+1 card batch clears and pays out over BEFTN, then the ledger trial balance');
  const run = await call('POST', '/v1/admin/clearing/run', { businessDate: today }, auth);
  for (const s of run.settlements) {
    ok(`${s.merchant?.tradeName ?? (s.merchantId === merchant.id ? merchant.tradeName : s.merchantId)}: gross ${formatBdt(s.grossPoisha)} - refunds ${formatBdt(s.refundPoisha)} - fee ${formatBdt(s.feePoisha)} - VAT ${formatBdt(s.vatPoisha)} = net ${formatBdt(s.netPoisha)} [${s.status} ${s.payoutReference}]`);
  }
  if (run.settlements.length === 0) ok('nothing left to clear (already settled by an earlier run today)');
  const tb = await call('GET', '/v1/admin/ledger/trial-balance', undefined, auth);
  ok(`trial balance: debits ${formatBdt(tb.debits)} = credits ${formatBdt(tb.credits)} -> balanced=${tb.balanced}`);
  if (!tb.balanced) throw new Error('Ledger is unbalanced');
  console.log('\n\x1b[32mSimulation complete.\x1b[0m');
}

main().catch((e) => {
  console.error(`\n\x1b[31mSimulation failed:\x1b[0m ${e.message}`);
  process.exit(1);
});
