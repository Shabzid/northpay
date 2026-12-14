/**
 * Sandbox activity seed: two weeks of realistic sales on every rail, pushed through the real
 * transaction engine (so fees, the ledger and settlement are exactly what production would post),
 * then backdated. Covers all 8 rails: Visa, Mastercard, UnionPay, TakaPay (NPSB), Apple Pay,
 * Google Pay, Samsung Pay and Bangla QR, plus cash and a payment link.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { SandboxAcquirerAdapter } from '../src/acquirer/sandbox.js';
import { loadConfig } from '../src/config.js';
import { createDeps, createServices } from '../src/container.js';
import { MemoryKvStore } from '../src/infra/kv.js';
import { dhakaBusinessDate } from '../src/lib/time.js';

const hex = (n: number) => randomBytes(n).toString('hex').toUpperCase();

const CARDS = [
  { w: 26, scheme: 'VISA', aid: 'A0000000031010', bin: '424242', label: 'VISA DEBIT' },
  { w: 18, scheme: 'MASTERCARD', aid: 'A0000000041010', bin: '545454', label: 'MASTERCARD' },
  { w: 6, scheme: 'UNIONPAY', aid: 'A000000333010101', bin: '621234', label: 'UNIONPAY' },
  { w: 12, scheme: 'TAKAPAY', aid: 'A0000006531010', bin: '960512', label: 'TAKAPAY' },
  { w: 8, scheme: 'VISA', wallet: 'APPLE_PAY', aid: 'A0000000031010', bin: '424242', label: 'VISA' },
  { w: 7, scheme: 'MASTERCARD', wallet: 'GOOGLE_PAY', aid: 'A0000000041010', bin: '545454', label: 'MASTERCARD' },
  { w: 5, scheme: 'MASTERCARD', wallet: 'SAMSUNG_PAY', aid: 'A0000000041010', bin: '545454', label: 'MASTERCARD' },
] as const;

function pick<T extends { w: number }>(xs: readonly T[], r: number): T {
  const total = xs.reduce((s, x) => s + x.w, 0);
  let acc = r * total;
  for (const x of xs) if ((acc -= x.w) < 0) return x;
  return xs[xs.length - 1]!;
}

/** Deterministic PRNG so the demo data is stable between runs. */
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
}

export async function seedActivity(db: PrismaClient, merchantId: string, terminalId: string) {
  if ((await db.transaction.count({ where: { terminalId } })) > 0) return 0;
  const acquirer = new SandboxAcquirerAdapter();
  const config = loadConfig({ ...process.env, VELOCITY_ENABLED: 'false', SANDBOX_FIXED_OTP: undefined });
  const silent = { info() {}, warn() {}, error() {} };
  const services = createServices(createDeps(config, silent, { db, kv: new MemoryKvStore(), acquirer }));
  const merchant = await db.merchant.findUniqueOrThrow({ where: { id: merchantId } });
  const terminal = await db.terminal.findUniqueOrThrow({ where: { id: terminalId } });
  const ctx = { merchant, terminal };
  const rand = rng(20261214);
  const now = Date.now();
  let made = 0;

  for (let day = 13; day >= 0; day--) {
    const perDay = 9 + Math.floor(rand() * 8);
    for (let i = 0; i < perDay; i++) {
      // Dhaka 09:00-21:00
      const at = new Date(Date.parse(`${dhakaBusinessDate(new Date(now - day * 86_400_000))}T03:00:00Z`) + Math.floor(rand() * 12 * 3600_000));
      if (at.getTime() > now) continue;
      const amount = (Math.floor(rand() * 4_000) + 60) * 100 + [0, 0, 0, 50][Math.floor(rand() * 4)]!;
      const r = rand();
      let id: string;
      if (r < 0.22) {
        const t = (await services.transactions.createSale(ctx, { rail: 'BANGLA_QR', amountPoisha: amount, idempotencyKey: `seed-${randomUUID()}` })).transaction;
        acquirer.simulateQrPayment(t.qrReference!, { payerInstitution: ['bKash', 'Nagad', 'DBBL Nexus', 'BRAC Bank'][Math.floor(rand() * 4)] });
        id = (await services.transactions.refreshQrStatus(t.id)).id;
      } else if (r < 0.32) {
        id = (await services.transactions.createCashSale(ctx, { amountPoisha: amount, idempotencyKey: `seed-${randomUUID()}` })).transaction.id;
      } else {
        const c = pick(CARDS, rand());
        const last4 = String(1000 + Math.floor(rand() * 9000));
        const cvm = 'wallet' in c ? 'CDCVM' : amount > 500_000 ? 'ONLINE_PIN' : 'NO_CVM';
        const declined = rand() < 0.04;
        id = (
          await services.transactions.createSale(ctx, {
            rail: 'CONTACTLESS',
            amountPoisha: declined ? Math.floor(amount / 100) * 100 + 51 : amount,
            idempotencyKey: `seed-${randomUUID()}`,
            card: {
              scheme: c.scheme,
              walletType: 'wallet' in c ? c.wallet : undefined,
              maskedPan: `${c.bin}******${last4}`,
              panToken: `seedtok_${hex(12)}`,
              aid: c.aid,
              applicationLabel: c.label,
              tvr: '0000000000',
              cvm,
              encryptedEmvBlob: `sandbox.${Buffer.from('{}').toString('base64url')}`,
              arqc: hex(8),
              unpredictableNumber: hex(4),
            },
          })
        ).transaction.id;
      }
      // Backdate the business timestamps (events and journals keep their real insert time).
      await db.transaction.update({ where: { id }, data: { initiatedAt: at, authorizedAt: at, capturedAt: at } });
      await db.settlement.updateMany({ where: { transactions: { some: { id } }, cycle: 'IMMEDIATE' }, data: { businessDate: new Date(`${dhakaBusinessDate(at)}T00:00:00Z`) } });
      made++;
    }
    // T+1: settle each finished day's cards (today's stay pending for the dashboard).
    if (day >= 1) await services.settlement.runCardSettlement(dhakaBusinessDate(new Date(now - day * 86_400_000)));
  }

  // A refund and a couple of disputes / risk events for the console.
  const sales = await db.transaction.findMany({ where: { terminalId, state: 'CAPTURED', type: 'SALE', rail: 'CONTACTLESS' }, take: 3, orderBy: { capturedAt: 'desc' } });
  if (sales[0]) await services.transactions.refund({ originalTransactionId: sales[0].id, amountPoisha: Math.floor(Number(sales[0].amountPoisha) / 2), idempotencyKey: `seed-${randomUUID()}`, reason: 'Item returned' }, { merchantId, terminalId }, 'seed');
  const disputed = await db.transaction.findFirst({ where: { terminalId, state: 'CAPTURED', rail: 'CONTACTLESS', settlementId: { not: null } } });
  const disputedQr = await db.transaction.findFirst({ where: { terminalId, state: 'CAPTURED', rail: 'BANGLA_QR' } });
  if (disputed) await db.dispute.create({ data: { transactionId: disputed.id, merchantId, rail: 'CARD_CHARGEBACK', reasonCode: '10.4', reason: 'Cardholder does not recognise the transaction', amountPoisha: disputed.amountPoisha, respondBy: new Date(now + 4 * 86_400_000) } });
  if (disputedQr) await db.dispute.create({ data: { transactionId: disputedQr.id, merchantId, rail: 'BANGLA_QR_NPSB', reasonCode: 'NPSB-02', reason: 'Payer debited, merchant says not credited', amountPoisha: disputedQr.amountPoisha, respondBy: new Date(now + 20 * 3600_000) } });
  for (const rule of ['VELOCITY_TERMINAL_RATE', 'VELOCITY_DUPLICATE_TAP']) {
    await db.transaction.create({
      data: {
        rail: 'CONTACTLESS', paymentMethod: 'NFC_CARD', switchRail: 'VISA_NET', state: 'FAILED', merchantId, terminalId,
        idempotencyKey: `seed-${randomUUID()}`, requestHash: hex(32), amountPoisha: 99_900n, scheme: 'VISA', maskedPan: '424242******0007', panLast4: '0007',
        responseCode: '59', failureReason: rule, settlementCycle: 'T_PLUS_1', failedAt: new Date(now - 2 * 3600_000), initiatedAt: new Date(now - 2 * 3600_000),
      },
    });
  }
  // A pending payment link.
  await services.transactions.createPaymentLink(ctx, { amountPoisha: 350_000, idempotencyKey: `seed-${randomUUID()}`, note: 'Catering deposit' });
  return made;
}
