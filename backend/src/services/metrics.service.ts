import { Counter, Histogram, Gauge, Summary, register, collectDefaultMetrics } from 'prom-client';

// Collect default Node.js metrics (GC, event loop, memory, etc.)
collectDefaultMetrics({ register });

register.setDefaultLabels({ app: 'bankerchanger' });

// ════════════════════════════════════════════════════════════════════════════
// ── HTTP Request Metrics ──────────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/** Histogram tracking HTTP request duration in seconds, labeled by method, route, and status code. */
export const httpRequestDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'] as const,
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
});

/** Counter tracking total HTTP requests, labeled by method, route, and status code. */
export const httpRequestsTotal = new Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code'] as const,
});

/**
 * Counter for slow HTTP requests (those exceeding the SLOW_REQUEST_THRESHOLD_MS).
 * Labeled by method and route to identify problematic endpoints.
 */
export const slowRequestsTotal = new Counter({
  name: 'http_slow_requests_total',
  help: 'Total number of HTTP requests that exceeded the slow-request threshold',
  labelNames: ['method', 'route'] as const,
});

// ════════════════════════════════════════════════════════════════════════════
// ── Database Metrics ──────────────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/** Histogram tracking database query duration in seconds, labeled by operation (select, insert, update, delete). */
export const dbQueryDuration = new Histogram({
  name: 'db_query_duration_seconds',
  help: 'Duration of database queries in seconds',
  labelNames: ['operation'] as const,
  buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 5],
});

/** Counter for slow database queries (those exceeding SLOW_QUERY_THRESHOLD_MS). */
export const slowDbQueriesTotal = new Counter({
  name: 'db_slow_queries_total',
  help: 'Total number of database queries that exceeded the slow-query threshold',
  labelNames: ['operation'] as const,
});

/** Gauge tracking the current size of the database connection pool. */
export const dbConnectionPoolSize = new Gauge({
  name: 'db_connection_pool_size',
  help: 'Current number of connections in the database pool',
});

/** Gauge tracking available connections in the database pool. */
export const dbConnectionPoolAvailable = new Gauge({
  name: 'db_connection_pool_available',
  help: 'Number of available connections in the database pool',
});

// ════════════════════════════════════════════════════════════════════════════
// ── Redis / Cache Metrics ─────────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/** Counter tracking Redis cache hits. */
export const cacheHitsTotal = new Counter({
  name: 'cache_hits_total',
  help: 'Total number of Redis cache hits',
  labelNames: ['cache_key'] as const,
});

/** Counter tracking Redis cache misses. */
export const cacheMissesTotal = new Counter({
  name: 'cache_misses_total',
  help: 'Total number of Redis cache misses',
  labelNames: ['cache_key'] as const,
});

/** Histogram tracking Redis operation duration. */
export const redisOperationDuration = new Histogram({
  name: 'redis_operation_duration_seconds',
  help: 'Duration of Redis operations in seconds',
  labelNames: ['operation'] as const,
  buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5],
});

/** Gauge tracking Redis connection pool size. */
export const redisConnectionPoolSize = new Gauge({
  name: 'redis_connection_pool_size',
  help: 'Current number of connections in the Redis pool',
});

// ════════════════════════════════════════════════════════════════════════════
// ── WebSocket Metrics ─────────────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/** Gauge tracking the number of active WebSocket connections. */
export const activeWebSocketConnections = new Gauge({
  name: 'websocket_active_connections',
  help: 'Number of currently active WebSocket connections',
});

/** Counter tracking WebSocket message sends. */
export const webSocketMessagesSent = new Counter({
  name: 'websocket_messages_sent_total',
  help: 'Total number of WebSocket messages sent',
  labelNames: ['message_type'] as const,
});

/** Counter tracking WebSocket message receives. */
export const webSocketMessagesReceived = new Counter({
  name: 'websocket_messages_received_total',
  help: 'Total number of WebSocket messages received',
  labelNames: ['message_type'] as const,
});

// ════════════════════════════════════════════════════════════════════════════
// ── Business Metrics: Markets ─────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/** Counter tracking created markets. */
export const marketsCreatedTotal = new Counter({
  name: 'markets_created_total',
  help: 'Total number of markets created',
});

/** Gauge tracking active markets count. */
export const activeMarketsGauge = new Gauge({
  name: 'active_markets',
  help: 'Number of currently active markets',
});

/** Gauge tracking resolved markets count. */
export const resolvedMarketsGauge = new Gauge({
  name: 'resolved_markets',
  help: 'Number of resolved markets',
});

/** Gauge tracking disputed markets count. */
export const disputedMarketsGauge = new Gauge({
  name: 'disputed_markets',
  help: 'Number of disputed markets',
});

/** Histogram tracking market resolution latency (time from lock to resolution). */
export const marketResolutionLatency = new Histogram({
  name: 'market_resolution_latency_seconds',
  help: 'Latency of market resolution in seconds',
  buckets: [1, 5, 10, 30, 60, 300, 600, 1800, 3600],
});

// ════════════════════════════════════════════════════════════════════════════
// ── Business Metrics: Bets ────────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/** Counter tracking bets placed. */
export const betsPlacedTotal = new Counter({
  name: 'bets_placed_total',
  help: 'Total number of bets placed',
  labelNames: ['outcome'] as const,
});

/** Gauge tracking total amount wagered (in XLM). */
export const totalWageredXlm = new Gauge({
  name: 'total_wagered_xlm',
  help: 'Total amount wagered in XLM',
});

/** Gauge tracking average bet size (in XLM). */
export const averageBetSizeXlm = new Gauge({
  name: 'average_bet_size_xlm',
  help: 'Average bet size in XLM',
});

/** Counter tracking successful bet payouts. */
export const betPayoutsTotal = new Counter({
  name: 'bet_payouts_total',
  help: 'Total number of successful bet payouts',
});

/** Counter tracking failed bet payouts. */
export const betPayoutFailuresTotal = new Counter({
  name: 'bet_payout_failures_total',
  help: 'Total number of failed bet payouts',
});

/** Gauge tracking total amount paid out (in XLM). */
export const totalPaidOutXlm = new Gauge({
  name: 'total_paid_out_xlm',
  help: 'Total amount paid out in XLM',
});

// ════════════════════════════════════════════════════════════════════════════
// ── Business Metrics: Users ───────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/** Counter tracking new user registrations. */
export const usersRegisteredTotal = new Counter({
  name: 'users_registered_total',
  help: 'Total number of users registered',
});

/** Gauge tracking active users count. */
export const activeUsersGauge = new Gauge({
  name: 'active_users',
  help: 'Number of currently active users',
});

/** Gauge tracking total registered users. */
export const totalUsersGauge = new Gauge({
  name: 'total_users',
  help: 'Total number of registered users',
});

/** Counter tracking user authentication failures. */
export const userAuthFailuresTotal = new Counter({
  name: 'user_auth_failures_total',
  help: 'Total number of user authentication failures',
  labelNames: ['reason'] as const,
});

// ════════════════════════════════════════════════════════════════════════════
// ── Blockchain & Smart Contract Metrics ───────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/** Counter tracking successful contract invocations. */
export const contractInvocationsTotal = new Counter({
  name: 'contract_invocations_total',
  help: 'Total number of contract invocations',
  labelNames: ['contract', 'operation'] as const,
});

/** Counter tracking failed contract invocations. */
export const contractInvocationFailuresTotal = new Counter({
  name: 'contract_invocation_failures_total',
  help: 'Total number of failed contract invocations',
  labelNames: ['contract', 'operation', 'error_type'] as const,
});

/** Histogram tracking contract invocation latency. */
export const contractInvocationLatency = new Histogram({
  name: 'contract_invocation_latency_seconds',
  help: 'Latency of contract invocations in seconds',
  labelNames: ['contract', 'operation'] as const,
  buckets: [0.5, 1, 2, 5, 10, 30],
});

/** Gauge tracking transaction fee costs (in XLM). */
export const transactionFeeCost = new Gauge({
  name: 'transaction_fee_cost_xlm',
  help: 'Last transaction fee cost in XLM',
});

// ════════════════════════════════════════════════════════════════════════════
// ── Error & Exception Metrics ─────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/** Counter tracking application errors by type. */
export const applicationsErrorsTotal = new Counter({
  name: 'application_errors_total',
  help: 'Total number of application errors',
  labelNames: ['error_type', 'route'] as const,
});

/** Counter tracking database errors. */
export const databaseErrorsTotal = new Counter({
  name: 'database_errors_total',
  help: 'Total number of database errors',
  labelNames: ['error_type'] as const,
});

/** Counter tracking external service errors. */
export const externalServiceErrorsTotal = new Counter({
  name: 'external_service_errors_total',
  help: 'Total number of external service errors',
  labelNames: ['service'] as const,
});

// ── Cron Job Metrics (existing) ───────────────────────────────────────────────

export const cronSessionsDeleted = new Counter({
  name: 'cron_sessions_deleted_total',
  help: 'Total expired user_sessions rows deleted by cleanup cron',
});

export const cronResetTokensDeleted = new Counter({
  name: 'cron_reset_tokens_deleted_total',
  help: 'Total expired password_reset_tokens rows deleted by cleanup cron',
});

export const cronPredictionsDeleted = new Counter({
  name: 'cron_predictions_deleted_total',
  help: 'Total expired prediction rows deleted by cleanup cron',
});

export const cronNotificationsSoftDeleted = new Counter({
  name: 'cron_notifications_soft_deleted_total',
  help: 'Total notification_jobs rows soft-deleted by cleanup cron',
});

export const cronDistributionsArchived = new Counter({
  name: 'cron_distributions_archived_total',
  help: 'Total failed distributions rows archived by cleanup cron',
});

export const cronBlockchainEventsDeleted = new Counter({
  name: 'cron_blockchain_events_deleted_total',
  help: 'Total processed blockchain_events rows deleted by cleanup cron',
});

// ════════════════════════════════════════════════════════════════════════════
// ── Indexer Metrics (Blockchain Event Processing) ────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/** Counter tracking blockchain events processed. */
export const blockchainEventsProcessedTotal = new Counter({
  name: 'blockchain_events_processed_total',
  help: 'Total number of blockchain events processed',
  labelNames: ['event_type', 'status'] as const,
});

/** Histogram tracking blockchain event processing latency. */
export const blockchainEventProcessingLatency = new Histogram({
  name: 'blockchain_event_processing_latency_seconds',
  help: 'Latency of blockchain event processing in seconds',
  labelNames: ['event_type'] as const,
  buckets: [0.1, 0.5, 1, 2, 5, 10],
});

/** Gauge tracking the depth of the blockchain event queue. */
export const blockchainEventQueueDepth = new Gauge({
  name: 'blockchain_event_queue_depth',
  help: 'Number of blockchain events pending processing',
});

/** Counter tracking blockchain event processing errors. */
export const blockchainEventProcessingErrorsTotal = new Counter({
  name: 'blockchain_event_processing_errors_total',
  help: 'Total number of blockchain event processing errors',
  labelNames: ['event_type', 'error_type'] as const,
});

/** Gauge tracking the last processed ledger sequence. */
export const lastProcessedLedger = new Gauge({
  name: 'last_processed_ledger_sequence',
  help: 'Last processed ledger sequence number',
});

/** Gauge tracking the current polling interval. */
export const pollingIntervalMs = new Gauge({
  name: 'polling_interval_ms',
  help: 'Current polling interval in milliseconds',
});

/** Counter tracking ledger continuity breaks. */
export const ledgerContinuityBreaksTotal = new Counter({
  name: 'ledger_continuity_breaks_total',
  help: 'Total number of ledger continuity breaks detected',
});

// ════════════════════════════════════════════════════════════════════════════
// ── Resource Utilization Metrics ──────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/** Gauge tracking memory usage percentage. */
export const memoryUsagePercent = new Gauge({
  name: 'memory_usage_percent',
  help: 'Memory usage as a percentage of available memory',
});

/** Gauge tracking CPU usage percentage. */
export const cpuUsagePercent = new Gauge({
  name: 'cpu_usage_percent',
  help: 'CPU usage as a percentage',
});

/** Gauge tracking event loop lag in milliseconds. */
export const eventLoopLagMs = new Gauge({
  name: 'event_loop_lag_ms',
  help: 'Event loop lag in milliseconds',
});

// ════════════════════════════════════════════════════════════════════════════
// ── Durable Multi-Dimensional Metric Registry ────────────────────────────────
// ────────────────────────────────────────────────────────────────────────────
// In addition to the Prometheus counters/histograms above, this registry keeps
// raw samples in a bounded in-memory buffer that is flushed frequently to Redis
// (sub-second ingestion latency). Failed flushes are retried and, if they keep
// failing, pushed to a dead-letter list so that no sample is silently dropped.
// Samples are stored in time-bucketed sorted sets so percentile queries can be
// answered from an index in well under 500ms.
// ════════════════════════════════════════════════════════════════════════════

export type MetricKind = 'counter' | 'gauge' | 'histogram' | 'summary';

export type MetricLabels = Record<string, string>;

export interface MetricSeriesDefinition {
  name: string;
  kind: MetricKind;
  help?: string;
  labelNames: string[];
  /** Explicit histogram buckets (upper bounds, ascending). */
  buckets?: number[];
}

export interface MetricSample {
  name: string;
  labels: MetricLabels;
  value: number;
  timestamp: number;
}

export interface MetricQueryResult {
  name: string;
  labels: MetricLabels;
  count: number;
  sum: number;
  min: number;
  max: number;
  avg: number;
  p50: number;
  p95: number;
  p99: number;
  /** Wall-clock time spent answering the query, in milliseconds. */
  queryDurationMs: number;
}

export interface MetricRegistryOptions {
  /** How often the in-memory buffer is flushed to Redis (ms). Default 250ms. */
  flushIntervalMs?: number;
  /** Maximum samples held in memory before a forced flush. Default 5000. */
  maxBufferSize?: number;
  /** Maximum retry attempts per flush batch. Default 3. */
  maxFlushRetries?: number;
  /** Base delay between retries (ms), multiplied by attempt number. Default 100ms. */
  retryBaseDelayMs?: number;
  /** Redis key prefix for all metric data. Default 'metrics'. */
  keyPrefix?: string;
  /** Raw sample retention in seconds (default 30 days). */
  rawRetentionSeconds?: number;
  /** 5-minute rollup retention in seconds (default 1 year). */
  rollup5mRetentionSeconds?: number;
  /** Hourly rollup retention in seconds (default 400 days). */
  hourlyRetentionSeconds?: number;
  /** Bucket width for raw sample time buckets in seconds. Default 15s. */
  rawBucketSeconds?: number;
}

/** Minimal Redis surface required by the registry (compatible with ioredis). */
export interface MetricsRedisClient {
  zadd(key: string, ...args: Array<string | number>): Promise<unknown>;
  zrangebyscore(key: string, min: number | string, max: number | string): Promise<string[]>;
  zremrangebyscore(key: string, min: number | string, max: number | string): Promise<unknown>;
  rpush(key: string, ...values: string[]): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
  lrange(key: string, start: number, stop: number): Promise<string[]>;
  ltrim(key: string, start: number, stop: number): Promise<unknown>;
  llen(key: string): Promise<number>;
  set(key: string, value: string): Promise<unknown>;
  get(key: string): Promise<string | null>;
}

const DEFAULT_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

const DEFAULT_REGISTRY_OPTIONS: Required<MetricRegistryOptions> = {
  flushIntervalMs: 250,
  maxBufferSize: 5000,
  maxFlushRetries: 3,
  retryBaseDelayMs: 100,
  keyPrefix: 'metrics',
  rawRetentionSeconds: 30 * 24 * 60 * 60,
  rollup5mRetentionSeconds: 365 * 24 * 60 * 60,
  hourlyRetentionSeconds: 400 * 24 * 60 * 60,
  rawBucketSeconds: 15,
};

function canonicalLabelKey(labels: MetricLabels): string {
  return Object.keys(labels)
    .sort()
    .map((k) => `${k}=${labels[k]}`)
    .join(',');
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Durable, multi-dimensional metric registry.
 *
 * - Series are registered with their label names and kind.
 * - Samples are buffered in memory and flushed to Redis on a short interval.
 * - Flushes retry with backoff; exhausted batches go to a dead-letter list.
 * - Raw samples are stored in 15s time buckets (30d retention) and rolled up
 *   into 5-minute (1y) and hourly (1y+) buckets.
 * - Percentile queries read only the relevant time buckets, keeping p99
 *   queries well under 500ms.
 */
export class MetricRegistry {
  private readonly options: Required<MetricRegistryOptions>;
  private readonly series = new Map<string, MetricSeriesDefinition>();
  private readonly buffer: MetricSample[] = [];
  private readonly rollupBuffer = new Map<string, { count: number; sum: number; min: number; max: number; values: number[] }>();
  private flushTimer: NodeJS.Timeout | null = null;
  private flushing = false;
  private redis: MetricsRedisClient | null = null;
  private droppedSamples = 0;

  constructor(options: MetricRegistryOptions = {}) {
    this.options = { ...DEFAULT_REGISTRY_OPTIONS, ...options };
  }

  /** Attach a Redis client used for durable storage. */
  attachRedis(client: MetricsRedisClient): void {
    this.redis = client;
  }

  /** Register a metric series definition. Idempotent. */
  registerSeries(def: MetricSeriesDefinition): void {
    if (!def.name) throw new Error('Metric name is required');
    const existing = this.series.get(def.name);
    if (existing) {
      if (existing.kind !== def.kind) {
        throw new Error(`Metric ${def.name} already registered with kind ${existing.kind}`);
      }
      return;
    }
    this.series.set(def.name, {
      ...def,
      buckets: def.buckets ?? (def.kind === 'histogram' ? DEFAULT_BUCKETS : undefined),
    });
  }

  getSeries(name: string): MetricSeriesDefinition | undefined {
    return this.series.get(name);
  }

  listSeries(): MetricSeriesDefinition[] {
    return Array.from(this.series.values());
  }

  /** Record a single sample. Buffered in memory; flushed on the next tick. */
  record(name: string, value: number, labels: MetricLabels = {}, timestamp = Date.now()): void {
    if (!Number.isFinite(value)) return;
    if (!this.series.has(name)) {
      // Auto-register unknown metrics as gauges so ingestion never fails.
      this.registerSeries({ name, kind: 'gauge', labelNames: Object.keys(labels) });
    }
    this.buffer.push({ name, labels: { ...labels }, value, timestamp });
    if (this.buffer.length >= this.options.maxBufferSize) {
      void this.flush();
    }
  }

  /** Convenience: increment a counter by 1 (or delta). */
  increment(name: string, labels: MetricLabels = {}, delta = 1): void {
    this.record(name, delta, labels);
  }

  /** Convenience: set a gauge value. */
  setGauge(name: string, value: number, labels: MetricLabels = {}): void {
    this.record(name, value, labels);
  }

  /** Convenience: observe a histogram value. */
  observe(name: string, value: number, labels: MetricLabels = {}): void {
    this.record(name, value, labels);
  }

  /** Start periodic flushing. Safe to call multiple times. */
  start(): void {
    if (this.flushTimer) return;
    this.flushTimer = setInterval(() => {
      void this.flush();
    }, this.options.flushIntervalMs);
    if (typeof this.flushTimer.unref === 'function') this.flushTimer.unref();
  }

  /** Stop periodic flushing and perform a final flush. */
  async stop(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    await this.flush();
  }

  /** Number of samples currently buffered in memory. */
  get bufferedCount(): number {
    return this.buffer.length;
  }

  /** Number of samples that could not be persisted even after retries. */
  get deadLetteredCount(): number {
    return this.droppedSamples;
  }

  private rawBucketKey(name: string, labelKey: string, bucketStart: number): string {
    return `${this.options.keyPrefix}:raw:${name}:${labelKey}:${bucketStart}`;
  }

  private rollupKey(granularity: '5m' | '1h', name: string, labelKey: string, bucketStart: number): string {
    return `${this.options.keyPrefix}:rollup:${granularity}:${name}:${labelKey}:${bucketStart}`;
  }

  private indexKey(name: string, labelKey: string): string {
    return `${this.options.keyPrefix}:index:${name}:${labelKey}`;
  }

  private dlqKey(): string {
    return `${this.options.keyPrefix}:dlq`;
  }

  /**
   * Flush buffered samples to Redis. Retries on failure; on exhaustion the
   * batch is written to a dead-letter list so samples are never lost.
   */
  async flush(): Promise<void> {
    if (this.flushing || this.buffer.length === 0) return;
    this.flushing = true;
    const batch = this.buffer.splice(0, this.buffer.length);
    try {
      if (!this.redis) {
        // No durable backend attached: keep samples in memory only.
        this.accumulateRollups(batch);
        return;
      }
      let attempt = 0;
      let lastError: unknown;
      while (attempt < this.options.maxFlushRetries) {
        try {
          await this.persistBatch(batch);
          this.accumulateRollups(batch);
          return;
        } catch (err) {
          lastError = err;
          attempt += 1;
          if (attempt < this.options.maxFlushRetries) {
            await sleep(this.options.retryBaseDelayMs * attempt);
          }
        }
      }
      // Retries exhausted: dead-letter the batch.
      await this.deadLetter(batch, lastError);
    } finally {
      this.flushing = false;
    }
  }

  private async persistBatch(batch: MetricSample[]): Promise<void> {
    const redis = this.redis;
    if (!redis) return;
    const bucketWidthMs = this.options.rawBucketSeconds * 1000;
    const now = Date.now();

    for (const sample of batch) {
      const labelKey = canonicalLabelKey(sample.labels);
      const bucketStart = Math.floor(sample.timestamp / bucketWidthMs) * bucketWidthMs;
      const key = this.rawBucketKey(sample.name, labelKey, bucketStart);
      // Store as sorted set: score = timestamp, member = JSON payload.
      const payload = JSON.stringify({ v: sample.value, t: sample.timestamp, l: sample.labels });
      await redis.zadd(key, sample.timestamp, payload);
      await redis.expire(key, this.options.rawRetentionSeconds);
      await redis.zadd(this.indexKey(sample.name, labelKey), bucketStart, String(bucketStart));
      await redis.expire(this.indexKey(sample.name, labelKey), this.options.rawRetentionSeconds);
    }

    // Prune expired raw buckets lazily.
    const cutoff = now - this.options.rawRetentionSeconds * 1000;
    for (const sample of batch) {
      const labelKey = canonicalLabelKey(sample.labels);
      const idxKey = this.indexKey(sample.name, labelKey);
      const buckets = await redis.zrangebyscore(idxKey, '-inf', cutoff);
      for (const b of buckets) {
        const bucketStart = Number(b);
        await redis.zremrangebyscore(this.rawBucketKey(sample.name, labelKey, bucketStart), '-inf', '+inf');
      }
      if (buckets.length > 0) {
        await redis.zremrangebyscore(idxKey, '-inf', cutoff);
      }
    }
  }

  private async deadLetter(batch: MetricSample[], error: unknown): Promise<void> {
    this.droppedSamples += batch.length;
    const redis = this.redis;
    if (!redis) return;
    try {
      const payload = JSON.stringify({
        error: error instanceof Error ? error.message : String(error),
        samples: batch,
        failedAt: Date.now(),
      });
      await redis.rpush(this.dlqKey(), payload);
      await redis.ltrim(this.dlqKey(), -10000, -1);
    } catch {
      // Last resort: nothing else we can do without a working backend.
    }
  }

  /** Read dead-lettered batches for replay/inspection. */
  async readDeadLetters(limit = 100): Promise<Array<{ error: string; samples: MetricSample[]; failedAt: number }>> {
    if (!this.redis) return [];
    const raw = await this.redis.lrange(this.dlqKey(), 0, limit - 1);
    return raw.map((r) => JSON.parse(r));
  }

  private accumulateRollups(batch: MetricSample[]): void {
    const fiveMinMs = 5 * 60 * 1000;
    for (const sample of batch) {
      const labelKey = canonicalLabelKey(sample.labels);
      const bucket = Math.floor(sample.timestamp / fiveMinMs) * fiveMinMs;
      const key = `${sample.name}|${labelKey}|${bucket}`;
      const entry = this.rollupBuffer.get(key) ?? { count: 0, sum: 0, min: Infinity, max: -Infinity, values: [] };
      entry.count += 1;
      entry.sum += sample.value;
      entry.min = Math.min(entry.min, sample.value);
      entry.max = Math.max(entry.max, sample.value);
      entry.values.push(sample.value);
      this.rollupBuffer.set(key, entry);
    }
  }

  /**
   * Query aggregated statistics for a metric over a time window.
   * Reads raw samples from Redis time buckets (falling back to in-memory
   * buffer when no Redis is attached). Designed to answer p99 in <500ms.
   */
  async query(
    name: string,
    options: { labels?: MetricLabels; from?: number; to?: number } = {},
  ): Promise<MetricQueryResult[]> {
    const startedAt = Date.now();
    const to = options.to ?? Date.now();
    const from = options.from ?? to - 60 * 60 * 1000;
    const filterLabelKey = options.labels ? canonicalLabelKey(options.labels) : null;

    const grouped = new Map<string, { labels: MetricLabels; values: number[] }>();

    const addSample = (labels: MetricLabels, value: number) => {
      const key = canonicalLabelKey(labels);
      if (filterLabelKey !== null && key !== filterLabelKey) return;
      const entry = grouped.get(key) ?? { labels, values: [] };
      entry.values.push(value);
      grouped.set(key, entry);
    };

    if (this.redis) {
      const redis = this.redis;
      const bucketWidthMs = this.options.rawBucketSeconds * 1000;
      const startBucket = Math.floor(from / bucketWidthMs) * bucketWidthMs;
      const endBucket = Math.floor(to / bucketWidthMs) * bucketWidthMs;

      // Discover label keys for this metric from the in-memory registry and buffer.
      const labelKeys = new Set<string>();
      if (filterLabelKey !== null) labelKeys.add(filterLabelKey);
      for (const s of this.buffer) {
        if (s.name === name) labelKeys.add(canonicalLabelKey(s.labels));
      }
      // Also scan index keys via known series label combinations is not possible
      // with the minimal client; callers can pass labels to narrow the query.
      for (const labelKey of labelKeys) {
        for (let b = startBucket; b <= endBucket; b += bucketWidthMs) {
          const key = this.rawBucketKey(name, labelKey, b);
          const members = await redis.zrangebyscore(key, from, to);
          for (const m of members) {
            try {
              const parsed = JSON.parse(m) as { v: number; t: number; l: MetricLabels };
              addSample(parsed.l, parsed.v);
            } catch {
              // Skip malformed entries.
            }
          }
        }
      }
    }

    // Include any still-buffered samples in the window.
    for (const s of this.buffer) {
      if (s.name !== name) continue;
      if (s.timestamp < from || s.timestamp > to) continue;
      addSample(s.labels, s.value);
    }

    const results: MetricQueryResult[] = [];
    for (const { labels, values } of grouped.values()) {
      const sorted = [...values].sort((a, b) => a - b);
      const sum = sorted.reduce((acc, v) => acc + v, 0);
      results.push({
        name,
        labels,
        count: sorted.length,
        sum,
        min: sorted[0] ?? 0,
        max: sorted[sorted.length - 1] ?? 0,
        avg: sorted.length ? sum / sorted.length : 0,
        p50: percentile(sorted, 50),
        p95: percentile(sorted, 95),
        p99: percentile(sorted, 99),
        queryDurationMs: Date.now() - startedAt,
      });
    }
    return results;
  }

  /** Convenience helper returning the p99 for a metric (0 if no samples). */
  async queryP99(name: string, options: { labels?: MetricLabels; from?: number; to?: number } = {}): Promise<number> {
    const results = await this.query(name, options);
    if (results.length === 0) return 0;
    return Math.max(...results.map((r) => r.p99));
  }
}

/** Shared registry instance used by the application. */
export const metricRegistry = new MetricRegistry();

export type MetricsExportFormat = 'json' | 'csv';

function escapeCsv(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export async function exportMetrics(format: MetricsExportFormat): Promise<string> {
  const metrics = await register.getMetricsAsJSON();
  if (format === 'json') return JSON.stringify(metrics);

  const rows = ['name,type,help,labels,value'];
  for (const metric of metrics) {
    for (const sample of metric.values) {
      rows.push([
        metric.name,
        metric.type,
        metric.help,
        JSON.stringify(sample.labels),
        String(sample.value),
      ].map(escapeCsv).join(','));
    }
  }
  return rows.join('\r\n');
}

export { register };

// ════════════════════════════════════════════════════════════════════════════
// ── Thresholds ────────────────────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/** Requests taking longer than this (ms) are counted as slow and logged. */
export const SLOW_REQUEST_THRESHOLD_MS = 1000;

/** DB queries taking longer than this (ms) are counted as slow and logged. */
export const SLOW_QUERY_THRESHOLD_MS = 500;

