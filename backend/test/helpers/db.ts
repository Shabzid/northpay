import { PrismaClient } from '@prisma/client';
import { encryptField, maskTail } from '../../src/lib/crypto.js';
import { merchantPayableCode, SYSTEM_ACCOUNTS } from '../../src/ledger/accounts.js';

export function testPrisma(): PrismaClient {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !url.includes('northpay_test')) {
    throw new Error('TEST_DATABASE_URL must point at the northpay_test database');
  }
  return new PrismaClient({ datasourceUrl: url });
}

/** TRUNCATE bypasses the row-level append-only triggers, which is exactly what a test reset needs. */
export async function resetDb(prisma: PrismaClient): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

export async function createFixture(prisma: PrismaClient) {
  for (const [code, def] of Object.entries(SYSTEM_ACCOUNTS)) {
    await prisma.ledgerAccount.create({ data: { code, name: def.name, type: def.type } });
  }
  const merchant = await prisma.merchant.create({
    data: {
      mid: 'NPTEST000000001',
      status: 'APPROVED',
      legalName: 'Test Merchant Ltd',
      tradeName: 'Test Merchant',
      tradeLicenseNo: 'TEST/0001',
      tinNo: '111111111111',
      ownerName: 'Test Owner',
      ownerNidEncrypted: encryptField('1234567890'),
      ownerNidLast4: '7890',
      mobile: '+8801700000000',
      mcc: '5411',
      addressLine: 'Test Road',
      city: 'Dhaka',
      district: 'Dhaka',
      settlementAccounts: {
        create: {
          type: 'BANK',
          accountName: 'Test Merchant Ltd',
          bankName: 'Sandbox Bank',
          branchName: 'Motijheel',
          routingNumber: '123456789',
          accountNumberEncrypted: encryptField('1100000000001'),
          accountNumberMasked: maskTail('1100000000001'),
        },
      },
    },
  });
  const terminal = await prisma.terminal.create({
    data: { tid: 'TST00001', merchantId: merchant.id, status: 'ACTIVE' },
  });
  const payable = await prisma.ledgerAccount.create({
    data: { code: merchantPayableCode(merchant.mid), name: 'Payable', type: 'LIABILITY', merchantId: merchant.id },
  });
  const accounts = Object.fromEntries((await prisma.ledgerAccount.findMany()).map((a) => [a.code, a.id])) as Record<
    string,
    string
  >;
  return { merchant, terminal, payableId: payable.id, accounts };
}
