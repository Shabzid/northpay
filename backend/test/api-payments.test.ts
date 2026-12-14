import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { containsSensitiveCardData } from '@northpay/shared-types';
import { accountBalance, trialBalance } from '../src/ledger/ledger.js';
import { dhakaBusinessDate } from '../src/lib/time.js';
import { parseMerchantQr } from '../src/qr/emvco.js';
import { card, createHarness, idem, onboardTerminal, resetAndSeed, type Harness, type TerminalClient } from './helpers/harness.js';

let h: Harness;
let client: TerminalClient;
let merchantId: string;
let mid: string;
let adminAuth: { authorization: string };

beforeAll(async () => {
  h = await createHarness();
});
beforeEach(async () => {
  await resetAndSeed(h);
  ({ client, merchantId, adminAuth } = await onboardTerminal(h));
  mid = (await h.db.merchant.findUniqueOrThrow({ where: { id: merchantId } })).mid;
});
afterEach(async () => {
  // Global invariant after every scenario: the books balance.
  expect((await trialBalance(h.db)).balanced).toBe(true);
});
afterAll(() => h.close());

const cardSale = (amountPoisha: number, o: Record<string, unknown> = {}) =>
  client.request('POST', '/v1/terminal/sales', { rail: 'CONTACTLESS', amountPoisha, idempotencyKey: idem(), card: card(), ...o });
const payable = () => accountBalance(h.db, `MERCHANT_PAYABLE:${mid}`);

describe('contactless card sale', () => {
  it('authorises, captures, snapshots fees and posts a balanced capture journal', async () => {
    const r = await cardSale(100_000);
    expect(r.statusCode).toBe(201);
    const t = r.json().transaction;
    expect(t).toMatchObject({
      state: 'CAPTURED',
      rail: 'CONTACTLESS',
      amountPoisha: 100_000,
      mdrBps: 130,
      feePoisha: 1_300,
      vatPoisha: 195,
      netPoisha: 98_505,
      responseCode: '00',
      settlementCycle: 'T_PLUS_1',
      maskedPan: '411111******1111',
      panLast4: '1111',
    });
    expect(t.rrn).toMatch(/^\d{12}$/);
    expect(t.panToken).toBeUndefined();
    expect(t.requestHash).toBeUndefined();

    expect(await payable()).toBe(98_505);
    expect(await accountBalance(h.db, 'SCHEME_RECEIVABLE')).toBe(100_000);
    // MDR 13.00 = interchange 8.00 (0.80%) + scheme fee 1.50 (0.15%) + acquirer margin 3.50.
    expect(await accountBalance(h.db, 'INTERCHANGE_PAYABLE')).toBe(800);
    expect(await accountBalance(h.db, 'SCHEME_FEE_PAYABLE')).toBe(150);
    expect(await accountBalance(h.db, 'MDR_FEE_INCOME')).toBe(350);
    expect(t).toMatchObject({ interchangePoisha: 800, schemeFeePoisha: 150, switchRail: 'VISA_NET', paymentMethod: 'NFC_CARD' });
    expect(await accountBalance(h.db, 'VAT_PAYABLE')).toBe(195);

    const events = await h.db.transactionEvent.findMany({ where: { transactionId: t.id }, orderBy: { createdAt: 'asc' } });
    expect(events.map((e) => e.toState)).toEqual(['INITIATED', 'AUTHORIZED', 'CAPTURED']);
  });

  it('applies per-scheme MDR overrides', async () => {
    await h.app.inject({ method: 'PUT', url: `/v1/admin/merchants/${merchantId}/mdr`, headers: adminAuth, payload: { cardMdrBps: 130, qrMdrBps: 0, schemeOverrides: { UNIONPAY: 100 } } });
    const r = await cardSale(100_000, { card: card({ scheme: 'UNIONPAY', aid: 'A000000333010101', maskedPan: '621234******5678' }) });
    expect(r.json().transaction).toMatchObject({ mdrBps: 100, feePoisha: 1_000, vatPoisha: 150 });
  });

  it('records tokenised wallet taps (Google Pay)', async () => {
    const r = await cardSale(50_000, { card: card({ walletType: 'GOOGLE_PAY', cvm: 'CDCVM' }) });
    expect(r.json().transaction).toMatchObject({ walletType: 'GOOGLE_PAY', cvm: 'CDCVM', state: 'CAPTURED' });
  });

  it('declines without moving money', async () => {
    const r = await cardSale(100_051);
    expect(r.json().transaction).toMatchObject({ state: 'FAILED', responseCode: '51', failureReason: 'DECLINED_51' });
    expect(await h.db.journal.count()).toBe(0);
  });

  it('reverses and fails on switch timeout (unknown outcome)', async () => {
    const r = await cardSale(100_091);
    const t = r.json().transaction;
    expect(t).toMatchObject({ state: 'FAILED', failureReason: 'ISSUER_TIMEOUT', responseCode: '91' });
    const ev = await h.db.transactionEvent.findFirstOrThrow({ where: { transactionId: t.id, toState: 'FAILED' } });
    expect(ev.metadata).toMatchObject({ reversal: '00' });
    expect(await h.db.journal.count()).toBe(0);
  });

  it('requires CVM above the contactless limit (PIN-on-glass hook)', async () => {
    // Spec: NO_CVM above the limit is declined 55 locally (recorded, never sent to the issuer).
    const sent = h.acquirer.sent.length;
    const noCvm = await cardSale(600_000);
    expect(noCvm.statusCode).toBe(201);
    expect(noCvm.json().transaction).toMatchObject({ state: 'FAILED', responseCode: '55', failureReason: 'CVM_REQUIRED' });
    expect(h.acquirer.sent).toHaveLength(sent);
    const withPin = await cardSale(600_000, { card: card({ cvm: 'ONLINE_PIN' }) });
    expect(withPin.json().transaction.state).toBe('CAPTURED');
  });

  it('rejects requests smuggling raw card data, and stores nothing', async () => {
    const r = await cardSale(10_000, { card: { ...card(), pan: '4111111111111111' } });
    expect(r.statusCode).toBe(400);
    expect(await h.db.transaction.count()).toBe(0);
    expect(r.body).not.toContain('4111111111111111');
  });
});

describe('idempotency (no double charge)', () => {
  it('replays the original result for a retried request without re-contacting the switch', async () => {
    const body = { rail: 'CONTACTLESS', amountPoisha: 25_000, idempotencyKey: idem(), card: card() };
    const first = await client.request('POST', '/v1/terminal/sales', body);
    const sent = h.acquirer.sent.length;
    const retry = await client.request('POST', '/v1/terminal/sales', body);
    expect(retry.statusCode).toBe(200);
    expect(retry.headers['idempotent-replayed']).toBe('true');
    expect(retry.json().transaction.id).toBe(first.json().transaction.id);
    expect(h.acquirer.sent.length).toBe(sent);
  });

  it('rejects the same key with a different body', async () => {
    const key = idem();
    await client.request('POST', '/v1/terminal/sales', { rail: 'CONTACTLESS', amountPoisha: 25_000, idempotencyKey: key, card: card() });
    const r = await client.request('POST', '/v1/terminal/sales', { rail: 'CONTACTLESS', amountPoisha: 99_000, idempotencyKey: key, card: card() });
    expect(r.statusCode).toBe(422);
    expect(r.json().error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('10 concurrent duplicates produce exactly one transaction, one authorisation and one journal', async () => {
    const body = { rail: 'CONTACTLESS', amountPoisha: 77_700, idempotencyKey: idem(), card: card() };
    const before = h.acquirer.sent.length;
    const results = await Promise.all(Array.from({ length: 10 }, () => client.request('POST', '/v1/terminal/sales', body)));
    const ids = new Set(results.map((r) => r.json().transaction.id));
    expect(ids.size).toBe(1);
    expect(results.filter((r) => r.statusCode === 201)).toHaveLength(1);
    expect(await h.db.transaction.count()).toBe(1);
    expect(h.acquirer.sent.length - before).toBe(1);
    expect(await h.db.journal.count({ where: { kind: 'SALE_CAPTURE' } })).toBe(1);
  });
});

describe('void and refund', () => {
  it('voids a captured sale in the open batch and reverses the ledger', async () => {
    const t = (await cardSale(100_000)).json().transaction;
    const v = await client.request('POST', '/v1/terminal/voids', { transactionId: t.id, idempotencyKey: idem() });
    expect(v.json()).toMatchObject({ state: 'VOIDED' });
    expect(await payable()).toBe(0);
    expect(await accountBalance(h.db, 'SCHEME_RECEIVABLE')).toBe(0);
    expect(await accountBalance(h.db, 'MDR_FEE_INCOME')).toBe(0);
    // idempotent
    const again = await client.request('POST', '/v1/terminal/voids', { transactionId: t.id, idempotencyKey: idem() });
    expect(again.json().state).toBe('VOIDED');
    expect(await h.db.journal.count({ where: { kind: 'SALE_VOID' } })).toBe(1);
  });

  it('cannot void after the batch is closed (must refund)', async () => {
    const t = (await cardSale(100_000)).json().transaction;
    await client.request('POST', '/v1/terminal/batch/close');
    const v = await client.request('POST', '/v1/terminal/voids', { transactionId: t.id, idempotencyKey: idem() });
    expect(v.json().error.code).toBe('BATCH_CLOSED');
  });

  it('partial then full refund; over-refund rejected; original becomes REFUNDED', async () => {
    const t = (await cardSale(100_000)).json().transaction;
    const r1 = await client.request('POST', '/v1/terminal/refunds', { originalTransactionId: t.id, amountPoisha: 40_000, idempotencyKey: idem() });
    expect(r1.statusCode).toBe(201);
    expect(r1.json().transaction).toMatchObject({ type: 'REFUND', state: 'CAPTURED', amountPoisha: 40_000, originalTransactionId: t.id, maskedPan: '411111******1111' });

    const over = await client.request('POST', '/v1/terminal/refunds', { originalTransactionId: t.id, amountPoisha: 60_001, idempotencyKey: idem() });
    expect(over.json().error.code).toBe('REFUND_EXCEEDS_REMAINING');

    await client.request('POST', '/v1/terminal/refunds', { originalTransactionId: t.id, amountPoisha: 60_000, idempotencyKey: idem() });
    const orig = await h.db.transaction.findUniqueOrThrow({ where: { id: t.id } });
    expect(orig).toMatchObject({ state: 'REFUNDED', refundedAmountPoisha: 100_000n });
    // MDR is not returned on refunds: merchant owes the fee they were charged.
    expect(await payable()).toBe(98_505 - 100_000);
  });

  it('refund requests are idempotent', async () => {
    const t = (await cardSale(100_000)).json().transaction;
    const body = { originalTransactionId: t.id, amountPoisha: 10_000, idempotencyKey: idem() };
    const a = await client.request('POST', '/v1/terminal/refunds', body);
    const b = await client.request('POST', '/v1/terminal/refunds', body);
    expect(b.statusCode).toBe(200);
    expect(b.json().transaction.id).toBe(a.json().transaction.id);
    expect((await h.db.transaction.findUniqueOrThrow({ where: { id: t.id } })).refundedAmountPoisha).toBe(10_000n);
  });

  it('merchant portal can refund too', async () => {
    const t = (await cardSale(100_000)).json().transaction;
    const m = await h.db.merchant.findUniqueOrThrow({ where: { id: merchantId }, include: { users: true } });
    const login = await h.app.inject({ method: 'POST', url: '/v1/auth/merchant/login', payload: { mobile: m.users[0]!.mobile, password: 'Merchant#Pass1' } });
    const auth = { authorization: `Bearer ${login.json().token}` };
    const r = await h.app.inject({ method: 'POST', url: '/v1/merchant/refunds', headers: auth, payload: { originalTransactionId: t.id, amountPoisha: 5_000, idempotencyKey: idem() } });
    expect(r.statusCode).toBe(201);
    const list = await h.app.inject({ method: 'GET', url: '/v1/merchant/transactions?type=REFUND', headers: auth });
    expect(list.json().items).toHaveLength(1);
  });
});

describe('Bangla QR', () => {
  const qrSale = (amountPoisha: number) => client.request('POST', '/v1/terminal/sales', { rail: 'BANGLA_QR', amountPoisha, idempotencyKey: idem() });

  it('generates a dynamic EMVCo QR, captures on NPSB TSI and settles immediately', async () => {
    const r = await qrSale(250_000);
    expect(r.statusCode).toBe(201);
    const t = r.json().transaction;
    expect(t).toMatchObject({ state: 'INITIATED', rail: 'BANGLA_QR', settlementCycle: 'IMMEDIATE' });
    const qr = parseMerchantQr(t.qrPayload);
    expect(qr).toMatchObject({ dynamic: true, amount: '2500.00', currency: '050', country: 'BD', reference: t.qrReference, tid: client.tid });

    expect((await client.request('GET', `/v1/terminal/transactions/${t.id}`)).json().state).toBe('INITIATED');

    const pay = await h.app.inject({ method: 'POST', url: `/v1/sandbox/qr/${t.qrReference}/pay`, payload: { payerInstitution: 'bKash' } });
    expect(pay.json().status).toBe('PAID');

    const done = (await client.request('GET', `/v1/terminal/transactions/${t.id}`)).json();
    expect(done).toMatchObject({ state: 'CAPTURED', mdrBps: 0, feePoisha: 0, netPoisha: 250_000, qrPayerInstitution: 'bKash' });

    const s = await h.db.settlement.findUniqueOrThrow({ where: { id: done.settlementId } });
    expect(s).toMatchObject({ cycle: 'IMMEDIATE', status: 'PAID', netPoisha: 250_000n });
    expect(s.payoutReference).toMatch(/^NPSB-SBX-/);
    expect(h.payout.paid.at(-1)).toMatchObject({ amount: 250_000, immediate: true, accountNumber: '1101234567890' });
    expect(await payable()).toBe(0);
    expect(await accountBalance(h.db, 'NPSB_QR_RECEIVABLE')).toBe(250_000);
    expect(await accountBalance(h.db, 'SETTLEMENT_BANK')).toBe(-250_000);
  });

  it('applies a configured QR MDR', async () => {
    await h.app.inject({ method: 'PUT', url: `/v1/admin/merchants/${merchantId}/mdr`, headers: adminAuth, payload: { cardMdrBps: 130, qrMdrBps: 50 } });
    const t = (await qrSale(100_000)).json().transaction;
    await h.app.inject({ method: 'POST', url: `/v1/sandbox/qr/${t.qrReference}/pay`, payload: {} });
    expect((await client.request('GET', `/v1/terminal/transactions/${t.id}`)).json()).toMatchObject({ feePoisha: 500, vatPoisha: 75, netPoisha: 99_425 });
  });

  it('expires unpaid QR codes', async () => {
    const t = (await qrSale(10_000)).json().transaction;
    await h.db.transaction.update({ where: { id: t.id }, data: { qrExpiresAt: new Date(Date.now() - 1000) } });
    expect((await client.request('GET', `/v1/terminal/transactions/${t.id}`)).json()).toMatchObject({ state: 'FAILED', failureReason: 'QR_EXPIRED' });
  });

  it('fails a QR paid with the wrong amount', async () => {
    const t = (await qrSale(10_000)).json().transaction;
    await h.app.inject({ method: 'POST', url: `/v1/sandbox/qr/${t.qrReference}/pay`, payload: { amountPoisha: 9_000 } });
    expect((await client.request('GET', `/v1/terminal/transactions/${t.id}`)).json()).toMatchObject({ state: 'FAILED', failureReason: 'AMOUNT_MISMATCH' });
    expect(await h.db.journal.count()).toBe(0);
  });

  it('background poller captures paid QRs', async () => {
    const t = (await qrSale(10_000)).json().transaction;
    await h.app.inject({ method: 'POST', url: `/v1/sandbox/qr/${t.qrReference}/pay`, payload: {} });
    await h.services.transactions.pollPendingQr();
    expect((await h.db.transaction.findUniqueOrThrow({ where: { id: t.id } })).state).toBe('CAPTURED');
  });
});

describe('T+1 card settlement', () => {
  it('nets sales, fees, VAT and refunds; pays out; is idempotent', async () => {
    const a = (await cardSale(100_000)).json().transaction;
    await cardSale(200_000);
    await client.request('POST', '/v1/terminal/refunds', { originalTransactionId: a.id, amountPoisha: 10_000, idempotencyKey: idem() });

    const run = await h.app.inject({ method: 'POST', url: '/v1/admin/settlements/run', headers: adminAuth, payload: { businessDate: dhakaBusinessDate() } });
    expect(run.statusCode).toBe(200);
    const [s] = run.json().settlements;
    // gross 3,000.00; fee 39.00; VAT 5.85; refund 100.00 => net 2,855.15
    expect(s).toMatchObject({ cycle: 'T_PLUS_1', status: 'PAID', txnCount: 3, grossPoisha: 300_000, feePoisha: 3_900, vatPoisha: 585, refundPoisha: 10_000, netPoisha: 285_515 });
    expect(s.payoutReference).toMatch(/^BEFTN-SBX-/);
    expect(await payable()).toBe(0);

    const again = await h.app.inject({ method: 'POST', url: '/v1/admin/settlements/run', headers: adminAuth, payload: { businessDate: dhakaBusinessDate() } });
    expect(again.json().settlements).toHaveLength(0);
  });

  it('does not settle voided sales', async () => {
    const t = (await cardSale(100_000)).json().transaction;
    await client.request('POST', '/v1/terminal/voids', { transactionId: t.id, idempotencyKey: idem() });
    const run = await h.services.settlement.runCardSettlement(dhakaBusinessDate());
    expect(run.settlements).toHaveLength(0);
  });

  it('carries forward when refunds exceed sales', async () => {
    const t = (await cardSale(100_000)).json().transaction;
    await h.services.settlement.runCardSettlement(dhakaBusinessDate());
    await client.request('POST', '/v1/terminal/refunds', { originalTransactionId: t.id, amountPoisha: 100_000, idempotencyKey: idem() });
    const run = await h.services.settlement.runCardSettlement(dhakaBusinessDate());
    expect(run.settlements).toHaveLength(0);
    expect(run.carriedForward).toEqual([merchantId]);
  });

  it('a failed payout leaves the payable intact and can be retried', async () => {
    await cardSale(100_000);
    h.payout.failNext = true;
    const run = await h.services.settlement.runCardSettlement(dhakaBusinessDate());
    expect(run.settlements[0]).toMatchObject({ status: 'FAILED' });
    expect(await payable()).toBe(98_505);
    const paid = await h.services.settlement.completePayout(run.settlements[0]!.id);
    expect(paid.status).toBe('PAID');
    expect(await payable()).toBe(0);
  });
});

describe('operations', () => {
  it('reconciles a sale orphaned mid-authorisation (crash recovery)', async () => {
    const t = await h.db.transaction.create({
      data: {
        rail: 'CONTACTLESS',
        paymentMethod: 'NFC_CARD',
        merchantId,
        terminalId: client.terminalId,
        idempotencyKey: idem(),
        requestHash: 'x'.repeat(64),
        amountPoisha: 10_000n,
        stan: '000999',
        maskedPan: '411111******1111',
        settlementCycle: 'T_PLUS_1',
        initiatedAt: new Date(Date.now() - 5 * 60_000),
      },
    });
    expect(await h.services.transactions.reconcileStale()).toBe(1);
    expect(await h.db.transaction.findUniqueOrThrow({ where: { id: t.id } })).toMatchObject({ state: 'FAILED', failureReason: 'STALE_REVERSED' });
  });

  it('batch summary and close', async () => {
    await cardSale(100_000);
    await cardSale(100_005); // declined
    const qr = (await client.request('POST', '/v1/terminal/sales', { rail: 'BANGLA_QR', amountPoisha: 50_000, idempotencyKey: idem() })).json().transaction;
    expect((await client.request('POST', '/v1/terminal/batch/close')).json().error.code).toBe('PENDING_TRANSACTIONS');
    await h.app.inject({ method: 'POST', url: `/v1/sandbox/qr/${qr.qrReference}/pay`, payload: {} });
    await client.request('GET', `/v1/terminal/transactions/${qr.id}`);

    const s = (await client.request('GET', '/v1/terminal/batch')).json();
    expect(s).toMatchObject({ batchNumber: 1, sales: { count: 2, amountPoisha: 150_000 }, failed: { count: 1 }, byRail: { CONTACTLESS: { count: 1 }, BANGLA_QR: { count: 1 } } });
    const closed = (await client.request('POST', '/v1/terminal/batch/close')).json();
    expect(closed.nextBatchNumber).toBe(2);
    expect((await client.request('GET', '/v1/terminal/me')).json().batchNumber).toBe(2);
  });

  it('sends a PCI-safe SMS receipt and serves the public QR receipt', async () => {
    const t = (await cardSale(150_050)).json().transaction;
    const send = await client.request('POST', `/v1/terminal/transactions/${t.id}/receipt`, { channel: 'SMS', to: '01711000099', locale: 'bn' });
    expect(send.json()).toMatchObject({ status: 'SENT', channel: 'SMS', recipient: '+88017****99' });
    const msg = h.notifier.last('RECEIPT_SALE')!;
    expect(msg.body).toContain('৳১,৫০০.৫০');
    expect(msg.body).toContain('411111******1111');
    expect(containsSensitiveCardData(msg.body)).toBe(false);

    const url = /(\/v1\/public\/receipts\/\S+)/.exec(msg.body)![1]!;
    const pub = await h.app.inject({ method: 'GET', url });
    expect(pub.json()).toMatchObject({ rrn: t.rrn, maskedPan: '411111******1111', amount: '৳1,500.50', tid: client.tid, mid });
    expect((await h.app.inject({ method: 'GET', url: `${url.slice(0, -3)}AAA` })).statusCode).toBe(404);

    const log = await h.db.notification.findFirstOrThrow({ where: { transactionId: t.id } });
    expect(log.recipientMasked).toBe('+88017****99');

    const share = (await client.request('GET', `/v1/terminal/transactions/${t.id}/receipt?locale=en`)).json();
    expect(share.text).toContain('SALE - APPROVED');
  });

  it('dispute lifecycle: open -> merchant responds -> resolved', async () => {
    const t = (await cardSale(100_000)).json().transaction;
    const d = await h.app.inject({
      method: 'POST',
      url: '/v1/admin/disputes',
      headers: adminAuth,
      payload: { transactionId: t.id, reasonCode: '10.4', reason: 'Fraud - card absent', amountPoisha: 100_000, respondBy: new Date(Date.now() + 7 * 864e5).toISOString() },
    });
    expect(d.statusCode).toBe(201);
    const m = await h.db.merchantUser.findFirstOrThrow({ where: { merchantId } });
    const auth = { authorization: `Bearer ${(await h.app.inject({ method: 'POST', url: '/v1/auth/merchant/login', payload: { mobile: m.mobile, password: 'Merchant#Pass1' } })).json().token}` };
    const resp = await h.app.inject({ method: 'POST', url: `/v1/merchant/disputes/${d.json().id}/response`, headers: auth, payload: { response: 'Customer signed PIN-on-glass; receipt attached' } });
    expect(resp.json().status).toBe('MERCHANT_RESPONDED');
    const res = await h.app.inject({ method: 'POST', url: `/v1/admin/disputes/${d.json().id}/resolve`, headers: adminAuth, payload: { outcome: 'WON' } });
    expect(res.json().status).toBe('WON');
  });

  it('daily stats in Dhaka business dates and trial balance endpoint', async () => {
    await cardSale(100_000);
    const today = dhakaBusinessDate();
    const stats = await h.app.inject({ method: 'GET', url: `/v1/admin/stats/daily?from=${today}&to=${today}`, headers: adminAuth });
    expect(stats.json()).toEqual([{ date: today, salesCount: 1, salesPoisha: 100_000, refundsPoisha: 0, cardPoisha: 100_000, qrPoisha: 0, feePoisha: 1_300 }]);
    const tb = await h.app.inject({ method: 'GET', url: '/v1/admin/ledger/trial-balance', headers: adminAuth });
    expect(tb.json()).toEqual({ debits: 100_000, credits: 100_000, balanced: true });
  });
});
