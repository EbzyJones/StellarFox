/**
 * Event processing metrics tracker with Prometheus integration
 * 
 * Tracks:
 * - Latency: Time to process individual events and batches
 * - Throughput: Events processed per second, batches processed per minute
 * - Error rates: Failed events, failed batches, error percentages
 * - Queue depth: Number of pending events to process
 * 
 * Exports metrics in both JSON and Prometheus text format for compatibility
 * with monitoring systems.
 */

import { 
  Counter, 
  Histogram, 
  Gauge, 
  register as promRegister,
  collectDefaultMetrics,
} from 'prom-client';

// Collect default Node.js metrics
collectDefaultMetrics({ register: promRegister });

// ════════════════════════════════════════════════════════════════════════════
// ── Labeled Metric Ingestion (tiered retention backend) ───────────────────────
// ════════════════════════════════════════════════════════════════════════════

/** Labels attached to every metric sample for multi-dimensional querying. */
export interface MetricLabels {
  service: string;
  environment: string;
  eventType: string;
  status: string;
}

/** A single labeled sample pushed to the backend ingestion endpoint. */
export interface MetricSample {
  name: string;
  value: number;
  timestamp: number;
  labels: MetricLabels;
}

interface IngestionConfig {
  endpoint: string;
  service: string;
  environment: string;
  flushIntervalMs: number;
  maxBufferSize: number;
  maxRetries: number;
  retryBaseDelayMs: number;
  requestTimeoutMs: number;
}

const ingestionConfig: IngestionConfig = {
  endpoint: process.env.METRICS_INGESTION_URL ?? 'http://localhost:3000/api/metrics/ingest',
  service: process.env.METRICS_SERVICE_NAME ?? 'indexer',
  environment: process.env.METRICS_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
  flushIntervalMs: Number(process.env.METRICS_FLUSH_INTERVAL_MS ?? 5000),
  maxBufferSize: Number(process.env.METRICS_MAX_BUFFER_SIZE ?? 10000),
  maxRetries: Number(process.env.METRICS_MAX_RETRIES ?? 5),
  retryBaseDelayMs: Number(process.env.METRICS_RETRY_BASE_DELAY_MS ?? 250),
  requestTimeoutMs: Number(process.env.METRICS_REQUEST_TIMEOUT_MS ?? 5000),
};

let sampleBuffer: MetricSample[] = [];
let flushTimer: ReturnType<typeof setInterval> | null = null;
let flushInFlight: Promise<void> | null = null;
let droppedSamples = 0;

/**
 * Configure the metric ingestion backend. Intended for startup wiring and tests.
 */
export function configureMetricIngestion(config: Partial<IngestionConfig>): void {
  Object.assign(ingestionConfig, config);
}

/**
 * Build the label set for a sample, filling in service/environment defaults.
 */
function buildLabels(overrides: Partial<MetricLabels> = {}): MetricLabels {
  return {
    service: overrides.service ?? ingestionConfig.service,
    environment: overrides.environment ?? ingestionConfig.environment,
    eventType: overrides.eventType ?? 'unknown',
    status: overrides.status ?? 'success',
  };
}

/**
 * Buffer a labeled metric sample for delivery to the ingestion backend.
 * Samples are never dropped silently: when the buffer is full the oldest
 * sample is evicted and counted in `indexer_metrics_samples_dropped_total`.
 */
export function recordMetricSample(
  name: string,
  value: number,
  labels: Partial<MetricLabels> = {},
  timestamp: number = Date.now(),
): void {
  if (!Number.isFinite(value)) return;

  if (sampleBuffer.length >= ingestionConfig.maxBufferSize) {
    sampleBuffer.shift();
    droppedSamples++;
    indexerMetricsSamplesDropped.inc();
  }

  sampleBuffer.push({
    name,
    value,
    timestamp,
    labels: buildLabels(labels),
  });
}

/**
 * Number of samples currently waiting to be flushed.
 */
export function getBufferedSampleCount(): number {
  return sampleBuffer.length;
}

/**
 * Number of samples evicted because the buffer was full.
 */
export function getDroppedSampleCount(): number {
  return droppedSamples;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postSamples(samples: MetricSample[]): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ingestionConfig.requestTimeoutMs);

  try {
    const response = await fetch(ingestionConfig.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ samples }),
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Flush buffered samples to the ingestion backend with exponential backoff.
 * Samples are re-queued at the front of the buffer if all retries fail so
 * that no metric is lost while the backend is unreachable.
 */
export async function flushMetricSamples(): Promise<void> {
  if (flushInFlight) return flushInFlight;
  if (sampleBuffer.length === 0) return;

  const batch = sampleBuffer;
  sampleBuffer = [];

  flushInFlight = (async () => {
    let delivered = false;

    for (let attempt = 0; attempt <= ingestionConfig.maxRetries; attempt++) {
      delivered = await postSamples(batch);
      if (delivered) break;
      if (attempt < ingestionConfig.maxRetries) {
        await sleep(ingestionConfig.retryBaseDelayMs * 2 ** attempt);
      }
    }

    if (!delivered) {
      // Preserve ordering and avoid unbounded growth.
      const merged = batch.concat(sampleBuffer);
      const overflow = Math.max(0, merged.length - ingestionConfig.maxBufferSize);
      if (overflow > 0) {
        droppedSamples += overflow;
        indexerMetricsSamplesDropped.inc(overflow);
      }
      sampleBuffer = overflow > 0 ? merged.slice(overflow) : merged;
    }
  })();

  try {
    await flushInFlight;
  } finally {
    flushInFlight = null;
  }
}

/**
 * Start periodic flushing of buffered samples.
 */
export function startMetricIngestion(): void {
  if (flushTimer) return;
  flushTimer = setInterval(() => {
    void flushMetricSamples();
  }, ingestionConfig.flushIntervalMs);
  if (typeof flushTimer.unref === 'function') flushTimer.unref();
}

/**
 * Stop periodic flushing. Buffered samples remain until flushed manually.
 */
export function stopMetricIngestion(): void {
  if (flushTimer) {
    clearInterval(flushTimer);
    flushTimer = null;
  }
}

// ════════════════════════════════════════════════════════════════════════════
// ── Prometheus Metrics ────────────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/** Counter for successful event processing. */
const indexerEventsProcessedSuccess = new Counter({
  name: 'indexer_events_processed_success_total',
  help: 'Total number of successfully processed events',
});

/** Counter for failed event processing. */
const indexerEventsProcessedFailure = new Counter({
  name: 'indexer_events_processed_failure_total',
  help: 'Total number of failed events',
});

/** Histogram for event processing latency. */
const indexerEventProcessingLatency = new Histogram({
  name: 'indexer_event_processing_latency_ms',
  help: 'Event processing latency in milliseconds',
  buckets: [1, 5, 10, 25, 50, 100, 250, 500, 1000],
});

/** Counter for successful batch processing. */
const indexerBatchesProcessedSuccess = new Counter({
  name: 'indexer_batches_processed_success_total',
  help: 'Total number of successfully processed batches',
});

/** Counter for failed batch processing. */
const indexerBatchesProcessedFailure = new Counter({
  name: 'indexer_batches_processed_failure_total',
  help: 'Total number of failed batches',
});

/** Histogram for batch processing latency. */
const indexerBatchProcessingLatency = new Histogram({
  name: 'indexer_batch_processing_latency_ms',
  help: 'Batch processing latency in milliseconds',
  buckets: [10, 50, 100, 250, 500, 1000, 2500, 5000],
});

/** Gauge for queue depth (pending events). */
const indexerQueueDepth = new Gauge({
  name: 'indexer_queue_depth',
  help: 'Number of events pending processing in the queue',
});

/** Gauge for throughput (events per second). */
const indexerThroughputEventsPerSecond = new Gauge({
  name: 'indexer_throughput_events_per_second',
  help: 'Events processed per second',
});

/** Gauge for batch throughput (batches per minute). */
const indexerThroughputBatchesPerMinute = new Gauge({
  name: 'indexer_throughput_batches_per_minute',
  help: 'Batches processed per minute',
});

/** Counter for samples evicted from the ingestion buffer. */
const indexerMetricsSamplesDropped = new Counter({
  name: 'indexer_metrics_samples_dropped_total',
  help: 'Total number of metric samples dropped before ingestion',
});

// ════════════════════════════════════════════════════════════════════════════
// ── Internal Metrics State ────────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

interface EventMetrics {
  totalEvents: number;
  failedEvents: number;
  totalLatencyMs: number;
  minLatencyMs: number;
  maxLatencyMs: number;
  errorRate: number;
}

interface BatchMetrics {
  totalBatches: number;
  failedBatches: number;
  totalLatencyMs: number;
  minLatencyMs: number;
  maxLatencyMs: number;
  errorRate: number;
}

interface QueueMetrics {
  pendingEvents: number;
  lastUpdatedAt: Date;
}

interface ThroughputMetrics {
  eventsPerSecond: number;
  batchesPerMinute: number;
  lastCalculatedAt: Date;
}

interface MetricsSnapshot {
  events: EventMetrics;
  batches: BatchMetrics;
  throughput: ThroughputMetrics;
  queue: QueueMetrics;
  collectedAt: Date;
}

const eventMetrics: EventMetrics = {
  totalEvents: 0,
  failedEvents: 0,
  totalLatencyMs: 0,
  minLatencyMs: Number.MAX_SAFE_INTEGER,
  maxLatencyMs: 0,
  errorRate: 0,
};

const batchMetrics: BatchMetrics = {
  totalBatches: 0,
  failedBatches: 0,
  totalLatencyMs: 0,
  minLatencyMs: Number.MAX_SAFE_INTEGER,
  maxLatencyMs: 0,
  errorRate: 0,
};

const queueMetrics: QueueMetrics = {
  pendingEvents: 0,
  lastUpdatedAt: new Date(),
};

let lastThroughputCalculation = Date.now();
let eventCountAtLastCalculation = 0;
let batchCountAtLastCalculation = 0;

// ════════════════════════════════════════════════════════════════════════════
// ── Event Metrics ─────────────────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/**
 * Record a successfully processed event
 */
export function recordEventSuccess(latencyMs: number, eventType: string = 'unknown'): void {
  eventMetrics.totalEvents++;
  eventMetrics.totalLatencyMs += latencyMs;
  eventMetrics.minLatencyMs = Math.min(eventMetrics.minLatencyMs, latencyMs);
  eventMetrics.maxLatencyMs = Math.max(eventMetrics.maxLatencyMs, latencyMs);
  updateEventErrorRate();
  
  indexerEventsProcessedSuccess.inc();
  indexerEventProcessingLatency.observe(latencyMs);

  recordMetricSample('indexer_events_processed_total', 1, { eventType, status: 'success' });
  recordMetricSample('indexer_event_processing_latency_ms', latencyMs, { eventType, status: 'success' });
}

/**
 * Record a failed event
 */
export function recordEventFailure(latencyMs?: number, eventType: string = 'unknown'): void {
  eventMetrics.totalEvents++;
  eventMetrics.failedEvents++;
  if (latencyMs !== undefined) {
    eventMetrics.totalLatencyMs += latencyMs;
    eventMetrics.minLatencyMs = Math.min(eventMetrics.minLatencyMs, latencyMs);
    eventMetrics.maxLatencyMs = Math.max(eventMetrics.maxLatencyMs, latencyMs);
    indexerEventProcessingLatency.observe(latencyMs);
  }
  updateEventErrorRate();
  
  indexerEventsProcessedFailure.inc();

  recordMetricSample('indexer_events_processed_total', 1, { eventType, status: 'failed' });
  if (latencyMs !== undefined) {
    recordMetricSample('indexer_event_processing_latency_ms', latencyMs, { eventType, status: 'failed' });
  }
}

/**
 * Get average event processing latency
 */
export function getAverageEventLatency(): number {
  if (eventMetrics.totalEvents === 0) return 0;
  return eventMetrics.totalLatencyMs / eventMetrics.totalEvents;
}

// ════════════════════════════════════════════════════════════════════════════
// ── Batch Metrics ─────────────────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/**
 * Record a successfully processed batch
 */
export function recordBatchSuccess(latencyMs: number, eventType: string = 'unknown'): void {
  batchMetrics.totalBatches++;
  batchMetrics.totalLatencyMs += latencyMs;
  batchMetrics.minLatencyMs = Math.min(batchMetrics.minLatencyMs, latencyMs);
  batchMetrics.maxLatencyMs = Math.max(batchMetrics.maxLatencyMs, latencyMs);
  updateBatchErrorRate();
  
  indexerBatchesProcessedSuccess.inc();
  indexerBatchProcessingLatency.observe(latencyMs);

  recordMetricSample('indexer_batches_processed_total', 1, { eventType, status: 'success' });
  recordMetricSample('indexer_batch_processing_latency_ms', latencyMs, { eventType, status: 'success' });
}

/**
 * Record a failed batch
 */
export function recordBatchFailure(latencyMs?: number, eventType: string = 'unknown'): void {
  batchMetrics.totalBatches++;
  batchMetrics.failedBatches++;
  if (latencyMs !== undefined) {
    batchMetrics.totalLatencyMs += latencyMs;
    batchMetrics.minLatencyMs = Math.min(batchMetrics.minLatencyMs, latencyMs);
    batchMetrics.maxLatencyMs = Math.max(batchMetrics.maxLatencyMs, latencyMs);
    indexerBatchProcessingLatency.observe(latencyMs);
  }
  updateBatchErrorRate();
  
  indexerBatchesProcessedFailure.inc();

  recordMetricSample('indexer_batches_processed_total', 1, { eventType, status: 'failed' });
  if (latencyMs !== undefined) {
    recordMetricSample('indexer_batch_processing_latency_ms', latencyMs, { eventType, status: 'failed' });
  }
}

/**
 * Get average batch processing latency
 */
export function getAverageBatchLatency(): number {
  if (batchMetrics.totalBatches === 0) return 0;
  return batchMetrics.totalLatencyMs / batchMetrics.totalBatches;
}

// ════════════════════════════════════════════════════════════════════════════
// ── Queue Metrics ─────────────────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/**
 * Update the number of pending events in queue
 */
export function setQueueDepth(pendingCount: number): void {
  queueMetrics.pendingEvents = pendingCount;
  queueMetrics.lastUpdatedAt = new Date();
  indexerQueueDepth.set(pendingCount);
  recordMetricSample('indexer_queue_depth', pendingCount, { status: 'current' });
}

/**
 * Increment queue depth
 */
export function incrementQueueDepth(count: number = 1): void {
  queueMetrics.pendingEvents = Math.max(0, queueMetrics.pendingEvents + count);
  queueMetrics.lastUpdatedAt = new Date();
  indexerQueueDepth.set(queueMetrics.pendingEvents);
}

/**
 * Decrement queue depth
 */
export function decrementQueueDepth(count: number = 1): void {
  queueMetrics.pendingEvents = Math.max(0, queueMetrics.pendingEvents - count);
  queueMetrics.lastUpdatedAt = new Date();
  indexerQueueDepth.set(queueMetrics.pendingEvents);
}

// ════════════════════════════════════════════════════════════════════════════
// ── Throughput Metrics ────────────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/**
 * Calculate events per second and batches per minute
 */
function calculateThroughput(): { eventsPerSecond: number; batchesPerMinute: number } {
  const now = Date.now();
  const timeDeltaMs = now - lastThroughputCalculation;

  if (timeDeltaMs === 0) {
    return { eventsPerSecond: 0, batchesPerMinute: 0 };
  }

  const eventDelta = eventMetrics.totalEvents - eventCountAtLastCalculation;
  const batchDelta = batchMetrics.totalBatches - batchCountAtLastCalculation;

  const eventsPerSecond = (eventDelta / timeDeltaMs) * 1000;
  const batchesPerMinute = (batchDelta / timeDeltaMs) * 60000;

  // Reset for next calculation
  lastThroughputCalculation = now;
  eventCountAtLastCalculation = eventMetrics.totalEvents;
  batchCountAtLastCalculation = batchMetrics.totalBatches;

  // Update Prometheus metrics
  indexerThroughputEventsPerSecond.set(eventsPerSecond);
  indexerThroughputBatchesPerMinute.set(batchesPerMinute);

  recordMetricSample('indexer_throughput_events_per_second', eventsPerSecond, { status: 'current' });
  recordMetricSample('indexer_throughput_batches_per_minute', batchesPerMinute, { status: 'current' });

  return { eventsPerSecond, batchesPerMinute };
}

// ════════════════════════════════════════════════════════════════════════════
// ── Error Rate Calculations ───────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

function updateEventErrorRate(): void {
  if (eventMetrics.totalEvents === 0) {
    eventMetrics.errorRate = 0;
  } else {
    eventMetrics.errorRate = (eventMetrics.failedEvents / eventMetrics.totalEvents) * 100;
  }
}

function updateBatchErrorRate(): void {
  if (batchMetrics.totalBatches === 0) {
    batchMetrics.errorRate = 0;
  } else {
    batchMetrics.errorRate = (batchMetrics.failedBatches / batchMetrics.totalBatches) * 100;
  }
}

// ════════════════════════════════════════════════════════════════════════════
// ── Snapshot and Export ───────────────────────────────────────────────────────
// ════════════════════════════════════════════════════════════════════════════

/**
 * Get a complete snapshot of all metrics
 */
export function getMetricsSnapshot(): MetricsSnapshot {
  const { eventsPerSecond, batchesPerMinute } = calculateThroughput();

  return {
    events: {
      totalEvents: eventMetrics.totalEvents,
      failedEvents: eventMetrics.failedEvents,
      totalLatencyMs: eventMetrics.totalLatencyMs,
      minLatencyMs: eventMetrics.minLatencyMs === Number.MAX_SAFE_INTEGER ? 0 : eventMetrics.minLatencyMs,
      maxLatencyMs: eventMetrics.maxLatencyMs,
      errorRate: Number(eventMetrics.errorRate.toFixed(2)),
    },
    batches: {
      totalBatches: batchMetrics.totalBatches,
      failedBatches: batchMetrics.failedBatches,
      totalLatencyMs: batchMetrics.totalLatencyMs,
      minLatencyMs: batchMetrics.minLatencyMs === Number.MAX_SAFE_INTEGER ? 0 : batchMetrics.minLatencyMs,
      maxLatencyMs: batchMetrics.maxLatencyMs,
      errorRate: Number(batchMetrics.errorRate.toFixed(2)),
    },
    throughput: {
      eventsPerSecond: Number(eventsPerSecond.toFixed(2)),
      batchesPerMinute: Number(batchesPerMinute.toFixed(2)),
      lastCalculatedAt: new Date(),
    },
    queue: {
      pendingEvents: queueMetrics.pendingEvents,
      lastUpdatedAt: queueMetrics.lastUpdatedAt,
    },
    collectedAt: new Date(),
  };
}

/**
 * Get metrics formatted for Prometheus-style output
 */
export function getPrometheusMetrics(): string {
  const snapshot = getMetricsSnapshot();
  const lines: string[] = [];

  // Event metrics
  lines.push(`# HELP indexer_events_total Total number of events processed`);
  lines.push(`# TYPE indexer_events_total counter`);
  lines.push(`indexer_events_total{status="success"} ${snapshot.events.totalEvents - snapshot.events.failedEvents}`);
  lines.push(`indexer_events_total{status="failed"} ${snapshot.events.failedEvents}`);
  lines.push('');

  lines.push(`# HELP indexer_events_latency_ms Event processing latency in milliseconds`);
  lines.push(`# TYPE indexer_events_latency_ms gauge`);
  lines.push(`indexer_events_latency_ms{quantile="min"} ${snapshot.events.minLatencyMs}`);
  lines.push(`indexer_events_latency_ms{quantile="max"} ${snapshot.events.maxLatencyMs}`);
  lines.push(`indexer_events_latency_ms{quantile="avg"} ${getAverageEventLatency().toFixed(2)}`);
  lines.push('');

  lines.push(`# HELP indexer_events_error_rate Event error rate as percentage`);
  lines.push(`# TYPE indexer_events_error_rate gauge`);
  lines.push(`indexer_events_error_rate ${snapshot.events.errorRate}`);
  lines.push('');

  // Batch metrics
  lines.push(`# HELP indexer_batches_total Total number of batches processed`);
  lines.push(`# TYPE indexer_batches_total counter`);
  lines.push(`indexer_batches_total{status="success"} ${snapshot.batches.totalBatches - snapshot.batches.failedBatches}`);
  lines.push(`indexer_batches_total{status="failed"} ${snapshot.batches.failedBatches}`);
  lines.push('');

  lines.push(`# HELP indexer_batches_latency_ms Batch processing latency in milliseconds`);
  lines.push(`# TYPE indexer_batches_latency_ms gauge`);
  lines.push(`indexer_batches_latency_ms{quantile="min"} ${snapshot.batches.minLatencyMs}`);
  lines.push(`indexer_batches_latency_ms{quantile="max"} ${snapshot.batches.maxLatencyMs}`);
  lines.push(`indexer_batches_latency_ms{quantile="avg"} ${getAverageBatchLatency().toFixed(2)}`);
  lines.push('');

  lines.push(`# HELP indexer_batches_error_rate Batch error rate as percentage`);
  lines.push(`# TYPE indexer_batches_error_rate gauge`);
  lines.push(`indexer_batches_error_rate ${snapshot.batches.errorRate}`);
  lines.push('');

  // Throughput metrics
  lines.push(`# HELP indexer_throughput_events_per_sec Events processed per second`);
  lines.push(`# TYPE indexer_throughput_events_per_sec gauge`);
  lines.push(`indexer_throughput_events_per_sec ${snapshot.throughput.eventsPerSecond}`);
  lines.push('');

  lines.push(`# HELP indexer_throughput_batches_per_min Batches processed per minute`);
  lines.push(`# TYPE indexer_throughput_batches_per_min gauge`);
  lines.push(`indexer_throughput_batches_per_min ${snapshot.throughput.batchesPerMinute}`);
  lines.push('');

  // Queue metrics
  lines.push(`# HELP indexer_queue_depth Number of pending events in queue`);
  lines.push(`# TYPE indexer_queue_depth gauge`);
  lines.push(`indexer_queue_depth ${snapshot.queue.pendingEvents}`);

  return lines.join('\n');
}

/**
 * Export Prometheus metrics in text format
 */
export async function exportPrometheusMetrics(): Promise<string> {
  return promRegister.metrics();
}

/**
 * Reset all metrics (useful for testing or restart scenarios)
 */
export function resetMetrics(): void {
  eventMetrics.totalEvents = 0;
  eventMetrics.failedEvents = 0;
  eventMetrics.totalLatencyMs = 0;
  eventMetrics.minLatencyMs = Number.MAX_SAFE_INTEGER;
  eventMetrics.maxLatencyMs = 0;
  eventMetrics.errorRate = 0;

  batchMetrics.totalBatches = 0;
  batchMetrics.failedBatches = 0;
  batchMetrics.totalLatencyMs = 0;
  batchMetrics.minLatencyMs = Number.MAX_SAFE_INTEGER;
  batchMetrics.maxLatencyMs = 0;
  batchMetrics.errorRate = 0;

  queueMetrics.pendingEvents = 0;
  queueMetrics.lastUpdatedAt = new Date();

  lastThroughputCalculation = Date.now();
  eventCountAtLastCalculation = 0;
  batchCountAtLastCalculation = 0;

  sampleBuffer = [];
  droppedSamples = 0;
}
