import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { canonicalRequest, verifyDeviceSignature } from '../src/auth/device-signature.js';

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const spki = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');

function signed(method: string, path: string, body: string, ts = Date.now(), nonce = 'n'.repeat(20)) {
  const sig = sign('sha256', Buffer.from(canonicalRequest(method, path, String(ts), nonce, body)), privateKey).toString('base64');
  return { publicKeySpki: spki, method, path, rawBody: body, timestamp: String(ts), nonce, signature: sig };
}

describe('device request signatures', () => {
  it('accepts a correctly signed request', () => expect(verifyDeviceSignature(signed('POST', '/v1/terminal/sales', '{"a":1}'))).toEqual({ ok: true }));

  it('rejects a modified body', () => expect(verifyDeviceSignature({ ...signed('POST', '/x', '{"amount":100}'), rawBody: '{"amount":999}' })).toMatchObject({ reason: 'BAD_SIGNATURE' }));
  it('rejects a modified path', () => expect(verifyDeviceSignature({ ...signed('GET', '/a', ''), path: '/b' })).toMatchObject({ reason: 'BAD_SIGNATURE' }));
  it('rejects clock skew', () => expect(verifyDeviceSignature(signed('GET', '/a', '', Date.now() - 10 * 60_000))).toMatchObject({ reason: 'CLOCK_SKEW' }));
  it('rejects missing headers / short nonce', () => expect(verifyDeviceSignature({ ...signed('GET', '/a', ''), nonce: 'short' })).toMatchObject({ reason: 'MISSING_HEADERS' }));

  it('rejects a signature from another device', () => {
    const other = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    expect(verifyDeviceSignature({ ...signed('GET', '/a', ''), publicKeySpki: other })).toMatchObject({ reason: 'BAD_SIGNATURE' });
  });

  it('rejects non-P-256 keys', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    expect(verifyDeviceSignature({ ...signed('GET', '/a', ''), publicKeySpki: rsa })).toMatchObject({ reason: 'BAD_KEY' });
  });
});
