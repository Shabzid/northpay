import { describe, expect, it } from 'vitest';
import {
  containsSensitiveCardData,
  CreateSaleRequest,
  isForbiddenCardField,
  isMaskedPan,
  redactCardData,
} from '../src/index.js';

// Well-known public scheme TEST card numbers (not real accounts).
const VISA_TEST_PAN = '4111111111111111';
const MC_TEST_PAN = '5555555555554444';

describe('masked PAN', () => {
  it.each(['411111******1111', '************1111', '555555******4444'])('accepts %s', (p) => expect(isMaskedPan(p)).toBe(true));
  it.each([VISA_TEST_PAN, '4111111*****11111', '41111111****1111', '1111'])('rejects %s', (p) =>
    expect(isMaskedPan(p)).toBe(false),
  );
});

describe('sensitive data detection & redaction', () => {
  it('detects Luhn-valid PANs', () => {
    expect(containsSensitiveCardData(`card=${VISA_TEST_PAN}`)).toBe(true);
    expect(containsSensitiveCardData(`card ${MC_TEST_PAN} ok`)).toBe(true);
  });
  it('detects Track 2 equivalent data', () => {
    expect(containsSensitiveCardData(`57: ${VISA_TEST_PAN}D29122011234567`)).toBe(true);
  });
  it('ignores RRNs, STANs and non-Luhn numbers', () => {
    expect(containsSensitiveCardData('rrn=434812345678 stan=000123 auth=A1B2C3')).toBe(false);
    expect(containsSensitiveCardData('ref 4111111111111112')).toBe(false);
  });
  it('does not flag merchant/terminal identifiers glued to letters', () => {
    // 4111111111111111 is Luhn-valid but here it is part of an alphanumeric identifier
    expect(containsSensitiveCardData('MID NP4111111111111111 TID NP123456')).toBe(false);
    expect(containsSensitiveCardData(`pan:${VISA_TEST_PAN},`)).toBe(true);
  });
  it('redacts PAN from log lines', () => {
    const out = redactCardData(`tap ok pan=${VISA_TEST_PAN} rrn=434812345678`);
    expect(out).toBe('tap ok pan=[REDACTED_PAN] rrn=434812345678');
    expect(containsSensitiveCardData(out)).toBe(false);
  });
});

describe('API contract rejects raw card fields', () => {
  it.each(['pan', 'cardNumber', 'track2', 'cvv', 'CVC2', 'pinBlock', 'expiryDate'])('flags %s', (f) =>
    expect(isForbiddenCardField(f)).toBe(true),
  );
  it.each(['maskedPan', 'panToken', 'panLast4', 'aid', 'tvr'])('allows %s', (f) => expect(isForbiddenCardField(f)).toBe(false));

  const validCard = {
    scheme: 'VISA',
    maskedPan: '411111******1111',
    panToken: 'tok_0123456789abcdef',
    aid: 'A0000000031010',
    tvr: '0000000000',
    cvm: 'NO_CVM',
    encryptedEmvBlob: 'b64:sandbox',
  };

  it('accepts a compliant contactless sale', () => {
    const r = CreateSaleRequest.safeParse({
      rail: 'CONTACTLESS',
      amountPoisha: 150_000,
      idempotencyKey: 'term01-20261214-000001',
      card: validCard,
    });
    expect(r.success).toBe(true);
  });

  it('rejects a sale smuggling a raw PAN field', () => {
    const r = CreateSaleRequest.safeParse({
      rail: 'CONTACTLESS',
      amountPoisha: 150_000,
      idempotencyKey: 'term01-20261214-000002',
      card: { ...validCard, pan: VISA_TEST_PAN },
    });
    expect(r.success).toBe(false);
  });

  it('rejects an unmasked PAN in maskedPan', () => {
    const r = CreateSaleRequest.safeParse({
      rail: 'CONTACTLESS',
      amountPoisha: 150_000,
      idempotencyKey: 'term01-20261214-000003',
      card: { ...validCard, maskedPan: VISA_TEST_PAN },
    });
    expect(r.success).toBe(false);
  });
});

describe('strict card contract', () => {
  it('rejects unknown keys on the kernel result even if not obviously sensitive', () => {
    const r = CreateSaleRequest.safeParse({
      rail: 'CONTACTLESS',
      amountPoisha: 150_000,
      idempotencyKey: 'term01-20261214-000004',
      card: {
        scheme: 'VISA',
        maskedPan: '411111******1111',
        panToken: 'tok_0123456789abcdef',
        aid: 'A0000000031010',
        tvr: '0000000000',
        cvm: 'NO_CVM',
        encryptedEmvBlob: 'b64:sandbox',
        tag57: 'anything',
      },
    });
    expect(r.success).toBe(false);
  });

  it('flags nested forbidden fields with a precise path', () => {
    const r = CreateSaleRequest.safeParse({ rail: 'BANGLA_QR', amountPoisha: 100, idempotencyKey: 'x'.repeat(16), meta: { track2: 'x' } });
    expect(r.success).toBe(false);
    expect(r.error?.issues.some((i) => i.path.join('.') === 'meta.track2')).toBe(true);
  });
});
