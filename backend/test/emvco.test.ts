import { describe, expect, it } from 'vitest';
import { poisha } from '@northpay/shared-types';
import { buildMerchantQr, crc16CcittFalse, parseMerchantQr, parseTlv, QrError, tlv } from '../src/qr/emvco.js';

const template = { templateTag: '26', guid: 'BD.NORTHPAY.SANDBOX', acquirerId: '000000' };
const base = { template, mid: 'NP0000000000001', mcc: '5411', merchantName: 'Dhaka Fresh Mart', merchantCity: 'Dhaka' };

describe('CRC-16/CCITT-FALSE', () => {
  it('matches the standard check value', () => expect(crc16CcittFalse('123456789')).toBe('29B1'));
  it('is 4 uppercase hex chars', () => expect(crc16CcittFalse('')).toBe('FFFF'));
});

describe('tlv', () => {
  it('encodes id + 2-digit length + value', () => expect(tlv('59', 'ABC')).toBe('5903ABC'));
  it('rejects empty and >99 values', () => {
    expect(() => tlv('59', '')).toThrow(QrError);
    expect(() => tlv('59', 'x'.repeat(100))).toThrow(QrError);
  });
  it('counts characters, not bytes, for Bangla text', () => expect(tlv('01', 'ঢাকা')).toBe('0104ঢাকা'));
});

describe('Bangla QR (EMVCo MPM)', () => {
  it('builds a static QR (no amount, PoI 11)', () => {
    const qr = buildMerchantQr(base);
    expect(qr.startsWith('000201010211')).toBe(true);
    const p = parseMerchantQr(qr);
    expect(p.root.has('54')).toBe(false);
    expect(p).toMatchObject({ dynamic: false, mcc: '5411', currency: '050', country: 'BD', merchantName: 'Dhaka Fresh Mart', merchantCity: 'Dhaka' });
    expect(p.amount).toBeUndefined();
  });

  it('builds a dynamic QR with amount, reference and terminal label', () => {
    const qr = buildMerchantQr({ ...base, tid: 'NP000001', amount: poisha(150_050), reference: 'NPQRREF0001' });
    const p = parseMerchantQr(qr);
    expect(p).toMatchObject({ dynamic: true, amount: '1500.50', reference: 'NPQRREF0001', tid: 'NP000001' });
    const mai = parseTlv(p.root.get('26')!);
    expect(Object.fromEntries(mai)).toEqual({ '00': 'BD.NORTHPAY.SANDBOX', '01': '000000', '02': 'NP0000000000001' });
  });

  it('places CRC last and validates it', () => {
    const qr = buildMerchantQr({ ...base, amount: poisha(100) });
    expect(qr.slice(-8, -4)).toBe('6304');
    expect(crc16CcittFalse(qr.slice(0, -4))).toBe(qr.slice(-4));
  });

  it('detects tampering via CRC', () => {
    const qr = buildMerchantQr({ ...base, amount: poisha(100_000) });
    const tampered = qr.replace('54071000.00', '54079000.00');
    expect(tampered).not.toBe(qr);
    expect(() => parseMerchantQr(tampered)).toThrow(/CRC mismatch/);
  });

  it('supports the Bangla alternate-language template (tag 64)', () => {
    const qr = buildMerchantQr({ ...base, banglaName: 'ঢাকা ফ্রেশ মার্ট', banglaCity: 'ঢাকা' });
    const alt = parseTlv(parseMerchantQr(qr).root.get('64')!);
    expect(alt.get('00')).toBe('bn');
    expect(alt.get('01')).toBe('ঢাকা ফ্রেশ মার্ট');
  });

  it('enforces EMVCo field limits', () => {
    expect(() => buildMerchantQr({ ...base, merchantName: 'x'.repeat(26) })).toThrow(QrError);
    expect(() => buildMerchantQr({ ...base, merchantCity: 'ঢাকা' })).toThrow(QrError);
    expect(() => buildMerchantQr({ ...base, mcc: '54' })).toThrow(QrError);
    expect(() => buildMerchantQr({ ...base, template: { ...template, templateTag: '25' } })).toThrow(QrError);
  });

  it('rejects malformed payloads', () => {
    expect(() => parseMerchantQr('hello')).toThrow(QrError);
    expect(() => parseTlv('5910ABC')).toThrow(/Truncated/);
  });
});
