/**
 * Master-spec scenarios: every rail end to end, switch routing, interchange / scheme split,
 * spec issuer triggers, replay and velocity guards, cash, payment links, TSI, the QR incentive,
 * catalog sync, eKYC "request info", merchant pairing, dashboard / CSV and the clearing summary.
 */
import { randomBytes } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { accountBalance, trialBalance } from '../src/ledger/ledger.js';
import { dhakaBusinessDate } from '../src/lib/time.js';
import { parseMerchantQr } from '../src/qr/emvco.js';
import { card, createHarness, idem, onboardTerminal, resetAndSeed, type Harness, type TerminalClient } from './helpers/harness.js';

let h: Harness;
let client: TerminalClient;
let merchantId: string;
let adminAuth: { authorization: string };

const hex = (bytes: number) => randomBytes(bytes).toString('hex').toUpperCase();
const crypto = () => ({ arqc: hex(8), unpredictableNumber: hex(4) });
const tap = (amountPoisha: number, c: Record<string, unknown> = {}) =>
  client.request('POST', '/v1/terminal/sales', { rail: 'CONTACTLESS', amountPoisha, idempotencyKey: idem(), card: card({ ...crypto(), ...c }) });
const today = () => dhakaBusinessDate();

async function merchantAuth() {
  const m = await h.db.merchant.findUniqueOrThrow({ where: { id: merchantId } });
  const r = await h.app.inject({ method: 'POST', url: '/v1/auth/merchant/login', payload: { mobile: m.mobile, password: 'Merchant#Pass1' } });
  return { authorization: `Bearer ${r.json().token}` };
}

beforeAll(async () => {
  h = await createHarness({ VELOCITY_ENABLED: 'true', VELOCITY_MAX_TAPS_PER_MINUTE: '5', VELOCITY_DUPLICATE_WINDOW_SECONDS: '60' });
});
beforeEach(async () => {
  await resetAndSeed(h);
  ({ client, merchantId, adminAuth } = await onboardTerminal(h));
});
afterEach(async () => {
  expect((await trialBalance(h.db)).balanced).toBe(true);
});
afterAll(() => h.close());

const TAPS = {
  visa: card({ scheme: 'VISA', panToken: 'tok_visa_00000000001' }),
  mastercard: card({ scheme: 'MASTERCARD', aid: 'A0000000041010', maskedPan: '545454******5454', panToken: 'tok_mc_0000000000001' }),
  unionpay: card({ scheme: 'UNIONPAY', aid: 'A000000333010101', maskedPan: '621234******5678', panToken: 'tok_cup_000000000001' }),
  takapay: card({ scheme: 'TAKAPAY', aid: 'A0000006531010', maskedPan: '960512******1029', panToken: 'tok_tkp_000000000001', applicationLabel: 'TAKAPAY' }),
  applePay: card({ scheme: 'VISA', walletType: 'APPLE_PAY', cvm: 'CDCVM', panToken: 'tok_apl_000000000001', maskedPan: '424242******4242' }),
  googlePay: card({ scheme: 'MASTERCARD', walletType: 'GOOGLE_PAY', cvm: 'CDCVM', aid: 'A0000000041010', maskedPan: '545454******0001', panToken: 'tok_gpy_000000000001' }),
  samsungPay: card({ scheme: 'MASTERCARD', walletType: 'SAMSUNG_PAY', cvm: 'CDCVM', aid: 'A0000000041010', maskedPan: '545454******0002', panToken: 'tok_spy_000000000001' }),
};

describe('switch routing and clearing fees', () => {
  it.each([
    ['visa', 'VISA_NET', 'NFC_CARD', 130, 800, 150],
    ['mastercard', 'MASTERCARD_BANKNET', 'NFC_CARD', 130, 800, 150],
    ['unionpay', 'UNIONPAY_NET', 'NFC_CARD', 130, 800, 150],
    ['takapay', 'NPSB', 'NFC_CARD', 90, 500, 50],
    ['applePay', 'VISA_NET', 'NFC_WALLET', 130, 800, 150],
    ['googlePay', 'MASTERCARD_BANKNET', 'NFC_WALLET', 130, 800, 150],
    ['samsungPay', 'MASTERCARD_BANKNET', 'NFC_WALLET', 130, 800, 150],
  ] as const)('%s routes over %s with the right fee split', async (key, switchRail, paymentMethod, mdrBps, interchange, scheme) => {
    const r = await tap(100_000, TAPS[key]);
    const t = r.json().transaction;
    const mdr = mdrBps * 10;
    const vat = Math.round(mdr * 0.15);
    expect(t).toMatchObject({ state: 'CAPTURED', switchRail, paymentMethod, mdrBps, feePoisha: mdr, vatPoisha: vat, netPoisha: 100_000 - mdr - vat, interchangePoisha: interchange, schemeFeePoisha: scheme });
    expect(await accountBalance(h.db, 'MDR_FEE_INCOME')).toBe(mdr - interchange - scheme);
  });

  it('debits acquirer revenue when the MDR is below interchange + scheme fee', async () => {
    await h.app.inject({ method: 'PUT', url: `/v1/admin/merchants/${merchantId}/mdr`, headers: adminAuth, payload: { cardMdrBps: 50, qrMdrBps: 0 } });
    const t = (await tap(100_000)).json().transaction;
    expect(t).toMatchObject({ feePoisha: 500, interchangePoisha: 800, schemeFeePoisha: 150 });
    expect(await accountBalance(h.db, 'MDR_FEE_INCOME')).toBe(-450);
  });

  it('admin edits TakaPay MDR and the CVM limit', async () => {
    const r = await h.app.inject({ method: 'PUT', url: `/v1/admin/merchants/${merchantId}/mdr`, headers: adminAuth, payload: { cardMdrBps: 130, takapayMdrBps: 70, qrMdrBps: 0, cvmLimitPoisha: 1_000_000 } });
    expect(r.json()).toMatchObject({ takapayMdrBps: 70, cvmLimitPoisha: 1_000_000 });
    expect((await tap(700_000, TAPS.takapay)).json().transaction).toMatchObject({ state: 'CAPTURED', mdrBps: 70 });
  });
});

describe('spec issuer triggers and risk guards', () => {
  it('999900 -> 51, 888800 -> 59', async () => {
    expect((await tap(999_900, { cvm: 'ONLINE_PIN' })).json().transaction).toMatchObject({ state: 'FAILED', responseCode: '51' });
    expect((await tap(888_800, { cvm: 'ONLINE_PIN' })).json().transaction).toMatchObject({ state: 'FAILED', responseCode: '59' });
  });

  it('CDCVM satisfies CVM above the limit; NO_CVM is declined 55', async () => {
    expect((await tap(600_000, TAPS.applePay)).json().transaction.state).toBe('CAPTURED');
    expect((await tap(600_001)).json().transaction).toMatchObject({ state: 'FAILED', responseCode: '55' });
  });

  it('refuses a replayed cryptogram under a new idempotency key', async () => {
    const c = crypto();
    expect((await tap(10_000, c)).statusCode).toBe(201);
    const replay = await tap(10_000, { ...c, panToken: 'tok_other_00000000001' });
    expect(replay.statusCode).toBe(409);
    expect(replay.json().error.code).toBe('REPLAY_DETECTED');
  });

  it('declines a duplicate tap (same card + amount within 60s) with 59, without reaching the switch', async () => {
    expect((await tap(12_300)).json().transaction.state).toBe('CAPTURED');
    const sent = h.acquirer.sent.length;
    expect((await tap(12_300)).json().transaction).toMatchObject({ state: 'FAILED', responseCode: '59', failureReason: 'VELOCITY_DUPLICATE_TAP' });
    expect(h.acquirer.sent.length).toBe(sent);
    // A different amount on the same card is fine.
    expect((await tap(12_400)).json().transaction.state).toBe('CAPTURED');
  });

  it('a declined tap does not block the retry', async () => {
    expect((await tap(10_051)).json().transaction.responseCode).toBe('51');
    expect((await tap(10_051)).json().transaction.responseCode).toBe('51');
  });

  it('declines the 6th tap in a minute on one terminal and raises a fleet alert', async () => {
    for (let i = 1; i <= 5; i++) expect((await tap(1_100 + i * 10)).json().transaction.state).toBe('CAPTURED');
    expect((await tap(2_000)).json().transaction).toMatchObject({ state: 'FAILED', responseCode: '59', failureReason: 'VELOCITY_TERMINAL_RATE' });
    const alerts = (await h.app.inject({ method: 'GET', url: '/v1/admin/risk/velocity-alerts', headers: adminAuth })).json().alerts;
    expect(alerts[0]).toMatchObject({ tid: client.tid, count: 1, rules: { VELOCITY_TERMINAL_RATE: 1 } });
  });
});

describe('Bangla QR, TSI and the incentive', () => {
  it('uses the NPSB GUID, flags the incentive (<= 2,000 BDT) and captures on simulate-pay', async () => {
    const t = (await client.request('POST', '/v1/terminal/sales', { rail: 'BANGLA_QR', amountPoisha: 150_000, idempotencyKey: idem() })).json().transaction;
    expect(t.qrPayload).toContain('bd.org.bb.npsb');
    expect(parseMerchantQr(t.qrPayload).amount).toBe('1500.00');
    expect((await client.request('GET', `/v1/terminal/transactions/${t.id}/tsi`)).json()).toMatchObject({ status: 'PENDING' });

    const pay = (await h.app.inject({ method: 'POST', url: `/v1/sandbox/qr/${t.qrReference}/pay`, payload: { payerInstitution: 'Nagad' } })).json();
    expect(pay.transaction).toMatchObject({ state: 'CAPTURED', qrIncentiveEligible: true });
    expect(await h.db.settlement.findUniqueOrThrow({ where: { id: pay.transaction.settlementId } })).toMatchObject({ status: 'PAID', cycle: 'IMMEDIATE' });

    const tsi = (await client.request('GET', `/v1/terminal/transactions/${t.id}/tsi`)).json();
    expect(tsi).toMatchObject({ status: 'PAID', payerInstitution: 'Nagad', qrIncentiveEligible: true });
  });

  it('does not flag QR payments above 2,000 BDT', async () => {
    const t = (await client.request('POST', '/v1/terminal/sales', { rail: 'BANGLA_QR', amountPoisha: 200_001, idempotencyKey: idem() })).json().transaction;
    const pay = (await h.app.inject({ method: 'POST', url: `/v1/sandbox/qr/${t.qrReference}/pay`, payload: {} })).json();
    expect(pay.transaction.qrIncentiveEligible).toBe(false);
  });

  it('payment links settle like QR and expose a hosted page', async () => {
    const r = await client.request('POST', '/v1/terminal/payment-links', { amountPoisha: 75_000, idempotencyKey: idem(), note: 'Invoice 42' });
    expect(r.statusCode).toBe(201);
    const { transaction: t, url } = r.json();
    expect(t).toMatchObject({ paymentMethod: 'PAYMENT_LINK', switchRail: 'NPSB', state: 'INITIATED' });
    expect(url).toMatch(new RegExp(`/pay/${t.qrReference}$`));
    const page = (await h.app.inject({ method: 'GET', url: `/v1/public/pay/${t.qrReference}` })).json();
    expect(page).toMatchObject({ status: 'PENDING', amountPoisha: 75_000, note: 'Invoice 42', merchantName: 'Test Fresh Mart' });
    await h.app.inject({ method: 'POST', url: `/v1/sandbox/qr/${t.qrReference}/pay`, payload: {} });
    expect((await h.app.inject({ method: 'GET', url: `/v1/public/pay/${t.qrReference}` })).json()).toMatchObject({ status: 'PAID', qrPayload: null });
  });
});

describe('cash', () => {
  it('records cash without the switch, fees or ledger, idempotently, and refunds it locally', async () => {
    const key = idem();
    const sent = h.acquirer.sent.length;
    const r = await client.request('POST', '/v1/terminal/cash-sales', { amountPoisha: 45_000, tenderedPoisha: 50_000, idempotencyKey: key });
    expect(r.statusCode).toBe(201);
    const t = r.json().transaction;
    expect(t).toMatchObject({ rail: 'CASH', paymentMethod: 'CASH', switchRail: 'CASH_LOCAL', state: 'CAPTURED', settlementCycle: 'NONE', feePoisha: 0, netPoisha: 45_000 });
    expect((await client.request('POST', '/v1/terminal/cash-sales', { amountPoisha: 45_000, tenderedPoisha: 50_000, idempotencyKey: key })).json().replayed).toBe(true);
    expect(await h.db.journal.count()).toBe(0);
    expect(h.acquirer.sent).toHaveLength(sent);

    const refund = await client.request('POST', '/v1/terminal/refunds', { originalTransactionId: t.id, amountPoisha: 45_000, idempotencyKey: idem() });
    expect(refund.json().transaction).toMatchObject({ type: 'REFUND', rail: 'CASH', state: 'CAPTURED', settlementCycle: 'NONE' });
    expect(await h.db.journal.count()).toBe(0);

    // Cash never enters a card settlement run.
    const run = await h.app.inject({ method: 'POST', url: '/v1/admin/clearing/run', headers: adminAuth, payload: { businessDate: today() } });
    expect(run.json().settlements).toHaveLength(0);
  });

  it('rejects a tender below the amount', async () => {
    const r = await client.request('POST', '/v1/terminal/cash-sales', { amountPoisha: 45_000, tenderedPoisha: 40_000, idempotencyKey: idem() });
    expect(r.json().error.code).toBe('TENDER_TOO_LOW');
  });

  it('voids cash in the open batch', async () => {
    const t = (await client.request('POST', '/v1/terminal/cash-sales', { amountPoisha: 5_000, idempotencyKey: idem() })).json().transaction;
    const v = await client.request('POST', '/v1/terminal/voids', { transactionId: t.id, idempotencyKey: idem() });
    expect(v.json().state).toBe('VOIDED');
  });
});

describe('merchant portal and acquirer console', () => {
  it('dashboard KPIs, 9-way mix, filters and CSV exports', async () => {
    await tap(100_000, TAPS.visa);
    await tap(50_000, TAPS.takapay);
    await tap(30_000, TAPS.samsungPay);
    await client.request('POST', '/v1/terminal/cash-sales', { amountPoisha: 20_000, idempotencyKey: idem() });
    const auth = await merchantAuth();
    const d = (await h.app.inject({ method: 'GET', url: `/v1/merchant/dashboard?from=${today()}&to=${today()}`, headers: auth })).json();
    expect(d.kpis).toMatchObject({ grossPoisha: 200_000, salesCount: 4 });
    expect(d.paymentMix).toHaveLength(9);
    expect(d.paymentMix.find((m: { method: string }) => m.method === 'SAMSUNG_PAY')).toMatchObject({ count: 1, amountPoisha: 30_000 });
    expect(d.settlement.pendingCardCount).toBe(3);

    const takapay = (await h.app.inject({ method: 'GET', url: '/v1/merchant/transactions?scheme=TAKAPAY', headers: auth })).json().items;
    expect(takapay).toHaveLength(1);
    const wallets = (await h.app.inject({ method: 'GET', url: '/v1/merchant/transactions?paymentMethod=NFC_WALLET', headers: auth })).json().items;
    expect(wallets).toHaveLength(1);
    const byLast4 = (await h.app.inject({ method: 'GET', url: '/v1/merchant/transactions?q=1029', headers: auth })).json().items;
    expect(byLast4[0].scheme).toBe('TAKAPAY');

    const csv = await h.app.inject({ method: 'GET', url: `/v1/merchant/transactions.csv?from=${today()}&to=${today()}`, headers: auth });
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body.split('\r\n').filter(Boolean)).toHaveLength(5);
    expect(csv.body).not.toMatch(/tok_/);

    await h.app.inject({ method: 'POST', url: '/v1/admin/clearing/run', headers: adminAuth, payload: { businessDate: today() } });
    const stmt = await h.app.inject({ method: 'GET', url: `/v1/merchant/settlements/statement.csv?from=${today()}&to=${today()}`, headers: auth });
    expect(stmt.body).toContain('T_PLUS_1,PAID,3');
  });

  it('clearing summary splits fees per switch and tracks the QR incentive', async () => {
    await tap(100_000, TAPS.visa);
    await tap(100_000, TAPS.takapay);
    const qr = (await client.request('POST', '/v1/terminal/sales', { rail: 'BANGLA_QR', amountPoisha: 100_000, idempotencyKey: idem() })).json().transaction;
    await h.app.inject({ method: 'POST', url: `/v1/sandbox/qr/${qr.qrReference}/pay`, payload: {} });
    const s = (await h.app.inject({ method: 'GET', url: `/v1/admin/clearing/summary?from=${today()}&to=${today()}`, headers: adminAuth })).json();
    const visa = s.bySwitch.find((r: { switchRail: string }) => r.switchRail === 'VISA_NET');
    const npsb = s.bySwitch.find((r: { switchRail: string }) => r.switchRail === 'NPSB');
    expect(visa).toMatchObject({ count: 1, mdrPoisha: 1_300, interchangePoisha: 800, schemeFeePoisha: 150, acquirerMarginPoisha: 350 });
    expect(npsb).toMatchObject({ count: 2, grossPoisha: 200_000, mdrPoisha: 900, interchangePoisha: 500, schemeFeePoisha: 50 });
    expect(s.qrIncentive).toMatchObject({ eligibleCount: 1, eligibleGrossPoisha: 100_000, acquirerIncentivePoisha: 100, issuerIncentivePoisha: 200 });
    expect(s.pendingClearing.count).toBe(2);
  });

  it('item library CRUD from the portal syncs to the terminal', async () => {
    const auth = await merchantAuth();
    const c = await h.app.inject({ method: 'POST', url: '/v1/merchant/items', headers: auth, payload: { nameEn: 'Tea', nameBn: 'চা', pricePaisa: 2_000, category: 'Drinks', tileColorHex: '#16A34A' } });
    expect(c.statusCode).toBe(201);
    const item = c.json();
    expect((await client.request('GET', '/v1/terminal/items')).json()).toEqual([expect.objectContaining({ nameBn: 'চা', pricePaisa: 2_000 })]);
    const fromPhone = await client.request('POST', '/v1/terminal/items', { nameEn: 'Samosa', pricePaisa: 1_500, isFavorite: true });
    expect(fromPhone.statusCode).toBe(201);
    await client.request('PUT', `/v1/terminal/items/${item.id}`, { pricePaisa: 2_500 });
    const list = (await h.app.inject({ method: 'GET', url: '/v1/merchant/items', headers: auth })).json();
    expect(list.map((i: { nameEn: string; pricePaisa: number }) => [i.nameEn, i.pricePaisa])).toEqual([['Samosa', 1_500], ['Tea', 2_500]]);
    await h.app.inject({ method: 'DELETE', url: `/v1/merchant/items/${item.id}`, headers: auth });
    expect((await client.request('GET', '/v1/terminal/items')).json()).toHaveLength(1);
  });

  it('pairs a new phone from the portal', async () => {
    const r = await h.app.inject({ method: 'POST', url: '/v1/merchant/terminals', headers: await merchantAuth(), payload: { label: 'Counter 2' } });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ label: 'Counter 2', status: 'PENDING_ACTIVATION' });
    expect(r.json().activationCode).toMatch(/^[A-Z0-9]{8}$/);
  });

  it('eKYC: request info -> merchant resubmits -> approve', async () => {
    const { registrationPayload } = await import('./helpers/harness.js');
    const reg = (await h.app.inject({ method: 'POST', url: '/v1/onboarding/merchants', payload: registrationPayload({ password: 'Merchant#Pass2' }) })).json();
    const ri = await h.app.inject({ method: 'POST', url: `/v1/admin/merchants/${reg.id}/request-info`, headers: adminAuth, payload: { reason: 'Trade license scan is blurred' } });
    expect(ri.json()).toMatchObject({ status: 'INFO_REQUESTED', infoRequestedReason: 'Trade license scan is blurred' });
    const m = await h.db.merchant.findUniqueOrThrow({ where: { id: reg.id } });
    const login = await h.app.inject({ method: 'POST', url: '/v1/auth/merchant/login', payload: { mobile: m.mobile, password: 'Merchant#Pass2' } });
    const resub = await h.app.inject({ method: 'POST', url: '/v1/merchant/kyc/resubmit', headers: { authorization: `Bearer ${login.json().token}` } });
    expect(resub.json().status).toBe('PENDING');
    const ap = await h.app.inject({ method: 'POST', url: `/v1/admin/merchants/${reg.id}/approve`, headers: adminAuth });
    expect(ap.json()).toMatchObject({ status: 'APPROVED', infoRequestedReason: null });
  });

  it('disputes carry their rail', async () => {
    const t = (await tap(10_000)).json().transaction;
    const d = await h.app.inject({
      method: 'POST',
      url: '/v1/admin/disputes',
      headers: adminAuth,
      payload: { transactionId: t.id, rail: 'CARD_CHARGEBACK', reasonCode: '10.4', reason: 'Cardholder does not recognise', amountPoisha: 10_000, respondBy: new Date(Date.now() + 86_400_000).toISOString() },
    });
    expect(d.json().rail).toBe('CARD_CHARGEBACK');
  });
});
