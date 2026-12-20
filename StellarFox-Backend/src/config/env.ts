import { z } from 'zod';
import { logger } from '../utils/logger';

const envSchema = z.object({
  DATABASE_URL: z.string().url('DATABASE_URL must be a valid URL'),
  REDIS_URL: z.string().url('REDIS_URL must be a valid URL'),
  STELLAR_RPC_URL: z.string().url('STELLAR_RPC_URL must be a valid URL'),
  ORACLE_PRIVATE_KEY: z
    .string()
    .min(1, 'ORACLE_PRIVATE_KEY is required')
    .refine(
      (v) => /^S[A-Z2-7]{55}$/.test(v),
      'ORACLE_PRIVATE_KEY must be a valid Stellar secret key (56-char base32 starting with S)',
    ),
  ADMIN_JWT_SECRET: z.string().min(1, 'ADMIN_JWT_SECRET is required'),
  FACTORY_CONTRACT_ADDRESS: z.string().min(1, 'FACTORY_CONTRACT_ADDRESS is required'),
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  JWT_SECRET: z.string().min(1).default('change-me-in-production'),
  // Per-token-type secrets (recommended for production). Each falls back to
  // JWT_SECRET when unset, so a single compromised secret only affects the
  // token type it was actually used for once these are configured distinctly.
  JWT_ACCESS_SECRET: z.string().min(1).optional(),
  JWT_REFRESH_SECRET: z.string().min(1).optional(),
  JWT_TEMP_SECRET: z.string().min(1).optional(),
  JWT_RESET_SECRET: z.string().min(1).optional(),
  STELLAR_NETWORK: z.string().default('testnet'),
  HORIZON_URL: z.string().url().optional(),
  ORACLE_PUBLIC_KEY: z.string().optional(),
  ADMIN_PUBLIC_KEY: z.string().optional(),
  TREASURY_CONTRACT_ADDRESS: z.string().optional(),
  ORACLE_API_KEY: z.string().optional(),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  ENABLE_SWAGGER: z.coerce.boolean().default(false),
  GENESIS_LEDGER: z.coerce.number().int().positive().default(100000),
  POLL_INTERVAL_MS: z.coerce.number().int().positive().default(5000),
  BOXING_API_URL: z.string().url().optional(),
  SENTRY_DSN: z.string().url().optional(),
  ALERT_WEBHOOK_URL: z.string().url().optional(),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  DB_POOL_IDLE_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  DB_POOL_CONNECTION_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),
  MAX_EXPORT_ROWS: z.coerce.number().int().positive().default(1000000),

  // --- Authentication (#536) ---
  AUTH_BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  AUTH_SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  AUTH_REFRESH_TTL_SECONDS: z.coerce.number().int().positive().default(2592000),
  AUTH_MAX_CONCURRENT_SESSIONS: z.coerce.number().int().positive().default(5),
  AUTH_MAX_LOGIN_ATTEMPTS: z.coerce.number().int().positive().default(5),
  AUTH_LOCKOUT_DURATION_SECONDS: z.coerce.number().int().positive().default(900),
  AUTH_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
  AUTH_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(10),
  AUTH_MFA_ISSUER: z.string().min(1).default('StellarFox'),
  AUTH_MFA_TOTP_WINDOW: z.coerce.number().int().min(0).max(2).default(1),
  AUTH_MAGIC_LINK_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  AUTH_MAGIC_LINK_BASE_URL: z.string().url().optional(),
  AUTH_SMS_PROVIDER_API_KEY: z.string().optional(),
  AUTH_WEBAUTHN_RP_ID: z.string().optional(),
  AUTH_WEBAUTHN_RP_NAME: z.string().min(1).default('StellarFox'),
  AUTH_WEBAUTHN_ORIGIN: z.string().url().optional(),
  AUTH_OAUTH_GOOGLE_CLIENT_ID: z.string().optional(),
  AUTH_OAUTH_GOOGLE_CLIENT_SECRET: z.string().optional(),
  AUTH_OAUTH_GITHUB_CLIENT_ID: z.string().optional(),
  AUTH_OAUTH_GITHUB_CLIENT_SECRET: z.string().optional(),
  AUTH_OAUTH_CALLBACK_BASE_URL: z.string().url().optional(),

  // --- Encryption & key management (#537) ---
  ENCRYPTION_MASTER_KEY: z.string().optional(),
  ENCRYPTION_KEY_VERSION: z.coerce.number().int().positive().default(1),
  ENCRYPTION_KEY_ROTATION_DAYS: z.coerce.number().int().positive().default(90),
  ENCRYPTION_PREVIOUS_KEYS: z.string().optional(),
  ENCRYPTION_KMS_PROVIDER: z.enum(['local', 'aws-kms', 'gcp-kms', 'hsm']).default('local'),
  ENCRYPTION_KMS_KEY_ID: z.string().optional(),
  ENCRYPTION_KMS_REGION: z.string().optional(),
  TLS_MIN_VERSION: z.enum(['TLSv1.2', 'TLSv1.3']).default('TLSv1.3'),
  TLS_CERT_PATH: z.string().optional(),
  TLS_KEY_PATH: z.string().optional(),

  // --- Audit logging (#538) ---
  AUDIT_LOG_ENABLED: z.coerce.boolean().default(true),
  AUDIT_LOG_RETENTION_DAYS: z.coerce.number().int().min(2555).default(2555),
  AUDIT_LOG_HASH_SECRET: z.string().optional(),
  AUDIT_LOG_SINK_URL: z.string().url().optional(),
  AUDIT_LOG_QUERY_MAX_RANGE_DAYS: z.coerce.number().int().positive().default(365),

  // --- Security headers & policy (#539) ---
  SECURITY_HEADERS_ENABLED: z.coerce.boolean().default(true),
  SECURITY_HSTS_MAX_AGE_SECONDS: z.coerce.number().int().positive().default(31536000),
  SECURITY_HSTS_INCLUDE_SUBDOMAINS: z.coerce.boolean().default(true),
  SECURITY_HSTS_PRELOAD: z.coerce.boolean().default(true),
  SECURITY_CSP_REPORT_ONLY: z.coerce.boolean().default(false),
  SECURITY_CSP_REPORT_URI: z.string().url().optional(),
  SECURITY_CSP_CDN_ORIGINS: z.string().default(''),
  SECURITY_FRAME_ANCESTORS: z.string().default("'none'"),
  SECURITY_PERMISSIONS_POLICY: z
    .string()
    .default('camera=(), microphone=(), geolocation=(), payment=()'),
  SECURITY_REFERRER_POLICY: z
    .enum([
      'no-referrer',
      'no-referrer-when-downgrade',
      'origin',
      'origin-when-cross-origin',
      'same-origin',
      'strict-origin',
      'strict-origin-when-cross-origin',
    ])
    .default('strict-origin-when-cross-origin'),
});

const PRODUCTION_REQUIRED_KEYS = [
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'ENCRYPTION_MASTER_KEY',
  'AUDIT_LOG_HASH_SECRET',
] as const;

const PRODUCTION_FORBIDDEN_DEFAULTS: Record<string, string> = {
  JWT_SECRET: 'change-me-in-production',
};

export function validateProductionEnv(env: Env): string[] {
  if (env.NODE_ENV !== 'production') return [];

  const errors: string[] = [];

  for (const key of PRODUCTION_REQUIRED_KEYS) {
    if (!env[key]) {
      errors.push(`${key}: required in production`);
    }
  }

  for (const [key, forbidden] of Object.entries(PRODUCTION_FORBIDDEN_DEFAULTS)) {
    if ((env as Record<string, unknown>)[key] === forbidden) {
      errors.push(`${key}: must not use the insecure default value in production`);
    }
  }

  if (env.ENCRYPTION_MASTER_KEY && env.ENCRYPTION_MASTER_KEY.length < 32) {
    errors.push('ENCRYPTION_MASTER_KEY: must be at least 32 characters in production');
  }

  if (env.AUDIT_LOG_HASH_SECRET && env.AUDIT_LOG_HASH_SECRET.length < 32) {
    errors.push('AUDIT_LOG_HASH_SECRET: must be at least 32 characters in production');
  }

  if (env.ENCRYPTION_KMS_PROVIDER !== 'local' && !env.ENCRYPTION_KMS_KEY_ID) {
    errors.push('ENCRYPTION_KMS_KEY_ID: required when ENCRYPTION_KMS_PROVIDER is not local');
  }

  if (env.TLS_MIN_VERSION !== 'TLSv1.3') {
    errors.push('TLS_MIN_VERSION: must be TLSv1.3 in production');
  }

  if (!env.SECURITY_HEADERS_ENABLED) {
    errors.push('SECURITY_HEADERS_ENABLED: must be enabled in production');
  }

  if (!env.AUDIT_LOG_ENABLED) {
    errors.push('AUDIT_LOG_ENABLED: must be enabled in production');
  }

  return errors;
}

export type Env = z.infer<typeof envSchema>;

let validatedEnv: Env | null = null;

export function validateEnv(): Env {
  if (validatedEnv) return validatedEnv;

  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const errors = result.error.issues.map(issue => {
      const path = issue.path.join('.');
      return `${path}: ${issue.message}`;
    });
    logger.error('Environment validation failed:');
    errors.forEach(err => logger.error(`  - ${err}`));
    process.exit(1);
  }

  const productionErrors = validateProductionEnv(result.data);
  if (productionErrors.length > 0) {
    logger.error('Production environment validation failed:');
    productionErrors.forEach(err => logger.error(`  - ${err}`));
    process.exit(1);
  }

  validatedEnv = result.data;
  logger.info('Environment variables validated successfully');
  return validatedEnv;
}

export function getEnv(): Env {
  if (!validatedEnv) {
    throw new Error('Environment not validated. Call validateEnv() first.');
  }
  return validatedEnv;
}
