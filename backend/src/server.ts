import { existsSync } from 'node:fs';
import pino from 'pino';
import { buildApp, loggerOptions } from './app.js';
import { loadConfig } from './config.js';
import { createDeps, createServices } from './container.js';
import { ensureSystemAccounts } from './ledger/ledger.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const config = loadConfig();
const log = pino(loggerOptions);
const deps = createDeps(config, log);
const services = createServices(deps);
await ensureSystemAccounts(deps.db);
const app = await buildApp(services, { logger: loggerOptions });

/** Background workers. In production run these in a separate worker process with leader election. */
const every = (ms: number, name: string, fn: () => Promise<unknown>) => {
  let running = false;
  return setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await fn();
    } catch (e) {
      log.error({ err: e, job: name }, 'background job failed');
    } finally {
      running = false;
    }
  }, ms);
};
const timers = [
  every(3_000, 'qr-poll', () => services.transactions.pollPendingQr()),
  every(30_000, 'reconcile-stale', () => services.transactions.reconcileStale()),
  every(60_000, 'payout-retry', () => services.settlement.retryPayouts()),
];

const shutdown = async (signal: string) => {
  log.info({ signal }, 'shutting down');
  timers.forEach(clearInterval);
  await app.close();
  await deps.db.$disconnect();
  await deps.kv.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ port: config.PORT, host: config.HOST });
log.info({ sandbox: config.SANDBOX_MODE, acquirer: deps.acquirer.name, integrity: deps.integrity.name }, 'NorthPay backend ready');
