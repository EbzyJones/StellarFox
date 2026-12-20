import { z } from 'zod';
import { logger } from '../utils/logger';

const envSchema = z.object({
  DATABASE_URL: z.string().url('DATABASE_URL must be a valid URL'),
  REDIS_URL: z.string().url('REDIS_URL must be a valid URL'),
  STELLAR_RPC_URL: z.string().url('STELLAR_RPC_URL must be a valid URL'),
  RPC_PROVIDERS: z.string().optional(),
  RPC_HEALTH_CHECK_INTERVAL_MS: z.coerce.number().int().positive().default(30000),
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
  ORACLE_UPDATE_LIMIT: z.coerce.number().int().positive().default(1),
  ORACLE_UPDATE_WINDOW_MS: z.coerce.number().int().positive().default(60000),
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
  BATCH_PROCESSOR_ENABLED: z.coerce.boolean().default(true),
  BATCH_PROCESSOR_SIZE: z.coerce.number().int().positive().default(10),
  BATCH_PROCESSOR_MIN_SIZE: z.coerce.number().int().positive().default(5),
  BATCH_PROCESSOR_MAX_SIZE: z.coerce.number().int().positive().default(100),
  BATCH_PROCESSOR_CONCURRENCY: z.coerce.number().int().positive().default(3),
  BATCH_PROCESSOR_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  DLQ_ENABLED: z.coerce.boolean().default(true),
  DLQ_MAX_RETRIES: z.coerce.number().int().positive().default(5),
  SCHEMA_VALIDATION_ENABLED: z.coerce.boolean().default(true),

  // ── Async Job Queue (BullMQ over Redis) ─────────────────────────────────────
  // Disabled lets the backend run without the queue subsystem (e.g. lightweight
  // instances, tests). When disabled, enqueue() throws and workers are not started.
  JOB_QUEUE_ENABLED: z.coerce.boolean().default(true),
  // Per-worker concurrency: how many jobs one Worker instance processes in parallel.
  JOB_QUEUE_CONCURRENCY: z.coerce.number().int().positive().max(64).default(4),
  // Default retry attempts for jobs that do not override it. 0 = no retries.
  JOB_QUEUE_MAX_RETRIES: z.coerce.number().int().min(0).default(3),
  // Base delay for exponential backoff between retries (ms).
  JOB_QUEUE_BACKOFF_MS: z.coerce.number().int().positive().default(2000),
  // Keep at most N completed / failed jobs per queue for inspection; older ones are
  // pruned automatically by BullMQ. 0 keeps none beyond the active set.
  JOB_QUEUE_REMOVE_ON_COMPLETE: z.coerce.number().int().min(0).default(100),
  JOB_QUEUE_REMOVE_ON_FAIL: z.coerce.number().int().min(0).default(500),
  // Stalled-job watchdog: how often BullMQ scans for workers that died mid-job, and
  // how many times a job may stall before being marked permanently failed.
  JOB_QUEUE_STALLED_INTERVAL_MS: z.coerce.number().int().positive().default(30_000),
  JOB_QUEUE_MAX_STALLED_COUNT: z.coerce.number().int().positive().default(1),
  // Optional rate limit: max jobs a worker will *start* per second for a queue
  // (BullMQ `limiter.max` with duration 1000ms). 0 disables the limiter.
  JOB_QUEUE_MAX_ACTIVE: z.coerce.number().int().min(0).default(0),
  // Expose queue Prometheus metrics at /metrics.
  JOB_QUEUE_METRICS_ENABLED: z.coerce.boolean().default(true),
  // Enable BullMQ-backed scheduled (repeatable) jobs. Defaults to false because the
  // same tasks currently run via node-cron (cron/*.cron.ts); enabling this without
  // disabling the matching node-cron jobs would run them twice. See queue/README.md
  // for the migration path.
  JOB_QUEUE_SCHEDULER_ENABLED: z.coerce.boolean().default(false),

  // ── Authentication (#536) ───────────────────────────────────────────────────
  // Dedicated signing keys for the auth subsystem. When unset they fall back to
  // the per-token-type JWT_* secrets above (which in turn fall back to JWT_SECRET).
  AUTH_JWT_ACCESS_SECRET: z.string().min(1).optional(),
  AUTH_JWT_REFRESH_SECRET: z.string().min(1).optional(),
  AUTH_JWT_ISSUER: z.string().min(1).default('stellar-oracle'),
  AUTH_JWT_AUDIENCE: z.string().min(1).default('stellar-oracle-api'),
  AUTH_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  AUTH_REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(2_592_000),
  AUTH_MAX_CONCURRENT_SESSIONS: z.coerce.number().int().positive().default(5),
  AUTH_SESSION_IDLE_TIMEOUT_SECONDS: z.coerce.number().int().positive().default(1800),
  AUTH_BCRYPT_COST: z.coerce.number().int().min(10).max(15).default(12),
  AUTH_MAX_LOGIN_ATTEMPTS: z.coerce.number().int().positive().default(5),
  AUTH_LOCKOUT_DURATION_SECONDS: z.coerce.number().int().positive().default(900),
  AUTH_LOCKOUT_BACKOFF_MULTIPLIER: z.coerce.number().positive().default(2),
  AUTH_LOCKOUT_MAX_DURATION_SECONDS: z.coerce.number().int().positive().default(86_400),
  AUTH_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(900),
  AUTH_RATE_LIMIT_MAX_ATTEMPTS: z.coerce.number().int().positive().default(10),
  AUTH_MFA_ENABLED: z.coerce.boolean().default(true),
  AUTH_MFA_TOTP_ISSUER: z.string().min(1).default('Stellar Oracle'),
  AUTH_MFA_TOTP_WINDOW: z.coerce.number().int().min(0).max(10).default(1),
  AUTH_MFA_SMS_PROVIDER: z.enum(['twilio', 'none']).default('none'),
  AUTH_MFA_SMS_ACCOUNT_SID: z.string().min(1).optional(),
  AUTH_MFA_SMS_AUTH_TOKEN: z.string().min(1).optional(),
  AUTH_MFA_SMS_FROM_NUMBER: z.string().min(1).optional(),
  AUTH_MFA_EMAIL_PROVIDER: z.enum(['smtp', 'ses', 'none']).default('none'),
  AUTH_MFA_EMAIL_FROM_ADDRESS: z.string().email().optional(),
  AUTH_MAGIC_LINK_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  AUTH_MAGIC_LINK_SECRET: z.string().min(1).optional(),
  AUTH_MAGIC_LINK_BASE_URL: z.string().url().optional(),
  AUTH_OAUTH_ENABLED: z.coerce.boolean().default(false),
  AUTH_OAUTH_GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  AUTH_OAUTH_GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  AUTH_OAUTH_GITHUB_CLIENT_ID: z.string().min(1).optional(),
  AUTH_OAUTH_GITHUB_CLIENT_SECRET: z.string().min(1).optional(),
  AUTH_OAUTH_REDIRECT_URI: z.string().url().optional(),
  AUTH_WEBAUTHN_ENABLED: z.coerce.boolean().default(false),
  AUTH_WEBAUTHN_RP_ID: z.string().min(1).optional(),
  AUTH_WEBAUTHN_RP_NAME: z.string().min(1).default('Stellar Oracle'),
  AUTH_WEBAUTHN_ORIGIN: z.string().url().optional(),

  // ── Encryption & key management (#537) ──────────────────────────────────────
  // Provider used to wrap/unwrap data encryption keys (DEKs).
  ENCRYPTION_KEK_PROVIDER: z.enum(['local', 'aws-kms', 'gcp-kms', 'hsm']).default('local'),
  // Base64-encoded 32-byte master key for the `local` provider (dev/test only).
  ENCRYPTION_LOCAL_MASTER_KEY: z.string().min(1).optional(),
  ENCRYPTION_KMS_ENDPOINT: z.string().url().optional(),
  ENCRYPTION_KMS_KEY_ID: z.string().min(1).optional(),
  ENCRYPTION_KMS_REGION: z.string().min(1).optional(),
  ENCRYPTION_KMS_ACCESS_KEY_ID: z.string().min(1).optional(),
  ENCRYPTION_KMS_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  ENCRYPTION_HSM_PKCS11_LIBRARY: z.string().min(1).optional(),
  ENCRYPTION_HSM_SLOT: z.coerce.number().int().min(0).optional(),
  ENCRYPTION_HSM_PIN: z.string().min(1).optional(),
  ENCRYPTION_HSM_KEY_LABEL: z.string().min(1).optional(),
  // Key rotation cadence; defaults to the 90-day policy.
  ENCRYPTION_KEY_ROTATION_INTERVAL_DAYS: z.coerce.number().int().positive().default(90),
  ENCRYPTION_KEY_ROTATION_ENABLED: z.coerce.boolean().default(true),
  // Transport security: enforce TLS 1.3 on inbound/outbound connections.
  TLS_MIN_VERSION: z.enum(['1.2', '1.3']).default('1.3'),
  TLS_ENFORCE_1_3: z.coerce.boolean().default(true),
  TLS_CERT_PATH: z.string().min(1).optional(),
  TLS_KEY_PATH: z.string().min(1).optional(),
  TLS_CA_PATH: z.string().min(1).optional(),
  // Database connection TLS.
  DB_SSL_ENABLED: z.coerce.boolean().default(false),
  DB_SSL_REJECT_UNAUTHORIZED: z.coerce.boolean().default(true),
  DB_SSL_CA_PATH: z.string().min(1).optional(),

  // ── Audit logging (#538) ────────────────────────────────────────────────────
  AUDIT_LOG_ENABLED: z.coerce.boolean().default(true),
  // Compliance retention window; defaults to the 7-year requirement.
  AUDIT_LOG_RETENTION_YEARS: z.coerce.number().int().min(1).default(7),
  // Secret used to compute the tamper-evident hash chain over audit records.
  AUDIT_LOG_HASH_CHAIN_SECRET: z.string().min(1).optional(),
  AUDIT_LOG_ARCHIVE_ENABLED: z.coerce.boolean().default(false),
  AUDIT_LOG_ARCHIVE_BUCKET: z.string().min(1).optional(),
  AUDIT_LOG_ARCHIVE_INTERVAL_HOURS: z.coerce.number().int().positive().default(24),
  AUDIT_LOG_QUERY_MAX_RANGE_DAYS: z.coerce.number().int().positive().default(365),

  // ── Security headers & policy (#539) ────────────────────────────────────────
  SECURITY_HEADERS_ENABLED: z.coerce.boolean().default(true),
  CSP_REPORT_URI: z.string().url().optional(),
  CSP_REPORT_ONLY: z.coerce.boolean().default(false),
  HSTS_MAX_AGE_SECONDS: z.coerce.number().int().min(0).default(31_536_000),
  HSTS_INCLUDE_SUBDOMAINS: z.coerce.boolean().default(true),
  HSTS_PRELOAD: z.coerce.boolean().default(false),
  // Comma-separated list of CDN origins permitted as script/style sources.
  ALLOWED_CDN_ORIGINS: z.string().default(''),
  // Comma-separated list of origins permitted to frame the app (empty = none).
  FRAME_ANCESTORS: z.string().default("'none'"),
  PERMISSIONS_POLICY: z
    .string()
    .default('camera=(), microphone=(), geolocation=(), payment=()'),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Production-only requirements. These are validated after the base schema so
 * that development/test environments can run with safe defaults while a
 * misconfigured production deployment fails fast at boot.
 */
function validateProductionRequirements(env: Env): string[] {
  if (env.NODE_ENV !== 'production') return [];

  const errors: string[] = [];
  const require = (value: unknown, name: string, reason: string) => {
    if (value === undefined || value === null || value === '') {
      errors.push(`${name}: required in production (${reason})`);
    }
  };

  // Authentication
  require(env.AUTH_JWT_ACCESS_SECRET, 'AUTH_JWT_ACCESS_SECRET', 'JWT access token signing');
  require(env.AUTH_JWT_REFRESH_SECRET, 'AUTH_JWT_REFRESH_SECRET', 'JWT refresh token signing');
  if (env.AUTH_JWT_ACCESS_SECRET && env.AUTH_JWT_ACCESS_SECRET === env.AUTH_JWT_REFRESH_SECRET) {
    errors.push('AUTH_JWT_REFRESH_SECRET: must differ from AUTH_JWT_ACCESS_SECRET');
  }
  if (env.AUTH_MFA_ENABLED) {
    if (env.AUTH_MFA_SMS_PROVIDER === 'twilio') {
      require(env.AUTH_MFA_SMS_ACCOUNT_SID, 'AUTH_MFA_SMS_ACCOUNT_SID', 'SMS MFA via Twilio');
      require(env.AUTH_MFA_SMS_AUTH_TOKEN, 'AUTH_MFA_SMS_AUTH_TOKEN', 'SMS MFA via Twilio');
      require(env.AUTH_MFA_SMS_FROM_NUMBER, 'AUTH_MFA_SMS_FROM_NUMBER', 'SMS MFA via Twilio');
    }
    if (env.AUTH_MFA_EMAIL_PROVIDER !== 'none') {
      require(env.AUTH_MFA_EMAIL_FROM_ADDRESS, 'AUTH_MFA_EMAIL_FROM_ADDRESS', 'email MFA');
    }
  }
  require(env.AUTH_MAGIC_LINK_SECRET, 'AUTH_MAGIC_LINK_SECRET', 'magic link signing');
  require(env.AUTH_MAGIC_LINK_BASE_URL, 'AUTH_MAGIC_LINK_BASE_URL', 'magic link generation');
  if (env.AUTH_OAUTH_ENABLED) {
    require(env.AUTH_OAUTH_REDIRECT_URI, 'AUTH_OAUTH_REDIRECT_URI', 'OAuth2 callback');
    const hasGoogle = env.AUTH_OAUTH_GOOGLE_CLIENT_ID && env.AUTH_OAUTH_GOOGLE_CLIENT_SECRET;
    const hasGithub = env.AUTH_OAUTH_GITHUB_CLIENT_ID && env.AUTH_OAUTH_GITHUB_CLIENT_SECRET;
    if (!hasGoogle && !hasGithub) {
      errors.push(
        'AUTH_OAUTH_GOOGLE_CLIENT_ID/AUTH_OAUTH_GITHUB_CLIENT_ID: at least one OAuth2 provider must be fully configured',
      );
    }
  }
  if (env.AUTH_WEBAUTHN_ENABLED) {
    require(env.AUTH_WEBAUTHN_RP_ID, 'AUTH_WEBAUTHN_RP_ID', 'WebAuthn relying party');
    require(env.AUTH_WEBAUTHN_ORIGIN, 'AUTH_WEBAUTHN_ORIGIN', 'WebAuthn origin');
  }

  // Encryption & key management
  if (env.ENCRYPTION_KEK_PROVIDER === 'local') {
    require(env.ENCRYPTION_LOCAL_MASTER_KEY, 'ENCRYPTION_LOCAL_MASTER_KEY', 'local KEK provider');
  } else if (env.ENCRYPTION_KEK_PROVIDER === 'hsm') {
    require(env.ENCRYPTION_HSM_PKCS11_LIBRARY, 'ENCRYPTION_HSM_PKCS11_LIBRARY', 'HSM integration');
    require(env.ENCRYPTION_HSM_PIN, 'ENCRYPTION_HSM_PIN', 'HSM integration');
    require(env.ENCRYPTION_HSM_KEY_LABEL, 'ENCRYPTION_HSM_KEY_LABEL', 'HSM integration');
  } else {
    require(env.ENCRYPTION_KMS_ENDPOINT, 'ENCRYPTION_KMS_ENDPOINT', 'KMS integration');
    require(env.ENCRYPTION_KMS_KEY_ID, 'ENCRYPTION_KMS_KEY_ID', 'KMS integration');
    require(env.ENCRYPTION_KMS_REGION, 'ENCRYPTION_KMS_REGION', 'KMS integration');
  }
  if (env.TLS_ENFORCE_1_3 && env.TLS_MIN_VERSION !== '1.3') {
    errors.push('TLS_MIN_VERSION: must be 1.3 when TLS_ENFORCE_1_3 is enabled');
  }
  if (env.DB_SSL_ENABLED && env.DB_SSL_REJECT_UNAUTHORIZED) {
    require(env.DB_SSL_CA_PATH, 'DB_SSL_CA_PATH', 'verified database TLS');
  }

  // Audit logging
  if (env.AUDIT_LOG_ENABLED) {
    require(env.AUDIT_LOG_HASH_CHAIN_SECRET, 'AUDIT_LOG_HASH_CHAIN_SECRET', 'tamper-evident audit chain');
    if (env.AUDIT_LOG_ARCHIVE_ENABLED) {
      require(env.AUDIT_LOG_ARCHIVE_BUCKET, 'AUDIT_LOG_ARCHIVE_BUCKET', 'audit log archival');
    }
  }

  // Security headers
  if (env.SECURITY_HEADERS_ENABLED) {
    require(env.CSP_REPORT_URI, 'CSP_REPORT_URI', 'CSP violation reporting');
    if (env.HSTS_MAX_AGE_SECONDS < 31_536_000) {
      errors.push('HSTS_MAX_AGE_SECONDS: must be at least 31536000 (1 year) in production');
    }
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

  const productionErrors = validateProductionRequirements(result.data);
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
