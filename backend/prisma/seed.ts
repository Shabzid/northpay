/**
 * Sandbox seed data. Idempotent (safe to re-run). All identifiers are fictitious.
 *
 *   Admin console:   admin@northpay.local / NorthPay#Sandbox1
 *   Merchant portal: +8801711000001 / Merchant#Sandbox1
 *   Terminal activation (Android app): code DEMO2026, OTP printed by backend in sandbox
 */
import { PrismaClient } from '@prisma/client';
import { encryptField, hashSecret, maskTail } from '../src/lib/crypto.js';
import { merchantPayableCode, SYSTEM_ACCOUNTS } from '../src/ledger/accounts.js';

const prisma = new PrismaClient();

async function main() {
  for (const [code, def] of Object.entries(SYSTEM_ACCOUNTS)) {
    await prisma.ledgerAccount.upsert({ where: { code }, update: {}, create: { code, name: def.name, type: def.type } });
  }

  const admin = await prisma.adminUser.upsert({
    where: { email: 'admin@northpay.local' },
    update: {},
    create: {
      email: 'admin@northpay.local',
      name: 'Sandbox Acquirer Admin',
      role: 'ACQUIRER_ADMIN',
      passwordHash: await hashSecret('NorthPay#Sandbox1'),
    },
  });

  // ── Approved merchant with one terminal ready for activation ──
  const approved = await prisma.merchant.upsert({
    where: { tradeLicenseNo: 'TRAD/DNCC/012345/2026' },
    update: {},
    create: {
      mid: 'NP0000000000001',
      status: 'APPROVED',
      legalName: 'Dhaka Fresh Mart Limited',
      tradeName: 'Dhaka Fresh Mart',
      tradeLicenseNo: 'TRAD/DNCC/012345/2026',
      tinNo: '123456789012',
      binNo: '000123456',
      ownerName: 'Rahim Uddin',
      ownerNidEncrypted: encryptField('1234567890'),
      ownerNidLast4: '7890',
      mobile: '+8801711000001',
      email: 'owner@dhakafreshmart.example',
      mcc: '5411',
      addressLine: 'House 12, Road 5, Dhanmondi',
      city: 'Dhaka',
      district: 'Dhaka',
      postalCode: '1205',
      cardMdrBps: 130,
      qrMdrBps: 0,
      approvedAt: new Date(),
      approvedById: admin.id,
      settlementAccounts: {
        create: {
          type: 'BANK',
          accountName: 'Dhaka Fresh Mart Limited',
          bankName: 'Sandbox Bank PLC',
          branchName: 'Dhanmondi',
          routingNumber: '123456789',
          accountNumberEncrypted: encryptField('1101234567890'),
          accountNumberMasked: maskTail('1101234567890'),
          verifiedAt: new Date(),
        },
      },
      users: {
        create: {
          name: 'Rahim Uddin',
          mobile: '+8801711000001',
          email: 'owner@dhakafreshmart.example',
          role: 'OWNER',
          passwordHash: await hashSecret('Merchant#Sandbox1'),
        },
      },
      terminals: {
        create: {
          tid: 'NPT00001',
          label: 'Counter 1',
          status: 'PENDING_ACTIVATION',
          activationCode: 'DEMO2026',
          activationExpiresAt: new Date(Date.now() + 365 * 24 * 3600 * 1000),
        },
      },
    },
  });

  // ── Merchant awaiting eKYC approval (shows up in the admin queue) ──
  const pending = await prisma.merchant.upsert({
    where: { tradeLicenseNo: 'TRAD/CCC/067890/2026' },
    update: {},
    create: {
      mid: 'NP0000000000002',
      status: 'PENDING',
      legalName: 'Chattogram Tea House',
      tradeName: 'Ctg Tea House',
      tradeLicenseNo: 'TRAD/CCC/067890/2026',
      tinNo: '210987654321',
      ownerName: 'Nasrin Akter',
      ownerNidEncrypted: encryptField('9876543210'),
      ownerNidLast4: '3210',
      mobile: '+8801811000002',
      mcc: '5814',
      addressLine: 'GEC Circle, Nasirabad',
      city: 'Chattogram',
      district: 'Chattogram',
      settlementAccounts: {
        create: {
          type: 'MFS',
          mfsProvider: 'BKASH',
          accountName: 'Nasrin Akter',
          accountNumberEncrypted: encryptField('+8801811000002'),
          accountNumberMasked: maskTail('+8801811000002'),
        },
      },
    },
  });

  for (const m of [approved, pending]) {
    const code = merchantPayableCode(m.mid);
    await prisma.ledgerAccount.upsert({
      where: { code },
      update: {},
      create: { code, name: `Payable to ${m.tradeName}`, type: 'LIABILITY', merchantId: m.id },
    });
  }

  console.log(
    `Seeded: admin=${admin.email}, merchants=[${approved.mid} APPROVED, ${pending.mid} PENDING], terminal NPT00001 (code DEMO2026)`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
