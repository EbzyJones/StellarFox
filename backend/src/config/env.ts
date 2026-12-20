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

  // ── Intrusion Detection & Prevention (IDS/IPS) ──────────────────────────────
  // Master switch for the detection/prevention pipeline. Disabled by default so
  // local development and tests are not affected by blocking behaviour.
  IDS_ENABLED: z.coerce.boolean().default(false),
  // Hard budget for a single detection pass (ms). Must stay under 100ms.
  IDS_DETECTION_LATENCY_BUDGET_MS: z.coerce.number().int().positive().max(100).default(100),
  // How long an IP stays blocked after a prevention action (seconds).
  IP_BLOCKLIST_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  // Sliding window used for rate-limit / anomaly scoring (seconds).
  IDS_RATE_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
  // Max requests per window per IP before the rate limiter trips.
  IDS_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  // Failed-login threshold before an account/IP lockout is applied.
  IDS_BRUTE_FORCE_THRESHOLD: z.coerce.number().int().positive().default(10),
  // Lockout duration after brute-force detection (seconds).
  IDS_LOCKOUT_DURATION_SECONDS: z.coerce.number().int().positive().default(900),
  // Enable CAPTCHA challenges for suspicious traffic.
  CAPTCHA_ENABLED: z.coerce.boolean().default(false),
  // Secret used to verify CAPTCHA responses. Required when CAPTCHA_ENABLED is true.
  CAPTCHA_SECRET: z.string().min(1).optional(),
  // Enable WAF-style request rules (SQLi/XSS/path traversal signatures).
  WAF_ENABLED: z.coerce.boolean().default(true),

  // ── Zero-Trust Network Architecture ─────────────────────────────────────────
  // Require service-to-service authentication on internal calls.
  ZERO_TRUST_ENABLED: z.coerce.boolean().default(false),
  // Secret used to sign/verify service-to-service tokens. Required when
  // ZERO_TRUST_ENABLED is true.
  SERVICE_TOKEN_SECRET: z.string().min(1).optional(),
  // Lifetime of a service token (seconds).
  SERVICE_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  // Enforce mutual TLS on service-to-service connections.
  MTLS_ENABLED: z.coerce.boolean().default(false),
  // Comma-separated list of trusted CA / cert paths for mTLS verification.
  MTLS_CA_CERT_PATH: z.string().optional(),
  // Comma-separated list of allowed service identities (microsegmentation).
  ZERO_TRUST_ALLOWED_SERVICES: z.string().default(''),
  // Emit an audit record for every access decision.
  ZERO_TRUST_AUDIT_ENABLED: z.coerce.boolean().default(true),

  // ── Security Awareness Training ─────────────────────────────────────────────
  // Minimum score (percentage) required to pass a security knowledge test.
  TRAINING_PASS_THRESHOLD: z.coerce.number().int().min(0).max(100).default(95),
  // How often training must be completed (days). Defaults to quarterly.
  TRAINING_CADENCE_DAYS: z.coerce.number().int().positive().default(90),
  // Enable simulated phishing / social-engineering campaigns.
  TRAINING_SIMULATION_ENABLED: z.coerce.boolean().default(false),

  // ── Penetration Testing Framework ───────────────────────────────────────────
  // Cron expression for scheduled automated penetration tests (quarterly min).
  PENTEST_SCHEDULE_CRON: z.string().min(1).default('0 2 1 */3 *'),
  // Enable the automated penetration testing framework.
  PENTEST_ENABLED: z.coerce.boolean().default(false),
  // Days a finding may remain open before it is escalated.
  PENTEST_REMEDIATION_SLA_DAYS: z.coerce.number().int().positive().default(30),
}).superRefine((data, ctx) => {
  if (data.CAPTCHA_ENABLED && !data.CAPTCHA_SECRET) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['CAPTCHA_SECRET'],
      message: 'CAPTCHA_SECRET is required when CAPTCHA_ENABLED is true',
    });
  }
  if (data.ZERO_TRUST_ENABLED && !data.SERVICE_TOKEN_SECRET) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['SERVICE_TOKEN_SECRET'],
      message: 'SERVICE_TOKEN_SECRET is required when ZERO_TRUST_ENABLED is true',
    });
  }
  if (data.MTLS_ENABLED && !data.MTLS_CA_CERT_PATH) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['MTLS_CA_CERT_PATH'],
      message: 'MTLS_CA_CERT_PATH is required when MTLS_ENABLED is true',
    });
  }
});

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
