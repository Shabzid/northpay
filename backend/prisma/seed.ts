/**
 * Sandbox seed data. Idempotent (safe to re-run). All identifiers are fictitious.
 *
 *   Admin console:   admin@northpay.local / NorthPay#Sandbox1, then code 123456 (SANDBOX_FIXED_OTP), or a
 *                    real authenticator code for the sandbox TOTP secret below
 *   Merchant portal: +8801711000001 / Merchant#Sandbox1, then the SMS code (123456 in sandbox)
 *   Terminal activation (Android app): code DEMO2026, OTP printed by backend in sandbox
 *
 * Also seeds two weeks of activity on all 8 rails (see seed-activity.ts) on terminal NPT00000
 * ("Front counter", already active), an item library, and merchants in every eKYC state.
 */
import { PrismaClient } from '@prisma/client';
import { encryptField, hashSecret, maskTail } from '../src/lib/crypto.js';
import { merchantPayableCode, SYSTEM_ACCOUNTS } from '../src/ledger/accounts.js';
import { seedActivity } from './seed-activity.js';

/**
 * Published sandbox TOTP secret for admin@northpay.local, so the seeded admin skips enrolment and an
 * authenticator app can be pointed at it. Sandbox only: it is in the repository, so it protects nothing.
 */
export const SANDBOX_ADMIN_TOTP_SECRET = 'NORTHPAYSANDBOXADMINXTOTPXSECRET';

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
  if (!admin.totpEnabledAt) {
    await prisma.adminUser.update({
      where: { id: admin.id },
      data: { totpSecretEncrypted: encryptField(SANDBOX_ADMIN_TOTP_SECRET), totpEnabledAt: new Date(), totpLastStep: null, mfaRecoveryCodeHashes: [] },
    });
  }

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
      takapayMdrBps: 90,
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
        create: [
          {
            tid: 'NPT00000',
            label: 'Front counter',
            status: 'ACTIVE',
            activatedAt: new Date(Date.now() - 30 * 86_400_000),
            deviceModel: 'Samsung Galaxy A55',
            osVersion: 'Android 15',
            appVersion: '1.0.0',
            attestationStatus: 'PASS',
            lastAttestedAt: new Date(),
            lastSeenAt: new Date(),
          },
          {
          tid: 'NPT00001',
          label: 'Counter 1',
          status: 'PENDING_ACTIVATION',
          activationCode: 'DEMO2026',
          activationExpiresAt: new Date(Date.now() + 365 * 24 * 3600 * 1000),
          },
        ],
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

  // ── More eKYC states for the admin queue ──
  const extra = [
    { mid: 'NP0000000000003', status: 'INFO_REQUESTED', legalName: 'Sylhet Pharmacy', tradeName: 'Sylhet Pharmacy', lic: 'TRAD/SCC/011223/2026', mobile: '+8801911000003', mcc: '5912', city: 'Sylhet', district: 'Sylhet', info: 'Drug licence copy missing' },
    { mid: 'NP0000000000004', status: 'APPROVED', legalName: 'Khulna Fashion House', tradeName: 'Khulna Fashion', lic: 'TRAD/KCC/044556/2026', mobile: '+8801511000004', mcc: '5651', city: 'Khulna', district: 'Khulna' },
    { mid: 'NP0000000000005', status: 'SUSPENDED', legalName: 'Rajshahi Electronics', tradeName: 'Raj Electronics', lic: 'TRAD/RCC/077889/2026', mobile: '+8801611000005', mcc: '5732', city: 'Rajshahi', district: 'Rajshahi', suspended: 'Chargeback ratio above 1%' },
  ] as const;
  const extras = [];
  for (const e of extra) {
    extras.push(
      await prisma.merchant.upsert({
        where: { tradeLicenseNo: e.lic },
        update: {},
        create: {
          mid: e.mid,
          status: e.status,
          legalName: e.legalName,
          tradeName: e.tradeName,
          tradeLicenseNo: e.lic,
          tinNo: '3' + e.mid.slice(-11),
          ownerName: 'Sandbox Owner',
          ownerNidEncrypted: encryptField('5555555555'),
          ownerNidLast4: '5555',
          mobile: e.mobile,
          mcc: e.mcc,
          addressLine: 'Main Road',
          city: e.city,
          district: e.district,
          infoRequestedReason: 'info' in e ? e.info : null,
          suspendedAt: 'suspended' in e ? new Date() : null,
          suspendedReason: 'suspended' in e ? e.suspended : null,
          approvedAt: e.status !== 'INFO_REQUESTED' ? new Date() : null,
          settlementAccounts: {
            create: { type: 'BANK', accountName: e.legalName, bankName: 'Sandbox Bank PLC', branchName: e.city, routingNumber: '123456789', accountNumberEncrypted: encryptField('2202000000' + e.mid.slice(-3)), accountNumberMasked: maskTail('2202000000' + e.mid.slice(-3)) },
          },
        },
      }),
    );
  }

  for (const m of [approved, pending, ...extras]) {
    const code = merchantPayableCode(m.mid);
    await prisma.ledgerAccount.upsert({
      where: { code },
      update: {},
      create: { code, name: `Payable to ${m.tradeName}`, type: 'LIABILITY', merchantId: m.id },
    });
  }

  if ((await prisma.catalogItem.count({ where: { merchantId: approved.id } })) === 0) {
    await prisma.catalogItem.createMany({
      data: [
        { nameEn: 'Miniket Rice 5kg', nameBn: 'মিনিকেট চাল ৫ কেজি', pricePaisa: 42_000n, category: 'Grocery', tileColorHex: '#16A34A', isFavorite: true },
        { nameEn: 'Soybean Oil 1L', nameBn: 'সয়াবিন তেল ১ লি', pricePaisa: 18_900n, category: 'Grocery', tileColorHex: '#CA8A04', isFavorite: true },
        { nameEn: 'Red Lentils 1kg', nameBn: 'মসুর ডাল ১ কেজি', pricePaisa: 13_500n, category: 'Grocery', tileColorHex: '#DC2626' },
        { nameEn: 'Milk Tea', nameBn: 'দুধ চা', pricePaisa: 2_000n, category: 'Drinks', tileColorHex: '#92400E', isFavorite: true },
        { nameEn: 'Mineral Water 1L', nameBn: 'মিনারেল পানি', pricePaisa: 2_500n, category: 'Drinks', tileColorHex: '#2563EB' },
        { nameEn: 'Hilsa (per kg)', nameBn: 'ইলিশ (প্রতি কেজি)', pricePaisa: 160_000n, category: 'Fresh', tileColorHex: '#0EA5E9', vatBps: 0 },
        { nameEn: 'Detergent 500g', nameBn: 'ডিটারজেন্ট ৫০০ গ্রাম', pricePaisa: 9_500n, category: 'Household', tileColorHex: '#7C3AED', vatBps: 1500 },
      ].map((i) => ({ ...i, merchantId: approved.id })),
    });
  }

  const counter = await prisma.terminal.findUniqueOrThrow({ where: { tid: 'NPT00000' } });
  const made = await seedActivity(prisma, approved.id, counter.id);

  console.log(`Seeded ${made} sandbox transactions on NPT00000 across all 8 rails + cash`);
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
