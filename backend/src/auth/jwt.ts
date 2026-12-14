import { jwtVerify, SignJWT } from 'jose';
import { unauthorized } from '../lib/errors.js';

export type Principal =
  | { typ: 'admin'; sub: string; role: string }
  | { typ: 'merchant'; sub: string; merchantId: string; role: string }
  | { typ: 'terminal'; sub: string; merchantId: string; tid: string; dbh: string };

const ISSUER = 'northpay';
const TTL: Record<Principal['typ'], string> = { admin: '8h', merchant: '12h', terminal: '30d' };

export class JwtService {
  private readonly key: Uint8Array;
  constructor(secret: string) {
    this.key = new TextEncoder().encode(secret);
  }

  async sign(p: Principal): Promise<string> {
    const { sub, typ, ...claims } = p;
    return new SignJWT({ ...claims, typ })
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
