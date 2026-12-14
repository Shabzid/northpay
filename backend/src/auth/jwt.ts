import { jwtVerify, SignJWT } from 'jose';
import { unauthorized } from '../lib/errors.js';

/**
 * Admin and merchant sessions carry `mfa: true`: they are only issued after the second factor, and the
 * guards refuse a session without it. An `mfa` token is NOT a session: it proves the password was right
 * and is good for five minutes, only on the MFA endpoints.
 */
export type Principal =
  | { typ: 'admin'; sub: string; role: string; mfa: true }
  | { typ: 'merchant'; sub: string; merchantId: string; role: string; mfa: true }
  | { typ: 'terminal'; sub: string; merchantId: string; tid: string; dbh: string }
  | { typ: 'mfa'; sub: string; kind: 'admin' | 'merchant'; stage: 'verify' | 'enroll'; jti: string };

const ISSUER = 'northpay';
const TTL: Record<Principal['typ'], string> = { admin: '8h', merchant: '12h', terminal: '30d', mfa: '5m' };
export const MFA_TOKEN_TTL_SECONDS = 300;

export class JwtService {
  private readonly key: Uint8Array;
  constructor(secret: string) {
    this.key = new TextEncoder().encode(secret);
  }

  async sign(p: Principal): Promise<string> {
    const { sub, typ, ...claims } = p;
    const jwt = new SignJWT({ ...claims, typ });
    if ('jti' in p) jwt.setJti(p.jti);
    return jwt
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(ISSUER)
      .setAudience(`northpay:${typ}`)
      .setSubject(sub)
      .setIssuedAt()
      .setExpirationTime(TTL[typ])
      .sign(this.key);
  }

  async verify<T extends Principal['typ']>(token: string, typ: T): Promise<Extract<Principal, { typ: T }>> {
    try {
      const { payload } = await jwtVerify(token, this.key, { issuer: ISSUER, audience: `northpay:${typ}`, algorithms: ['HS256'] });
      if (payload.typ !== typ || !payload.sub) throw new Error('wrong token type');
      return { ...payload, sub: payload.sub } as unknown as Extract<Principal, { typ: T }>;
    } catch {
      throw unauthorized('Invalid or expired token');
    }
  }
}
