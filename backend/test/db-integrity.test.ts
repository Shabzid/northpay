import type { PrismaClient } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { computeFees } from '@northpay/shared-types';
import { createFixture, resetDb, testPrisma } from './helpers/db.js';

/**
 * Proves the database itself enforces the money & PCI invariants, independent of application code.
 */
const prisma: PrismaClient = testPrisma();
let fx: Awaited<ReturnType<typeof createFixture>>;

beforeEach(async () => {
  await resetDb(prisma);
  fx = await createFixture(prisma);
});
afterAll(() => prisma.$disconnect());

function saleData(overrides: Record<string, unknown> = {}) {
  return {
    rail: 'CONTACTLESS' as const,
    paymentMethod: 'NFC_CARD' as const,
    merchantId: fx.merchant.id,
    terminalId: fx.terminal.id,
    idempotencyKey: 'idem-0000000000000001',
    requestHash: 'a'.repeat(64),
    amountPoisha: 100_000n,
    scheme: 'VISA' as const,
    maskedPan: '411111******1111',
    panLast4: '1111',
    settlementCycle: 'T_PLUS_1' as const,
    ...overrides,
  };
}

describe('transactions', () => {
  it('stores a compliant sale with a fee snapshot', async () => {
    const f = computeFees(100_000, 130);
    const t = await prisma.transaction.create({
      data: saleData({ mdrBps: 130, vatBps: 1500, feePoisha: BigInt(f.fee), vatPoisha: BigInt(f.vat), netPoisha: BigInt(f.net) }),
    });
    expect(t.state).toBe('INITIATED');
    expect(t.netPoisha).toBe(98_505n);
  });

  it('enforces idempotency key uniqueness per terminal (no double charge)', async () => {
    await prisma.transaction.create({ data: saleData() });
    await expect(prisma.transaction.create({ data: saleData() })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects a clear PAN in maskedPan', async () => {
    await expect(prisma.transaction.create({ data: saleData({ maskedPan: '4111111111111111' }) })).rejects.toThrow(
      /txn_masked_pan_format/,
    );
  });

  it('rejects a contactless sale with no masked card reference', async () => {
    await expect(
      prisma.transaction.create({ data: saleData({ maskedPan: null, panLast4: null }) }),
    ).rejects.toThrow(/txn_contactless_has_card/);
  });

  it('rejects zero or negative amounts', async () => {
    await expect(prisma.transaction.create({ data: saleData({ amountPoisha: 0n }) })).rejects.toThrow(/txn_amount_positive/);
  });

  it('rejects a fee snapshot that does not conserve value', async () => {
    await expect(
      prisma.transaction.create({
        data: saleData({ feePoisha: 1_300n, vatPoisha: 195n, netPoisha: 98_000n }),
      }),
    ).rejects.toThrow(/txn_fee_conservation/);
  });

  it('rejects refunding more than the sale amount', async () => {
    const t = await prisma.transaction.create({ data: saleData() });
    await expect(
      prisma.transaction.update({ where: { id: t.id }, data: { refundedAmountPoisha: 100_001n } }),
    ).rejects.toThrow(/txn_refunded_within_amount/);
  });

  it('keeps the audit trail append-only', async () => {
    const t = await prisma.transaction.create({ data: saleData() });
    const ev = await prisma.transactionEvent.create({
      data: { transactionId: t.id, toState: 'INITIATED', actor: 'terminal:TST00001' },
    });
    await expect(prisma.transactionEvent.update({ where: { id: ev.id }, data: { reason: 'tamper' } })).rejects.toThrow(
      /append-only/,
    );
    await expect(prisma.transactionEvent.delete({ where: { id: ev.id } })).rejects.toThrow(/append-only/);
  });
});

describe('double-entry ledger', () => {
  const postCapture = (amounts: { gross: bigint; net: bigint; fee: bigint; vat: bigint }, key = 'capture:test-1') =>
    prisma.journal.create({
      data: {
        kind: 'SALE_CAPTURE',
        idempotencyKey: key,
        description: 'test capture',
        entries: {
          create: [
            { accountId: fx.accounts.SCHEME_RECEIVABLE!, direction: 'DEBIT', amountPoisha: amounts.gross },
            { accountId: fx.payableId, direction: 'CREDIT', amountPoisha: amounts.net },
            { accountId: fx.accounts.MDR_FEE_INCOME!, direction: 'CREDIT', amountPoisha: amounts.fee },
            { accountId: fx.accounts.VAT_PAYABLE!, direction: 'CREDIT', amountPoisha: amounts.vat },
          ],
        },
      },
    });

  it('commits a balanced journal', async () => {
    await postCapture({ gross: 100_000n, net: 98_505n, fee: 1_300n, vat: 195n });
    const rows = await prisma.$queryRaw<{ dr: bigint; cr: bigint }[]>`
      SELECT SUM(CASE WHEN direction='DEBIT' THEN "amountPoisha" ELSE 0 END)::bigint AS dr,
             SUM(CASE WHEN direction='CREDIT' THEN "amountPoisha" ELSE 0 END)::bigint AS cr
      FROM "LedgerEntry"`;
    expect(rows[0]).toEqual({ dr: 100_000n, cr: 100_000n });
  });

  it('rejects an unbalanced journal at commit and rolls back every line', async () => {
    await expect(postCapture({ gross: 100_000n, net: 98_505n, fee: 1_300n, vat: 194n })).rejects.toThrow(
      /Unbalanced journal/,
    );
    expect(await prisma.ledgerEntry.count()).toBe(0);
    expect(await prisma.journal.count()).toBe(0);
  });

  it('rejects a single-sided journal', async () => {
    await expect(
      prisma.journal.create({
        data: {
          kind: 'ADJUSTMENT',
          idempotencyKey: 'adj:1',
          description: 'one-legged',
          entries: { create: [{ accountId: fx.payableId, direction: 'CREDIT', amountPoisha: 100n }] },
        },
      }),
    ).rejects.toThrow(/Unbalanced journal/);
  });

  it('rejects non-positive posting amounts', async () => {
    await expect(postCapture({ gross: 0n, net: 0n, fee: 0n, vat: 0n })).rejects.toThrow(/ledger_entry_amount_positive/);
  });

  it('prevents posting the same business event twice', async () => {
    await postCapture({ gross: 100_000n, net: 98_505n, fee: 1_300n, vat: 195n }, 'capture:dup');
    await expect(postCapture({ gross: 100_000n, net: 98_505n, fee: 1_300n, vat: 195n }, 'capture:dup')).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('makes ledger lines and journals immutable', async () => {
    const j = await postCapture({ gross: 100_000n, net: 98_505n, fee: 1_300n, vat: 195n });
    const line = await prisma.ledgerEntry.findFirstOrThrow({ where: { journalId: j.id } });
    await expect(prisma.ledgerEntry.update({ where: { id: line.id }, data: { amountPoisha: 1n } })).rejects.toThrow(/append-only/);
    await expect(prisma.ledgerEntry.delete({ where: { id: line.id } })).rejects.toThrow(/append-only/);
    await expect(prisma.journal.update({ where: { id: j.id }, data: { description: 'x' } })).rejects.toThrow(/append-only/);
  });
});

describe('settlement', () => {
  it('enforces gross - refunds - fee - vat = net', async () => {
    const acct = await prisma.settlementAccount.findFirstOrThrow();
    const base = {
      merchantId: fx.merchant.id,
      settlementAccountId: acct.id,
      cycle: 'T_PLUS_1' as const,
      businessDate: new Date('2026-12-14'),
      txnCount: 2,
      grossPoisha: 200_000n,
      refundPoisha: 10_000n,
      feePoisha: 2_600n,
      vatPoisha: 390n,
    };
    await expect(prisma.settlement.create({ data: { ...base, netPoisha: 187_010n } })).resolves.toBeDefined();
    await expect(prisma.settlement.create({ data: { ...base, netPoisha: 187_011n } })).rejects.toThrow(
      /settlement_conservation/,
    );
  });
});
