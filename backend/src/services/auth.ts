import { hashSecret, verifySecret } from '../lib/crypto.js';
import { unauthorized } from '../lib/errors.js';
import type { Deps } from './deps.js';

// Constant-time-ish defence against user enumeration: always run one scrypt verify.
let dummyHash: Promise<string> | undefined;
const dummy = () => (dummyHash ??= hashSecret('northpay-dummy-password'));

export class AuthService {
  constructor(private readonly d: Deps) {}

  async adminLogin(email: string, password: string) {
    const u = await this.d.db.adminUser.findUnique({ where: { email: email.toLowerCase() } });
    const ok = await verifySecret(password, u?.passwordHash ?? (await dummy()));
    if (!u || !ok || !u.isActive) throw unauthorized('Invalid email or password');
    await this.d.db.adminUser.update({ where: { id: u.id }, data: { lastLoginAt: new Date() } });
    await this.d.db.auditLog.create({ data: { actor: `admin:${u.id}`, action: 'ADMIN_LOGIN', entity: 'AdminUser', entityId: u.id } });
    return {
      token: await this.d.jwt.sign({ typ: 'admin', sub: u.id, role: u.role }),
      user: { id: u.id, name: u.name, email: u.email, role: u.role },
    };
  }

  async merchantLogin(mobile: string, password: string) {
    const u = await this.d.db.merchantUser.findUnique({ where: { mobile }, include: { merchant: { select: { id: true, status: true, tradeName: true, mid: true } } } });
    const ok = await verifySecret(password, u?.passwordHash ?? (await dummy()));
    if (!u || !ok || !u.isActive) throw unauthorized('Invalid mobile or password');
    await this.d.db.merchantUser.update({ where: { id: u.id }, data: { lastLoginAt: new Date() } });
    return {
      token: await this.d.jwt.sign({ typ: 'merchant', sub: u.id, merchantId: u.merchantId, role: u.role }),
      user: { id: u.id, name: u.name, role: u.role },
      merchant: u.merchant,
    };
  }
}
