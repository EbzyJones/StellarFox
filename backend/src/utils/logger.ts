import pino from 'pino';
import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Structured logging for the backend.
 *
 * Every record is emitted as structured JSON containing:
 *   - timestamp (ISO-8601)
 *   - level
 *   - service
 *   - environment
 *   - requestId
 *   - traceId
 *   - spanId
 *
 * Records are also forwarded to the buffered log aggregation writer so that
 * centralized logging never blocks the event loop.
 */

export interface LogContext {
  requestId?: string;
  traceId?: string;
  spanId?: string;
  [key: string]: unknown;
}

export interface LogRecord {
  timestamp: string;
  level: string;
  service: string;
  environment: string;
  requestId: string | null;
  traceId: string | null;
  spanId: string | null;
  message: string;
  context?: Record<string, unknown>;
  error?: {
    name: string;
    message: string;
    stack?: string;
  };
}

/**
 * Buffered writer that forwards log records to the aggregation pipeline.
 * Writes are queued and flushed asynchronously so callers never block.
 */
export interface LogAggregationWriter {
  write(record: LogRecord): void;
  flush(): Promise<void>;
}

const MAX_BUFFER_SIZE = 10_000;
const FLUSH_INTERVAL_MS = 250;

class BufferedLogWriter implements LogAggregationWriter {
  private buffer: LogRecord[] = [];
  private flushing = false;
  private timer: NodeJS.Timeout | null = null;
  private readonly sink: (records: LogRecord[]) => Promise<void> | void;

  constructor(sink: (records: LogRecord[]) => Promise<void> | void) {
    this.sink = sink;
    this.timer = setInterval(() => {
      void this.flush();
    }, FLUSH_INTERVAL_MS);
    // Do not keep the process alive solely for log flushing.
    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  write(record: LogRecord): void {
    if (this.buffer.length >= MAX_BUFFER_SIZE) {
      // Drop oldest records under extreme backpressure to bound memory.
      this.buffer.shift();
    }
    this.buffer.push(record);
    if (this.buffer.length >= MAX_BUFFER_SIZE / 2) {
      void this.flush();
    }
  }

  async flush(): Promise<void> {
    if (this.flushing || this.buffer.length === 0) {
      return;
    }
    this.flushing = true;
    const batch = this.buffer;
    this.buffer = [];
    try {
      await this.sink(batch);
    } catch {
      // Aggregation failures must never crash the application.
    } finally {
      this.flushing = false;
    }
  }
}

const defaultSink = (records: LogRecord[]): void => {
  // Default sink: emit to stdout as newline-delimited JSON. A production
  // deployment swaps this out for a network transport (e.g. log shipper).
  for (const record of records) {
    process.stdout.write(`${JSON.stringify(record)}\n`);
  }
};

export const logAggregationWriter: LogAggregationWriter = new BufferedLogWriter(defaultSink);

const contextStorage = new AsyncLocalStorage<LogContext>();

const SERVICE_NAME = process.env.SERVICE_NAME ?? 'backend';
const ENVIRONMENT = process.env.NODE_ENV ?? 'development';
const isDev = ENVIRONMENT !== 'production';

const pinoLogger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  base: undefined,
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label) => ({ level: label }),
  },
  ...(isDev && {
    transport: { target: 'pino-pretty', options: { colorize: true } },
  }),
});

function currentContext(): LogContext {
  return contextStorage.getStore() ?? {};
}

function serializeError(err: unknown): LogRecord['error'] | undefined {
  if (err instanceof Error) {
    return { name: err.name, message: err.message, stack: err.stack };
  }
  if (err !== undefined && err !== null) {
    return { name: 'Error', message: String(err) };
  }
  return undefined;
}

function buildRecord(
  level: string,
  message: string,
  context: LogContext,
  error?: unknown,
): LogRecord {
  const merged = { ...currentContext(), ...context };
  const { requestId, traceId, spanId, ...rest } = merged;
  const record: LogRecord = {
    timestamp: new Date().toISOString(),
    level,
    service: SERVICE_NAME,
    environment: ENVIRONMENT,
    requestId: requestId ?? null,
    traceId: traceId ?? null,
    spanId: spanId ?? null,
    message,
  };
  if (Object.keys(rest).length > 0) {
    record.context = rest;
  }
  const serializedError = serializeError(error);
  if (serializedError) {
    record.error = serializedError;
  }
  return record;
}

function emit(level: string, message: string, context: LogContext, error?: unknown): void {
  const record = buildRecord(level, message, context, error);
  // Forward to aggregation without awaiting (non-blocking).
  logAggregationWriter.write(record);
  // Emit locally through pino for console/pretty output.
  const pinoLevel = level as pino.Level;
  if (typeof pinoLogger[pinoLevel] === 'function') {
    pinoLogger[pinoLevel](record, message);
  } else {
    pinoLogger.info(record, message);
  }
}

export interface Logger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext, error?: unknown): void;
  child(context: LogContext): Logger;
}

function createLogger(boundContext: LogContext = {}): Logger {
  return {
    debug(message, context = {}) {
      emit('debug', message, { ...boundContext, ...context });
    },
    info(message, context = {}) {
      emit('info', message, { ...boundContext, ...context });
    },
    warn(message, context = {}) {
      emit('warn', message, { ...boundContext, ...context });
    },
    error(message, context = {}, error) {
      emit('error', message, { ...boundContext, ...context }, error);
    },
    child(context) {
      return createLogger({ ...boundContext, ...context });
    },
  };
}

export const logger: Logger = createLogger();

/**
 * Run a function with the given logging context bound via AsyncLocalStorage.
 * All log records emitted within the callback automatically inherit the
 * request/trace/span identifiers.
 */
export function runWithLogContext<T>(context: LogContext, fn: () => T): T {
  return contextStorage.run(context, fn);
}

export async function flushLogs(): Promise<void> {
  await logAggregationWriter.flush();
}

export default logger;