import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isForbiddenCardField } from '@northpay/shared-types';

/**
 * Build-breaking guard for the PCI MPoC scope boundary: the persistent data model must never be able
 * to hold sensitive authentication data or a clear PAN, and money must never be floating point.
 */
const schema = readFileSync(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');

function modelFields(): { model: string; field: string; type: string }[] {
  const out: { model: string; field: string; type: string }[] = [];
  for (const block of schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
    const [, model, body] = block;
    for (const line of body!.split('\n')) {
      const m = /^\s*(\w+)\s+(\w+)/.exec(line);
      if (m && !line.trim().startsWith('//') && !line.trim().startsWith('@@')) {
        out.push({ model: model!, field: m[1]!, type: m[2]! });
      }
    }
  }
  return out;
}

describe('Prisma schema PCI boundary', () => {
  const fields = modelFields();

  it('parses the schema', () => {
    expect(fields.length).toBeGreaterThan(100);
    expect(fields.some((f) => f.model === 'Transaction' && f.field === 'maskedPan')).toBe(true);
  });

  it('has no field that could hold PAN, Track 2, CVV/CVC, PIN block or expiry', () => {
    const offenders = fields.filter((f) => isForbiddenCardField(f.field));
    expect(offenders).toEqual([]);
  });

  it('never uses Float or Decimal (money is BigInt poisha)', () => {
    const offenders = fields.filter((f) => f.type === 'Float' || f.type === 'Decimal');
    expect(offenders).toEqual([]);
  });

  it('stores every *Poisha amount as BigInt', () => {
    const wrong = fields.filter((f) => /Poisha$/.test(f.field) && f.type !== 'BigInt');
    expect(wrong).toEqual([]);
  });
});
