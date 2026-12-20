import { EventEmitter } from 'events';
import { createHash, randomUUID } from 'crypto';
import { logger } from '../utils/logger';

/**
 * Audit event categories required for compliance (#538).
 */
export type AuditCategory =
  | 'authentication'
  | 'authorization'
  | 'data_access'
  | 'data_modification'
  | 'admin_action'
  | 'policy_change'
  | 'api_key_operation'
  | 'security';

export type AuditOutcome = 'success' | 'failure' | 'denied' | 'error';

export interface AuditEvent {
  /** Unique identifier for the audit record. */
  id: string;
  /** ISO-8601 timestamp of when the event occurred. */
  timestamp: string;
  /** Category of the security-relevant event. */
  category: AuditCategory;
  /** Action performed, e.g. "user.login", "api_key.create". */
  action: string;
  /** Outcome of the action. */
  outcome: AuditOutcome;
  /** Actor who performed the action (user id, service name, etc.). */
  actorId?: string;
  actorType?: 'user' | 'service' | 'system' | 'anonymous';
  /** Target resource affected by the action. */
  resourceType?: string;
  resourceId?: string;
  /** Tenant/organization scope for multi-tenant isolation. */
  tenantId?: string;
  /** Request correlation identifiers. */
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
  /** Additional redacted metadata. */
  metadata?: Record<string, unknown>;
  /** Severity for alerting and retention prioritization. */
  severity?: 'low' | 'medium' | 'high' | 'critical';
  /** Hash chain fields for tamper-evidence. */
  previousHash?: string;
  hash?: string;
}

export interface AuditSink {
  /** Persist an immutable audit record. Must be append-only. */
  write(event: AuditEvent): Promise<void>;
  /** Query audit records. */
  query?(filter: AuditQueryFilter): Promise<AuditEvent[]>;
}

export interface AuditQueryFilter {
  category?: AuditCategory;
  action?: string;
  actorId?: string;
  resourceType?: string;
  resourceId?: string;
  tenantId?: string;
  outcome?: AuditOutcome;
  from?: string;
  to?: string;
  limit?: number;
}

/**
 * Keys whose values must never be persisted in audit logs.
 */
const SENSITIVE_KEY_PATTERN =
  /(password|passwd|pwd|secret|token|authorization|cookie|session|api[_-]?key|private[_-]?key|credential|ssn|social[_-]?security|credit[_-]?card|card[_-]?number|cvv|cvc|pin|passport|driver[_-]?license|bank[_-]?account|routing[_-]?number|tax[_-]?id|dob|date[_-]?of[_-]?birth|email|phone|address|full[_-]?name|first[_-]?name|last[_-]?name)/i;

const REDACTED = '[REDACTED]';

/**
 * Patterns for free-form strings that may contain secrets or PII.
 */
const SENSITIVE_VALUE_PATTERNS: Array<{ pattern: RegExp; replacement: string }> = [
  // Bearer / Basic auth headers
  { pattern: /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, replacement: '$1 [REDACTED]' },
  // JWT-like tokens
  { pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, replacement: REDACTED },
  // Email addresses
  { pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, replacement: REDACTED },
  // Credit-card-like sequences (13-19 digits, optional separators)
  { pattern: /\b(?:\d[ -]*?){13,19}\b/g, replacement: REDACTED },
  // US SSN-like sequences
  { pattern: /\b\d{3}-\d{2}-\d{4}\b/g, replacement: REDACTED },
  // Phone numbers (simple international/national forms)
  { pattern: /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/g, replacement: REDACTED },
  // AWS-style access key ids
  { pattern: /\bAKIA[0-9A-Z]{16}\b/g, replacement: REDACTED },
  // Generic long hex/base64 secrets assigned inline
  { pattern: /\b(secret|token|password|apikey|api_key)\s*[:=]\s*["']?[^\s"',;]{6,}["']?/gi, replacement: '$1=' + REDACTED },
];

/**
 * Recursively redact sensitive keys and values from arbitrary metadata.
 */
export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 8) {
    return REDACTED;
  }
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    let out = value;
    for (const { pattern, replacement } of SENSITIVE_VALUE_PATTERNS) {
      out = out.replace(pattern, replacement);
    }
    return out;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        result[key] = REDACTED;
      } else {
        result[key] = redactValue(val, depth + 1);
      }
    }
    return result;
  }
  return String(value);
}

/**
 * Redact sensitive fields from an audit event before persistence.
 */
export function redactAuditEvent(event: AuditEvent): AuditEvent {
  const redacted: AuditEvent = { ...event };
  if (redacted.metadata) {
    redacted.metadata = redactValue(redacted.metadata) as Record<string, unknown>;
  }
  if (redacted.userAgent) {
    redacted.userAgent = redactValue(redacted.userAgent) as string;
  }
  if (redacted.ipAddress) {
    redacted.ipAddress = redactValue(redacted.ipAddress) as string;
  }
  return redacted;
}

/**
 * Compute a tamper-evidence hash chaining this event to the previous one.
 */
export function computeEventHash(event: AuditEvent, previousHash?: string): string {
  const payload = {
    id: event.id,
    timestamp: event.timestamp,
    category: event.category,
    action: event.action,
    outcome: event.outcome,
    actorId: event.actorId,
    actorType: event.actorType,
    resourceType: event.resourceType,
    resourceId: event.resourceId,
    tenantId: event.tenantId,
    requestId: event.requestId,
    ipAddress: event.ipAddress,
    userAgent: event.userAgent,
    metadata: event.metadata,
    severity: event.severity,
    previousHash: previousHash ?? null,
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

/**
 * Default in-memory sink used when no persistent sink is configured.
 * Append-only; records are frozen to prevent mutation.
 */
export class InMemoryAuditSink implements AuditSink {
  private readonly records: AuditEvent[] = [];

  async write(event: AuditEvent): Promise<void> {
    this.records.push(Object.freeze({ ...event }));
  }

  async query(filter: AuditQueryFilter): Promise<AuditEvent[]> {
    return this.records.filter((record) => {
      if (filter.category && record.category !== filter.category) return false;
      if (filter.action && record.action !== filter.action) return false;
      if (filter.actorId && record.actorId !== filter.actorId) return false;
      if (filter.resourceType && record.resourceType !== filter.resourceType) return false;
      if (filter.resourceId && record.resourceId !== filter.resourceId) return false;
      if (filter.tenantId && record.tenantId !== filter.tenantId) return false;
      if (filter.outcome && record.outcome !== filter.outcome) return false;
      if (filter.from && record.timestamp < filter.from) return false;
      if (filter.to && record.timestamp > filter.to) return false;
      return true;
    }).slice(0, filter.limit ?? 1000);
  }
}

/**
 * Maps logger event names / levels to audit categories.
 */
const CATEGORY_HINTS: Array<{ pattern: RegExp; category: AuditCategory }> = [
  { pattern: /(login|logout|signin|signout|auth|mfa|otp|password|session)/i, category: 'authentication' },
  { pattern: /(permission|role|access|forbidden|unauthori[sz]ed|rbac|acl)/i, category: 'authorization' },
  { pattern: /(api[_-]?key|apikey|key[_-]?rotat|key[_-]?revok|key[_-]?creat)/i, category: 'api_key_operation' },
  { pattern: /(policy|consent|gdpr|retention|compliance)/i, category: 'policy_change' },
  { pattern: /(admin|impersonat|config|setting|feature[_-]?flag)/i, category: 'admin_action' },
  { pattern: /(delete|update|create|modify|write|patch|insert)/i, category: 'data_modification' },
  { pattern: /(read|view|export|download|list|query|fetch)/i, category: 'data_access' },
];

const SECURITY_LEVELS = new Set(['warn', 'error', 'fatal', 'audit', 'security']);

export interface AuditServiceOptions {
  sink?: AuditSink;
  /** Maximum buffered events before flushing. */
  batchSize?: number;
  /** Flush interval in milliseconds. */
  flushIntervalMs?: number;
  /** Retention period in years (default 7+). */
  retentionYears?: number;
}

/**
 * AuditService normalizes security-relevant events, redacts secrets/PII,
 * chains hashes for tamper evidence, and forwards to an immutable sink.
 */
export class AuditService extends EventEmitter {
  private readonly sink: AuditSink;
  private readonly batchSize: number;
  private readonly flushIntervalMs: number;
  private readonly retentionYears: number;
  private buffer: AuditEvent[] = [];
  private lastHash?: string;
  private flushTimer?: NodeJS.Timeout;
  private flushing = false;

  constructor(options: AuditServiceOptions = {}) {
    super();
    this.sink = options.sink ?? new InMemoryAuditSink();
    this.batchSize = options.batchSize ?? 50;
    this.flushIntervalMs = options.flushIntervalMs ?? 1000;
    this.retentionYears = options.retentionYears ?? 7;
    this.startFlushTimer();
  }

  getRetentionYears(): number {
    return this.retentionYears;
  }

  /**
   * Record a fully-formed audit event.
   */
  async record(input: Partial<AuditEvent> & { category: AuditCategory; action: string; outcome: AuditOutcome }): Promise<AuditEvent> {
    const event: AuditEvent = {
      id: input.id ?? randomUUID(),
      timestamp: input.timestamp ?? new Date().toISOString(),
      category: input.category,
      action: input.action,
      outcome: input.outcome,
      actorId: input.actorId,
      actorType: input.actorType ?? 'system',
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      tenantId: input.tenantId,
      requestId: input.requestId,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      metadata: input.metadata,
      severity: input.severity ?? this.inferSeverity(input.category, input.outcome),
    };

    const redacted = redactAuditEvent(event);
    redacted.previousHash = this.lastHash;
    redacted.hash = computeEventHash(redacted, this.lastHash);
    this.lastHash = redacted.hash;

    this.buffer.push(redacted);
    this.emit('recorded', redacted);

    if (this.buffer.length >= this.batchSize) {
      await this.flush();
    }
    return redacted;
  }

  /**
   * Normalize a logger event into an audit event and record it.
   */
  async recordFromLogger(logEvent: {
    level?: string;
    message?: string;
    event?: string;
    category?: AuditCategory;
    action?: string;
    outcome?: AuditOutcome;
    actorId?: string;
    actorType?: AuditEvent['actorType'];
    resourceType?: string;
    resourceId?: string;
    tenantId?: string;
    requestId?: string;
    ipAddress?: string;
    userAgent?: string;
    metadata?: Record<string, unknown>;
    severity?: AuditEvent['severity'];
  }): Promise<AuditEvent | null> {
    const level = (logEvent.level ?? 'info').toLowerCase();
    const action = logEvent.action ?? logEvent.event ?? logEvent.message ?? 'unknown';
    const category = logEvent.category ?? this.inferCategory(action, level);

    if (!category) {
      return null;
    }

    const outcome: AuditOutcome =
      logEvent.outcome ??
      (level === 'error' || level === 'fatal'
        ? 'error'
        : /denied|forbidden|unauthori[sz]ed/i.test(action)
          ? 'denied'
          : /fail/i.test(action)
            ? 'failure'
            : 'success');

    return this.record({
      category,
      action,
      outcome,
      actorId: logEvent.actorId,
      actorType: logEvent.actorType,
      resourceType: logEvent.resourceType,
      resourceId: logEvent.resourceId,
      tenantId: logEvent.tenantId,
      requestId: logEvent.requestId,
      ipAddress: logEvent.ipAddress,
      userAgent: logEvent.userAgent,
      metadata: logEvent.metadata,
      severity: logEvent.severity,
    });
  }

  /**
   * Flush buffered events to the immutable sink.
   */
  async flush(): Promise<void> {
    if (this.flushing || this.buffer.length === 0) {
      return;
    }
    this.flushing = true;
    const batch = this.buffer;
    this.buffer = [];
    try {
      for (const event of batch) {
        await this.sink.write(event);
      }
      this.emit('flushed', batch.length);
    } catch (err) {
      // Re-queue failed events to avoid data loss; preserve order.
      this.buffer = batch.concat(this.buffer);
      this.emit('error', err);
      logger.error('Failed to flush audit events', { error: (err as Error).message });
    } finally {
      this.flushing = false;
    }
  }

  /**
   * Query persisted audit records.
   */
  async query(filter: AuditQueryFilter): Promise<AuditEvent[]> {
    await this.flush();
    if (!this.sink.query) {
      return [];
    }
    return this.sink.query(filter);
  }

  /**
   * Stop background flushing and flush remaining events.
   */
  async shutdown(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = undefined;
    }
    await this.flush();
  }

  private startFlushTimer(): void {
    this.flushTimer = setInterval(() => {
      void this.flush();
    }, this.flushIntervalMs);
    if (typeof this.flushTimer.unref === 'function') {
      this.flushTimer.unref();
    }
  }

  private inferCategory(action: string, level: string): AuditCategory | null {
    for (const { pattern, category } of CATEGORY_HINTS) {
      if (pattern.test(action)) {
        return category;
      }
    }
    if (SECURITY_LEVELS.has(level)) {
      return 'security';
    }
    return null;
  }

  private inferSeverity(category: AuditCategory, outcome: AuditOutcome): AuditEvent['severity'] {
    if (outcome === 'error' || outcome === 'denied') {
      return category === 'authentication' || category === 'authorization' ? 'high' : 'medium';
    }
    if (category === 'policy_change' || category === 'api_key_operation') {
      return 'high';
    }
    if (category === 'admin_action') {
      return 'medium';
    }
    return 'low';
  }
}

/**
 * Singleton audit service wired into the log aggregation pipeline.
 */
export const auditService = new AuditService();

/**
 * Attach the audit service to the application logger so security-relevant
 * events emitted through the logger are normalized and forwarded to the
 * immutable audit store.
 */
export function wireAuditLogging(targetLogger: typeof logger = logger): void {
  const emitter = targetLogger as unknown as EventEmitter;
  if (typeof emitter.on !== 'function') {
    return;
  }

  emitter.on('log', (entry: Record<string, unknown>) => {
    void auditService.recordFromLogger(entry as Parameters<AuditService['recordFromLogger']>[0]);
  });

  // Also listen for dedicated security event channels if present.
  emitter.on('security', (entry: Record<string, unknown>) => {
    void auditService.recordFromLogger({
      ...(entry as Parameters<AuditService['recordFromLogger']>[0]),
      level: 'security',
    });
  });

  emitter.on('audit', (entry: Record<string, unknown>) => {
    void auditService.recordFromLogger(entry as Parameters<AuditService['recordFromLogger']>[0]);
  });
}

// Wire automatically on module load.
wireAuditLogging();

export default auditService;