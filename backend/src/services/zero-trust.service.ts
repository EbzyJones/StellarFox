import crypto from 'crypto';
import { EventEmitter } from 'events';

/**
 * Zero-Trust Network Architecture Service
 *
 * Implements:
 *  - Service identities (SPIFFE-like IDs) with key material
 *  - Short-lived signed service-to-service tokens (HMAC-SHA256, JWT-like)
 *  - mTLS / TLS enforcement helpers
 *  - Per-request ABAC least-privilege evaluation
 *  - Continuous access monitoring (anomaly detection, rate tracking)
 *  - Immutable access audit logging (hash-chained)
 */

export interface ServiceIdentity {
  serviceId: string;
  spiffeId: string;
  namespace: string;
  publicKey: string;
  createdAt: number;
  rotatedAt: number;
  expiresAt: number;
  revoked: boolean;
}

export interface ServiceTokenPayload {
  iss: string;
  sub: string;
  aud: string;
  iat: number;
  exp: number;
  jti: string;
  scopes: string[];
  method?: string;
  path?: string;
}

export interface AccessRequest {
  subject: string; // serviceId or user id
  subjectType: 'service' | 'user';
  action: string; // e.g. 'read', 'write', 'delete'
  resource: string; // e.g. 'orders:123'
  resourceType: string; // e.g. 'order'
  attributes: Record<string, string | number | boolean>;
  sourceIp?: string;
  method?: string;
  path?: string;
  timestamp?: number;
}

export interface PolicyRule {
  id: string;
  effect: 'allow' | 'deny';
  subjects: string[]; // serviceIds, user ids, or '*'
  actions: string[]; // action names or '*'
  resourceTypes: string[]; // resource types or '*'
  conditions?: Array<{
    attribute: string;
    operator: 'eq' | 'neq' | 'in' | 'notIn' | 'gt' | 'lt' | 'exists';
    value?: string | number | boolean | Array<string | number>;
  }>;
  priority: number;
}

export interface AccessDecision {
  allowed: boolean;
  reason: string;
  matchedPolicy?: string;
  evaluatedAt: number;
  requestId: string;
}

export interface AuditEntry {
  id: string;
  timestamp: number;
  requestId: string;
  subject: string;
  subjectType: string;
  action: string;
  resource: string;
  resourceType: string;
  allowed: boolean;
  reason: string;
  sourceIp?: string;
  method?: string;
  path?: string;
  previousHash: string;
  hash: string;
}

export interface MonitoringAlert {
  id: string;
  timestamp: number;
  type: 'rate_limit' | 'denied_burst' | 'unusual_access' | 'token_reuse' | 'revoked_identity';
  severity: 'low' | 'medium' | 'high' | 'critical';
  subject: string;
  message: string;
  details: Record<string, unknown>;
}

export interface ZeroTrustConfig {
  tokenTtlSeconds: number;
  identityTtlSeconds: number;
  maxRequestsPerMinute: number;
  maxDeniedPerMinute: number;
  clockSkewSeconds: number;
  requireTls: boolean;
  auditRetentionEntries: number;
}

const DEFAULT_CONFIG: ZeroTrustConfig = {
  tokenTtlSeconds: 300,
  identityTtlSeconds: 86400,
  maxRequestsPerMinute: 600,
  maxDeniedPerMinute: 30,
  clockSkewSeconds: 30,
  requireTls: true,
  auditRetentionEntries: 100000,
};

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4));
  return Buffer.from(padded + pad, 'base64');
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export class ZeroTrustService extends EventEmitter {
  private readonly config: ZeroTrustConfig;
  private readonly signingKey: Buffer;
  private readonly identities = new Map<string, ServiceIdentity>();
  private readonly policies: PolicyRule[] = [];
  private readonly auditLog: AuditEntry[] = [];
  private readonly usedTokenIds = new Map<string, number>();
  private readonly requestCounters = new Map<string, number[]>();
  private readonly deniedCounters = new Map<string, number[]>();
  private readonly accessPatterns = new Map<string, Set<string>>();
  private lastAuditHash = 'GENESIS';

  constructor(config: Partial<ZeroTrustConfig> = {}, signingKey?: Buffer) {
    super();
    this.config = { ...DEFAULT_CONFIG, ...config };
    // Signing key must be provided by caller (e.g. from secret manager).
    // Fallback generates an ephemeral per-process key for dev/test only.
    this.signingKey = signingKey ?? crypto.randomBytes(32);
  }

  // ---------------------------------------------------------------------------
  // Service identities
  // ---------------------------------------------------------------------------

  registerServiceIdentity(params: {
    serviceId: string;
    namespace?: string;
    publicKey?: string;
  }): ServiceIdentity {
    const namespace = params.namespace ?? 'default';
    const now = Date.now();
    const identity: ServiceIdentity = {
      serviceId: params.serviceId,
      spiffeId: `spiffe://trust-domain/${namespace}/${params.serviceId}`,
      namespace,
      publicKey: params.publicKey ?? crypto.randomBytes(32).toString('base64'),
      createdAt: now,
      rotatedAt: now,
      expiresAt: now + this.config.identityTtlSeconds * 1000,
      revoked: false,
    };
    this.identities.set(params.serviceId, identity);
    this.emit('identity:registered', identity);
    return identity;
  }

  getServiceIdentity(serviceId: string): ServiceIdentity | undefined {
    return this.identities.get(serviceId);
  }

  rotateServiceIdentity(serviceId: string): ServiceIdentity {
    const existing = this.identities.get(serviceId);
    if (!existing) {
      throw new Error(`Unknown service identity: ${serviceId}`);
    }
    const now = Date.now();
    const rotated: ServiceIdentity = {
      ...existing,
      publicKey: crypto.randomBytes(32).toString('base64'),
      rotatedAt: now,
      expiresAt: now + this.config.identityTtlSeconds * 1000,
      revoked: false,
    };
    this.identities.set(serviceId, rotated);
    this.emit('identity:rotated', rotated);
    return rotated;
  }

  revokeServiceIdentity(serviceId: string): boolean {
    const existing = this.identities.get(serviceId);
    if (!existing) return false;
    existing.revoked = true;
    this.identities.set(serviceId, existing);
    this.emit('identity:revoked', existing);
    return true;
  }

  isIdentityValid(serviceId: string): boolean {
    const identity = this.identities.get(serviceId);
    if (!identity) return false;
    if (identity.revoked) return false;
    return identity.expiresAt > Date.now();
  }

  // ---------------------------------------------------------------------------
  // Short-lived signed service-to-service tokens
  // ---------------------------------------------------------------------------

  issueServiceToken(params: {
    subject: string;
    audience: string;
    scopes: string[];
    method?: string;
    path?: string;
    ttlSeconds?: number;
  }): string {
    if (!this.isIdentityValid(params.subject)) {
      throw new Error(`Cannot issue token for invalid or revoked identity: ${params.subject}`);
    }
    const now = Math.floor(Date.now() / 1000);
    const ttl = params.ttlSeconds ?? this.config.tokenTtlSeconds;
    const payload: ServiceTokenPayload = {
      iss: 'zero-trust-service',
      sub: params.subject,
      aud: params.audience,
      iat: now,
      exp: now + ttl,
      jti: crypto.randomUUID(),
      scopes: params.scopes,
      method: params.method,
      path: params.path,
    };
    const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const body = base64UrlEncode(JSON.stringify(payload));
    const signature = this.sign(`${header}.${body}`);
    return `${header}.${body}.${signature}`;
  }

  verifyServiceToken(
    token: string,
    expectedAudience?: string,
  ): { valid: boolean; payload?: ServiceTokenPayload; reason?: string } {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return { valid: false, reason: 'malformed_token' };
      const [header, body, signature] = parts;
      const expectedSig = this.sign(`${header}.${body}`);
      if (!timingSafeEqualStr(signature, expectedSig)) {
        return { valid: false, reason: 'invalid_signature' };
      }
      const payload = JSON.parse(base64UrlDecode(body).toString('utf8')) as ServiceTokenPayload;
      const now = Math.floor(Date.now() / 1000);
      if (payload.exp + this.config.clockSkewSeconds < now) {
        return { valid: false, reason: 'token_expired' };
      }
      if (payload.iat - this.config.clockSkewSeconds > now) {
        return { valid: false, reason: 'token_not_yet_valid' };
      }
      if (expectedAudience && payload.aud !== expectedAudience) {
        return { valid: false, reason: 'audience_mismatch' };
      }
      if (!this.isIdentityValid(payload.sub)) {
        this.recordAlert({
          type: 'revoked_identity',
          severity: 'high',
          subject: payload.sub,
          message: 'Token presented for revoked or expired identity',
          details: { jti: payload.jti },
        });
        return { valid: false, reason: 'identity_revoked_or_expired' };
      }
      // Replay protection: jti must be single-use
      const existing = this.usedTokenIds.get(payload.jti);
      if (existing !== undefined) {
        this.recordAlert({
          type: 'token_reuse',
          severity: 'high',
          subject: payload.sub,
          message: 'Service token replay detected',
          details: { jti: payload.jti },
        });
        return { valid: false, reason: 'token_replay' };
      }
      this.usedTokenIds.set(payload.jti, payload.exp);
      this.pruneUsedTokens(now);
      return { valid: true, payload };
    } catch {
      return { valid: false, reason: 'verification_error' };
    }
  }

  private sign(data: string): string {
    return base64UrlEncode(crypto.createHmac('sha256', this.signingKey).update(data).digest());
  }

  private pruneUsedTokens(nowSeconds: number): void {
    for (const [jti, exp] of this.usedTokenIds) {
      if (exp + this.config.clockSkewSeconds < nowSeconds) {
        this.usedTokenIds.delete(jti);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // mTLS / TLS enforcement helpers
  // ---------------------------------------------------------------------------

  /**
   * Validates transport security for an incoming request.
   * In production, `requireTls` should always be true.
   */
  enforceTransportSecurity(params: {
    tlsVersion?: string;
    clientCertVerified?: boolean;
    clientCertSubject?: string;
    expectedSubject?: string;
  }): { ok: boolean; reason?: string } {
    if (!this.config.requireTls) return { ok: true };
    if (!params.tlsVersion) {
      return { ok: false, reason: 'tls_required' };
    }
    const allowed = ['TLSv1.2', 'TLSv1.3'];
    if (!allowed.includes(params.tlsVersion)) {
      return { ok: false, reason: 'tls_version_unsupported' };
    }
    if (!params.clientCertVerified) {
      return { ok: false, reason: 'mtls_client_cert_required' };
    }
    if (params.expectedSubject && params.clientCertSubject !== params.expectedSubject) {
      return { ok: false, reason: 'mtls_subject_mismatch' };
    }
    return { ok: true };
  }

  /**
   * Returns TLS server options enforcing mTLS.
   */
  getMtlsServerOptions(params: {
    cert: string | Buffer;
    key: string | Buffer;
    ca: string | Buffer;
  }): {
    cert: string | Buffer;
    key: string | Buffer;
    ca: string | Buffer;
    requestCert: boolean;
    rejectUnauthorized: boolean;
    minVersion: 'TLSv1.2';
  } {
    return {
      cert: params.cert,
      key: params.key,
      ca: params.ca,
      requestCert: true,
      rejectUnauthorized: true,
      minVersion: 'TLSv1.2',
    };
  }

  // ---------------------------------------------------------------------------
  // ABAC policy management & evaluation
  // ---------------------------------------------------------------------------

  addPolicy(rule: PolicyRule): void {
    this.policies.push(rule);
    this.policies.sort((a, b) => b.priority - a.priority);
    this.emit('policy:added', rule);
  }

  removePolicy(policyId: string): boolean {
    const idx = this.policies.findIndex((p) => p.id === policyId);
    if (idx === -1) return false;
    this.policies.splice(idx, 1);
    return true;
  }

  listPolicies(): PolicyRule[] {
    return [...this.policies];
  }

  evaluateAccess(request: AccessRequest): AccessDecision {
    const requestId = crypto.randomUUID();
    const timestamp = request.timestamp ?? Date.now();

    // 1. Rate limiting / continuous monitoring
    const rateCheck = this.checkRateLimits(request.subject, timestamp);
    if (!rateCheck.ok) {
      const decision: AccessDecision = {
        allowed: false,
        reason: rateCheck.reason ?? 'rate_limited',
        evaluatedAt: timestamp,
        requestId,
      };
      this.audit(request, decision);
      return decision;
    }

    // 2. Identity validity for service subjects
    if (request.subjectType === 'service' && !this.isIdentityValid(request.subject)) {
      const decision: AccessDecision = {
        allowed: false,
        reason: 'invalid_service_identity',
        evaluatedAt: timestamp,
        requestId,
      };
      this.audit(request, decision);
      return decision;
    }

    // 3. Default deny; evaluate policies by priority
    let matched: PolicyRule | undefined;
    for (const policy of this.policies) {
      if (this.policyMatches(policy, request)) {
        matched = policy;
        break;
      }
    }

    let decision: AccessDecision;
    if (!matched) {
      decision = {
        allowed: false,
        reason: 'default_deny',
        evaluatedAt: timestamp,
        requestId,
      };
    } else if (matched.effect === 'deny') {
      decision = {
        allowed: false,
        reason: 'explicit_deny',
        matchedPolicy: matched.id,
        evaluatedAt: timestamp,
        requestId,
      };
    } else {
      decision = {
        allowed: true,
        reason: 'policy_allow',
        matchedPolicy: matched.id,
        evaluatedAt: timestamp,
        requestId,
      };
    }

    // 4. Continuous monitoring: track access patterns
    this.trackAccessPattern(request, decision);
    if (!decision.allowed) {
      this.recordDenied(request.subject, timestamp);
    }

    // 5. Immutable audit
    this.audit(request, decision);

    return decision;
  }

  private policyMatches(policy: PolicyRule, request: AccessRequest): boolean {
    const subjectMatch =
      policy.subjects.includes('*') || policy.subjects.includes(request.subject);
    if (!subjectMatch) return false;

    const actionMatch =
      policy.actions.includes('*') || policy.actions.includes(request.action);
    if (!actionMatch) return false;

    const resourceMatch =
      policy.resourceTypes.includes('*') || policy.resourceTypes.includes(request.resourceType);
    if (!resourceMatch) return false;

    if (policy.conditions && policy.conditions.length > 0) {
      for (const cond of policy.conditions) {
        if (!this.evaluateCondition(cond, request.attributes)) return false;
      }
    }
    return true;
  }

  private evaluateCondition(
    cond: NonNullable<PolicyRule['conditions']>[number],
    attributes: Record<string, string | number | boolean>,
  ): boolean {
    const actual = attributes[cond.attribute];
    switch (cond.operator) {
      case 'exists':
        return actual !== undefined;
      case 'eq':
        return actual === cond.value;
      case 'neq':
        return actual !== cond.value;
      case 'in':
        return Array.isArray(cond.value) && cond.value.includes(actual as string | number);
      case 'notIn':
        return Array.isArray(cond.value) && !cond.value.includes(actual as string | number);
      case 'gt':
        return typeof actual === 'number' && typeof cond.value === 'number' && actual > cond.value;
      case 'lt':
        return typeof actual === 'number' && typeof cond.value === 'number' && actual < cond.value;
      default:
        return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Continuous monitoring
  // ---------------------------------------------------------------------------

  private checkRateLimits(subject: string, timestamp: number): { ok: boolean; reason?: string } {
    const windowMs = 60_000;
    const cutoff = timestamp - windowMs;

    const reqs = (this.requestCounters.get(subject) ?? []).filter((t) => t > cutoff);
    reqs.push(timestamp);
    this.requestCounters.set(subject, reqs);
    if (reqs.length > this.config.maxRequestsPerMinute) {
      this.recordAlert({
        type: 'rate_limit',
        severity: 'medium',
        subject,
        message: `Request rate exceeded: ${reqs.length}/min`,
        details: { count: reqs.length, limit: this.config.maxRequestsPerMinute },
      });
      return { ok: false, reason: 'rate_limit_exceeded' };
    }

    const denied = (this.deniedCounters.get(subject) ?? []).filter((t) => t > cutoff);
    this.deniedCounters.set(subject, denied);
    if (denied.length > this.config.maxDeniedPerMinute) {
      return { ok: false, reason: 'denied_burst' };
    }
    return { ok: true };
  }

  private recordDenied(subject: string, timestamp: number): void {
    const cutoff = timestamp - 60_000;
    const denied = (this.deniedCounters.get(subject) ?? []).filter((t) => t > cutoff);
    denied.push(timestamp);
    this.deniedCounters.set(subject, denied);
    if (denied.length === this.config.maxDeniedPerMinute + 1) {
      this.recordAlert({
        type: 'denied_burst',
        severity: 'high',
        subject,
        message: `Denied access burst detected: ${denied.length}/min`,
        details: { count: denied.length },
      });
    }
  }

  private trackAccessPattern(request: AccessRequest, decision: AccessDecision): void {
    if (!decision.allowed) return;
    const key = `${request.subject}:${request.action}`;
    const resources = this.accessPatterns.get(key) ?? new Set<string>();
    const isNew = !resources.has(request.resourceType);
    resources.add(request.resourceType);
    this.accessPatterns.set(key, resources);
    if (isNew && resources.size > 1) {
      this.recordAlert({
        type: 'unusual_access',
        severity: 'low',
        subject: request.subject,
        message: `New resource type accessed: ${request.resourceType}`,
        details: { action: request.action, resourceType: request.resourceType },
      });
    }
  }

  private recordAlert(alert: Omit<MonitoringAlert, 'id' | 'timestamp'>): MonitoringAlert {
    const full: MonitoringAlert = {
      ...alert,
      id: crypto.randomUUID(),
      timestamp: Date.now(),
    };
    this.emit('monitoring:alert', full);
    return full;
  }

  // ---------------------------------------------------------------------------
  // Immutable access audit logging (hash-chained)
  // ---------------------------------------------------------------------------

  private audit(request: AccessRequest, decision: AccessDecision): AuditEntry {
    const entryBase = {
      id: crypto.randomUUID(),
      timestamp: decision.evaluatedAt,
      requestId: decision.requestId,
      subject: request.subject,
      subjectType: request.subjectType,
      action: request.action,
      resource: request.resource,
      resourceType: request.resourceType,
      allowed: decision.allowed,
      reason: decision.reason,
      sourceIp: request.sourceIp,
      method: request.method,
      path: request.path,
      previousHash: this.lastAuditHash,
    };
    const hash = crypto
      .createHash('sha256')
      .update(JSON.stringify(entryBase))
      .digest('hex');
    const entry: AuditEntry = { ...entryBase, hash };
    this.lastAuditHash = hash;
    this.auditLog.push(entry);
    if (this.auditLog.length > this.config.auditRetentionEntries) {
      this.auditLog.splice(0, this.auditLog.length - this.config.auditRetentionEntries);
    }
    this.emit('audit:entry', entry);
    return entry;
  }

  getAuditLog(filter?: {
    subject?: string;
    allowed?: boolean;
    since?: number;
    limit?: number;
  }): AuditEntry[] {
    let entries = this.auditLog;
    if (filter?.subject) entries = entries.filter((e) => e.subject === filter.subject);
    if (filter?.allowed !== undefined) entries = entries.filter((e) => e.allowed === filter.allowed);
    if (filter?.since !== undefined) entries = entries.filter((e) => e.timestamp >= filter.since!);
    if (filter?.limit !== undefined) entries = entries.slice(-filter.limit);
    return [...entries];
  }

  /**
   * Verifies the integrity of the hash-chained audit log.
   */
  verifyAuditChain(): { valid: boolean; brokenAt?: string } {
    let prev = 'GENESIS';
    for (const entry of this.auditLog) {
      if (entry.previousHash !== prev) {
        return { valid: false, brokenAt: entry.id };
      }
      const { hash, ...rest } = entry;
      const expected = crypto.createHash('sha256').update(JSON.stringify(rest)).digest('hex');
      if (expected !== hash) {
        return { valid: false, brokenAt: entry.id };
      }
      prev = hash;
    }
    return { valid: true };
  }

  // ---------------------------------------------------------------------------
  // Convenience: full zero-trust request gate
  // ---------------------------------------------------------------------------

  authorizeRequest(params: {
    token?: string;
    expectedAudience?: string;
    transport: {
      tlsVersion?: string;
      clientCertVerified?: boolean;
      clientCertSubject?: string;
      expectedSubject?: string;
    };
    request: Omit<AccessRequest, 'subjectType'> & { subjectType?: 'service' | 'user' };
  }): AccessDecision {
    const transport = this.enforceTransportSecurity(params.transport);
    if (!transport.ok) {
      const decision: AccessDecision = {
        allowed: false,
        reason: transport.reason ?? 'transport_security_failed',
        evaluatedAt: Date.now(),
        requestId: crypto.randomUUID(),
      };
      this.audit(
        {
          ...params.request,
          subjectType: params.request.subjectType ?? 'service',
        },
        decision,
      );
      return decision;
    }

    if (params.token) {
      const verified = this.verifyServiceToken(params.token, params.expectedAudience);
      if (!verified.valid || !verified.payload) {
        const decision: AccessDecision = {
          allowed: false,
          reason: verified.reason ?? 'invalid_token',
          evaluatedAt: Date.now(),
          requestId: crypto.randomUUID(),
        };
        this.audit(
          {
            ...params.request,
            subjectType: params.request.subjectType ?? 'service',
          },
          decision,
        );
        return decision;
      }
      // Enforce token scope binding to method/path when present
      if (verified.payload.method && params.request.method &&
          verified.payload.method !== params.request.method) {
        const decision: AccessDecision = {
          allowed: false,
          reason: 'token_method_mismatch',
          evaluatedAt: Date.now(),
          requestId: crypto.randomUUID(),
        };
        this.audit(
          {
            ...params.request,
            subjectType: params.request.subjectType ?? 'service',
          },
          decision,
        );
        return decision;
      }
      if (verified.payload.path && params.request.path &&
          verified.payload.path !== params.request.path) {
        const decision: AccessDecision = {
          allowed: false,
          reason: 'token_path_mismatch',
          evaluatedAt: Date.now(),
          requestId: crypto.randomUUID(),
        };
        this.audit(
          {
            ...params.request,
            subjectType: params.request.subjectType ?? 'service',
          },
          decision,
        );
        return decision;
      }
    }

    return this.evaluateAccess({
      ...params.request,
      subjectType: params.request.subjectType ?? 'service',
    });
  }
}

export default ZeroTrustService;