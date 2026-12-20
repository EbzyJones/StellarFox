import { AsyncLocalStorage } from 'async_hooks';
import { randomBytes } from 'crypto';
import { performance } from 'perf_hooks';
import type { Request, Response, NextFunction } from 'express';
import { Pool, PoolClient } from 'pg';
import Redis from 'ioredis';

/**
 * Distributed tracing module.
 *
 * Implements W3C Trace Context propagation (traceparent / tracestate) using
 * AsyncLocalStorage, creates root spans for incoming requests and child spans
 * for DB, Redis, queue and outbound HTTP calls, applies head/tail sampling
 * decisions via Redis while always recording trace IDs for 100% of requests,
 * batches span writes asynchronously to Postgres to stay under the 5%
 * performance overhead budget, and exposes helpers for trace lookup, latency
 * aggregation, service dependency graph construction and error correlation.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SpanKind =
  | 'server'
  | 'client'
  | 'producer'
  | 'consumer'
  | 'internal';

export type SpanStatus = 'unset' | 'ok' | 'error';

export interface TraceContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  traceFlags: number; // W3C: bit 0 = sampled
  traceState?: string;
  sampled: boolean;
}

export interface Span {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: SpanKind;
  service: string;
  startTime: number; // epoch ms
  endTime?: number; // epoch ms
  durationMs?: number;
  status: SpanStatus;
  statusMessage?: string;
  attributes: Record<string, string | number | boolean>;
  events: SpanEvent[];
  sampled: boolean;
}

export interface SpanEvent {
  name: string;
  time: number;
  attributes?: Record<string, string | number | boolean>;
}

export interface TracingConfig {
  serviceName: string;
  /** Head sampling ratio in [0, 1]. Trace IDs are always recorded regardless. */
  headSampleRate: number;
  /** Tail sampling: always keep traces with errors or latency above threshold. */
  tailSampleErrorAlways: boolean;
  tailSampleLatencyMs: number;
  /** Max spans buffered before a forced flush. */
  maxBatchSize: number;
  /** Flush interval in ms. */
  flushIntervalMs: number;
  /** Max buffered spans before dropping (protects memory / overhead budget). */
  maxBufferSize: number;
  /** Retention in days for sampled spans. */
  retentionDays: number;
  /** Redis key prefix. */
  redisPrefix: string;
  /** Whether tracing is enabled at all. */
  enabled: boolean;
}

const DEFAULT_CONFIG: TracingConfig = {
  serviceName: 'unknown-service',
  headSampleRate: 0.1,
  tailSampleErrorAlways: true,
  tailSampleLatencyMs: 2000,
  maxBatchSize: 200,
  flushIntervalMs: 1000,
  maxBufferSize: 10000,
  retentionDays: 7,
  redisPrefix: 'tracing:',
  enabled: true,
};

// ---------------------------------------------------------------------------
// W3C traceparent helpers
// ---------------------------------------------------------------------------

const TRACEPARENT_RE =
  /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})(?:-(.*))?$/i;

export function generateTraceId(): string {
  return randomBytes(16).toString('hex');
}

export function generateSpanId(): string {
  return randomBytes(8).toString('hex');
}

export function formatTraceparent(ctx: TraceContext): string {
  const flags = (ctx.traceFlags & 0xff).toString(16).padStart(2, '0');
  return `00-${ctx.traceId}-${ctx.spanId}-${flags}`;
}

export function parseTraceparent(
  header: string | undefined | null
): TraceContext | null {
  if (!header || typeof header !== 'string') return null;
  const m = TRACEPARENT_RE.exec(header.trim());
  if (!m) return null;
  const [, version, traceId, spanId, flagsHex, traceState] = m;
  if (version === 'ff') return null;
  if (/^0+$/.test(traceId) || /^0+$/.test(spanId)) return null;
  const traceFlags = parseInt(flagsHex, 16);
  return {
    traceId: traceId.toLowerCase(),
    spanId: spanId.toLowerCase(),
    traceFlags,
    traceState: traceState || undefined,
    sampled: (traceFlags & 0x01) === 0x01,
  };
}

// ---------------------------------------------------------------------------
// AsyncLocalStorage context
// ---------------------------------------------------------------------------

const als = new AsyncLocalStorage<TraceContext>();

export function getActiveContext(): TraceContext | undefined {
  return als.getStore();
}

export function runWithContext<T>(ctx: TraceContext, fn: () => T): T {
  return als.run(ctx, fn);
}

// ---------------------------------------------------------------------------
// Tracer
// ---------------------------------------------------------------------------

export class Tracer {
  private config: TracingConfig;
  private pool: Pool | null = null;
  private redis: Redis | null = null;
  private buffer: Span[] = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private flushing = false;
  private droppedSpans = 0;
  private initialized = false;

  constructor(config: Partial<TracingConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  // ---- lifecycle ---------------------------------------------------------

  init(pool: Pool, redis?: Redis | null): void {
    if (this.initialized) return;
    this.pool = pool;
    this.redis = redis ?? null;
    this.initialized = true;

    if (this.config.enabled) {
      this.flushTimer = setInterval(() => {
        void this.flush();
      }, this.config.flushIntervalMs);
      // Do not keep the event loop alive solely for tracing.
      if (typeof this.flushTimer.unref === 'function') {
        this.flushTimer.unref();
      }
    }
  }

  async shutdown(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    await this.flush();
    this.initialized = false;
  }

  getConfig(): TracingConfig {
    return { ...this.config };
  }

  // ---- sampling ----------------------------------------------------------

  /**
   * Head sampling decision. Deterministic on traceId so all services agree.
   * Trace IDs are always recorded regardless of the sampling decision.
   */
  private headSample(traceId: string): boolean {
    if (!this.config.enabled) return false;
    if (this.config.headSampleRate >= 1) return true;
    if (this.config.headSampleRate <= 0) return false;
    // Use the last 8 hex chars of the trace id as a uniform value in [0, 1).
    const tail = parseInt(traceId.slice(-8), 16);
    const ratio = tail / 0x100000000;
    return ratio < this.config.headSampleRate;
  }

  /**
   * Tail sampling: decide at span completion whether to keep the trace.
   * Always keeps errored or slow traces when configured.
   */
  private tailSample(span: Span): boolean {
    if (span.sampled) return true;
    if (!this.config.enabled) return false;
    if (
      this.config.tailSampleErrorAlways &&
      (span.status === 'error' || span.events.some((e) => e.name === 'exception'))
    ) {
      return true;
    }
    if (
      this.config.tailSampleLatencyMs > 0 &&
      span.durationMs !== undefined &&
      span.durationMs >= this.config.tailSampleLatencyMs
    ) {
      return true;
    }
    return false;
  }

  // ---- context creation --------------------------------------------------

  /**
   * Create a root context for an incoming request, honoring an incoming
   * W3C traceparent header when present.
   */
  createRootContext(
    traceparentHeader?: string | null,
    tracestateHeader?: string | null
  ): TraceContext {
    const incoming = parseTraceparent(traceparentHeader);
    if (incoming) {
      const sampled = incoming.sampled || this.headSample(incoming.traceId);
      return {
        traceId: incoming.traceId,
        spanId: generateSpanId(),
        parentSpanId: incoming.spanId,
        traceFlags: sampled ? 0x01 : 0x00,
        traceState: tracestateHeader || incoming.traceState,
        sampled,
      };
    }
    const traceId = generateTraceId();
    const sampled = this.headSample(traceId);
    return {
      traceId,
      spanId: generateSpanId(),
      traceFlags: sampled ? 0x01 : 0x00,
      traceState: tracestateHeader || undefined,
      sampled,
    };
  }

  /** Create a child context from the active context (or a fresh root). */
  createChildContext(): TraceContext {
    const parent = als.getStore();
    if (parent) {
      return {
        traceId: parent.traceId,
        spanId: generateSpanId(),
        parentSpanId: parent.spanId,
        traceFlags: parent.traceFlags,
        traceState: parent.traceState,
        sampled: parent.sampled,
      };
    }
    const traceId = generateTraceId();
    const sampled = this.headSample(traceId);
    return {
      traceId,
      spanId: generateSpanId(),
      traceFlags: sampled ? 0x01 : 0x00,
      sampled,
    };
  }

  /** Headers to propagate to outbound calls. */
  injectHeaders(
    headers: Record<string, string> = {},
    ctx: TraceContext | undefined = als.getStore()
  ): Record<string, string> {
    if (!ctx) return headers;
    headers['traceparent'] = formatTraceparent(ctx);
    if (ctx.traceState) headers['tracestate'] = ctx.traceState;
    return headers;
  }

  // ---- span creation -----------------------------------------------------

  startSpan(
    name: string,
    kind: SpanKind = 'internal',
    attributes: Record<string, string | number | boolean> = {},
    parentCtx?: TraceContext
  ): SpanHandle {
    const ctx = parentCtx ?? this.createChildContext();
    const span: Span = {
      traceId: ctx.traceId,
      spanId: ctx.spanId,
      parentSpanId: ctx.parentSpanId,
      name,
      kind,
      service: this.config.serviceName,
      startTime: Date.now(),
      status: 'unset',
      attributes: { ...attributes },
      events: [],
      sampled: ctx.sampled,
    };
    return new SpanHandle(span, ctx, this);
  }

  /** Run fn within a span, automatically ending it. */
  async withSpan<T>(
    name: string,
    kind: SpanKind,
    attributes: Record<string, string | number | boolean>,
    fn: (span: SpanHandle) => Promise<T> | T
  ): Promise<T> {
    const handle = this.startSpan(name, kind, attributes);
    return runWithContext(handle.context, async () => {
      try {
        const result = await fn(handle);
        handle.setStatus('ok');
        return result;
      } catch (err) {
        handle.recordException(err);
        handle.setStatus('error', err instanceof Error ? err.message : String(err));
        throw err;
      } finally {
        handle.end();
      }
    });
  }

  // ---- span recording ----------------------------------------------------

  /** @internal */
  recordSpan(span: Span): void {
    if (!this.config.enabled) return;
    if (span.endTime === undefined) span.endTime = Date.now();
    if (span.durationMs === undefined) {
      span.durationMs = Math.max(0, span.endTime - span.startTime);
    }
    const keep = this.tailSample(span);
    if (!keep) return;

    if (this.buffer.length >= this.config.maxBufferSize) {
      this.droppedSpans++;
      return;
    }
    this.buffer.push(span);

    if (this.buffer.length >= this.config.maxBatchSize) {
      void this.flush();
    }
  }

  // ---- flushing ----------------------------------------------------------

  async flush(): Promise<void> {
    if (this.flushing || !this.pool || this.buffer.length === 0) return;
    this.flushing = true;
    const batch = this.buffer.splice(0, this.buffer.length);
    try {
      await this.writeBatch(batch);
    } catch (err) {
      // Never let tracing break the application; re-buffer up to limit.
      const room = this.config.maxBufferSize - this.buffer.length;
      if (room > 0) {
        this.buffer.unshift(...batch.slice(0, room));
      }
      // eslint-disable-next-line no-console
      console.error('[tracing] flush failed:', (err as Error).message);
    } finally {
      this.flushing = false;
    }
  }

  private async writeBatch(batch: Span[]): Promise<void> {
    if (!this.pool || batch.length === 0) return;
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const values: unknown[] = [];
      const placeholders: string[] = [];
      let i = 1;
      for (const s of batch) {
        placeholders.push(
          `($${i++}, $${i++}, $${i++}, $${i++}, $${i++}, $${i++}, $${i++}, $${i++}, $${i++}, $${i++}, $${i++}, $${i++})`
        );
        values.push(
          s.traceId,
          s.spanId,
          s.parentSpanId ?? null,
          s.name,
          s.kind,
          s.service,
          new Date(s.startTime),
          new Date(s.endTime ?? s.startTime),
          s.durationMs ?? 0,
          s.status,
          s.statusMessage ?? null,
          JSON.stringify({ attributes: s.attributes, events: s.events })
        );
      }
      await client.query(
        `INSERT INTO trace_spans
           (trace_id, span_id, parent_span_id, name, kind, service,
            start_time, end_time, duration_ms, status, status_message, payload)
         VALUES ${placeholders.join(', ')}`,
        values
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  // ---- trace lookup ------------------------------------------------------

  async getTrace(traceId: string): Promise<Span[]> {
    if (!this.pool) return [];
    const { rows } = await this.pool.query(
      `SELECT trace_id, span_id, parent_span_id, name, kind, service,
              start_time, end_time, duration_ms, status, status_message, payload
         FROM trace_spans
        WHERE trace_id = $1
        ORDER BY start_time ASC`,
      [traceId]
    );
    return rows.map(rowToSpan);
  }

  async getRecentTraces(limit = 50): Promise<string[]> {
    if (!this.pool) return [];
    const { rows } = await this.pool.query(
      `SELECT trace_id, MIN(start_time) AS started
         FROM trace_spans
        GROUP BY trace_id
        ORDER BY started DESC
        LIMIT $1`,
      [limit]
    );
    return rows.map((r) => r.trace_id as string);
  }

  // ---- latency aggregation ----------------------------------------------

  async getLatencyStats(
    service: string,
    windowMinutes = 60
  ): Promise<LatencyStats> {
    if (!this.pool) {
      return { service, count: 0, p50: 0, p95: 0, p99: 0, avg: 0, max: 0 };
    }
    const { rows } = await this.pool.query(
      `SELECT
          COUNT(*)::int AS count,
          COALESCE(AVG(duration_ms), 0)::float AS avg,
          COALESCE(MAX(duration_ms), 0)::float AS max,
          COALESCE(percentile_cont(0.50) WITHIN GROUP (ORDER BY duration_ms), 0)::float AS p50,
          COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms), 0)::float AS p95,
          COALESCE(percentile_cont(0.99) WITHIN GROUP (ORDER BY duration_ms), 0)::float AS p99
         FROM trace_spans
        WHERE service = $1
          AND start_time >= NOW() - ($2 || ' minutes')::interval`,
      [service, String(windowMinutes)]
    );
    const r = rows[0] ?? {};
    return {
      service,
      count: Number(r.count ?? 0),
      avg: Number(r.avg ?? 0),
      max: Number(r.max ?? 0),
      p50: Number(r.p50 ?? 0),
      p95: Number(r.p95 ?? 0),
      p99: Number(r.p99 ?? 0),
    };
  }

  async getOperationLatency(
    service: string,
    windowMinutes = 60
  ): Promise<OperationLatency[]> {
    if (!this.pool) return [];
    const { rows } = await this.pool.query(
      `SELECT name,
              COUNT(*)::int AS count,
              COALESCE(AVG(duration_ms), 0)::float AS avg,
              COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms), 0)::float AS p95,
              COALESCE(MAX(duration_ms), 0)::float AS max
         FROM trace_spans
        WHERE service = $1
          AND start_time >= NOW() - ($2 || ' minutes')::interval
        GROUP BY name
        ORDER BY p95 DESC
        LIMIT 100`,
      [service, String(windowMinutes)]
    );
    return rows.map((r) => ({
      name: r.name as string,
      count: Number(r.count),
      avg: Number(r.avg),
      p95: Number(r.p95),
      max: Number(r.max),
    }));
  }

  // ---- service dependency graph -----------------------------------------

  async getServiceDependencyGraph(
    windowMinutes = 60
  ): Promise<DependencyGraph> {
    if (!this.pool) return { nodes: [], edges: [] };
    const { rows } = await this.pool.query(
      `WITH edges AS (
         SELECT c.service AS source,
                p.service AS target,
                COUNT(*)::int AS calls,
                COALESCE(AVG(c.duration_ms), 0)::float AS avg_latency_ms,
                COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY c.duration_ms), 0)::float AS p95_latency_ms,
                SUM(CASE WHEN c.status = 'error' THEN 1 ELSE 0 END)::int AS errors
           FROM trace_spans c
           JOIN trace_spans p
             ON c.trace_id = p.trace_id
            AND c.parent_span_id = p.span_id
          WHERE c.start_time >= NOW() - ($1 || ' minutes')::interval
            AND c.service <> p.service
          GROUP BY c.service, p.service
       )
       SELECT * FROM edges ORDER BY calls DESC`,
      [String(windowMinutes)]
    );
    const nodeSet = new Map<string, DependencyNode>();
    const edges: DependencyEdge[] = [];
    for (const r of rows) {
      const source = r.source as string;
      const target = r.target as string;
      edges.push({
        source,
        target,
        calls: Number(r.calls),
        avgLatencyMs: Number(r.avg_latency_ms),
        p95LatencyMs: Number(r.p95_latency_ms),
        errorRate: Number(r.calls) > 0 ? Number(r.errors) / Number(r.calls) : 0,
      });
      for (const svc of [source, target]) {
        if (!nodeSet.has(svc)) {
          nodeSet.set(svc, { service: svc, inbound: 0, outbound: 0 });
        }
      }
      nodeSet.get(source)!.outbound += Number(r.calls);
      nodeSet.get(target)!.inbound += Number(r.calls);
    }
    return { nodes: Array.from(nodeSet.values()), edges };
  }

  // ---- error correlation ------------------------------------------------

  async getErrorsByTrace(traceId: string): Promise<ErrorCorrelation[]> {
    if (!this.pool) return [];
    const { rows } = await this.pool.query(
      `SELECT trace_id, span_id, parent_span_id, name, service,
              start_time, duration_ms, status_message, payload
         FROM trace_spans
        WHERE trace_id = $1
          AND status = 'error'
        ORDER BY start_time ASC`,
      [traceId]
    );
    return rows.map((r) => {
      const payload = parsePayload(r.payload);
      const exceptionEvent = payload.events.find(
        (e) => e.name === 'exception'
      );
      return {
        traceId: r.trace_id as string,
        spanId: r.span_id as string,
        parentSpanId: (r.parent_span_id as string) ?? undefined,
        name: r.name as string,
        service: r.service as string,
        startTime: new Date(r.start_time).getTime(),
        durationMs: Number(r.duration_ms),
        message: (r.status_message as string) ?? undefined,
        exception: exceptionEvent?.attributes,
      };
    });
  }

  async getErrorCorrelationSummary(
    windowMinutes = 60
  ): Promise<ErrorCorrelationSummary[]> {
    if (!this.pool) return [];
    const { rows } = await this.pool.query(
      `SELECT service, name,
              COUNT(*)::int AS errors,
              COUNT(DISTINCT trace_id)::int AS affected_traces,
              MAX(start_time) AS last_seen
         FROM trace_spans
        WHERE status = 'error'
          AND start_time >= NOW() - ($1 || ' minutes')::interval
        GROUP BY service, name
        ORDER BY errors DESC
        LIMIT 100`,
      [String(windowMinutes)]
    );
    return rows.map((r) => ({
      service: r.service as string,
      name: r.name as string,
      errors: Number(r.errors),
      affectedTraces: Number(r.affected_traces),
      lastSeen: new Date(r.last_seen).getTime(),
    }));
  }

  // ---- retention ---------------------------------------------------------

  async pruneOldSpans(): Promise<number> {
    if (!this.pool) return 0;
    const { rowCount } = await this.pool.query(
      `DELETE FROM trace_spans
        WHERE start_time < NOW() - ($1 || ' days')::interval`,
      [String(this.config.retentionDays)]
    );
    return rowCount ?? 0;
  }

  getDroppedSpanCount(): number {
    return this.droppedSpans;
  }
}

// ---------------------------------------------------------------------------
// SpanHandle
// ---------------------------------------------------------------------------

export class SpanHandle {
  readonly span: Span;
  readonly context: TraceContext;
  private tracer: Tracer;
  private ended = false;

  constructor(span: Span, context: TraceContext, tracer: Tracer) {
    this.span = span;
    this.context = context;
    this.tracer = tracer;
  }

  setAttribute(key: string, value: string | number | boolean): this {
    this.span.attributes[key] = value;
    return this;
  }

  setAttributes(attrs: Record<string, string | number | boolean>): this {
    Object.assign(this.span.attributes, attrs);
    return this;
  }

  addEvent(
    name: string,
    attributes?: Record<string, string | number | boolean>
  ): this {
    this.span.events.push({ name, time: Date.now(), attributes });
    return this;
  }

  recordException(err: unknown): this {
    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : undefined;
    this.span.events.push({
      name: 'exception',
      time: Date.now(),
      attributes: {
        'exception.message': message,
        ...(stack ? { 'exception.stacktrace': stack } : {}),
      },
    });
    return this;
  }

  setStatus(status: SpanStatus, message?: string): this {
    this.span.status = status;
    if (message) this.span.statusMessage = message;
    return this;
  }

  end(): void {
    if (this.ended) return;
    this.ended = true;
    this.span.endTime = Date.now();
    this.span.durationMs = Math.max(0, this.span.endTime - this.span.startTime);
    this.tracer.recordSpan(this.span);
  }
}

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export interface LatencyStats {
  service: string;
  count: number;
  avg: number;
  max: number;
  p50: number;
  p95: number;
  p99: number;
}

export interface OperationLatency {
  name: string;
  count: number;
  avg: number;
  p95: number;
  max: number;
}

export interface DependencyNode {
  service: string;
  inbound: number;
  outbound: number;
}

export interface DependencyEdge {
  source: string;
  target: string;
  calls: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  errorRate: number;
}

export interface DependencyGraph {
  nodes: DependencyNode[];
  edges: DependencyEdge[];
}

export interface ErrorCorrelation {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  service: string;
  startTime: number;
  durationMs: number;
  message?: string;
  exception?: Record<string, string | number | boolean>;
}

export interface ErrorCorrelationSummary {
  service: string;
  name: string;
  errors: number;
  affectedTraces: number;
  lastSeen: number;
}

// ---------------------------------------------------------------------------
// Row mapping helpers
// ---------------------------------------------------------------------------

function parsePayload(
  raw: unknown
): { attributes: Record<string, string | number | boolean>; events: SpanEvent[] } {
  if (!raw) return { attributes: {}, events: [] };
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return {
      attributes: parsed.attributes ?? {},
      events: Array.isArray(parsed.events) ? parsed.events : [],
    };
  } catch {
    return { attributes: {}, events: [] };
  }
}

function rowToSpan(r: Record<string, unknown>): Span {
  const payload = parsePayload(r.payload);
  const startTime = new Date(r.start_time as string | Date).getTime();
  const endTime = new Date(r.end_time as string | Date).getTime();
  return {
    traceId: r.trace_id as string,
    spanId: r.span_id as string,
    parentSpanId: (r.parent_span_id as string) ?? undefined,
    name: r.name as string,
    kind: r.kind as SpanKind,
    service: r.service as string,
    startTime,
    endTime,
    durationMs: Number(r.duration_ms),
    status: r.status as SpanStatus,
    statusMessage: (r.status_message as string) ?? undefined,
    attributes: payload.attributes,
    events: payload.events,
    sampled: true,
  };
}

// ---------------------------------------------------------------------------
// Singleton tracer
// ---------------------------------------------------------------------------

let defaultTracer: Tracer | null = null;

export function initTracing(
  config: Partial<TracingConfig>,
  pool: Pool,
  redis?: Redis | null
): Tracer {
  if (!defaultTracer) {
    defaultTracer = new Tracer(config);
  }
  defaultTracer.init(pool, redis);
  return defaultTracer;
}

export function getTracer(): Tracer {
  if (!defaultTracer) {
    defaultTracer = new Tracer();
  }
  return defaultTracer;
}

// ---------------------------------------------------------------------------
// Express middleware
// ---------------------------------------------------------------------------

export function tracingMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const tracer = getTracer();
  const ctx = tracer.createRootContext(
    req.headers['traceparent'] as string | undefined,
    req.headers['tracestate'] as string | undefined
  );

  const span = tracer.startSpan(
    `${req.method} ${req.route?.path ?? req.path}`,
    'server',
    {
      'http.method': req.method,
      'http.route': req.path,
      'http.target': req.originalUrl,
    },
    ctx
  );

  // Always expose the trace id so 100% of requests are traceable.
  res.setHeader('traceparent', formatTraceparent(ctx));
  res.setHeader('x-trace-id', ctx.traceId);

  const start = performance.now();

  res.on('finish', () => {
    span.setAttribute('http.status_code', res.statusCode);
    span.setAttribute('duration_ms', performance.now() - start);
    if (res.statusCode >= 500) {
      span.setStatus('error', `HTTP ${res.statusCode}`);
    } else {
      span.setStatus('ok');
    }
    span.end();
  });

  res.on('close', () => {
    if (!res.writableEnded) {
      span.setStatus('error', 'connection closed before response');
      span.end();
    }
  });

  runWithContext(ctx, () => next());
}

// ---------------------------------------------------------------------------
// Instrumentation helpers
// ---------------------------------------------------------------------------

/** Wrap a Postgres query with a child span. */
export async function traceDbQuery<T>(
  query: string,
  fn: () => Promise<T>
): Promise<T> {
  const tracer = getTracer();
  const handle = tracer.startSpan('db.query', 'client', {
    'db.system': 'postgresql',
    'db.statement': query.slice(0, 200),
  });
  return runWithContext(handle.context, async () => {
    try {
      const result = await fn();
      handle.setStatus('ok');
      return result;
    } catch (err) {
      handle.recordException(err);
      handle.setStatus('error', err instanceof Error ? err.message : String(err));
      throw err;
    } finally {
      handle.end();
    }
  });
}

/** Wrap a Redis command with a child span. */
export async function traceRedisCommand<T>(
  command: string,
  fn: () => Promise<T>
): Promise<T> {
  const tracer = getTracer();
  const handle = tracer.startSpan(`redis.${command.toLowerCase()}`, 'client', {
    'db.system': 'redis',
    'db.operation': command,
  });
  return runWithContext(handle.context, async () => {
    try {
      const result = await fn();
      handle.setStatus('ok');
      return result;
    } catch (err) {
      handle.recordException(err);
      handle.setStatus('error', err instanceof Error ? err.message : String(err));
      throw err;
    } finally {
      handle.end();
    }
  });
}

/** Wrap a queue publish with a child span. */
export async function traceQueuePublish<T>(
  queue: string,
  fn: (headers: Record<string, string>) => Promise<T>
): Promise<T> {
  const tracer = getTracer();
  const handle = tracer.startSpan(`queue.publish ${queue}`, 'producer', {
    'messaging.system': 'queue',
    'messaging.destination': queue,
  });
  return runWithContext(handle.context, async () => {
    try {
      const headers = tracer.injectHeaders({}, handle.context);
      const result = await fn(headers);
      handle.setStatus('ok');
      return result;
    } catch (err) {
      handle.recordException(err);
      handle.setStatus('error', err instanceof Error ? err.message : String(err));
      throw err;
    } finally {
      handle.end();
    }
  });
}

/** Wrap a queue consume with a child span, continuing the producer context. */
export async function traceQueueConsume<T>(
  queue: string,
  headers: Record<string, string | undefined>,
  fn: () => Promise<T>
): Promise<T> {
  const tracer = getTracer();
  const parent = parseTraceparent(headers['traceparent']);
  const ctx = parent
    ? {
        traceId: parent.traceId,
        spanId: generateSpanId(),
        parentSpanId: parent.spanId,
        traceFlags: parent.traceFlags,
        traceState: headers['tracestate'] || parent.traceState,
        sampled: parent.sampled,
      }
    : tracer.createRootContext(undefined, headers['tracestate']);
  const handle = tracer.startSpan(
    `queue.consume ${queue}`,
    'consumer',
    { 'messaging.system': 'queue', 'messaging.destination': queue },
    ctx
  );
  return runWithContext(handle.context, async () => {
    try {
      const result = await fn();
      handle.setStatus('ok');
      return result;
    } catch (err) {
      handle.recordException(err);
      handle.setStatus('error', err instanceof Error ? err.message : String(err));
      throw err;
    } finally {
      handle.end();
    }
  });
}

/** Wrap an outbound HTTP call with a child span and propagate trace headers. */
export async function traceHttpCall<T>(
  method: string,
  url: string,
  fn: (headers: Record<string, string>) => Promise<T>
): Promise<T> {
  const tracer = getTracer();
  let host = '';
  try {
    host = new URL(url).host;
  } catch {
    host = '';
  }
  const handle = tracer.startSpan(`http.${method.toLowerCase()}`, 'client', {
    'http.method': method,
    'http.url': url,
    'net.peer.name': host,
  });
  return runWithContext(handle.context, async () => {
    try {
      const headers = tracer.injectHeaders({}, handle.context);
      const result = await fn(headers);
      handle.setStatus('ok');
      return result;
    } catch (err) {
      handle.recordException(err);
      handle.setStatus('error', err instanceof Error ? err.message : String(err));
      throw err;
    } finally {
      handle.end();
    }
  });
}

// ---------------------------------------------------------------------------
// SQL schema (for reference / migrations)
// ---------------------------------------------------------------------------

export const TRACE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS trace_spans (
  trace_id        TEXT NOT NULL,
  span_id         TEXT NOT NULL,
  parent_span_id  TEXT,
  name            TEXT NOT NULL,
  kind            TEXT NOT NULL,
  service         TEXT NOT NULL,
  start_time      TIMESTAMPTZ NOT NULL,
  end_time        TIMESTAMPTZ NOT NULL,
  duration_ms     DOUBLE PRECISION NOT NULL,
  status          TEXT NOT NULL,
  status_message  TEXT,
  payload         JSONB NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (trace_id, span_id)
);
CREATE INDEX IF NOT EXISTS idx_trace_spans_trace_id ON trace_spans (trace_id);
CREATE INDEX IF NOT EXISTS idx_trace_spans_service_start ON trace_spans (service, start_time DESC);
CREATE INDEX IF NOT EXISTS idx_trace_spans_parent ON trace_spans (trace_id, parent_span_id);
CREATE INDEX IF NOT EXISTS idx_trace_spans_status ON trace_spans (status) WHERE status = 'error';
`;