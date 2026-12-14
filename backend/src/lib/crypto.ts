import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, keylen: number) => Promise<Buffer>;

// ── Field-level encryption (AES-256-GCM) ─────────────────────────────────────
// Layout: version(1) | iv(12) | tag(16) | ciphertext. Version byte allows key rotation.
const FIELD_ENC_VERSION = 1;

export function loadFieldKey(b64 = process.env.FIELD_ENCRYPTION_KEY): Buffer {
  if (!b64) throw new Error('FIELD_ENCRYPTION_KEY is not set');
  const key = Buffer.from(b64, 'base64');
  if (key.length !== 32) throw new Error('FIELD_ENCRYPTION_KEY must decode to 32 bytes');
  return key;
}

/** Returns an ArrayBuffer-backed Uint8Array, which is what Prisma `Bytes` columns accept. */
export function encryptField(plaintext: string, key: Buffer = loadFieldKey()): Uint8Array<ArrayBuffer> {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return new Uint8Array(Buffer.concat([Buffer.from([FIELD_ENC_VERSION]), iv, cipher.getAuthTag(), ct]));
}

export function decryptField(blob: Uint8Array, key: Buffer = loadFieldKey()): string {
  const buf = Buffer.from(blob);
  if (buf[0] !== FIELD_ENC_VERSION) throw new Error(`Unsupported field encryption version ${buf[0]}`);
  const iv = buf.subarray(1, 13);
  const tag = buf.subarray(13, 29);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(buf.subarray(29)), decipher.final()]).toString('utf8');
}

/** "1234567890123" -> "*********0123" */
export function maskTail(value: string, visible = 4): string {
  return '*'.repeat(Math.max(0, value.length - visible)) + value.slice(-visible);
}

// ── Password / OTP hashing (scrypt, no native deps) ──────────────────────────
const SCRYPT_KEYLEN = 64;

export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(16);
  const dk = await scryptAsync(secret, salt, SCRYPT_KEYLEN);
  return `scrypt$${salt.toString('base64')}$${dk.toString('base64')}`;
}

export async function verifySecret(secret: string, stored: string): Promise<boolean> {
  const [alg, saltB64, hashB64] = stored.split('$');
  if (alg !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const dk = await scryptAsync(secret, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(dk, expected);
}

// ── Hashing helpers ──────────────────────────────────────────────────────────
export function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

export function hmacSha256Hex(key: string | Buffer, data: string): string {
  return createHmac('sha256', key).update(data).digest('hex');
}
