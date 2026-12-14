import { describe, expect, it } from 'vitest';
import { poisha } from '@northpay/shared-types';
import { FORBIDDEN_DATA_ELEMENTS, toAuthorizationMessage, toRefundMessage, toReversalMessage } from '../src/acquirer/iso8583.js';

const ctx = { mid: 'NP0000000000001', tid: 'NP000001', mcc: '5411', stan: '000042', transmittedAt: new Date('2026-12-14T09:30:15Z') };

describe('ISO 8583 mapping', () => {
  const auth = toAuthorizationMessage({
    ...ctx,
    amount: poisha(150_050),
    scheme: 'VISA',
    maskedPan: '411111******1111',
    panToken: 'tok',
    aid: 'A0000000031010',
    tvr: '0000000000',
    cvm: 'NO_CVM',
    encryptedEmvBlob: 'ENC:abc',
  });

  it('builds a 0200 purchase with core data elements', () => {
    expect(auth.mti).toBe('0200');
    expect(auth.fields).toMatchObject({ 3: '000000', 4: '000000150050', 11: '000042', 18: '5411', 49: '050', 55: 'ENC:abc' });
    expect(auth.fields[41]).toHaveLength(8);
    expect(auth.fields[42]).toHaveLength(15);
  });

  it('uses Dhaka local time for DE 12/13 and UTC for DE 7', () => {
    expect(auth.fields[7]).toBe('1214093015');
    expect(auth.fields[12]).toBe('153015');
    expect(auth.fields[13]).toBe('1214');
  });

  it('never emits PAN, Track 2, Track 1, expiry or PIN block data elements', () => {
    for (const de of FORBIDDEN_DATA_ELEMENTS) expect(auth.fields[de]).toBeUndefined();
    expect(JSON.stringify(auth)).not.toContain('4111111111111111');
  });

  it('builds a 0400 reversal referencing the original', () => {
    const r = toReversalMessage({ ...ctx, amount: poisha(150_050), originalStan: '000041', originalRrn: '634809000001', reason: 'TIMEOUT' });
    expect(r.mti).toBe('0400');
    expect(r.fields[37]).toBe('634809000001');
    expect(r.fields[90]).toMatch(/^0200000041/);
    expect(r.fields[90]).toHaveLength(42);
  });

  it('builds a refund with processing code 20', () => {
    const r = toRefundMessage({ ...ctx, amount: poisha(500), rail: 'CONTACTLESS', originalRrn: '634809000001' });
    expect(r.fields[3]).toBe('200000');
  });
});
