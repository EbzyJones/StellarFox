import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { logger } from '../utils/logger';

/**
 * Zero-Trust Network Architecture Middleware (#545)
 *
 * Implements:
 *  - Service-to-service authentication (signed service tokens)
 *  - Encrypted transport enforcement (HTTPS / TLS termination check)
 *  - ABAC least-privilege authorization on every request
 *  - Continuous monitoring: every access decision is recorded to the audit log
 */

export interface ZeroTrustConfig {
  /** Whether to require TLS for all requests. Defaults to true in production. */
  requireTls?: boolean;
  /** Whether to require a service token for service-to-service calls. */
  requireServiceToken?: boolean;
  /** Shared secret used to verify service tokens (HMAC-SHA256). */
  serviceTokenSecret?: string;
  /** Maximum age (ms) of a service token before it is rejected. */
  maxTokenAgeMs?: number;
  /** Header names used for service auth. */
  serviceIdHeader?: string;
  serviceTokenHeader?: string;
  /** Paths exempt from service-token checks (e.g. health probes). */
  exemptPaths?: string[];
}

export interface ServiceIdentity {
  serviceId: string;
  scopes: string[];
  issuedAt: number;
  expiresAt: number;
}

export interface AbacSubject {
  id: string;
  type: 'user' | 'service' | 'anonymous';
  roles: string[];
  scopes: string[];
  tenantId?: string;
  attributes: Record<string, unknown>;
}

export interface AbacResource {
  type: string;
  id?: string;
  tenantId?: string;
  ownerId?: string;
  attributes: Record<string, unknown>;
}

export interface AbacContext {
  ip: string;
  method: string;
  path: string;
  encrypted: boolean;
  timestamp: number;
}

export type AbacDecision = {
  allow: boolean;
  reason: string;
  policy?: string;
};

export interface AuditRecord {
  timestamp: string;
  requestId: string;
  subject: AbacSubject;
  resource: AbacResource;
  context: AbacContext;
  decision: AbacDecision;
  serviceIdentity?: ServiceIdentity;
}

export interface AuditSink {
  record(entry: AuditRecord): void | Promise<void>;
}

const DEFAULT_CONFIG: Required<ZeroTrustConfig> = {
  requireTls: process.env.NODE_ENV === 'production',
  requireServiceToken: false,
  serviceTokenSecret: process.env.ZERO_TRUST_SERVICE_SECRET || '',
  maxTokenAgeMs: 5 * 60 * 1000,
  serviceIdHeader: 'x-service-id',
  serviceTokenHeader: 'x-service-token',
  exemptPaths: ['/health', '/healthz', '/ready', '/metrics'],
};

/**
 * Default audit sink: structured log output. Can be replaced via
 * `setAuditSink` to forward to a persistent audit store.
 */
let auditSink: AuditSink = {
  record(entry: AuditRecord): void {
    logger.info('zero-trust.audit', {
      requestId: entry.requestId,
      subjectId: entry.subject.id,
      subjectType: entry.subject.type,
      resourceType: entry.resource.type,
      resourceId: entry.resource.id,
      method: entry.context.method,
      path: entry.context.path,
      ip: entry.context.ip,
      encrypted: entry.context.encrypted,
      allow: entry.decision.allow,
      reason: entry.decision.reason,
      policy: entry.decision.policy,
      serviceId: entry.serviceIdentity?.serviceId,
    });
  },
};

export function setAuditSink(sink: AuditSink): void {
  auditSink = sink;
}

/**
 * Constant-time string comparison to avoid timing side channels.
 */
function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Still perform a comparison to keep timing roughly constant.
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Sign a service token. Exposed for internal callers / tests.
 * Format: base64url(payload).base64url(hmac)
 */
export function signServiceToken(
  serviceId: string,
  scopes: string[],
  secret: string,
  ttlMs: number = DEFAULT_CONFIG.maxTokenAgeMs,
): string {
  const now = Date.now();
  const payload = {
    serviceId,
    scopes,
    issuedAt: now,
    expiresAt: now + ttlMs,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

/**
 * Verify a service token and return the decoded identity, or null if invalid.
 */
export function verifyServiceToken(
  token: string,
  secret: string,
  maxTokenAgeMs: number = DEFAULT_CONFIG.maxTokenAgeMs,
): ServiceIdentity | null {
  if (!token || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  if (!safeEqual(signature, expected)) return null;

  let payload: Partial<ServiceIdentity>;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (
    typeof payload.serviceId !== 'string' ||
    !Array.isArray(payload.scopes) ||
    typeof payload.issuedAt !== 'number' ||
    typeof payload.expiresAt !== 'number'
  ) {
    return null;
  }

  const now = Date.now();
  if (now > payload.expiresAt) return null;
  if (now - payload.issuedAt > maxTokenAgeMs) return null;

  return {
    serviceId: payload.serviceId,
    scopes: payload.scopes.filter((s): s is string => typeof s === 'string'),
    issuedAt: payload.issuedAt,
    expiresAt: payload.expiresAt,
  };
}

/**
 * Determine whether the request arrived over an encrypted transport.
 */
export function isEncryptedRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = (req.headers['x-forwarded-proto'] || '').toString().toLowerCase();
  if (proto === 'https') return true;
  // Direct TLS socket
  const socket = req.socket as { encrypted?: boolean } | undefined;
  if (socket && socket.encrypted === true) return true;
  return false;
}

/**
 * Extract the ABAC subject from the request. Populated by upstream auth
 * middleware (e.g. JWT verification) via `req.user` / `req.serviceIdentity`.
 */
function buildSubject(req: Request, serviceIdentity?: ServiceIdentity): AbacSubject {
  const anyReq = req as Request & {
    user?: {
      id?: string;
      roles?: string[];
      scopes?: string[];
      tenantId?: string;
      attributes?: Record<string, unknown>;
    };
  };

  if (serviceIdentity) {
    return {
      id: serviceIdentity.serviceId,
      type: 'service',
      roles: ['service'],
      scopes: serviceIdentity.scopes,
      attributes: { serviceId: serviceIdentity.serviceId },
    };
  }

  if (anyReq.user && anyReq.user.id) {
    return {
      id: anyReq.user.id,
      type: 'user',
      roles: Array.isArray(anyReq.user.roles) ? anyReq.user.roles : [],
      scopes: Array.isArray(anyReq.user.scopes) ? anyReq.user.scopes : [],
      tenantId: anyReq.user.tenantId,
      attributes: anyReq.user.attributes || {},
    };
  }

  return {
    id: 'anonymous',
    type: 'anonymous',
    roles: [],
    scopes: [],
    attributes: {},
  };
}

/**
 * Build the ABAC resource descriptor from the request path.
 */
function buildResource(req: Request): AbacResource {
  const segments = req.path.split('/').filter(Boolean);
  const type = segments[0] || 'root';
  const id = segments[1];
  const anyReq = req as Request & { params?: Record<string, string> };
  return {
    type,
    id: id || anyReq.params?.id,
    tenantId: (req.headers['x-tenant-id'] as string) || undefined,
    ownerId: undefined,
    attributes: {
      method: req.method,
    },
  };
}

/**
 * ABAC policy evaluation. Least-privilege by default: deny unless an explicit
 * rule grants access.
 */
export function evaluateAbac(
  subject: AbacSubject,
  resource: AbacResource,
  context: AbacContext,
): AbacDecision {
  // Anonymous subjects are denied everything except explicitly public resources.
  if (subject.type === 'anonymous') {
    return { allow: false, reason: 'anonymous subject denied', policy: 'default-deny' };
  }

  // Transport must be encrypted for any access.
  if (!context.encrypted) {
    return { allow: false, reason: 'unencrypted transport', policy: 'require-tls' };
  }

  // Tenant isolation: if both subject and resource carry a tenant, they must match.
  if (subject.tenantId && resource.tenantId && subject.tenantId !== resource.tenantId) {
    return { allow: false, reason: 'tenant mismatch', policy: 'tenant-isolation' };
  }

  // Service subjects: require an explicit scope matching the resource type.
  if (subject.type === 'service') {
    const requiredScope = `${resource.type}:${context.method.toLowerCase()}`;
    const wildcardScope = `${resource.type}:*`;
    const hasScope =
      subject.scopes.includes(requiredScope) ||
      subject.scopes.includes(wildcardScope) ||
      subject.scopes.includes('*');
    if (!hasScope) {
      return {
        allow: false,
        reason: `missing scope ${requiredScope}`,
        policy: 'service-least-privilege',
      };
    }
    return { allow: true, reason: 'service scope granted', policy: 'service-least-privilege' };
  }

  // User subjects: role-based least privilege with attribute constraints.
  const isAdmin = subject.roles.includes('admin');
  if (isAdmin) {
    return { allow: true, reason: 'admin role', policy: 'rbac-admin' };
  }

  // Owners may access their own resources.
  if (resource.ownerId && resource.ownerId === subject.id) {
    return { allow: true, reason: 'resource owner', policy: 'ownership' };
  }

  // Read-only roles may only perform safe methods.
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (subject.roles.includes('viewer') && safeMethods.includes(context.method.toUpperCase())) {
    return { allow: true, reason: 'viewer read access', policy: 'rbac-viewer' };
  }

  return { allow: false, reason: 'no matching policy', policy: 'default-deny' };
}

/**
 * Zero-trust middleware factory.
 */
export function zeroTrustMiddleware(config: ZeroTrustConfig = {}) {
  const cfg: Required<ZeroTrustConfig> = { ...DEFAULT_CONFIG, ...config };

  return async function zeroTrust(req: Request, res: Response, next: NextFunction): Promise<void> {
    const requestId =
      (req.headers['x-request-id'] as string) ||
      (req as Request & { id?: string }).id ||
      crypto.randomUUID();

    const encrypted = isEncryptedRequest(req);
    const context: AbacContext = {
      ip: req.ip || req.socket?.remoteAddress || 'unknown',
      method: req.method,
      path: req.path,
      encrypted,
      timestamp: Date.now(),
    };

    const isExempt = cfg.exemptPaths.some(
      (p) => req.path === p || req.path.startsWith(`${p}/`),
    );

    // 1. Enforce encrypted transport.
    if (cfg.requireTls && !encrypted && !isExempt) {
      const subject = buildSubject(req);
      const resource = buildResource(req);
      const decision: AbacDecision = {
        allow: false,
        reason: 'unencrypted transport',
        policy: 'require-tls',
      };
      await auditSink.record({
        timestamp: new Date().toISOString(),
        requestId,
        subject,
        resource,
        context,
        decision,
      });
      res.status(403).json({
        error: 'Encrypted transport required',
        code: 'ZERO_TRUST_TLS_REQUIRED',
        requestId,
      });
      return;
    }

    // 2. Service-to-service authentication.
    let serviceIdentity: ServiceIdentity | undefined;
    const serviceId = req.headers[cfg.serviceIdHeader] as string | undefined;
    const serviceToken = req.headers[cfg.serviceTokenHeader] as string | undefined;

    if (serviceToken) {
      const verified = verifyServiceToken(serviceToken, cfg.serviceTokenSecret, cfg.maxTokenAgeMs);
      if (!verified) {
        const subject = buildSubject(req);
        const resource = buildResource(req);
        const decision: AbacDecision = {
          allow: false,
          reason: 'invalid service token',
          policy: 'service-auth',
        };
        await auditSink.record({
          timestamp: new Date().toISOString(),
          requestId,
          subject,
          resource,
          context,
          decision,
        });
        res.status(401).json({
          error: 'Invalid service token',
          code: 'ZERO_TRUST_INVALID_SERVICE_TOKEN',
          requestId,
        });
        return;
      }
      if (serviceId && serviceId !== verified.serviceId) {
        const subject = buildSubject(req);
        const resource = buildResource(req);
        const decision: AbacDecision = {
          allow: false,
          reason: 'service id mismatch',
          policy: 'service-auth',
        };
        await auditSink.record({
          timestamp: new Date().toISOString(),
          requestId,
          subject,
          resource,
          context,
          decision,
        });
        res.status(401).json({
          error: 'Service identity mismatch',
          code: 'ZERO_TRUST_SERVICE_ID_MISMATCH',
          requestId,
        });
        return;
      }
      serviceIdentity = verified;
      (req as Request & { serviceIdentity?: ServiceIdentity }).serviceIdentity = verified;
    } else if (cfg.requireServiceToken && !isExempt) {
      const subject = buildSubject(req);
      const resource = buildResource(req);
      const decision: AbacDecision = {
        allow: false,
        reason: 'missing service token',
        policy: 'service-auth',
      };
      await auditSink.record({
        timestamp: new Date().toISOString(),
        requestId,
        subject,
        resource,
        context,
        decision,
      });
      res.status(401).json({
        error: 'Service token required',
        code: 'ZERO_TRUST_SERVICE_TOKEN_REQUIRED',
        requestId,
      });
      return;
    }

    // 3. ABAC least-privilege authorization.
    const subject = buildSubject(req, serviceIdentity);
    const resource = buildResource(req);
    const decision = evaluateAbac(subject, resource, context);

    // 4. Record every access decision to the audit log.
    await auditSink.record({
      timestamp: new Date().toISOString(),
      requestId,
      subject,
      resource,
      context,
      decision,
      serviceIdentity,
    });

    if (!decision.allow) {
      res.status(403).json({
        error: 'Access denied',
        code: 'ZERO_TRUST_ACCESS_DENIED',
        reason: decision.reason,
        requestId,
      });
      return;
    }

    next();
  };
}

export default zeroTrustMiddleware;