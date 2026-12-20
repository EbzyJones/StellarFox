import pino from 'pino';

const isDev = process.env.NODE_ENV !== 'production';

export type LogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal';

export interface LogEntry {
  level: LogLevel;
  time: number;
  service: string;
  msg: string;
  [key: string]: unknown;
}

export interface LogQuery {
  level?: LogLevel;
  service?: string;
  from?: number;
  to?: number;
  text?: string;
  limit?: number;
}

/**
 * Security event categories emitted by the logger and consumed by the
 * audit service (#538). Every security-relevant action must be logged.
 */
export type SecurityEventCategory =
  | 'auth'
  | 'authorization'
  | 'data_access'
  | 'data_modification'
  | 'admin_action'
  | 'policy_change'
  | 'api_key_operation'
  | 'key_management';

export interface SecurityEvent {
  category: SecurityEventCategory;
  action: string;
  actor?: string;
  target?: string;
  outcome: 'success' | 'failure' | 'denied';
  ip?: string;
  requestId?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Keys whose values are always redacted before a log record leaves the
 * process. Matching is case-insensitive and applied recursively.
 */
const REDACTED_KEYS = [
  'password',
  'passwd',
  'secret',
  'token',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'apikey',
  'api_key',
  'authorization',
  'cookie',
  'set-cookie',
  'privatekey',
  'private_key',
  'credential',
  'credentials',
  'ssn',
  'socialsecuritynumber',
  'creditcard',
  'cardnumber',
  'cvv',
  'cvc',
  'iban',
  'bankaccount',
  'accountnumber',
  'email',
  'phone',
  'phonenumber',
  'address',
  'dateofbirth',
  'dob',
  'passport',
  'nationalid',
];

const REDACTED_KEY_SET = new Set(REDACTED_KEYS);

const REDACTED_VALUE = '[REDACTED]';

// Patterns that catch secrets/PII embedded in free-form strings.
const VALUE_PATTERNS: RegExp[] = [
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, // email
  /\b(?:\d[ -]*?){13,19}\b/g, // card-like digit sequences
  /\b\d{3}-\d{2}-\d{4}\b/g, // SSN-like
  /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, // bearer tokens
  /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{8,}\b/g, // payment API keys
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, // GitHub tokens
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, // Slack tokens
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, // JWTs
];

function redactString(value: string): string {
  let out = value;
  for (const pattern of VALUE_PATTERNS) {
    out = out.replace(pattern, REDACTED_VALUE);
  }
  return out;
}

function isRedactedKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[-_\s]/g, '');
  if (REDACTED_KEY_SET.has(key.toLowerCase()) || REDACTED_KEY_SET.has(normalized)) {
    return true;
  }
  return (
    normalized.includes('password') ||
    normalized.includes('secret') ||
    normalized.includes('token') ||
    normalized.includes('apikey') ||
    normalized.includes('privatekey') ||
    normalized.includes('credential')
  );
}

/**
 * Recursively redacts secrets, tokens, keys and PII from a log payload.
 * Handles circular references and depth limits defensively.
 */
export function redact(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value;
  if (depth > 8) return '[TRUNCATED]';

  if (typeof value === 'string') return redactString(value);
  if (typeof value !== 'object') return value;

  if (seen.has(value as object)) return '[CIRCULAR]';
  seen.add(value as object);

  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1, seen));
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
      stack: isDev ? redactString(value.stack ?? '') : undefined,
    };
  }

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    out[key] = isRedactedKey(key) ? REDACTED_VALUE : redact(val, depth + 1, seen);
  }
  return out;
}

const SERVICE_NAME = process.env.SERVICE_NAME ?? 'stellarfox-backend';
const MAX_BUFFER = Number(process.env.LOG_AGGREGATION_BUFFER ?? 1000);

/**
 * Centralized in-memory log aggregation sink. Services forward their log
 * entries here so logs are collected in one place and can be searched and
 * filtered without scattering them across processes.
 */
export class LogAggregator {
  private readonly entries: LogEntry[] = [];

  ingest(entry: LogEntry): void {
    const safe = redact(entry) as LogEntry;
    this.entries.push(safe);
    if (this.entries.length > MAX_BUFFER) {
      this.entries.splice(0, this.entries.length - MAX_BUFFER);
    }
  }

  search(query: LogQuery = {}): LogEntry[] {
    const { level, service, from, to, text, limit } = query;
    const needle = text?.toLowerCase();

    const results = this.entries.filter((entry) => {
      if (level && entry.level !== level) return false;
      if (service && entry.service !== service) return false;
      if (from !== undefined && entry.time < from) return false;
      if (to !== undefined && entry.time > to) return false;
      if (needle && !entry.msg.toLowerCase().includes(needle)) return false;
      return true;
    });

    return limit !== undefined ? results.slice(-limit) : results;
  }

  clear(): void {
    this.entries.length = 0;
  }
}

export const logAggregator = new LogAggregator();

/**
 * Sink for structured security events. The audit service registers a
 * consumer here so every security event is persisted to the immutable
 * audit log (#538).
 */
export type SecurityEventSink = (event: SecurityEvent & { time: number; service: string }) => void;

const securityEventSinks: SecurityEventSink[] = [];

export function registerSecurityEventSink(sink: SecurityEventSink): () => void {
  securityEventSinks.push(sink);
  return () => {
    const idx = securityEventSinks.indexOf(sink);
    if (idx >= 0) securityEventSinks.splice(idx, 1);
  };
}

/**
 * Emits a structured security event. The event is redacted, logged at
 * info/warn level and forwarded to every registered audit sink.
 */
export function logSecurityEvent(event: SecurityEvent): void {
  const safeEvent = redact(event) as SecurityEvent;
  const record = {
    ...safeEvent,
    time: Date.now(),
    service: SERVICE_NAME,
  };

  const level: LogLevel = safeEvent.outcome === 'success' ? 'info' : 'warn';
  logger[level]({ securityEvent: record }, `security:${safeEvent.category}:${safeEvent.action}`);

  for (const sink of securityEventSinks) {
    try {
      sink(record);
    } catch {
      // A failing audit sink must never break the request path.
    }
  }
}

const baseLogger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  base: { service: SERVICE_NAME },
  redact: {
    paths: [
      'password',
      '*.password',
      '*.token',
      '*.secret',
      '*.apiKey',
      '*.authorization',
      'req.headers.authorization',
      'req.headers.cookie',
      '*.email',
      '*.ssn',
      '*.creditCard',
    ],
    censor: REDACTED_VALUE,
  },
  ...(isDev && {
    transport: { target: 'pino-pretty', options: { colorize: true } },
  }),
});
>

/**
 * Forwards a pino log record to the aggregation sink so logs from every
 * service end up centralized and searchable.
 */
function forwardToAggregator(obj: Record<string, unknown>): void {
  const level = (obj.level as LogLevel) ?? 'info';
  const time = typeof obj.time === 'number' ? obj.time : Date.now();
  const service = (obj.service as string) ?? SERVICE_NAME;
  const msg = typeof obj.msg === 'string' ? obj.msg : '';
  logAggregator.ingest({ ...obj, level, time, service, msg });
}

const forwardHook = (obj: Record<string, unknown>): void => forwardToAggregator(obj);

// Wire existing logger output to the aggregator via pino hooks.
export const logger = pino(
  {
    level: process.env.LOG_LEVEL ?? 'info',
    base: { service: SERVICE_NAME },
    redact: {
      paths: [
        'password',
        '*.password',
        '*.token',
        '*.secret',
        '*.apiKey',
        '*.authorization',
        'req.headers.authorization',
        'req.headers.cookie',
        '*.email',
        '*.ssn',
        '*.creditCard',
      ],
      censor: REDACTED_VALUE,
    },
    hooks: { logMethod: (args, method) => method.apply(baseLogger, args) },
    ...(isDev && {
      transport: { target: 'pino-pretty', options: { colorize: true } },
    }),
  },
  pino.multistream([
    { stream: process.stdout },
    {
      write(line: string): void {
        try {
          forwardHook(JSON.parse(line));
        } catch {
          // ignore non-JSON lines
        }
      },
    },
  ]),
);
