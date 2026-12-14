import { z } from 'zod';
import { DEFAULT_CARD_MDR_BPS, DEFAULT_QR_MDR_BPS, DEFAULT_TAKAPAY_MDR_BPS, DEFAULT_VAT_ON_FEE_BPS } from '@northpay/shared-types';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const ConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(32),
  PAN_TOKEN_HMAC_KEY: z.string().min(16),
  FIELD_ENCRYPTION_KEY: z.string().min(40),
  RECEIPT_SIGNING_KEY: z.string().min(16).default('sandbox-receipt-signing-key-change-me'),
  PUBLIC_RECEIPT_BASE_URL: z.string().url().default('http://localhost:4000/v1/public/receipts'),

  /** Enables /v1/sandbox/* simulators and the sandbox acquirer + integrity verifier. Must be false in production. */
  SANDBOX_MODE: bool.default(true),
  ACQUIRER_ADAPTER: z.enum(['sandbox']).default('sandbox'),
  INTEGRITY_VERIFIER: z.enum(['sandbox', 'google']).default('sandbox'),
  ANDROID_PACKAGE_NAME: z.string().default('com.northpay.softpos'),
  ANDROID_CERT_DIGESTS: z
    .string()
    .default('')
    .transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean)),
  ATTESTATION_MAX_AGE_HOURS: z.coerce.number().positive().default(24),
  REQUIRE_STRONG_INTEGRITY: bool.default(false),

  DEFAULT_CARD_MDR_BPS: z.coerce.number().int().min(0).default(DEFAULT_CARD_MDR_BPS),
  DEFAULT_QR_MDR_BPS: z.coerce.number().int().min(0).default(DEFAULT_QR_MDR_BPS),
  VAT_ON_FEE_BPS: z.coerce.number().int().min(0).default(DEFAULT_VAT_ON_FEE_BPS),
  DEFAULT_TAKAPAY_MDR_BPS: z.coerce.number().int().min(0).default(DEFAULT_TAKAPAY_MDR_BPS),
  QR_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  PAYMENT_LINK_TTL_SECONDS: z.coerce.number().int().positive().default(86_400),
  PUBLIC_PAY_BASE_URL: z.string().url().default('http://localhost:3000/pay'),

  /** Redis velocity rules on contactless taps (declined with ISO 8583 "59 suspected fraud"). */
  VELOCITY_ENABLED: bool.default(true),
  VELOCITY_MAX_TAPS_PER_MINUTE: z.coerce.number().int().positive().default(5),
  VELOCITY_DUPLICATE_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),

  /** Sandbox only: every OTP equals this value so scripts/demos can activate terminals. Refused in production. */
  SANDBOX_FIXED_OTP: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),

  BANGLA_QR_TEMPLATE_TAG: z.string().regex(/^(2[6-9]|[34]\d|5[01])$/).default('26'),
  /** Bangla QR globally unique identifier (merchant account template, sub-tag 00). */
  BANGLA_QR_GUID: z.string().default('bd.org.bb.npsb'),
  BANGLA_QR_ACQUIRER_ID: z.string().default('000000'),
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const cfg = ConfigSchema.parse(env);
  if (cfg.NODE_ENV === 'production') {
    if (cfg.SANDBOX_MODE) throw new Error('SANDBOX_MODE must be false in production');
    if (cfg.SANDBOX_FIXED_OTP) throw new Error('SANDBOX_FIXED_OTP must not be set in production');
    if (cfg.INTEGRITY_VERIFIER !== 'google') throw new Error('Production requires INTEGRITY_VERIFIER=google');
    if (cfg.ANDROID_CERT_DIGESTS.length === 0) throw new Error('Production requires ANDROID_CERT_DIGESTS');
  }
  if (cfg.SANDBOX_FIXED_OTP && !cfg.SANDBOX_MODE) throw new Error('SANDBOX_FIXED_OTP requires SANDBOX_MODE=true');
  return cfg;
}
