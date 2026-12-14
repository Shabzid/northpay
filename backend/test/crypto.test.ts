import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptField, encryptField, hashSecret, maskTail, verifySecret } from '../src/lib/crypto.js';

describe('field encryption', () => {
  const key = randomBytes(32);

  it('round-trips and uses a fresh IV each time', () => {
    const a = encryptField('1234567890', key);
    const b = encryptField('1234567890', key);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
    expect(decryptField(a, key)).toBe('1234567890');
  });

  it('detects tampering (GCM auth tag)', () => {
    const blob = encryptField('1101234567890', key);
    blob[blob.length - 1]! ^= 0x01;
    expect(() => decryptField(blob, key)).toThrow();
  });

  it('fails with the wrong key', () => {
    expect(() => decryptField(encryptField('x', key), randomBytes(32))).toThrow();
  });

  it('never leaves plaintext in the ciphertext', () => {
    expect(Buffer.from(encryptField('9876543210', key)).includes(Buffer.from('9876543210'))).toBe(false);
  });
});

describe('secret hashing', () => {
  it('verifies correct secrets and rejects wrong ones', async () => {
    const h = await hashSecret('123456');
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(await verifySecret('123456', h)).toBe(true);
    expect(await verifySecret('123457', h)).toBe(false);
    expect(await verifySecret('123456', 'garbage')).toBe(false);
  });
});

describe('maskTail', () => {
  it('keeps last 4', () => expect(maskTail('1101234567890')).toBe('*********7890'));
});
