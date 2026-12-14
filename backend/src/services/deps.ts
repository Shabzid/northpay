import type { AcquirerSwitchAdapter } from '../acquirer/types.js';
import type { IntegrityVerifier } from '../attestation/integrity.js';
import type { JwtService } from '../auth/jwt.js';
import type { Config } from '../config.js';
import type { Db } from '../db.js';
import type { KvStore } from '../infra/kv.js';
import type { Notifier } from '../notifications/notifier.js';
import type { PayoutAdapter } from './payout.js';

export interface Logger {
  info(obj: object | string, msg?: string): void;
  warn(obj: object | string, msg?: string): void;
  error(obj: object | string, msg?: string): void;
}

/** Everything a service needs; built once in app.ts, swapped for fakes in tests. */
export interface Deps {
  config: Config;
  db: Db;
  kv: KvStore;
  acquirer: AcquirerSwitchAdapter;
  payout: PayoutAdapter;
  integrity: IntegrityVerifier;
  notifier: Notifier;
  jwt: JwtService;
  log: Logger;
}
