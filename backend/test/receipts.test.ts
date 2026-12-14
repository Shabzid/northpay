import { describe, expect, it } from 'vitest';
import { containsSensitiveCardData } from '@northpay/shared-types';
import type { Transaction } from '@prisma/client';
import { buildReceipt, receiptText, ReceiptSigner } from '../src/notifications/receipts.js';

const signer = new ReceiptSigner('test-receipt-key-123456', 'https://r.example/v1/public/receipts');
const txn = {
  id: '6a1f0d8e-5b5e-4c37-9a2b-0d6a3f2c1e11',
  type: 'SALE',
  state: 'CAPTURED',
  rail: 'CONTACTLESS',
  amountPoisha: 150_050n,
  scheme: 'VISA',
  walletType: null,
  maskedPan: '411111******1111',
  aid: 'A0000000031010',
  applicationLabel: 'VISA DEBIT',
  tvr: '0000000000',
  cvm: 'NO_CVM',
  rrn: '634809000001',
  authCode: 'A1B2C3',
  stan: '000042',
  batchNumber: 1,
  qrPayerInstitution: null,
  initiatedAt: new Date('2026-12-14T09:30:00Z'),
  capturedAt: new Date('2026-12-14T09:30:02Z'),
} as unknown as Transaction;

describe('receipts', () => {
  const r = buildReceipt(txn, { tradeName: 'Dhaka Fresh Mart', city: 'Dhaka', mid: 'NP4111111111111111' }, { tid: 'NP000001' }, signer);

  it('contains the mandatory fields and Dhaka time', () => {
    expect(r).toMatchObject({ amount: '৳1,500.50', maskedPan: '411111******1111', rrn: '634809000001', authCode: 'A1B2C3', aid: 'A0000000031010', tvr: '0000000000', tid: 'NP000001', dateTime: '14 Dec 2026, 15:30:02' });
  });

  it('renders English and Bangla text without card data', () => {
    const en = receiptText(r, 'en');
    const bn = receiptText(r, 'bn');
    expect(en).toContain('SALE - APPROVED');
    expect(bn).toContain('বিক্রয় - অনুমোদিত');
    expect(bn).toContain('৳১,৫০০.৫০');
    expect(containsSensitiveCardData(en)).toBe(false);
    expect(containsSensitiveCardData(bn)).toBe(false);
  });

  it('signs and verifies public receipt tokens', () => {
    const token = r.publicUrl.split('/').pop()!;
    expect(signer.verify(token)).toBe(txn.id);
    expect(signer.verify(`${txn.id}.AAAAAAAAAAAAAAAAAAAAAA`)).toBeNull();
    expect(signer.verify('garbage')).toBeNull();
    expect(new ReceiptSigner('other-key-12345678', 'x').verify(token)).toBeNull();
  });
});
