import { SandboxAcquirerAdapter } from './acquirer/sandbox.js';
import { GooglePlayIntegrityVerifier, SandboxIntegrityVerifier } from './attestation/integrity.js';
import { JwtService } from './auth/jwt.js';
import type { Config } from './config.js';
import { createPrisma } from './db.js';
import { RedisKvStore } from './infra/kv.js';
import { ConsoleNotifier } from './notifications/notifier.js';
import { AnalyticsService } from './services/analytics.js';
import { AuthService } from './services/auth.js';
import { CatalogService } from './services/catalog.js';
import type { Deps, Logger } from './services/deps.js';
import { MerchantService } from './services/merchants.js';
import { NotificationService } from './services/notifications.js';
import { SandboxPayoutAdapter } from './services/payout.js';
import { ReportingService } from './services/reporting.js';
import { SettlementService } from './services/settlement.js';
import { TerminalService } from './services/terminals.js';
import { TransactionService } from './services/transactions.js';

export interface Services {
  deps: Deps;
  auth: AuthService;
  merchants: MerchantService;
  terminals: TerminalService;
  transactions: TransactionService;
  settlement: SettlementService;
  notifications: NotificationService;
  reporting: ReportingService;
  analytics: AnalyticsService;
  catalog: CatalogService;
}

export function createDeps(config: Config, log: Logger, overrides: Partial<Deps> = {}): Deps {
  const integrity =
    config.INTEGRITY_VERIFIER === 'google'
      ? new GooglePlayIntegrityVerifier(config.ANDROID_PACKAGE_NAME, async () => {
          throw new Error('Configure a Google service-account token provider for Play Integrity (see MPOC_INTEGRATION_GUIDE.md)');
        })
      : new SandboxIntegrityVerifier();
  return {
    config,
    log,
    db: overrides.db ?? createPrisma(config.DATABASE_URL),
    kv: overrides.kv ?? new RedisKvStore(config.REDIS_URL),
    acquirer: overrides.acquirer ?? new SandboxAcquirerAdapter(),
    payout: overrides.payout ?? new SandboxPayoutAdapter(),
    integrity: overrides.integrity ?? integrity,
    notifier: overrides.notifier ?? new ConsoleNotifier((line) => log.info({ notification: line }, 'notification dispatched (sandbox)')),
    jwt: overrides.jwt ?? new JwtService(config.JWT_SECRET),
  };
}

export function createServices(deps: Deps): Services {
  return {
    deps,
    auth: new AuthService(deps),
    merchants: new MerchantService(deps),
    terminals: new TerminalService(deps),
    transactions: new TransactionService(deps),
    settlement: new SettlementService(deps),
    notifications: new NotificationService(deps),
    reporting: new ReportingService(deps),
    analytics: new AnalyticsService(deps),
    catalog: new CatalogService(deps),
  };
}
