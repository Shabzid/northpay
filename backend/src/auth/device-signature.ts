/**
 * Terminal request signing (device binding).
 *
 * On activation the app generates a non-exportable EC P-256 key in the Android Keystore (StrongBox
 * when available) and registers the public key. Every terminal request then carries:
 *   x-np-timestamp   epoch millis
 *   x-np-nonce       random 16+ chars, single use (replay-protected in Redis)
 *   x-np-signature   base64 DER ECDSA-SHA256 over the canonical string below
 *
 * canonical = METHOD \n PATH(+query) \n TIMESTAMP \n NONCE \n hex(SHA-256(raw body))
 *
 * A stolen JWT alone is therefore useless without the hardware-bound private key.
 */
import { createPublicKey, verify, type KeyObject } from 'node:crypto';
import { sha256Hex } from '../lib/crypto.js';

export const SIGNATURE_MAX_SKEW_MS = 5 * 60_000;

export function canonicalRequest(method: string, path: string, timestamp: string, nonce: string, rawBody: string): string {
  return [method.toUpperCase(), path, timestamp, nonce, sha256Hex(rawBody)].join('\n');
}

export function parseDevicePublicKey(spkiBase64: string): KeyObject {
  const key = createPublicKey({ key: Buffer.from(spkiBase64, 'base64'), format: 'der', type: 'spki' });
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('Device key must be EC P-256');
  }
  return key;
}

export type SignatureCheck = { ok: true } | { ok: false; reason: 'MISSING_HEADERS' | 'CLOCK_SKEW' | 'BAD_SIGNATURE' | 'BAD_KEY' };

export function verifyDeviceSignature(args: {
  publicKeySpki: string;
  method: string;
  path: string;
  rawBody: string;
  timestamp?: string;
  nonce?: string;
  signature?: string;
  now?: number;
}): SignatureCheck {
  const { timestamp, nonce, signature } = args;
  if (!timestamp || !nonce || !signature || nonce.length < 16) return { ok: false, reason: 'MISSING_HEADERS' };
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs((args.now ?? Date.now()) - ts) > SIGNATURE_MAX_SKEW_MS) {
    return { ok: false, reason: 'CLOCK_SKEW' };
  }
  let key: KeyObject;
  try {
    key = parseDevicePublicKey(args.publicKeySpki);
  } catch {
    return { ok: false, reason: 'BAD_KEY' };
  }
  const data = Buffer.from(canonicalRequest(args.method, args.path, timestamp, nonce, args.rawBody));
  const ok = verify('sha256', data, key, Buffer.from(signature, 'base64'));
  return ok ? { ok: true } : { ok: false, reason: 'BAD_SIGNATURE' };
}
