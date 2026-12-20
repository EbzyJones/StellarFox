import { createHash, randomUUID } from 'crypto';
import { Pool, PoolClient } from 'pg';

/**
 * Audit logging service.
 *
 * Provides an immutable, append-only audit trail with hash-chain tamper
 * evidence, a typed event catalog, a queryable API with filtering and
 * pagination, and retention/archival handling for 7+ years of compliance data.
 *
 * Design notes:
 *  - Every security-relevant event MUST be recorded. Failures to persist an
 *    audit event are surfaced to the caller (never silently dropped).
 *  - Each row stores `prev_hash` and `hash`, where
 *    `hash = sha256(prev_hash + canonical_payload)`. This forms a per-stream
 *    hash chain that makes tampering detectable.
 *  - The table is append-only: UPDATE/DELETE are blocked by triggers (see
 *    migration). Retention archival moves rows to cold storage rather than
 *    deleting them.
 */

// ---------------------------------------------------------------------------
// Event catalog
// ---------------------------------------------------------------------------

export const AUDIT_CATEGORIES = [
  'authentication',
  'authorization',
  'data_access',
  'data_modification',
  'admin_action',
  'policy_change',
  'api_key',
] as const;

export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

export const AUDIT_OUTCOMES = ['success', 'failure', 'denied', 'error'] as const;
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

export const AUDIT_SEVERITIES = ['info', 'warning', 'critical'] as const;
export type AuditSeverity = (typeof AUDIT_SEVERITIES)[number];

/**
 * Typed event catalog. Each entry maps to a category and default severity so
 * callers cannot accidentally omit classification.
 */
export const AUDIT_EVENTS = {
  // Authentication
  AUTH_LOGIN_SUCCESS: { category: 'authentication', severity: 'info' },
  AUTH_LOGIN_FAILURE: { category: 'authentication', severity: 'warning' },
  AUTH_LOGOUT: { category: 'authentication', severity: 'info' },
  AUTH_TOKEN_REFRESH: { category: 'authentication', severity: 'info' },
  AUTH_TOKEN_REVOKED: { category: 'authentication', severity: 'warning' },
  AUTH_PASSWORD_CHANGED: { category: 'authentication', severity: 'warning' },
  AUTH_PASSWORD_RESET_REQUESTED: { category: 'authentication', severity: 'info' },
  AUTH_PASSWORD_RESET_COMPLETED: { category: 'authentication', severity: 'warning' },
  AUTH_MFA_ENABLED: { category: 'authentication', severity: 'info' },
  AUTH_MFA_DISABLED: { category: 'authentication', severity: 'warning' },
  AUTH_MFA_CHALLENGE_FAILED: { category: 'authentication', severity: 'warning' },
  AUTH_SESSION_CREATED: { category: 'authentication', severity: 'info' },
  AUTH_SESSION_TERMINATED: { category: 'authentication', severity: 'info' },
  AUTH_ACCOUNT_LOCKED: { category: 'authentication', severity: 'critical' },
  AUTH_ACCOUNT_UNLOCKED: { category: 'authentication', severity: 'warning' },

  // Authorization
  AUTHZ_ACCESS_GRANTED: { category: 'authorization', severity: 'info' },
  AUTHZ_ACCESS_DENIED: { category: 'authorization', severity: 'warning' },
  AUTHZ_ROLE_ASSIGNED: { category: 'authorization', severity: 'warning' },
  AUTHZ_ROLE_REVOKED: { category: 'authorization', severity: 'warning' },
  AUTHZ_PERMISSION_GRANTED: { category: 'authorization', severity: 'warning' },
  AUTHZ_PERMISSION_REVOKED: { category: 'authorization', severity: 'warning' },
  AUTHZ_PRIVILEGE_ESCALATION_ATTEMPT: { category: 'authorization', severity: 'critical' },

  // Data access
  DATA_READ: { category: 'data_access', severity: 'info' },
  DATA_EXPORT: { category: 'data_access', severity: 'warning' },
  DATA_BULK_READ: { category: 'data_access', severity: 'warning' },
  DATA_SEARCH: { category: 'data_access', severity: 'info' },

  // Data modification
  DATA_CREATED: { category: 'data_modification', severity: 'info' },
  DATA_UPDATED: { category: 'data_modification', severity: 'info' },
  DATA_DELETED: { category: 'data_modification', severity: 'warning' },
  DATA_BULK_MODIFIED: { category: 'data_modification', severity: 'warning' },
  DATA_IMPORTED: { category: 'data_modification', severity: 'warning' },

  // Admin actions
  ADMIN_USER_CREATED: { category: 'admin_action', severity: 'warning' },
  ADMIN_USER_DELETED: { category: 'admin_action', severity: 'critical' },
  ADMIN_USER_SUSPENDED: { category: 'admin_action', severity: 'warning' },
  ADMIN_USER_REINSTATED: { category: 'admin_action', severity: 'warning' },
  ADMIN_CONFIG_CHANGED: { category: 'admin_action', severity: 'critical' },
  ADMIN_FEATURE_FLAG_CHANGED: { category: 'admin_action', severity: 'warning' },
  ADMIN_IMPERSONATION_STARTED: { category: 'admin_action', severity: 'critical' },
  ADMIN_IMPERSONATION_ENDED: { category: 'admin_action', severity: 'warning' },
  ADMIN_MAINTENANCE_MODE_TOGGLED: { category: 'admin_action', severity: 'warning' },

  // Policy changes
  POLICY_CREATED: { category: 'policy_change', severity: 'warning' },
  POLICY_UPDATED: { category: 'policy_change', severity: 'warning' },
  POLICY_DELETED: { category: 'policy_change', severity: 'critical' },
  POLICY_ACTIVATED: { category: 'policy_change', severity: 'warning' },
  POLICY_DEACTIVATED: { category: 'policy_change', severity: 'warning' },
  POLICY_EVALUATED: { category: 'policy_change', severity: 'info' },

  // API key operations
  API_KEY_CREATED: { category: 'api_key', severity: 'warning' },
  API_KEY_ROTATED: { category: 'api_key', severity: 'warning' },
  API_KEY_REVOKED: { category: 'api_key', severity: 'critical' },
  API_KEY_USED: { category: 'api_key', severity: 'info' },
  API_KEY_USAGE_DENIED: { category: 'api_key', severity: 'warning' },
  API_KEY_SCOPE_CHANGED: { category: 'api_key', severity: 'warning' },
} as const satisfies Record<string, { category: AuditCategory; severity: AuditSeverity }>;

export type AuditEventType = keyof typeof AUDIT_EVENTS;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AuditActor {
  /** Internal user id, service id, or 'system' / 'anonymous'. */
  id: string;
  type: 'user' | 'service' | 'api_key' | 'system' | 'anonymous';
  email?: string;
  role?: string;
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
  sessionId?: string;
}

export interface AuditTarget {
  type: string;
  id: string;
  name?: string;
}

export interface AuditEventInput {
  eventType: AuditEventType;
  outcome?: AuditOutcome;
  severity?: AuditSeverity;
  actor: AuditActor;
  target?: AuditTarget;
  /** Structured, non-sensitive details about the event. */
  metadata?: Record<string, unknown>;
  /** Tenant/organization scope for multi-tenant isolation. */
  tenantId?: string;
  /** Optional explicit timestamp (defaults to now). */
  timestamp?: Date;
}

export interface AuditEventRecord {
  id: string;
  sequence: number;
  eventType: AuditEventType;
  category: AuditCategory;
  outcome: AuditOutcome;
  severity: AuditSeverity;
  actor: AuditActor;
  target: AuditTarget | null;
  metadata: Record<string, unknown>;
  tenantId: string | null;
  timestamp: Date;
  prevHash: string;
  hash: string;
}

export interface AuditQueryFilters {
  eventType?: AuditEventType | AuditEventType[];
  category?: AuditCategory | AuditCategory[];
  outcome?: AuditOutcome | AuditOutcome[];
  severity?: AuditSeverity | AuditSeverity[];
  actorId?: string;
  actorType?: AuditActor['type'];
  targetType?: string;
  targetId?: string;
  tenantId?: string;
  requestId?: string;
  /** Inclusive lower bound. */
  from?: Date;
  /** Exclusive upper bound. */
  to?: Date;
  /** Free-text search over metadata (JSONB). */
  search?: string;
}

export interface AuditQueryOptions {
  filters?: AuditQueryFilters;
  /** Max rows per page. Defaults to 100, capped at 1000. */
  limit?: number;
  /** Opaque cursor from a previous page's `nextCursor`. */
  cursor?: string;
  /** Sort direction on timestamp. Defaults to 'desc'. */
  order?: 'asc' | 'desc';
}

export interface AuditQueryResult {
  events: AuditEventRecord[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface AuditChainVerification {
  valid: boolean;
  checked: number;
  firstBrokenSequence: number | null;
  reason?: string;
}

export interface RetentionPolicy {
  /** Hot storage retention in days (queryable). Default 400 days (>1 year). */
  hotRetentionDays: number;
  /** Total retention in days. Default 2557 days (~7 years). */
  totalRetentionDays: number;
  /** Batch size for archival jobs. */
  archiveBatchSize: number;
}

export const DEFAULT_RETENTION_POLICY: RetentionPolicy = {
  hotRetentionDays: 400,
  totalRetentionDays: 2557, // 7 years + leap days
  archiveBatchSize: 1000,
};

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class AuditWriteError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = 'AuditWriteError';
  }
}

export class AuditQueryError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = 'AuditQueryError';
  }
}

// ---------------------------------------------------------------------------
// Canonicalization + hashing
// ---------------------------------------------------------------------------

/**
 * Deterministic JSON serialization with sorted keys so hashes are stable
 * regardless of property insertion order.
 */
export function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalize(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const parts = keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalize(obj[k])}`);
  return `{${parts.join(',')}}`;
}

export function computeEventHash(prevHash: string, payload: unknown): string {
  return createHash('sha256')
    .update(prevHash)
    .update('|')
    .update(canonicalize(payload))
    .digest('hex');
}

const GENESIS_HASH = '0'.repeat(64);

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export interface AuditServiceOptions {
  pool: Pool;
  retention?: Partial<RetentionPolicy>;
  /** Table name, defaults to `audit_events`. */
  tableName?: string;
  /** Optional logger for non-fatal diagnostics. */
  logger?: Pick<Console, 'error' | 'warn' | 'info'>;
}

export class AuditService {
  private readonly pool: Pool;
  private readonly retention: RetentionPolicy;
  private readonly table: string;
  private readonly logger: Pick<Console, 'error' | 'warn' | 'info'>;

  constructor(options: AuditServiceOptions) {
    this.pool = options.pool;
    this.retention = { ...DEFAULT_RETENTION_POLICY, ...options.retention };
    this.table = options.tableName ?? 'audit_events';
    this.logger = options.logger ?? console;
  }

  // -------------------------------------------------------------------------
  // Write path (append-only, hash-chained)
  // -------------------------------------------------------------------------

  /**
   * Record a single audit event. Throws `AuditWriteError` if persistence
   * fails — callers must not swallow this error.
   */
  async record(input: AuditEventInput): Promise<AuditEventRecord> {
    const events = await this.recordBatch([input]);
    return events[0];
  }

  /**
   * Record multiple events atomically within a single transaction, preserving
   * hash-chain ordering. Throws `AuditWriteError` on any failure.
   */
  async recordBatch(inputs: AuditEventInput[]): Promise<AuditEventRecord[]> {
    if (inputs.length === 0) return [];

    let client: PoolClient | undefined;
    try {
      client = await this.pool.connect();
      await client.query('BEGIN');

      // Serialize chain appends to guarantee a linear, gap-free chain.
      await client.query(
        `SELECT pg_advisory_xact_lock(hashtext($1))`,
        [`${this.table}:chain`],
      );

      const last = await client.query<{ sequence: string; hash: string }>(
        `SELECT sequence, hash FROM ${this.table} ORDER BY sequence DESC LIMIT 1`,
      );

      let prevHash = last.rows[0]?.hash ?? GENESIS_HASH;
      let sequence = last.rows[0] ? Number(last.rows[0].sequence) : 0;

      const results: AuditEventRecord[] = [];

      for (const input of inputs) {
        const catalog = AUDIT_EVENTS[input.eventType];
        if (!catalog) {
          throw new AuditWriteError(`Unknown audit event type: ${String(input.eventType)}`);
        }

        const timestamp = input.timestamp ?? new Date();
        const outcome: AuditOutcome = input.outcome ?? 'success';
        const severity: AuditSeverity = input.severity ?? catalog.severity;
        const metadata = input.metadata ?? {};
        const target = input.target ?? null;
        const tenantId = input.tenantId ?? null;

        sequence += 1;
        const id = randomUUID();

        const payload = {
          id,
          sequence,
          eventType: input.eventType,
          category: catalog.category,
          outcome,
          severity,
          actor: input.actor,
          target,
          metadata,
          tenantId,
          timestamp: timestamp.toISOString(),
        };

        const hash = computeEventHash(prevHash, payload);

        await client.query(
          `INSERT INTO ${this.table} (
             id, sequence, event_type, category, outcome, severity,
             actor_id, actor_type, actor_email, actor_role,
             actor_ip, actor_user_agent, actor_request_id, actor_session_id,
             target_type, target_id, target_name,
             metadata, tenant_id, timestamp,
             prev_hash, hash
           ) VALUES (
             $1, $2, $3, $4, $5, $6,
             $7, $8, $9, $10,
             $11, $12, $13, $14,
             $15, $16, $17,
             $18, $19, $20,
             $21, $22
           )`,
          [
            id,
            sequence,
            input.eventType,
            catalog.category,
            outcome,
            severity,
            input.actor.id,
            input.actor.type,
            input.actor.email ?? null,
            input.actor.role ?? null,
            input.actor.ipAddress ?? null,
            input.actor.userAgent ?? null,
            input.actor.requestId ?? null,
            input.actor.sessionId ?? null,
            target?.type ?? null,
            target?.id ?? null,
            target?.name ?? null,
            JSON.stringify(metadata),
            tenantId,
            timestamp.toISOString(),
            prevHash,
            hash,
          ],
        );

        const record: AuditEventRecord = {
          id,
          sequence,
          eventType: input.eventType,
          category: catalog.category,
          outcome,
          severity,
          actor: input.actor,
          target,
          metadata,
          tenantId,
          timestamp,
          prevHash,
          hash,
        };
        results.push(record);
        prevHash = hash;
      }

      await client.query('COMMIT');
      return results;
    } catch (err) {
      if (client) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackErr) {
          this.logger.error('[audit] rollback failed', rollbackErr);
        }
      }
      if (err instanceof AuditWriteError) throw err;
      throw new AuditWriteError(
        `Failed to persist ${inputs.length} audit event(s): ${
          err instanceof Error ? err.message : String(err)
        }`,
        err,
      );
    } finally {
      client?.release();
    }
  }

  /**
   * Fire-and-forget helper for call sites where awaiting is impractical.
   * Failures are logged loudly and re-emitted via the returned promise so
   * they are never silently dropped.
   */
  recordOrThrow(input: AuditEventInput): Promise<AuditEventRecord> {
    return this.record(input).catch((err) => {
      this.logger.error('[audit] CRITICAL: audit event write failed', {
        eventType: input.eventType,
        actorId: input.actor?.id,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    });
  }

  // -------------------------------------------------------------------------
  // Query path
  // -------------------------------------------------------------------------

  async query(options: AuditQueryOptions = {}): Promise<AuditQueryResult> {
    const limit = Math.min(Math.max(options.limit ?? 100, 1), 1000);
    const order = options.order === 'asc' ? 'ASC' : 'DESC';
    const filters = options.filters ?? {};

    const conditions: string[] = [];
    const params: unknown[] = [];
    const add = (sql: string, value: unknown) => {
      params.push(value);
      conditions.push(sql.replace('?', `$${params.length}`));
    };

    if (filters.eventType) {
      const list = Array.isArray(filters.eventType) ? filters.eventType : [filters.eventType];
      add(`event_type = ANY(?)`, list);
    }
    if (filters.category) {
      const list = Array.isArray(filters.category) ? filters.category : [filters.category];
      add(`category = ANY(?)`, list);
    }
    if (filters.outcome) {
      const list = Array.isArray(filters.outcome) ? filters.outcome : [filters.outcome];
      add(`outcome = ANY(?)`, list);
    }
    if (filters.severity) {
      const list = Array.isArray(filters.severity) ? filters.severity : [filters.severity];
      add(`severity = ANY(?)`, list);
    }
    if (filters.actorId) add(`actor_id = ?`, filters.actorId);
    if (filters.actorType) add(`actor_type = ?`, filters.actorType);
    if (filters.targetType) add(`target_type = ?`, filters.targetType);
    if (filters.targetId) add(`target_id = ?`, filters.targetId);
    if (filters.tenantId) add(`tenant_id = ?`, filters.tenantId);
    if (filters.requestId) add(`actor_request_id = ?`, filters.requestId);
    if (filters.from) add(`timestamp >= ?`, filters.from.toISOString());
    if (filters.to) add(`timestamp < ?`, filters.to.toISOString());
    if (filters.search) {
      add(`metadata::text ILIKE ?`, `%${filters.search}%`);
    }

    // Cursor encodes (timestamp, sequence) for stable keyset pagination.
    if (options.cursor) {
      const decoded = this.decodeCursor(options.cursor);
      if (order === 'DESC') {
        params.push(decoded.timestamp, decoded.sequence);
        conditions.push(
          `(timestamp, sequence) < ($${params.length - 1}::timestamptz, $${params.length}::bigint)`,
        );
      } else {
        params.push(decoded.timestamp, decoded.sequence);
        conditions.push(
          `(timestamp, sequence) > ($${params.length - 1}::timestamptz, $${params.length}::bigint)`,
        );
      }
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit + 1);

    const sql = `
      SELECT id, sequence, event_type, category, outcome, severity,
             actor_id, actor_type, actor_email, actor_role,
             actor_ip, actor_user_agent, actor_request_id, actor_session_id,
             target_type, target_id, target_name,
             metadata, tenant_id, timestamp, prev_hash, hash
      FROM ${this.table}
      ${where}
      ORDER BY timestamp ${order}, sequence ${order}
      LIMIT $${params.length}
    `;

    try {
      const res = await this.pool.query(sql, params);
      const rows = res.rows;
      const hasMore = rows.length > limit;
      const page = hasMore ? rows.slice(0, limit) : rows;
      const events = page.map((r) => this.mapRow(r));
      const last = events[events.length - 1];
      const nextCursor =
        hasMore && last ? this.encodeCursor(last.timestamp, last.sequence) : null;
      return { events, nextCursor, hasMore };
    } catch (err) {
      throw new AuditQueryError(
        `Audit query failed: ${err instanceof Error ? err.message : String(err)}`,
        err,
      );
    }
  }

  async getById(id: string): Promise<AuditEventRecord | null> {
    const res = await this.pool.query(
      `SELECT id, sequence, event_type, category, outcome, severity,
              actor_id, actor_type, actor_email, actor_role,
              actor_ip, actor_user_agent, actor_request_id, actor_session_id,
              target_type, target_id, target_name,
              metadata, tenant_id, timestamp, prev_hash, hash
       FROM ${this.table} WHERE id = $1`,
      [id],
    );
    return res.rows[0] ? this.mapRow(res.rows[0]) : null;
  }

  // -------------------------------------------------------------------------
  // Integrity verification
  // -------------------------------------------------------------------------

  /**
   * Verify the hash chain over a sequence range. Returns the first broken
   * sequence if tampering is detected.
   */
  async verifyChain(options: {
    fromSequence?: number;
    toSequence?: number;
    batchSize?: number;
  } = {}): Promise<AuditChainVerification> {
    const batchSize = Math.min(Math.max(options.batchSize ?? 1000, 1), 5000);
    let fromSequence = options.fromSequence ?? 1;
    const toSequence = options.toSequence ?? Number.MAX_SAFE_INTEGER;

    let expectedPrev: string | null = null;
    let checked = 0;

    // Seed expectedPrev from the row preceding the range, if any.
    if (fromSequence > 1) {
      const seed = await this.pool.query<{ hash: string }>(
        `SELECT hash FROM ${this.table} WHERE sequence < $1 ORDER BY sequence DESC LIMIT 1`,
        [fromSequence],
      );
      expectedPrev = seed.rows[0]?.hash ?? GENESIS_HASH;
    } else {
      expectedPrev = GENESIS_HASH;
    }

    while (fromSequence <= toSequence) {
      const res = await this.pool.query(
        `SELECT id, sequence, event_type, category, outcome, severity,
                actor_id, actor_type, actor_email, actor_role,
                actor_ip, actor_user_agent, actor_request_id, actor_session_id,
                target_type, target_id, target_name,
                metadata, tenant_id, timestamp, prev_hash, hash
         FROM ${this.table}
         WHERE sequence >= $1 AND sequence <= $2
         ORDER BY sequence ASC
         LIMIT $3`,
        [fromSequence, toSequence, batchSize],
      );

      if (res.rows.length === 0) break;

      for (const row of res.rows) {
        const record = this.mapRow(row);
        checked += 1;

        if (record.prevHash !== expectedPrev) {
          return {
            valid: false,
            checked,
            firstBrokenSequence: record.sequence,
            reason: 'prev_hash mismatch',
          };
        }

        const payload = {
          id: record.id,
          sequence: record.sequence,
          eventType: record.eventType,
          category: record.category,
          outcome: record.outcome,
          severity: record.severity,
          actor: record.actor,
          target: record.target,
          metadata: record.metadata,
          tenantId: record.tenantId,
          timestamp: record.timestamp.toISOString(),
        };
        const recomputed = computeEventHash(record.prevHash, payload);
        if (recomputed !== record.hash) {
          return {
            valid: false,
            checked,
            firstBrokenSequence: record.sequence,
            reason: 'hash mismatch',
          };
        }

        expectedPrev = record.hash;
      }

      const lastSeq = Number(res.rows[res.rows.length - 1].sequence);
      fromSequence = lastSeq + 1;
      if (res.rows.length < batchSize) break;
    }

    return { valid: true, checked, firstBrokenSequence: null };
  }

  // -------------------------------------------------------------------------
  // Retention & archival
  // -------------------------------------------------------------------------

  /**
   * Archive events older than the hot retention window into the archive table
   * and remove them from the hot table. Total retention is enforced by the
   * archive table's own retention job (7+ years).
   *
   * Returns counts of archived rows.
   */
  async runRetention(options: { now?: Date } = {}): Promise<{
    archived: number;
    purged: number;
  }> {
    const now = options.now ?? new Date();
    const hotCutoff = new Date(
      now.getTime() - this.retention.hotRetentionDays * 24 * 60 * 60 * 1000,
    );
    const totalCutoff = new Date(
      now.getTime() - this.retention.totalRetentionDays * 24 * 60 * 60 * 1000,
    );

    let archived = 0;
    let purged = 0;

    // Archive hot -> cold in batches.
    for (;;) {
      const res = await this.pool.query(
        `WITH moved AS (
           DELETE FROM ${this.table}
           WHERE id IN (
             SELECT id FROM ${this.table}
             WHERE timestamp < $1
             ORDER BY timestamp ASC
             LIMIT $2
           )
           RETURNING *
         )
         INSERT INTO ${this.table}_archive
         SELECT * FROM moved
         ON CONFLICT (id) DO NOTHING
         RETURNING id`,
        [hotCutoff.toISOString(), this.retention.archiveBatchSize],
      );
      archived += res.rowCount ?? 0;
      if ((res.rowCount ?? 0) < this.retention.archiveBatchSize) break;
    }

    // Purge archive rows beyond total retention (7+ years).
    for (;;) {
      const res = await this.pool.query(
        `WITH doomed AS (
           SELECT id FROM ${this.table}_archive
           WHERE timestamp < $1
           ORDER BY timestamp ASC
           LIMIT $2
         )
         DELETE FROM ${this.table}_archive
         WHERE id IN (SELECT id FROM doomed)
         RETURNING id`,
        [totalCutoff.toISOString(), this.retention.archiveBatchSize],
      );
      purged += res.rowCount ?? 0;
      if ((res.rowCount ?? 0) < this.retention.archiveBatchSize) break;
    }

    return { archived, purged };
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private encodeCursor(timestamp: Date, sequence: number): string {
    return Buffer.from(
      JSON.stringify({ t: timestamp.toISOString(), s: sequence }),
      'utf8',
    ).toString('base64url');
  }

  private decodeCursor(cursor: string): { timestamp: string; sequence: number } {
    try {
      const raw = Buffer.from(cursor, 'base64url').toString('utf8');
      const parsed = JSON.parse(raw) as { t?: string; s?: number };
      if (!parsed.t || typeof parsed.s !== 'number') {
        throw new Error('malformed cursor');
      }
      return { timestamp: parsed.t, sequence: parsed.s };
    } catch (err) {
      throw new AuditQueryError('Invalid pagination cursor', err);
    }
  }

  private mapRow(row: any): AuditEventRecord {
    return {
      id: row.id,
      sequence: Number(row.sequence),
      eventType: row.event_type as AuditEventType,
      category: row.category as AuditCategory,
      outcome: row.outcome as AuditOutcome,
      severity: row.severity as AuditSeverity,
      actor: {
        id: row.actor_id,
        type: row.actor_type as AuditActor['type'],
        email: row.actor_email ?? undefined,
        role: row.actor_role ?? undefined,
        ipAddress: row.actor_ip ?? undefined,
        userAgent: row.actor_user_agent ?? undefined,
        requestId: row.actor_request_id ?? undefined,
        sessionId: row.actor_session_id ?? undefined,
      },
      target: row.target_type
        ? {
            type: row.target_type,
            id: row.target_id,
            name: row.target_name ?? undefined,
          }
        : null,
      metadata:
        typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata ?? {},
      tenantId: row.tenant_id ?? null,
      timestamp: row.timestamp instanceof Date ? row.timestamp : new Date(row.timestamp),
      prevHash: row.prev_hash,
      hash: row.hash,
    };
  }
}

// ---------------------------------------------------------------------------
// Schema (reference DDL — applied by migration)
// ---------------------------------------------------------------------------

/**
 * Reference DDL for the audit tables. Kept here for documentation and for
 * environments that bootstrap schema from code.
 *
 * Indexes are chosen to keep queries over 1+ year of data under 1 second:
 *  - (timestamp DESC, sequence DESC) supports keyset pagination.
 *  - (actor_id, timestamp DESC) supports per-actor investigations.
 *  - (event_type, timestamp DESC) and (category, timestamp DESC) support
 *    catalog-driven dashboards.
 *  - (tenant_id, timestamp DESC) supports tenant-scoped queries.
 *  - (target_type, target_id, timestamp DESC) supports object history.
 *  - GIN on metadata supports free-text search.
 */
export const AUDIT_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS audit_events (
  id                UUID PRIMARY KEY,
  sequence          BIGINT NOT NULL UNIQUE,
  event_type        TEXT NOT NULL,
  category          TEXT NOT NULL,
  outcome           TEXT NOT NULL,
  severity          TEXT NOT NULL,
  actor_id          TEXT NOT NULL,
  actor_type        TEXT NOT NULL,
  actor_email       TEXT,
  actor_role        TEXT,
  actor_ip          TEXT,
  actor_user_agent  TEXT,
  actor_request_id  TEXT,
  actor_session_id  TEXT,
  target_type       TEXT,
  target_id         TEXT,
  target_name       TEXT,
  metadata          JSONB NOT NULL DEFAULT '{}'::jsonb,
  tenant_id         TEXT,
  timestamp         TIMESTAMPTZ NOT NULL,
  prev_hash         CHAR(64) NOT NULL,
  hash              CHAR(64) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_events_timestamp_seq
  ON audit_events (timestamp DESC, sequence DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_actor_ts
  ON audit_events (actor_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_event_type_ts
  ON audit_events (event_type, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_category_ts
  ON audit_events (category, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_tenant_ts
  ON audit_events (tenant_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_target_ts
  ON audit_events (target_type, target_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_request_id
  ON audit_events (actor_request_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_metadata_gin
  ON audit_events USING GIN (metadata);

CREATE TABLE IF NOT EXISTS audit_events_archive (
  LIKE audit_events INCLUDING DEFAULTS INCLUDING INDEXES
);
CREATE INDEX IF NOT EXISTS idx_audit_archive_timestamp
  ON audit_events_archive (timestamp DESC);

-- Enforce append-only semantics on the hot table.
CREATE OR REPLACE FUNCTION audit_events_block_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only; % is not permitted', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_events_no_update ON audit_events;
CREATE TRIGGER trg_audit_events_no_update
  BEFORE UPDATE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION audit_events_block_mutation();

DROP TRIGGER IF EXISTS trg_audit_events_no_delete ON audit_events;
CREATE TRIGGER trg_audit_events_no_delete
  BEFORE DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION audit_events_block_mutation();
`;

export default AuditService;