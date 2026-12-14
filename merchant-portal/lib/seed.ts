/**
 * Sandbox data for the portal when no backend is reachable (or nobody is signed in): a deterministic
 * 30-day history for the demo merchant across all eight rails plus cash, an eKYC queue, a terminal
 * fleet, disputes and settlements. Mutations (refund, approve, kill, ...) change this in-memory store,
 * so every screen can be demonstrated end to end. Same fee rules as the backend.
 */
import { addDays, dhakaDate } from './format';
import type {
  CardScheme,
  CatalogItem,
  ClearingRow,
  ClearingSummary,
  Dashboard,
  Dispute,
  Merchant,
  MixMethod,
  PaymentMethod,
  Settlement,
  SwitchRail,
  Terminal,
  Transaction,
  VelocityAlert,
  WalletType,
} from './types';

// ── fee rules (mirror packages/shared-types fees.ts) ──
export const VAT_BPS = 1500;
export const QR_INCENTIVE_MAX_POISHA = 200_000;
const FEE_PROFILE: Record<SwitchRail, { interchange: number; scheme: number }> = {
  VISA_NET: { interchange: 80, scheme: 15 },
  MASTERCARD_BANKNET: { interchange: 80, scheme: 15 },
  UNIONPAY_NET: { interchange: 80, scheme: 15 },
  NPSB: { interchange: 50, scheme: 5 },
  CASH_LOCAL: { interchange: 0, scheme: 0 },
};
const pct = (amount: number, b: number) => Math.round((amount * b) / 10_000);

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let idCounter = 0;
const uid = (prefix: string) => `${prefix}_${(++idCounter).toString(16).padStart(8, '0')}sbx`;

const DEMO_MERCHANT_ID = 'sbx-merchant-0001';
const iso = (date: string, h: number, m: number) => new Date(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+06:00`).toISOString();

interface Rail {
  method: MixMethod;
  weight: number;
  paymentMethod: PaymentMethod;
  scheme: CardScheme | null;
  wallet: WalletType | null;
  switchRail: SwitchRail;
  bin: string;
  aid: string | null;
  label: string | null;
}

const RAILS: Rail[] = [
  { method: 'VISA', weight: 22, paymentMethod: 'NFC_CARD', scheme: 'VISA', wallet: null, switchRail: 'VISA_NET', bin: '476173', aid: 'A0000000031010', label: 'VISA DEBIT' },
  { method: 'MASTERCARD', weight: 17, paymentMethod: 'NFC_CARD', scheme: 'MASTERCARD', wallet: null, switchRail: 'MASTERCARD_BANKNET', bin: '541333', aid: 'A0000000041010', label: 'MASTERCARD' },
  { method: 'UNIONPAY', weight: 8, paymentMethod: 'NFC_CARD', scheme: 'UNIONPAY', wallet: null, switchRail: 'UNIONPAY_NET', bin: '621234', aid: 'A000000333010101', label: 'UNIONPAY' },
  { method: 'TAKAPAY', weight: 9, paymentMethod: 'NFC_CARD', scheme: 'TAKAPAY', wallet: null, switchRail: 'NPSB', bin: '978001', aid: 'A0000009001010', label: 'TAKAPAY' },
  { method: 'APPLE_PAY', weight: 9, paymentMethod: 'NFC_WALLET', scheme: 'VISA', wallet: 'APPLE_PAY', switchRail: 'VISA_NET', bin: '476173', aid: 'A0000000031010', label: 'VISA' },
  { method: 'GOOGLE_PAY', weight: 6, paymentMethod: 'NFC_WALLET', scheme: 'MASTERCARD', wallet: 'GOOGLE_PAY', switchRail: 'MASTERCARD_BANKNET', bin: '541333', aid: 'A0000000041010', label: 'MASTERCARD' },
  { method: 'SAMSUNG_PAY', weight: 3, paymentMethod: 'NFC_WALLET', scheme: 'VISA', wallet: 'SAMSUNG_PAY', switchRail: 'VISA_NET', bin: '476173', aid: 'A0000000031010', label: 'VISA' },
  { method: 'BANGLA_QR', weight: 17, paymentMethod: 'BANGLA_QR', scheme: null, wallet: null, switchRail: 'NPSB', bin: '', aid: null, label: null },
  { method: 'CASH', weight: 9, paymentMethod: 'CASH', scheme: null, wallet: null, switchRail: 'CASH_LOCAL', bin: '', aid: null, label: null },
];
const PAYERS = ['bKash', 'Nagad', 'Rocket', 'Upay', 'DBBL', 'City Bank', 'BRAC Bank'];

function mdrFor(m: Merchant, rail: Rail) {
  if (rail.method === 'CASH') return 0;
  if (rail.method === 'BANGLA_QR') return m.qrMdrBps;
  if (rail.scheme === 'TAKAPAY') return m.takapayMdrBps;
  return m.cardMdrBps;
}

export interface SandboxStore {
  merchants: Merchant[];
  terminals: Terminal[];
  transactions: Transaction[];
  settlements: Settlement[];
  disputes: Dispute[];
  items: CatalogItem[];
  velocity: VelocityAlert[];
}

function baseMerchant(over: Partial<Merchant> & Pick<Merchant, 'id' | 'mid' | 'status' | 'tradeName' | 'legalName' | 'city'>): Merchant {
  return {
    tradeLicenseNo: 'TRAD/DNCC/012345/2026',
    tinNo: '123456789012',
    binNo: '000123456',
    ownerName: 'Rahim Uddin',
    ownerNidLast4: '7890',
    mobile: '+8801711000001',
    email: null,
    mcc: '5411',
    addressLine: 'House 12, Road 5, Dhanmondi',
    district: over.city,
    postalCode: '1205',
    cardMdrBps: 130,
    takapayMdrBps: 90,
    qrMdrBps: 0,
    cvmLimitPoisha: 500_000,
    approvedAt: null,
    rejectionReason: null,
    infoRequestedReason: null,
    suspendedAt: null,
    suspendedReason: null,
    createdAt: new Date(Date.now() - 40 * 86_400_000).toISOString(),
    ...over,
  };
}

function build(): SandboxStore {
  const rnd = mulberry32(20261214);
  const today = dhakaDate();
  const account = { type: 'BANK' as const, accountName: 'Dhaka Fresh Mart Limited', bankName: 'Sandbox Bank PLC', branchName: 'Dhanmondi', mfsProvider: null, accountNumberMasked: '*********7890' };

  const merchants: Merchant[] = [
    baseMerchant({ id: DEMO_MERCHANT_ID, mid: 'NP0000000000001', status: 'APPROVED', tradeName: 'Dhaka Fresh Mart', legalName: 'Dhaka Fresh Mart Limited', city: 'Dhaka', email: 'owner@dhakafreshmart.example', approvedAt: new Date(Date.now() - 35 * 86_400_000).toISOString(), settlementAccounts: [account] }),
    baseMerchant({ id: 'sbx-merchant-0002', mid: 'NP0000000000002', status: 'PENDING', tradeName: 'Ctg Tea House', legalName: 'Chattogram Tea House', city: 'Chattogram', ownerName: 'Karim Chowdhury', ownerNidLast4: '4521', mobile: '+8801811000002', mcc: '5814', addressLine: 'GEC Circle, Agrabad', postalCode: '4100', tradeLicenseNo: 'TRAD/CCC/778812/2026', createdAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), settlementAccounts: [{ ...account, type: 'MFS', accountName: 'Karim Chowdhury', bankName: null, branchName: null, mfsProvider: 'bKash', accountNumberMasked: '*******4521' }] }),
    baseMerchant({ id: 'sbx-merchant-0003', mid: 'NP0000000000003', status: 'INFO_REQUESTED', tradeName: 'Sylhet Pharmacy', legalName: 'Sylhet Pharmacy & Diagnostics', city: 'Sylhet', ownerName: 'Nusrat Jahan', ownerNidLast4: '1180', mobile: '+8801911000003', mcc: '5912', addressLine: 'Zindabazar', postalCode: '3100', infoRequestedReason: 'Trade licence image is unreadable; please upload a clear scan.', createdAt: new Date(Date.now() - 6 * 86_400_000).toISOString() }),
    baseMerchant({ id: 'sbx-merchant-0004', mid: 'NP0000000000004', status: 'APPROVED', tradeName: 'Khulna Fashion', legalName: 'Khulna Fashion House', city: 'Khulna', ownerName: 'Shafiq Ahmed', ownerNidLast4: '3307', mobile: '+8801611000004', mcc: '5651', cardMdrBps: 150, approvedAt: new Date(Date.now() - 20 * 86_400_000).toISOString() }),
    baseMerchant({ id: 'sbx-merchant-0005', mid: 'NP0000000000005', status: 'SUSPENDED', tradeName: 'Raj Electronics', legalName: 'Rajshahi Electronics Ltd', city: 'Rajshahi', ownerName: 'Mamun Hossain', ownerNidLast4: '9902', mobile: '+8801511000005', mcc: '5732', suspendedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), suspendedReason: 'Chargeback ratio above 1% for two months' }),
  ];
  const demo = merchants[0];
  const merchantRef = (m: Merchant) => ({ mid: m.mid, tradeName: m.tradeName, status: m.status });

  const now = new Date().toISOString();
  const terminals: Terminal[] = [
    { id: 'sbx-term-0', tid: 'NPT00000', merchantId: demo.id, status: 'ACTIVE', label: 'Front counter', activationCode: null, activationExpiresAt: null, activatedAt: iso(addDays(today, -30), 9, 0), deviceModel: 'Samsung Galaxy A55', osVersion: 'Android 15', appVersion: '0.3.0', attestationStatus: 'PASS', lastAttestedAt: now, lastSeenAt: now, killedAt: null, killedReason: null, batchNumber: 1, merchant: merchantRef(demo) },
    { id: 'sbx-term-1', tid: 'NPT00001', merchantId: demo.id, status: 'PENDING_ACTIVATION', label: 'Counter 1', activationCode: 'DEMO2026', activationExpiresAt: iso(addDays(today, 365), 9, 0), activatedAt: null, deviceModel: null, osVersion: null, appVersion: null, attestationStatus: 'UNKNOWN', lastAttestedAt: null, lastSeenAt: null, killedAt: null, killedReason: null, batchNumber: 1, merchant: merchantRef(demo) },
    { id: 'sbx-term-2', tid: 'NPT00002', merchantId: 'sbx-merchant-0004', status: 'ACTIVE', label: 'Till A', activationCode: null, activationExpiresAt: null, activatedAt: iso(addDays(today, -18), 11, 0), deviceModel: 'Xiaomi Redmi Note 14', osVersion: 'Android 14', appVersion: '0.3.0', attestationStatus: 'FAIL', lastAttestedAt: iso(addDays(today, -1), 18, 4), lastSeenAt: iso(today, 10, 2), killedAt: null, killedReason: null, batchNumber: 4, merchant: merchantRef(merchants[3]) },
    { id: 'sbx-term-3', tid: 'NPT00003', merchantId: 'sbx-merchant-0005', status: 'KILLED', label: 'Showroom', activationCode: null, activationExpiresAt: null, activatedAt: iso(addDays(today, -25), 10, 0), deviceModel: 'Google Pixel 8', osVersion: 'Android 15', appVersion: '0.2.4', attestationStatus: 'PASS', lastAttestedAt: iso(addDays(today, -4), 12, 0), lastSeenAt: iso(addDays(today, -3), 12, 0), killedAt: iso(addDays(today, -3), 12, 30), killedReason: 'Merchant suspended (chargebacks)', batchNumber: 9, merchant: merchantRef(merchants[4]) },
  ];

  const transactions: Transaction[] = [];
  let stan = 0;
  const totalWeight = RAILS.reduce((s, r) => s + r.weight, 0);
  const pickRail = () => {
    let x = rnd() * totalWeight;
    for (const r of RAILS) if ((x -= r.weight) <= 0) return r;
    return RAILS[0];
  };

  const make = (date: string, h: number, m: number, rail: Rail, amount: number, over: Partial<Transaction> = {}): Transaction => {
    stan += 1;
    const at = iso(date, h, m);
    const card = rail.paymentMethod === 'NFC_CARD' || rail.paymentMethod === 'NFC_WALLET';
    const last4 = card ? String(1000 + Math.floor(rnd() * 9000)) : null;
    const mdr = mdrFor(demo, rail);
    const fee = pct(amount, mdr);
    const vat = pct(fee, VAT_BPS);
    const profile = FEE_PROFILE[rail.switchRail];
    const cvm = !card ? null : rail.wallet ? 'CDCVM' : amount > demo.cvmLimitPoisha ? 'ONLINE_PIN' : 'NO_CVM';
    return {
      id: uid('txn'),
      type: 'SALE',
      rail: rail.method === 'CASH' ? 'CASH' : rail.method === 'BANGLA_QR' ? 'BANGLA_QR' : 'CONTACTLESS',
      paymentMethod: rail.paymentMethod,
      switchRail: rail.switchRail,
      state: 'CAPTURED',
      merchantId: demo.id,
      terminalId: 'sbx-term-0',
      amountPoisha: amount,
      stan: String(stan).padStart(6, '0'),
      rrn: rail.method === 'CASH' ? null : `6348${String(100000 + stan).padStart(8, '0')}`,
      authCode: card ? Math.floor(rnd() * 0xffffff).toString(36).toUpperCase().padStart(6, '0').slice(0, 6) : null,
      responseCode: rail.method === 'CASH' ? null : '00',
      batchNumber: 1,
      scheme: rail.scheme,
      walletType: rail.wallet,
      maskedPan: card ? `${rail.bin}******${last4}` : null,
      panLast4: last4,
      aid: rail.aid,
      applicationLabel: rail.label,
      cvm: cvm as Transaction['cvm'],
      qrReference: rail.method === 'BANGLA_QR' ? `NPQR${Math.floor(rnd() * 36 ** 8).toString(36).toUpperCase().padStart(8, '0')}` : null,
      qrPayerInstitution: rail.method === 'BANGLA_QR' ? PAYERS[Math.floor(rnd() * PAYERS.length)] : null,
      qrIncentiveEligible: rail.method === 'BANGLA_QR' && amount <= QR_INCENTIVE_MAX_POISHA,
      paymentLinkNote: null,
      originalTransactionId: null,
      refundedAmountPoisha: 0,
      mdrBps: mdr,
      vatBps: VAT_BPS,
      feePoisha: fee,
      vatPoisha: vat,
      netPoisha: amount - fee - vat,
      interchangePoisha: pct(amount, profile.interchange),
      schemeFeePoisha: pct(amount, profile.scheme),
      settlementCycle: rail.method === 'CASH' ? 'NONE' : card ? 'T_PLUS_1' : 'IMMEDIATE',
      settlementId: null,
      failureReason: null,
      initiatedAt: at,
      capturedAt: at,
      voidedAt: null,
      refundedAt: null,
      failedAt: null,
      ...over,
    };
  };

  for (let d = 29; d >= 0; d--) {
    const date = addDays(today, -d);
    const n = 6 + Math.floor(rnd() * 9);
    for (let i = 0; i < n; i++) {
      const rail = pickRail();
      const amount = Math.round((150 + rnd() * rnd() * 7_500) * 100 / 50) * 50;
      const h = 9 + Math.floor(rnd() * 12);
      const t = make(date, h, Math.floor(rnd() * 60), rail, amount);
      // Today's evening sales would be in the future: keep them in the morning.
      if (d === 0) t.initiatedAt = t.capturedAt = iso(date, 8 + (i % 3), (i * 7) % 60);
      transactions.push(t);
    }
  }

  // Lifecycle variety: declines, a void, refunds, and a pending payment link.
  const cards = transactions.filter((t) => t.rail === 'CONTACTLESS');
  const decline = (t: Transaction, code: string, reason: string) =>
    Object.assign(t, { state: 'FAILED', responseCode: code, failureReason: reason, authCode: null, capturedAt: null, failedAt: t.initiatedAt, feePoisha: null, vatPoisha: null, netPoisha: null, interchangePoisha: null, schemeFeePoisha: null });
  decline(cards[3], '51', 'DECLINED');
  decline(cards[17], '59', 'VELOCITY_TERMINAL_RATE');
  decline(cards[cards.length - 4], '59', 'VELOCITY_DUPLICATE_TAP');
  decline(cards[40], '55', 'CVM_REQUIRED');
  Object.assign(cards[25], { state: 'VOIDED', voidedAt: cards[25].initiatedAt, feePoisha: 0, vatPoisha: 0, netPoisha: 0 });
  const toRefund = cards[cards.length - 8];
  const refundAmount = Math.round(toRefund.amountPoisha / 2);
  toRefund.refundedAmountPoisha = refundAmount;
  transactions.push({
    ...make(dhakaDate(new Date(toRefund.initiatedAt)), 21, 15, RAILS[0], refundAmount),
    type: 'REFUND',
    scheme: toRefund.scheme,
    walletType: toRefund.walletType,
    maskedPan: toRefund.maskedPan,
    panLast4: toRefund.panLast4,
    switchRail: toRefund.switchRail,
    paymentMethod: toRefund.paymentMethod,
    originalTransactionId: toRefund.id,
    feePoisha: null, vatPoisha: null, netPoisha: null, interchangePoisha: null, schemeFeePoisha: null, mdrBps: null,
  });
  transactions.push(
    make(today, 8, 5, RAILS[7], 350_000, {
      paymentMethod: 'PAYMENT_LINK',
      state: 'INITIATED',
      capturedAt: null,
      rrn: null,
      qrPayerInstitution: null,
      qrReference: 'NPQRDEMOLINK01',
      paymentLinkNote: 'Catering deposit',
      qrIncentiveEligible: false,
      feePoisha: null, vatPoisha: null, netPoisha: null,
    }),
  );

  // Settlements: QR settles instantly; cards T+1 by business date; today's cards are pending.
  const settlements: Settlement[] = [];
  const byDay = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (t.type !== 'SALE' || t.state !== 'CAPTURED' || t.settlementCycle !== 'T_PLUS_1') continue;
    const day = dhakaDate(new Date(t.capturedAt!));
    if (day === today) continue;
    byDay.set(day, [...(byDay.get(day) ?? []), t]);
  }
  for (const [day, list] of [...byDay.entries()].sort()) {
    const id = uid('stl');
    const sum = (f: (t: Transaction) => number) => list.reduce((s, t) => s + f(t), 0);
    const paid = addDays(day, 1) <= today;
    settlements.push({
      id,
      merchantId: demo.id,
      cycle: 'T_PLUS_1',
      status: paid ? 'PAID' : 'PROCESSING',
      businessDate: `${day}T00:00:00.000Z`,
      txnCount: list.length,
      grossPoisha: sum((t) => t.amountPoisha),
      refundPoisha: 0,
      feePoisha: sum((t) => t.feePoisha ?? 0),
      vatPoisha: sum((t) => t.vatPoisha ?? 0),
      netPoisha: sum((t) => t.netPoisha ?? 0),
      payoutReference: paid ? `BEFTN-SBX-${id.slice(4, 12).toUpperCase()}` : null,
      paidAt: paid ? iso(addDays(day, 1), 11, 0) : null,
      failureReason: null,
      settlementAccount: account,
      merchant: { mid: demo.mid, tradeName: demo.tradeName },
    });
    list.forEach((t) => (t.settlementId = id));
  }
  for (const t of transactions) {
    if (t.settlementCycle !== 'IMMEDIATE' || t.state !== 'CAPTURED') continue;
    const id = uid('stl');
    t.settlementId = id;
    settlements.push({
      id, merchantId: demo.id, cycle: 'IMMEDIATE', status: 'PAID', businessDate: `${dhakaDate(new Date(t.capturedAt!))}T00:00:00.000Z`, txnCount: 1,
      grossPoisha: t.amountPoisha, refundPoisha: 0, feePoisha: t.feePoisha ?? 0, vatPoisha: t.vatPoisha ?? 0, netPoisha: t.netPoisha ?? t.amountPoisha,
      payoutReference: `NPSB-${t.rrn}`, paidAt: t.capturedAt, failureReason: null, settlementAccount: account, merchant: { mid: demo.mid, tradeName: demo.tradeName },
    });
  }
  settlements.sort((a, b) => b.businessDate.localeCompare(a.businessDate));

  const qrs = transactions.filter((t) => t.rail === 'BANGLA_QR' && t.state === 'CAPTURED');
  const disputes: Dispute[] = [
    {
      id: uid('dsp'), transactionId: cards[10].id, merchantId: demo.id, rail: 'CARD_CHARGEBACK', reasonCode: '10.4', reason: 'Fraud — card-absent environment claimed', status: 'OPEN',
      amountPoisha: cards[10].amountPoisha, respondBy: new Date(Date.now() + 26 * 3_600_000).toISOString(), merchantResponse: null, resolvedAt: null, createdAt: new Date(Date.now() - 4 * 86_400_000).toISOString(),
      transaction: { rrn: cards[10].rrn, maskedPan: cards[10].maskedPan, amountPoisha: cards[10].amountPoisha, capturedAt: cards[10].capturedAt, rail: 'CONTACTLESS' }, merchant: { mid: demo.mid, tradeName: demo.tradeName },
    },
    {
      id: uid('dsp'), transactionId: qrs[2].id, merchantId: demo.id, rail: 'BANGLA_QR_NPSB', reasonCode: 'NPSB-02', reason: 'Payer debited, merchant says not credited', status: 'OPEN',
      amountPoisha: qrs[2].amountPoisha, respondBy: new Date(Date.now() + 5 * 3_600_000).toISOString(), merchantResponse: null, resolvedAt: null, createdAt: new Date(Date.now() - 86_400_000).toISOString(),
      transaction: { rrn: qrs[2].rrn, maskedPan: null, amountPoisha: qrs[2].amountPoisha, capturedAt: qrs[2].capturedAt, rail: 'BANGLA_QR' }, merchant: { mid: demo.mid, tradeName: demo.tradeName },
    },
    {
      id: uid('dsp'), transactionId: cards[5].id, merchantId: demo.id, rail: 'CARD_CHARGEBACK', reasonCode: '13.1', reason: 'Merchandise not received', status: 'RESPONDED',
      amountPoisha: cards[5].amountPoisha, respondBy: new Date(Date.now() - 2 * 86_400_000).toISOString(), merchantResponse: 'Customer collected in store; CCTV and signed delivery slip attached.', resolvedAt: null, createdAt: new Date(Date.now() - 9 * 86_400_000).toISOString(),
      transaction: { rrn: cards[5].rrn, maskedPan: cards[5].maskedPan, amountPoisha: cards[5].amountPoisha, capturedAt: cards[5].capturedAt, rail: 'CONTACTLESS' }, merchant: { mid: demo.mid, tradeName: demo.tradeName },
    },
  ];

  const item = (nameEn: string, nameBn: string, price: number, category: string, color: string, fav = false): CatalogItem => ({
    id: uid('itm'), nameEn, nameBn, pricePaisa: price, category, vatBps: 0, tileColorHex: color, isFavorite: fav, active: true, updatedAt: now,
  });
  const items = [
    item('Milk Tea', 'দুধ চা', 2_000, 'Drinks', '#FFE9D6', true),
    item('Cold Coffee', 'কোল্ড কফি', 18_000, 'Drinks', '#DCE9FF', true),
    item('Singara', 'সিঙ্গারা', 1_500, 'Snacks', '#FFF4C7'),
    item('Beef Tehari', 'বিফ তেহারি', 25_000, 'Meals', '#FFDCE0', true),
    item('Miniket Rice 5kg', 'মিনিকেট চাল ৫ কেজি', 42_000, 'Grocery', '#DDF3E4'),
    item('Mineral Water 500ml', 'মিনারেল ওয়াটার ৫০০ মিলি', 2_000, 'Grocery', '#D9F2F2'),
    item('Hilsa (per kg)', 'ইলিশ (প্রতি কেজি)', 160_000, 'Fresh', '#EDE3FF'),
  ];

  const velocity: VelocityAlert[] = [
    { terminalId: 'sbx-term-0', tid: 'NPT00000', label: 'Front counter', terminalStatus: 'ACTIVE', merchant: demo.tradeName, mid: demo.mid, count: 2, rules: { VELOCITY_TERMINAL_RATE: 1, VELOCITY_DUPLICATE_TAP: 1 }, lastAt: cards[cards.length - 4].initiatedAt },
    { terminalId: 'sbx-term-2', tid: 'NPT00002', label: 'Till A', terminalStatus: 'ACTIVE', merchant: 'Khulna Fashion', mid: 'NP0000000000004', count: 7, rules: { VELOCITY_TERMINAL_RATE: 6, VELOCITY_DUPLICATE_TAP: 1 }, lastAt: new Date(Date.now() - 50 * 60_000).toISOString() },
  ];

  transactions.sort((a, b) => b.initiatedAt.localeCompare(a.initiatedAt));
  return { merchants, terminals, transactions, settlements, disputes, items, velocity };
}

let store: SandboxStore | null = null;
export function sandbox(): SandboxStore {
  if (!store) store = build();
  return store;
}

export function sandboxNewId(prefix: string) {
  return uid(prefix);
}

export const SANDBOX_MERCHANT_ID = DEMO_MERCHANT_ID;

// ── derived views (same maths as backend analytics) ──

export function mixBucket(t: Pick<Transaction, 'rail' | 'walletType' | 'scheme'>): MixMethod {
  if (t.rail === 'CASH') return 'CASH';
  if (t.rail === 'BANGLA_QR') return 'BANGLA_QR';
  if (t.walletType) return t.walletType;
  if (t.scheme === 'MASTERCARD' || t.scheme === 'UNIONPAY' || t.scheme === 'TAKAPAY') return t.scheme;
  return 'VISA';
}

const inRange = (iso: string | null, from: string, to: string) => {
  if (!iso) return false;
  const d = dhakaDate(new Date(iso));
  return d >= from && d <= to;
};

export function sandboxDashboard(from: string, to: string): Dashboard {
  const s = sandbox();
  const txns = s.transactions.filter((t) => t.merchantId === SANDBOX_MERCHANT_ID && inRange(t.initiatedAt, from, to));
  const sales = txns.filter((t) => t.type === 'SALE' && (t.state === 'CAPTURED' || t.state === 'REFUNDED'));
  const refunds = txns.filter((t) => t.type === 'REFUND' && t.state === 'CAPTURED');
  const gross = sales.reduce((a, t) => a + t.amountPoisha, 0);
  const fees = sales.reduce((a, t) => a + (t.feePoisha ?? 0) + (t.vatPoisha ?? 0), 0);
  const refundSum = refunds.reduce((a, t) => a + t.amountPoisha, 0);
  const series: Dashboard['series'] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const day = sales.filter((t) => dhakaDate(new Date(t.capturedAt ?? t.initiatedAt)) === d);
    const g = day.reduce((a, t) => a + t.amountPoisha, 0);
    series.push({ date: d, grossPoisha: g, netPoisha: g - day.reduce((a, t) => a + (t.feePoisha ?? 0) + (t.vatPoisha ?? 0), 0), count: day.length });
  }
  const order: MixMethod[] = ['VISA', 'MASTERCARD', 'UNIONPAY', 'TAKAPAY', 'APPLE_PAY', 'GOOGLE_PAY', 'SAMSUNG_PAY', 'BANGLA_QR', 'CASH'];
  const paymentMix = order.map((method) => {
    const l = sales.filter((t) => mixBucket(t) === method);
    return { method, count: l.length, amountPoisha: l.reduce((a, t) => a + t.amountPoisha, 0) };
  });
  const pending = s.transactions.filter((t) => t.merchantId === SANDBOX_MERCHANT_ID && t.type === 'SALE' && t.state === 'CAPTURED' && t.settlementCycle === 'T_PLUS_1' && !t.settlementId);
  const last = s.settlements.find((x) => x.status === 'PAID' && x.cycle === 'T_PLUS_1');
  return {
    range: { from, to },
    kpis: {
      grossPoisha: gross,
      netPoisha: gross - fees - refundSum,
      feesPoisha: fees,
      refundsPoisha: refundSum,
      salesCount: sales.length,
      refundCount: refunds.length,
      failedCount: txns.filter((t) => t.state === 'FAILED').length,
      averageTicketPoisha: sales.length ? Math.round(gross / sales.length) : 0,
    },
    series,
    paymentMix,
    settlement: {
      pendingCardNetPoisha: pending.reduce((a, t) => a + (t.netPoisha ?? 0), 0),
      pendingCardCount: pending.length,
      nextPayout: 'T+1 (next business day, BEFTN)',
      lastPayout: last ? { id: last.id, netPoisha: last.netPoisha, paidAt: last.paidAt, cycle: last.cycle, reference: last.payoutReference } : null,
      openBatches: 1,
    },
  };
}

export function sandboxClearing(from: string, to: string): ClearingSummary {
  const s = sandbox();
  const sales = s.transactions.filter((t) => t.type === 'SALE' && (t.state === 'CAPTURED' || t.state === 'REFUNDED') && inRange(t.capturedAt, from, to));
  const zero = () => ({ count: 0, grossPoisha: 0, mdrPoisha: 0, interchangePoisha: 0, schemeFeePoisha: 0, acquirerMarginPoisha: 0, vatPoisha: 0, netToMerchantsPoisha: 0 });
  const rows = new Map<SwitchRail, ClearingRow>();
  const totals = zero();
  for (const t of sales) {
    const sw = t.switchRail ?? 'CASH_LOCAL';
    const r = rows.get(sw) ?? { switchRail: sw, ...zero() };
    const add = (o: Omit<ClearingRow, 'switchRail'>) => {
      o.count += 1;
      o.grossPoisha += t.amountPoisha;
      o.mdrPoisha += t.feePoisha ?? 0;
      o.interchangePoisha += t.interchangePoisha ?? 0;
      o.schemeFeePoisha += t.schemeFeePoisha ?? 0;
      o.acquirerMarginPoisha += (t.feePoisha ?? 0) - (t.interchangePoisha ?? 0) - (t.schemeFeePoisha ?? 0);
      o.vatPoisha += t.vatPoisha ?? 0;
      o.netToMerchantsPoisha += t.netPoisha ?? t.amountPoisha;
    };
    add(r);
    add(totals);
    rows.set(sw, r);
  }
  const pend = s.transactions.filter((t) => t.type === 'SALE' && t.state === 'CAPTURED' && t.settlementCycle === 'T_PLUS_1' && !t.settlementId);
  const qr = sales.filter((t) => t.rail === 'BANGLA_QR');
  const eligible = qr.filter((t) => t.amountPoisha <= QR_INCENTIVE_MAX_POISHA);
  const eligibleGross = eligible.reduce((a, t) => a + t.amountPoisha, 0);
  return {
    range: { from, to },
    bySwitch: [...rows.values()].sort((a, b) => b.grossPoisha - a.grossPoisha),
    totals,
    pendingClearing: { count: pend.length, grossPoisha: pend.reduce((a, t) => a + t.amountPoisha, 0), netPoisha: pend.reduce((a, t) => a + (t.netPoisha ?? 0), 0) },
    qrIncentive: {
      thresholdPoisha: QR_INCENTIVE_MAX_POISHA,
      qrCount: qr.length,
      qrGrossPoisha: qr.reduce((a, t) => a + t.amountPoisha, 0),
      eligibleCount: eligible.length,
      eligibleGrossPoisha: eligibleGross,
      acquirerIncentivePoisha: pct(eligibleGross, 10),
      issuerIncentivePoisha: pct(eligibleGross, 20),
    },
  };
}
