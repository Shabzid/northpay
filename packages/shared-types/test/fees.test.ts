import { describe, expect, it } from 'vitest';
import { computeFees, DEFAULT_CARD_MDR_BPS, DEFAULT_QR_MDR_BPS } from '../src/index.js';

describe('computeFees', () => {
  it('card sale ৳1,000 at 1.3% MDR + 15% VAT', () => {
    const f = computeFees(100_000, DEFAULT_CARD_MDR_BPS, 1500);
    expect(f).toMatchObject({ gross: 100_000, fee: 1_300, vat: 195, net: 98_505 });
  });

  it('Bangla QR at 0% MDR pays the merchant in full', () => {
    const f = computeFees(250_000, DEFAULT_QR_MDR_BPS);
    expect(f).toMatchObject({ fee: 0, vat: 0, net: 250_000 });
  });

  it('rounds half up deterministically', () => {
    // 1.3% of 50 poisha = 0.65 -> 1 ; VAT 15% of 1 = 0.15 -> 0
    expect(computeFees(50, 130)).toMatchObject({ fee: 1, vat: 0, net: 49 });
    // 1.3% of 38 = 0.494 -> 0
    expect(computeFees(38, 130)).toMatchObject({ fee: 0, net: 38 });
  });

  it('always conserves value: gross = fee + vat + net', () => {
    for (let gross = 0; gross < 200_000; gross += 7_919) {
      for (const mdr of [0, 50, 130, 175, 250]) {
        const f = computeFees(gross, mdr, 1500);
        expect(f.fee + f.vat + f.net).toBe(gross);
        expect(f.net).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('rejects invalid inputs', () => {
    expect(() => computeFees(-1, 130)).toThrow();
    expect(() => computeFees(100, 1.5)).toThrow();
    expect(() => computeFees(100, 20_000)).toThrow();
  });
});
