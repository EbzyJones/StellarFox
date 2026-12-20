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

  // ── Observability: Distributed Tracing ──────────────────────────────────────
  // Master switch for trace collection. When disabled, spans are no-ops.
  TRACING_ENABLED: z.coerce.boolean().default(true),
  // Head-based sampling ratio applied at span creation (0..1). 1 = trace every request.
  TRACING_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(1),
  // Tail-based sampling ratio applied at trace completion (0..1). Errors and slow
  // traces are always kept regardless of this value.
  TRACING_TAIL_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(1),
  // Per-service head sampling overrides, e.g. "api=0.5,worker=0.1". Unlisted
  // services fall back to TRACING_SAMPLE_RATE.
  TRACING_SERVICE_SAMPLE_RATES: z.string().default(''),
  // Traces slower than this (ms) are always retained by tail sampling.
  TRACING_SLOW_TRACE_THRESHOLD_MS: z.coerce.number().int().positive().default(1000),
  // Raw trace retention window (days) before downsampling/expiry.
  TRACING_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
  // Maximum spans buffered in memory before a forced flush.
  TRACING_BUFFER_MAX_SPANS: z.coerce.number().int().positive().default(5000),
  // Interval (ms) at which buffered spans are flushed to storage.
  TRACING_FLUSH_INTERVAL_MS: z.coerce.number().int().positive().default(1000),

  // ── Observability: Metrics ──────────────────────────────────────────────────
  METRICS_ENABLED: z.coerce.boolean().default(true),
  // Raw metric retention (days) — default 30 days.
  METRICS_RAW_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
  // 5-minute aggregated metric retention (days) — default 1 year.
  METRICS_AGGREGATED_RETENTION_DAYS: z.coerce.number().int().positive().default(365),
  // Hourly rollup retention (days) — default 2 years.
  METRICS_HOURLY_RETENTION_DAYS: z.coerce.number().int().positive().default(730),
  // Interval (ms) at which raw metrics are rolled up into aggregates.
  METRICS_ROLLUP_INTERVAL_MS: z.coerce.number().int().positive().default(60_000),

  // ── Observability: Logging ──────────────────────────────────────────────────
  LOGGING_ENABLED: z.coerce.boolean().default(true),
  // Log retention window (days) — must be >= 90 to satisfy the retention policy.
  LOG_RETENTION_DAYS: z.coerce.number().int().min(90).default(90),
  // Maximum number of log records buffered before a forced flush.
  LOG_INGEST_BUFFER_SIZE: z.coerce.number().int().positive().default(1000),
  // Interval (ms) at which the log buffer is flushed to the sink.
  LOG_FLUSH_INTERVAL_MS: z.coerce.number().int().positive().default(1000),
  // Environment label attached to every log record for multi-environment separation.
  LOG_ENVIRONMENT: z.string().optional(),

  // ── Observability: Alerting ─────────────────────────────────────────────────
  ALERTING_ENABLED: z.coerce.boolean().default(true),
  // Interval (ms) at which alert rules are evaluated.
  ALERT_EVALUATION_INTERVAL_MS: z.coerce.number().int().positive().default(15_000),
  // Maximum delivery attempts for a notification before it is dead-lettered.
  ALERT_NOTIFICATION_MAX_RETRIES: z.coerce.number().int().min(0).default(3),
  // Per-attempt timeout (ms) for notification delivery.
  ALERT_NOTIFICATION_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  // Window (ms) during which identical alerts are deduplicated.
  ALERT_DEDUP_WINDOW_MS: z.coerce.number().int().positive().default(300_000),
  // Slack incoming webhook URL for alert delivery.
  ALERT_SLACK_WEBHOOK_URL: z.string().url().optional(),
  // PagerDuty Events API routing key for alert delivery.
  ALERT_PAGERDUTY_ROUTING_KEY: z.string().min(1).optional(),
  // SMS provider selection and credentials.
  ALERT_SMS_PROVIDER: z.enum(['twilio', 'sns', 'none']).default('none'),
  ALERT_SMS_FROM_NUMBER: z.string().optional(),
  ALERT_SMS_TO_NUMBERS: z.string().default(''),
  ALERT_SMS_ACCOUNT_SID: z.string().optional(),
  ALERT_SMS_AUTH_TOKEN: z.string().optional(),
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

export interface TracingConfig {
  enabled: boolean;
  sampleRate: number;
  tailSampleRate: number;
  serviceSampleRates: Record<string, number>;
  slowTraceThresholdMs: number;
  retentionDays: number;
  bufferMaxSpans: number;
  flushIntervalMs: number;
}

export interface MetricsConfig {
  enabled: boolean;
  rawRetentionDays: number;
  aggregatedRetentionDays: number;
  hourlyRetentionDays: number;
  rollupIntervalMs: number;
}

export interface LoggingConfig {
  enabled: boolean;
  retentionDays: number;
  ingestBufferSize: number;
  flushIntervalMs: number;
  environment: string;
}

export interface AlertingConfig {
  enabled: boolean;
  evaluationIntervalMs: number;
  notificationMaxRetries: number;
  notificationTimeoutMs: number;
  dedupWindowMs: number;
  slackWebhookUrl?: string;
  pagerDutyRoutingKey?: string;
  sms: {
    provider: 'twilio' | 'sns' | 'none';
    fromNumber?: string;
    toNumbers: string[];
    accountSid?: string;
    authToken?: string;
  };
}

function parseServiceSampleRates(raw: string): Record<string, number> {
  const rates: Record<string, number> = {};
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const [service, value] = trimmed.split('=').map(part => part.trim());
    if (!service || value === undefined) continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) {
      rates[service] = parsed;
    }
  }
  return rates;
}

export function getTracingConfig(): TracingConfig {
  const env = getEnv();
  return {
    enabled: env.TRACING_ENABLED,
    sampleRate: env.TRACING_SAMPLE_RATE,
    tailSampleRate: env.TRACING_TAIL_SAMPLE_RATE,
    serviceSampleRates: parseServiceSampleRates(env.TRACING_SERVICE_SAMPLE_RATES),
    slowTraceThresholdMs: env.TRACING_SLOW_TRACE_THRESHOLD_MS,
    retentionDays: env.TRACING_RETENTION_DAYS,
    bufferMaxSpans: env.TRACING_BUFFER_MAX_SPANS,
    flushIntervalMs: env.TRACING_FLUSH_INTERVAL_MS,
  };
}

export function getMetricsConfig(): MetricsConfig {
  const env = getEnv();
  return {
    enabled: env.METRICS_ENABLED,
    rawRetentionDays: env.METRICS_RAW_RETENTION_DAYS,
    aggregatedRetentionDays: env.METRICS_AGGREGATED_RETENTION_DAYS,
    hourlyRetentionDays: env.METRICS_HOURLY_RETENTION_DAYS,
    rollupIntervalMs: env.METRICS_ROLLUP_INTERVAL_MS,
  };
}

export function getLoggingConfig(): LoggingConfig {
  const env = getEnv();
  return {
    enabled: env.LOGGING_ENABLED,
    retentionDays: env.LOG_RETENTION_DAYS,
    ingestBufferSize: env.LOG_INGEST_BUFFER_SIZE,
    flushIntervalMs: env.LOG_FLUSH_INTERVAL_MS,
    environment: env.LOG_ENVIRONMENT ?? env.NODE_ENV,
  };
}

export function getAlertingConfig(): AlertingConfig {
  const env = getEnv();
  return {
    enabled: env.ALERTING_ENABLED,
    evaluationIntervalMs: env.ALERT_EVALUATION_INTERVAL_MS,
    notificationMaxRetries: env.ALERT_NOTIFICATION_MAX_RETRIES,
    notificationTimeoutMs: env.ALERT_NOTIFICATION_TIMEOUT_MS,
    dedupWindowMs: env.ALERT_DEDUP_WINDOW_MS,
    slackWebhookUrl: env.ALERT_SLACK_WEBHOOK_URL,
    pagerDutyRoutingKey: env.ALERT_PAGERDUTY_ROUTING_KEY,
    sms: {
      provider: env.ALERT_SMS_PROVIDER,
      fromNumber: env.ALERT_SMS_FROM_NUMBER,
      toNumbers: env.ALERT_SMS_TO_NUMBERS.split(',')
        .map(n => n.trim())
        .filter(Boolean),
      accountSid: env.ALERT_SMS_ACCOUNT_SID,
      authToken: env.ALERT_SMS_AUTH_TOKEN,
    },
  };
}
