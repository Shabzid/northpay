import { describe, expect, it } from 'vitest';
import { evaluateVerdict, SandboxIntegrityVerifier, type IntegrityPolicy, type IntegrityVerdict } from '../src/attestation/integrity.js';

const policy: IntegrityPolicy = { packageName: 'com.northpay.softpos', certificateDigests: [], maxAgeMs: 600_000, requireStrong: false, allowUnrecognizedApp: false };
const now = Date.now();
const good = (o: Partial<IntegrityVerdict> = {}): IntegrityVerdict => ({
  requestDetails: { requestPackageName: 'com.northpay.softpos', nonce: 'N1', timestampMillis: String(now) },
  appIntegrity: { appRecognitionVerdict: 'PLAY_RECOGNIZED', certificateSha256Digest: ['cert-A'] },
  deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'] },
  accountDetails: { appLicensingVerdict: 'LICENSED' },
  ...o,
});

describe('evaluateVerdict', () => {
  it('passes a healthy device', () => expect(evaluateVerdict(good(), 'N1', policy, now)).toMatchObject({ pass: true, reasons: [] }));

  it.each<[string, IntegrityVerdict, string, Partial<IntegrityPolicy>?]>([
    ['nonce mismatch', good(), 'OTHER', undefined],
    ['rooted / emulator', good({ deviceIntegrity: { deviceRecognitionVerdict: [] } }), 'N1'],
    ['wrong package', good({ requestDetails: { requestPackageName: 'evil.app', nonce: 'N1', timestampMillis: now } }), 'N1'],
    ['stale verdict', good({ requestDetails: { requestPackageName: 'com.northpay.softpos', nonce: 'N1', timestampMillis: now - 3_600_000 } }), 'N1'],
    ['sideloaded app', good({ appIntegrity: { appRecognitionVerdict: 'UNRECOGNIZED_VERSION' } }), 'N1'],
    ['cert mismatch', good(), 'N1', { certificateDigests: ['cert-B'] }],
    ['basic integrity only when strong required', good(), 'N1', { requireStrong: true }],
    ['screen capture app present', good({ environmentDetails: { appAccessRiskVerdict: { appsDetected: ['KNOWN_INSTALLED', 'UNKNOWN_CAPTURING'] } } }), 'N1'],
    ['play protect high risk', good({ environmentDetails: { playProtectVerdict: 'HIGH_RISK' } }), 'N1'],
  ])('fails: %s', (_name, v, nonce, p) => {
    const r = evaluateVerdict(v, nonce, { ...policy, ...p }, now);
    expect(r.pass).toBe(false);
    expect(r.reasons.length).toBeGreaterThan(0);
  });

  it('accepts strong integrity when only device integrity is required', () =>
    expect(evaluateVerdict(good({ deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_STRONG_INTEGRITY'] } }), 'N1', policy, now).pass).toBe(true));

  it('sandbox allows unrecognized (debug) builds when configured', () =>
    expect(evaluateVerdict(good({ appIntegrity: { appRecognitionVerdict: 'UNRECOGNIZED_VERSION' } }), 'N1', { ...policy, allowUnrecognizedApp: true }, now).pass).toBe(true));
});

describe('SandboxIntegrityVerifier', () => {
  const v = new SandboxIntegrityVerifier();
  it('round-trips sandbox tokens', async () => expect(await v.decode(SandboxIntegrityVerifier.makeToken(good()))).toEqual(good()));
  it('rejects non-sandbox tokens', async () => expect(v.decode('eyJhbGciOi...')).rejects.toThrow());
  it('rejects garbage', async () => expect(v.decode('sandbox.%%%')).rejects.toThrow());
});
