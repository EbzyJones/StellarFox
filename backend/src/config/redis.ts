import Redis from 'ioredis';
import { logger } from '../utils/logger';
import { trace, context, SpanKind, SpanStatusCode, propagation } from '@opentelemetry/api';

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';

export const redis = new Redis(REDIS_URL, { lazyConnect: true });

// Error event handler - prevents uncaught exception crash
redis.on('error', (err) => {
  logger.error({ err }, 'Redis client error');
});

// Reconnecting event handler - logs reconnection attempts
redis.on('reconnecting', (info) => {
  logger.info({ attempt: info.attempt, delay: info.delay }, 'Redis client reconnecting');
});

// Connection established
redis.on('connect', () => {
  logger.info('Redis client connected');
});

// Connection ready and authenticated
redis.on('ready', () => {
  logger.info('Redis client ready');
});

const tracer = trace.getTracer('redis-client');

const TRACE_CONTEXT_KEY_PREFIX = 'trace:ctx:';
const TRACE_SAMPLING_KEY_PREFIX = 'trace:sampling:';
const ALERT_DEDUP_KEY_PREFIX = 'alert:dedup:';
const ALERT_SILENCE_KEY_PREFIX = 'alert:silence:';
const METRIC_BUFFER_KEY_PREFIX = 'metrics:buffer:';

/**
 * Wraps a Redis command so that it creates a child span and propagates
 * trace context through the command arguments (as a `traceparent` header
 * stored in a companion key when needed).
 */
function wrapCommand<T extends (...args: any[]) => Promise<any>>(
  commandName: string,
  fn: T
): T {
  return (async (...args: any[]) => {
    const span = tracer.startSpan(`redis.${commandName}`, {
      kind: SpanKind.CLIENT,
      attributes: {
        'db.system': 'redis',
        'db.operation': commandName,
      },
    });

    // Inject trace context into a carrier so it can be propagated to
    // downstream consumers of the stored data.
    const carrier: Record<string, string> = {};
    propagation.inject(trace.setSpan(context.active(), span), carrier);
    if (carrier.traceparent) {
      span.setAttribute('trace.parent', carrier.traceparent);
    }

    try {
      const result = await context.with(trace.setSpan(context.active(), span), () =>
        fn(...args)
      );
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (err: any) {
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: err?.message ?? String(err),
      });
      span.recordException(err);
      throw err;
    } finally {
      span.end();
    }
  }) as T;
}

/**
 * Redis client wrapper exposing traced command methods.
 */
export const tracedRedis = {
  get: wrapCommand('get', (key: string) => redis.get(key)),
  set: wrapCommand('set', (key: string, value: string, ...rest: any[]) =>
    (redis.set as any)(key, value, ...rest)
  ),
  del: wrapCommand('del', (...keys: string[]) => redis.del(...keys)),
  exists: wrapCommand('exists', (...keys: string[]) => redis.exists(...keys)),
  expire: wrapCommand('expire', (key: string, seconds: number) =>
    redis.expire(key, seconds)
  ),
  incr: wrapCommand('incr', (key: string) => redis.incr(key)),
  incrby: wrapCommand('incrby', (key: string, increment: number) =>
    redis.incrby(key, increment)
  ),
  hget: wrapCommand('hget', (key: string, field: string) => redis.hget(key, field)),
  hset: wrapCommand('hset', (key: string, field: string, value: string) =>
    redis.hset(key, field, value)
  ),
  hgetall: wrapCommand('hgetall', (key: string) => redis.hgetall(key)),
  hdel: wrapCommand('hdel', (key: string, ...fields: string[]) =>
    redis.hdel(key, ...fields)
  ),
  lpush: wrapCommand('lpush', (key: string, ...values: string[]) =>
    redis.lpush(key, ...values)
  ),
  rpush: wrapCommand('rpush', (key: string, ...values: string[]) =>
    redis.rpush(key, ...values)
  ),
  lrange: wrapCommand('lrange', (key: string, start: number, stop: number) =>
    redis.lrange(key, start, stop)
  ),
  ltrim: wrapCommand('ltrim', (key: string, start: number, stop: number) =>
    redis.ltrim(key, start, stop)
  ),
  llen: wrapCommand('llen', (key: string) => redis.llen(key)),
  sadd: wrapCommand('sadd', (key: string, ...members: string[]) =>
    redis.sadd(key, ...members)
  ),
  srem: wrapCommand('srem', (key: string, ...members: string[]) =>
    redis.srem(key, ...members)
  ),
  smembers: wrapCommand('smembers', (key: string) => redis.smembers(key)),
  sismember: wrapCommand('sismember', (key: string, member: string) =>
    redis.sismember(key, member)
  ),
  zadd: wrapCommand('zadd', (key: string, ...args: any[]) =>
    (redis.zadd as any)(key, ...args)
  ),
  zrangebyscore: wrapCommand('zrangebyscore', (key: string, min: any, max: any) =>
    redis.zrangebyscore(key, min, max)
  ),
  zremrangebyscore: wrapCommand('zremrangebyscore', (key: string, min: any, max: any) =>
    redis.zremrangebyscore(key, min, max)
  ),
  eval: wrapCommand('eval', (script: string, numKeys: number, ...args: any[]) =>
    (redis.eval as any)(script, numKeys, ...args)
  ),
  pipeline: () => redis.pipeline(),
  multi: () => redis.multi(),
};

/**
 * Trace sampling helpers.
 * Stores sampling decisions keyed by trace id so that all services
 * participating in a trace make a consistent decision.
 */
export const traceSampling = {
  key: (traceId: string) => `${TRACE_SAMPLING_KEY_PREFIX}${traceId}`,

  async getDecision(traceId: string): Promise<boolean | null> {
    const value = await tracedRedis.get(traceSampling.key(traceId));
    if (value === null) return null;
    return value === '1';
  },

  async setDecision(traceId: string, sampled: boolean, ttlSeconds = 3600): Promise<void> {
    await tracedRedis.set(traceSampling.key(traceId), sampled ? '1' : '0', 'EX', ttlSeconds);
  },

  async shouldSample(traceId: string, sampleRate: number): Promise<boolean> {
    const existing = await traceSampling.getDecision(traceId);
    if (existing !== null) return existing;
    const decision = Math.random() < sampleRate;
    await traceSampling.setDecision(traceId, decision);
    return decision;
  },
};

/**
 * Trace context propagation helpers.
 * Persists the active trace context so downstream workers can continue the trace.
 */
export const traceContextStore = {
  key: (traceId: string) => `${TRACE_CONTEXT_KEY_PREFIX}${traceId}`,

  async save(traceId: string, ttlSeconds = 3600): Promise<void> {
    const carrier: Record<string, string> = {};
    propagation.inject(context.active(), carrier);
    if (Object.keys(carrier).length === 0) return;
    await tracedRedis.set(traceContextStore.key(traceId), JSON.stringify(carrier), 'EX', ttlSeconds);
  },

  async load(traceId: string): Promise<Record<string, string> | null> {
    const raw = await tracedRedis.get(traceContextStore.key(traceId));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Record<string, string>;
    } catch {
      return null;
    }
  },
};

/**
 * Alert deduplication helpers.
 * Ensures the same alert is not delivered repeatedly within a dedup window.
 */
export const alertDedup = {
  key: (alertKey: string) => `${ALERT_DEDUP_KEY_PREFIX}${alertKey}`,

  /**
   * Returns true if this alert is new (not a duplicate within the window).
   */
  async claim(alertKey: string, windowSeconds = 300): Promise<boolean> {
    const result = await tracedRedis.set(
      alertDedup.key(alertKey),
      String(Date.now()),
      'NX',
      'EX',
      windowSeconds
    );
    return result === 'OK';
  },

  async isDuplicate(alertKey: string): Promise<boolean> {
    const exists = await tracedRedis.exists(alertDedup.key(alertKey));
    return exists === 1;
  },

  async release(alertKey: string): Promise<void> {
    await tracedRedis.del(alertDedup.key(alertKey));
  },
};

/**
 * Alert silence state helpers.
 * Tracks silenced alerts (by rule or label set) until an expiry timestamp.
 */
export const alertSilence = {
  key: (silenceKey: string) => `${ALERT_SILENCE_KEY_PREFIX}${silenceKey}`,

  async silence(silenceKey: string, untilEpochMs: number, reason?: string): Promise<void> {
    const ttlSeconds = Math.max(1, Math.ceil((untilEpochMs - Date.now()) / 1000));
    const payload = JSON.stringify({ until: untilEpochMs, reason: reason ?? null });
    await tracedRedis.set(alertSilence.key(silenceKey), payload, 'EX', ttlSeconds);
  },

  async isSilenced(silenceKey: string): Promise<boolean> {
    const raw = await tracedRedis.get(alertSilence.key(silenceKey));
    if (!raw) return false;
    try {
      const parsed = JSON.parse(raw) as { until?: number };
      if (typeof parsed.until === 'number' && parsed.until <= Date.now()) {
        await tracedRedis.del(alertSilence.key(silenceKey));
        return false;
      }
      return true;
    } catch {
      return true;
    }
  },

  async clear(silenceKey: string): Promise<void> {
    await tracedRedis.del(alertSilence.key(silenceKey));
  },
};

/**
 * Metric ingestion buffering helpers.
 * Buffers incoming metric samples in Redis lists so they can be
 * flushed/aggregated by background workers without loss.
 */
export const metricBuffer = {
  key: (metricName: string, bucket?: string) =>
    bucket
      ? `${METRIC_BUFFER_KEY_PREFIX}${metricName}:${bucket}`
      : `${METRIC_BUFFER_KEY_PREFIX}${metricName}`,

  async push(metricName: string, sample: Record<string, unknown>, bucket?: string): Promise<void> {
    await tracedRedis.rpush(metricBuffer.key(metricName, bucket), JSON.stringify(sample));
  },

  async pushBatch(
    metricName: string,
    samples: Record<string, unknown>[],
    bucket?: string
  ): Promise<void> {
    if (samples.length === 0) return;
    const serialized = samples.map((s) => JSON.stringify(s));
    await tracedRedis.rpush(metricBuffer.key(metricName, bucket), ...serialized);
  },

  async drain(metricName: string, maxItems = 1000, bucket?: string): Promise<Record<string, unknown>[]> {
    const key = metricBuffer.key(metricName, bucket);
    const raw = await tracedRedis.lrange(key, 0, maxItems - 1);
    if (raw.length === 0) return [];
    await tracedRedis.ltrim(key, raw.length, -1);
    const samples: Record<string, unknown>[] = [];
    for (const item of raw) {
      try {
        samples.push(JSON.parse(item) as Record<string, unknown>);
      } catch {
        logger.warn({ metricName, item }, 'Failed to parse buffered metric sample');
      }
    }
    return samples;
  },

  async size(metricName: string, bucket?: string): Promise<number> {
    return tracedRedis.llen(metricBuffer.key(metricName, bucket));
  },
};

export default redis;