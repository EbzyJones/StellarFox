import { createHash, randomUUID } from 'crypto';
import { EventEmitter } from 'events';

/**
 * Structured log levels used across the aggregation service.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'critical';

/**
 * Categories of security events emitted by the IDS/IPS and zero-trust layers.
 */
export type SecurityEventCategory =
  | 'anomalous_traffic'
  | 'ddos'
  | 'brute_force'
  | 'sql_injection'
  | 'xss_attempt'
  | 'unusual_api_pattern'
  | 'geographic_anomaly'
  | 'device_fingerprint_mismatch'
  | 'access_decision'
  | 'policy_violation'
  | 'authentication'
  | 'authorization';

/**
 * Prevention actions that may be taken in response to a detection.
 */
export type PreventionAction =
  | 'rate_limit'
  | 'ip_block'
  | 'captcha_challenge'
  | 'account_lockout'
  | 'waf_rule_applied'
  | 'session_revoked'
  | 'request_denied'
  | 'none';

/**
 * Zero-trust access decision outcomes.
 */
export type AccessDecision = 'allow' | 'deny' | 'challenge' | 'step_up_auth';

/**
 * Severity assigned to a security event.
 */
export type SecuritySeverity = 'low' | 'medium' | 'high' | 'critical';

/**
 * A single immutable audit record. Once created, records are frozen and
 * chained to the previous record via a hash to detect tampering.
 */
export interface AuditRecord {
  readonly id: string;
  readonly timestamp: string;
  readonly sequence: number;
  readonly category: SecurityEventCategory | 'access_audit' | 'system';
  readonly level: LogLevel;
  readonly message: string;
  readonly source: string;
  readonly actor?: string;
  readonly subject?: string;
  readonly ip?: string;
  readonly geo?: { country?: string; region?: string; city?: string };
  readonly deviceFingerprint?: string;
  readonly resource?: string;
  readonly action?: PreventionAction | string;
  readonly decision?: AccessDecision;
  readonly severity?: SecuritySeverity;
  readonly detectionLatencyMs?: number;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly previousHash: string;
  readonly hash: string;
}

/**
 * Input accepted when emitting a security event.
 */
export interface SecurityEventInput {
  category: SecurityEventCategory;
  level?: LogLevel;
  message: string;
  source?: string;
  actor?: string;
  subject?: string;
  ip?: string;
  geo?: { country?: string; region?: string; city?: string };
  deviceFingerprint?: string;
  resource?: string;
  action?: PreventionAction;
  severity?: SecuritySeverity;
  detectionLatencyMs?: number;
  metadata?: Record<string, unknown>;
}

/**
 * Input accepted when emitting a zero-trust access audit event.
 */
export interface AccessAuditInput {
  actor: string;
  subject?: string;
  resource: string;
  decision: AccessDecision;
  reason?: string;
  ip?: string;
  geo?: { country?: string; region?: string; city?: string };
  deviceFingerprint?: string;
  policy?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Sink that receives finalized audit records. Sinks must be append-only.
 */
export interface AuditSink {
  write(record: AuditRecord): void | Promise<void>;
}

const GENESIS_HASH = '0'.repeat(64);

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

function computeHash(payload: Omit<AuditRecord, 'hash'>): string {
  return createHash('sha256').update(stableStringify(payload)).digest('hex');
}

/**
 * In-memory append-only sink useful for tests and as a fallback when no
 * external sink is configured.
 */
export class MemoryAuditSink implements AuditSink {
  private readonly records: AuditRecord[] = [];

  write(record: AuditRecord): void {
    this.records.push(record);
  }

  getRecords(): readonly AuditRecord[] {
    return this.records;
  }

  clear(): void {
    this.records.length = 0;
  }
}

/**
 * Log aggregation service with immutable, hash-chained audit logging for
 * security detections, prevention actions, and zero-trust access decisions.
 */
export class LogAggregationService extends EventEmitter {
  private readonly sinks: AuditSink[] = [];
  private sequence = 0;
  private lastHash: string = GENESIS_HASH;
  private readonly buffer: AuditRecord[] = [];
  private readonly maxBufferSize: number;

  constructor(options: { sinks?: AuditSink[]; maxBufferSize?: number } = {}) {
    super();
    this.maxBufferSize = options.maxBufferSize ?? 10000;
    if (options.sinks) {
      this.sinks.push(...options.sinks);
    }
  }

  addSink(sink: AuditSink): void {
    this.sinks.push(sink);
  }

  /**
   * Emit a structured security event (IDS/IPS detection or prevention action).
   */
  logSecurityEvent(input: SecurityEventInput): AuditRecord {
    const level: LogLevel =
      input.level ??
      (input.severity === 'critical'
        ? 'critical'
        : input.severity === 'high'
          ? 'error'
          : input.severity === 'medium'
            ? 'warn'
            : 'info');

    return this.append({
      category: input.category,
      level,
      message: input.message,
      source: input.source ?? 'ids',
      actor: input.actor,
      subject: input.subject,
      ip: input.ip,
      geo: input.geo,
      deviceFingerprint: input.deviceFingerprint,
      resource: input.resource,
      action: input.action,
      severity: input.severity,
      detectionLatencyMs: input.detectionLatencyMs,
      metadata: input.metadata,
    });
  }

  /**
   * Emit a zero-trust access decision audit event. Every access attempt,
   * allowed or denied, must be recorded.
   */
  logAccessDecision(input: AccessAuditInput): AuditRecord {
    const level: LogLevel =
      input.decision === 'deny'
        ? 'warn'
        : input.decision === 'challenge' || input.decision === 'step_up_auth'
          ? 'info'
          : 'info';

    return this.append({
      category: 'access_audit',
      level,
      message: input.reason ?? `Access ${input.decision} for ${input.resource}`,
      source: 'zero-trust',
      actor: input.actor,
      subject: input.subject,
      ip: input.ip,
      geo: input.geo,
      deviceFingerprint: input.deviceFingerprint,
      resource: input.resource,
      decision: input.decision,
      metadata: input.policy ? { ...input.metadata, policy: input.policy } : input.metadata,
    });
  }

  /**
   * Emit a generic system log entry (non-security).
   */
  logSystem(level: LogLevel, message: string, metadata?: Record<string, unknown>): AuditRecord {
    return this.append({
      category: 'system',
      level,
      message,
      source: 'system',
      metadata,
    });
  }

  /**
   * Retrieve buffered records (most recent first when limit provided).
   */
  getRecentRecords(limit?: number): readonly AuditRecord[] {
    if (limit === undefined) {
      return [...this.buffer];
    }
    return this.buffer.slice(-limit);
  }

  /**
   * Verify the integrity of the hash chain across buffered records.
   */
  verifyChain(): boolean {
    let previous = GENESIS_HASH;
    for (const record of this.buffer) {
      if (record.previousHash !== previous) {
        return false;
      }
      const { hash, ...rest } = record;
      if (computeHash(rest) !== hash) {
        return false;
      }
      previous = hash;
    }
    return true;
  }

  private append(
    partial: Omit<AuditRecord, 'id' | 'timestamp' | 'sequence' | 'previousHash' | 'hash'>,
  ): AuditRecord {
    const sequence = ++this.sequence;
    const base: Omit<AuditRecord, 'hash'> = {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      sequence,
      ...partial,
      previousHash: this.lastHash,
    };

    const hash = computeHash(base);
    const record: AuditRecord = Object.freeze({ ...base, hash });
    this.lastHash = hash;

    this.buffer.push(record);
    if (this.buffer.length > this.maxBufferSize) {
      this.buffer.shift();
    }

    for (const sink of this.sinks) {
      try {
        const result = sink.write(record);
        if (result && typeof (result as Promise<void>).catch === 'function') {
          (result as Promise<void>).catch((err) => {
            this.emit('sinkError', err, record);
          });
        }
      } catch (err) {
        this.emit('sinkError', err, record);
      }
    }

    this.emit('record', record);
    return record;
  }
}

/**
 * Default singleton instance for application-wide use.
 */
export const logAggregationService = new LogAggregationService({
  sinks: [new MemoryAuditSink()],
});

export default logAggregationService;
</｜｜DSML｜｜ parameter>
</｜｜DSML｜｜ invoke>
</｜｜DSML｜｜ calls>