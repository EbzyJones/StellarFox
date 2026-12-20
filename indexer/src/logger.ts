/**
 * Structured logging utility using Pino
 *
 * Emits structured JSON logs enriched with service, environment and
 * trace/request correlation IDs, and forwards them to the centralized
 * log aggregation endpoint with buffering + retry to avoid log loss.
 */

import pino from 'pino';
import os from 'os';

const isDevelopment = process.env.NODE_ENV !== 'production';

const SERVICE_NAME = process.env.SERVICE_NAME || 'indexer';
const ENVIRONMENT = process.env.DEPLOY_ENV || process.env.NODE_ENV || 'development';
const LOG_AGGREGATION_URL = process.env.LOG_AGGREGATION_URL || '';
const LOG_AGGREGATION_TOKEN = process.env.LOG_AGGREGATION_TOKEN || '';
const LOG_BUFFER_MAX_SIZE = Number(process.env.LOG_BUFFER_MAX_SIZE || 5000);
const LOG_FLUSH_INTERVAL_MS = Number(process.env.LOG_FLUSH_INTERVAL_MS || 1000);
const LOG_FLUSH_BATCH_SIZE = Number(process.env.LOG_FLUSH_BATCH_SIZE || 200);
const LOG_RETRY_MAX_ATTEMPTS = Number(process.env.LOG_RETRY_MAX_ATTEMPTS || 5);
const LOG_RETRY_BASE_DELAY_MS = Number(process.env.LOG_RETRY_BASE_DELAY_MS || 250);
const LOG_RETRY_MAX_DELAY_MS = Number(process.env.LOG_RETRY_MAX_DELAY_MS || 10000);
const LOG_REQUEST_TIMEOUT_MS = Number(process.env.LOG_REQUEST_TIMEOUT_MS || 5000);

const HOSTNAME = os.hostname();
const PID = process.pid;

interface BufferedLog {
  line: string;
  attempts: number;
}

/**
 * In-memory ring buffer that batches log lines and ships them to the
 * centralized aggregation endpoint. Failed batches are retried with
 * exponential backoff; if the buffer is full the oldest entries are
 * dropped only as a last resort (bounded memory).
 */
class LogForwarder {
  private buffer: BufferedLog[] = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private flushing = false;
  private closed = false;
  private droppedCount = 0;

  constructor(private readonly url: string) {
    if (this.url) {
      this.flushTimer = setInterval(() => {
        void this.flush();
      }, LOG_FLUSH_INTERVAL_MS);
      // Do not keep the event loop alive solely for log flushing.
      if (typeof this.flushTimer.unref === 'function') {
        this.flushTimer.unref();
      }
    }
  }

  enqueue(line: string): void {
    if (!this.url || this.closed) {
      return;
    }
    if (this.buffer.length >= LOG_BUFFER_MAX_SIZE) {
      // Bounded memory: drop oldest entry and track the loss.
      this.buffer.shift();
      this.droppedCount += 1;
    }
    this.buffer.push({ line, attempts: 0 });
    if (this.buffer.length >= LOG_FLUSH_BATCH_SIZE) {
      void this.flush();
    }
  }

  async flush(): Promise<void> {
    if (!this.url || this.flushing || this.buffer.length === 0) {
      return;
    }
    this.flushing = true;
    try {
      while (this.buffer.length > 0) {
        const batch = this.buffer.slice(0, LOG_FLUSH_BATCH_SIZE);
        const ok = await this.sendBatch(batch);
        if (!ok) {
          // Leave the batch in the buffer for the next attempt.
          break;
        }
        this.buffer.splice(0, batch.length);
      }
    } finally {
      this.flushing = false;
    }
  }

  private async sendBatch(batch: BufferedLog[]): Promise<boolean> {
    const payload = `[${batch.map((b) => b.line).join(',')}]`;
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-log-service': SERVICE_NAME,
      'x-log-environment': ENVIRONMENT,
    };
    if (LOG_AGGREGATION_TOKEN) {
      headers['authorization'] = `Bearer ${LOG_AGGREGATION_TOKEN}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), LOG_REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(this.url, {
        method: 'POST',
        headers,
        body: payload,
        signal: controller.signal,
      });
      if (res.ok) {
        return true;
      }
      // 4xx (except 429) are not retryable.
      if (res.status >= 400 && res.status < 500 && res.status !== 429) {
        return true;
      }
    } catch {
      // Network error / timeout: fall through to retry bookkeeping.
    } finally {
      clearTimeout(timeout);
    }

    // Retry bookkeeping with exponential backoff.
    for (const entry of batch) {
      entry.attempts += 1;
    }
    const maxAttempts = Math.max(...batch.map((b) => b.attempts));
    if (maxAttempts >= LOG_RETRY_MAX_ATTEMPTS) {
      // Give up on this batch to avoid unbounded growth.
      this.droppedCount += batch.length;
      return true;
    }
    const delay = Math.min(
      LOG_RETRY_BASE_DELAY_MS * Math.pow(2, maxAttempts - 1),
      LOG_RETRY_MAX_DELAY_MS,
    );
    await new Promise((resolve) => setTimeout(resolve, delay));
    return false;
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    // Best-effort final flush.
    await this.flush();
  }

  getDroppedCount(): number {
    return this.droppedCount;
  }
}

const forwarder = new LogForwarder(LOG_AGGREGATION_URL);

const baseOptions: pino.LoggerOptions = {
  level: process.env.LOG_LEVEL || (isDevelopment ? 'debug' : 'info'),
  base: {
    service: SERVICE_NAME,
    environment: ENVIRONMENT,
    hostname: HOSTNAME,
    pid: PID,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label) => ({ level: label }),
  },
  // Redact common sensitive fields.
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'password',
      'token',
      'secret',
      'apiKey',
    ],
    censor: '[REDACTED]',
  },
  // Forward every emitted log line to the aggregation endpoint.
  hooks: {
    logMethod(inputArgs, method) {
      const result = method.apply(this, inputArgs as Parameters<typeof method>);
      return result;
    },
  },
};

const transport = isDevelopment
  ? {
      target: 'pino-pretty',
      options: {
        colorize: true,
        translateTime: 'SYS:standard',
        ignore: 'pid,hostname',
      },
    }
  : undefined;

export const logger = pino({
  ...baseOptions,
  transport,
});

// Attach a stream that forwards serialized JSON lines to the aggregator.
// We wrap the logger's write path so every log record is captured.
const originalWrite = (logger as unknown as { [pino.symbols.writeSym]: (s: string) => void })[
  pino.symbols.writeSym
];
if (typeof originalWrite === 'function') {
  (logger as unknown as { [pino.symbols.writeSym]: (s: string) => void })[pino.symbols.writeSym] = (
    s: string,
  ) => {
    originalWrite.call(logger, s);
    const trimmed = s.trim();
    if (trimmed) {
      forwarder.enqueue(trimmed);
    }
  };
}

/**
 * Create a child logger bound to request/trace correlation identifiers.
 */
export function createRequestLogger(context: {
  traceId?: string;
  spanId?: string;
  requestId?: string;
  [key: string]: unknown;
}): pino.Logger {
  return logger.child(context);
}

/**
 * Gracefully flush buffered logs before process exit.
 */
export async function shutdownLogger(): Promise<void> {
  await forwarder.close();
}

export function getDroppedLogCount(): number {
  return forwarder.getDroppedCount();
}

export default logger;