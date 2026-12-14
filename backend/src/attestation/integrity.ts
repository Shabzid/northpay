/**
 * Device attestation (Google Play Integrity API).
 *
 * Flow: the app requests a server nonce -> calls Play Integrity with it -> sends the opaque token to
 * the backend -> the backend decodes it SERVER-SIDE (never trust a verdict decoded on-device) and
 * evaluates it with {@link evaluateVerdict}.
 *
 *   SandboxIntegrityVerifier        tokens of the form "sandbox.<base64url(JSON verdict)>", so the
 *                                   Android debug build and tests can exercise every branch.
 *   GooglePlayIntegrityVerifier     calls playintegrity.googleapis.com decodeIntegrityToken with a
 *                                   service account. Requires production credentials.
 */

export interface IntegrityVerdict {
  requestDetails: { requestPackageName: string; nonce: string; timestampMillis: string | number };
  appIntegrity: { appRecognitionVerdict: string; packageName?: string; certificateSha256Digest?: string[] };
  deviceIntegrity: { deviceRecognitionVerdict?: string[] };
  accountDetails?: { appLicensingVerdict?: string };
  environmentDetails?: { appAccessRiskVerdict?: { appsDetected?: string[] }; playProtectVerdict?: string };
}

export interface IntegrityPolicy {
  packageName: string;
  /** Allowed signing cert digests (base64url SHA-256). Empty = not enforced (sandbox). */
  certificateDigests: string[];
  maxAgeMs: number;
  /** Require MEETS_STRONG_INTEGRITY (hardware-backed) instead of MEETS_DEVICE_INTEGRITY. */
  requireStrong: boolean;
  /** Accept UNRECOGNIZED_VERSION (sideloaded/internal builds). Sandbox only. */
  allowUnrecognizedApp: boolean;
}

export interface VerdictResult {
  pass: boolean;
  reasons: string[];
  /** Redacted summary safe to persist (no account or device identifiers). */
  summary: {
    appRecognition: string;
    deviceRecognition: string[];
    licensing?: string;
    playProtect?: string;
    riskyApps?: string[];
  };
}

export function evaluateVerdict(v: IntegrityVerdict, expectedNonce: string, policy: IntegrityPolicy, now = Date.now()): VerdictResult {
  const reasons: string[] = [];
  const device = v.deviceIntegrity?.deviceRecognitionVerdict ?? [];

  if (v.requestDetails?.nonce !== expectedNonce) reasons.push('NONCE_MISMATCH');
  if (v.requestDetails?.requestPackageName !== policy.packageName) reasons.push('PACKAGE_MISMATCH');
  const ts = Number(v.requestDetails?.timestampMillis);
  if (!Number.isFinite(ts) || now - ts > policy.maxAgeMs || ts - now > 60_000) reasons.push('STALE_VERDICT');

  const app = v.appIntegrity?.appRecognitionVerdict;
  if (!(app === 'PLAY_RECOGNIZED' || (policy.allowUnrecognizedApp && app === 'UNRECOGNIZED_VERSION'))) {
    reasons.push('APP_NOT_RECOGNIZED');
  }
  if (policy.certificateDigests.length > 0) {
    const digests = v.appIntegrity?.certificateSha256Digest ?? [];
    if (!digests.some((d) => policy.certificateDigests.includes(d))) reasons.push('SIGNING_CERT_MISMATCH');
  }

  const required = policy.requireStrong ? 'MEETS_STRONG_INTEGRITY' : 'MEETS_DEVICE_INTEGRITY';
  if (!device.includes(required) && !(required === 'MEETS_DEVICE_INTEGRITY' && device.includes('MEETS_STRONG_INTEGRITY'))) {
    reasons.push(device.length === 0 ? 'DEVICE_INTEGRITY_FAILED' : `MISSING_${required}`);
  }
  if (v.environmentDetails?.playProtectVerdict && ['HIGH_RISK', 'MEDIUM_RISK'].includes(v.environmentDetails.playProtectVerdict)) {
    reasons.push('PLAY_PROTECT_RISK');
  }
  // Screen-capturing / overlay / controlling apps are a PIN-on-glass threat (MPoC requirement).
  const risky = v.environmentDetails?.appAccessRiskVerdict?.appsDetected ?? [];
  if (risky.some((a) => a.endsWith('CAPTURING') || a.endsWith('CONTROLLING') || a.endsWith('OVERLAYS'))) {
    reasons.push('RISKY_APPS_PRESENT');
  }

  return {
    pass: reasons.length === 0,
    reasons,
    summary: {
      appRecognition: app ?? 'MISSING',
      deviceRecognition: device,
      licensing: v.accountDetails?.appLicensingVerdict,
      playProtect: v.environmentDetails?.playProtectVerdict,
      riskyApps: risky.length ? risky : undefined,
    },
  };
}

export interface IntegrityVerifier {
  readonly name: string;
  /** Decode a Play Integrity token into its verdict. Throws if the token is malformed or rejected by Google. */
  decode(token: string): Promise<IntegrityVerdict>;
}

export class IntegrityTokenError extends Error {}

export class SandboxIntegrityVerifier implements IntegrityVerifier {
  readonly name = 'sandbox';
  async decode(token: string): Promise<IntegrityVerdict> {
    if (!token.startsWith('sandbox.')) throw new IntegrityTokenError('Sandbox verifier only accepts "sandbox." tokens');
    try {
      return JSON.parse(Buffer.from(token.slice('sandbox.'.length), 'base64url').toString('utf8')) as IntegrityVerdict;
    } catch {
      throw new IntegrityTokenError('Malformed sandbox integrity token');
    }
  }

  /** Helper for tests and the Android debug build. */
  static makeToken(v: IntegrityVerdict): string {
    return `sandbox.${Buffer.from(JSON.stringify(v)).toString('base64url')}`;
  }
}

/** Production hook. Wire a Google service-account access token provider before enabling. */
export class GooglePlayIntegrityVerifier implements IntegrityVerifier {
  readonly name = 'google';
  constructor(
    private readonly packageName: string,
    private readonly getAccessToken: () => Promise<string>,
  ) {}

  async decode(token: string): Promise<IntegrityVerdict> {
    const res = await fetch(`https://playintegrity.googleapis.com/v1/${this.packageName}:decodeIntegrityToken`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await this.getAccessToken()}`, 'content-type': 'application/json' },
      body: JSON.stringify({ integrity_token: token }),
    });
    if (!res.ok) throw new IntegrityTokenError(`decodeIntegrityToken failed: HTTP ${res.status}`);
    const body = (await res.json()) as { tokenPayloadExternal: IntegrityVerdict };
    return body.tokenPayloadExternal;
  }
}
