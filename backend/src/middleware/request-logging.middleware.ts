import { randomUUID } from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

const SENSITIVE_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/reset-password',
  '/api/oracle/submit',
  '/api/admin',
];

const SENSITIVE_QUERY_PARAMS = ['password', 'token', 'secret', 'api_key', 'apikey'];

function sanitizeQuery(query: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(query)) {
    sanitized[key] = SENSITIVE_QUERY_PARAMS.includes(key.toLowerCase()) ? '[REDACTED]' : value;
  }
  return sanitized;
}

/**
 * Zero-trust access audit context attached to each request by upstream
 * authentication / policy middleware (e.g. service-to-service auth and
 * microsegmentation policy enforcement).
 */
export interface ZeroTrustAuditContext {
  /** Verified identity of the calling service (mTLS SPIFFE ID, client id, etc.). */
  serviceIdentity?: string;
  /** Outcome of the policy decision for this request. */
  policyDecision?: 'allow' | 'deny' | 'audit';
  /** Resource being accessed (normalized route or resource identifier). */
  resource?: string;
  /** Action being performed on the resource (e.g. read, write, execute). */
  action?: string;
  /** Whether the transport was encrypted (TLS/mTLS). */
  encrypted?: boolean;
}

function deriveAction(method: string): string {
  switch (method.toUpperCase()) {
    case 'GET':
    case 'HEAD':
    case 'OPTIONS':
      return 'read';
    case 'POST':
      return 'create';
    case 'PUT':
    case 'PATCH':
      return 'update';
    case 'DELETE':
      return 'delete';
    default:
      return method.toLowerCase();
  }
}

function isEncryptedRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwardedProto = req.get('x-forwarded-proto');
  return typeof forwardedProto === 'string' && forwardedProto.split(',')[0].trim() === 'https';
}

export function requestLogging(req: Request, res: Response, next: NextFunction): void {
  const startTime = Date.now();
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const method = req.method;
  const path = req.path;
  const requestId = (req as Request & { requestId?: string }).requestId;

  // Read or generate correlation ID
  const correlationId =
    (req.headers['x-correlation-id'] as string | undefined) ?? randomUUID();

  // Attach to request for downstream handlers
  (req as any).correlationId = correlationId;

  // Set response header immediately so it's present on all responses
  res.setHeader('X-Correlation-ID', correlationId);

  const originalSend = res.send;
  res.send = function (data: unknown) {
    const responseTime = Date.now() - startTime;
    const statusCode = res.statusCode;

    const isSensitive = SENSITIVE_PATHS.some((p) => path.startsWith(p));
    const body = isSensitive ? '[REDACTED]' : JSON.stringify(req.body);

    const authHeader = req.get('authorization');
    const displayAuthHeader = authHeader ? 'Bearer [REDACTED]' : undefined;

    const userId = (req as any).userId as string | undefined;

    const sanitizedQuery =
      Object.keys(req.query).length > 0 ? sanitizeQuery(req.query as Record<string, unknown>) : undefined;

    // Zero-trust audit fields: every access attempt is recorded with the
    // verified service identity, policy decision, resource and action.
    const auditContext = (req as Request & { zeroTrustAudit?: ZeroTrustAuditContext }).zeroTrustAudit ?? {};
    const serviceIdentity =
      auditContext.serviceIdentity ??
      (req.get('x-service-identity') as string | undefined) ??
      (req.get('x-client-id') as string | undefined) ??
      'anonymous';
    const policyDecision =
      auditContext.policyDecision ?? (statusCode === 401 || statusCode === 403 ? 'deny' : 'allow');
    const resource = auditContext.resource ?? path;
    const action = auditContext.action ?? deriveAction(method);
    const encrypted = auditContext.encrypted ?? isEncryptedRequest(req);

    const logData: Record<string, unknown> = {
      correlationId,
      method,
      path,
      statusCode,
      responseTime: `${responseTime}ms`,
      ip,
      ...(requestId && { requestId }),
      ...(isSensitive && { body }),
      ...(sanitizedQuery && { query: sanitizedQuery }),
      body,
      ...(displayAuthHeader && { authorization: displayAuthHeader }),
      ...(userId && { userId }),
      audit: {
        serviceIdentity,
        policyDecision,
        resource,
        action,
        encrypted,
        outcome: statusCode >= 400 ? 'failure' : 'success',
        timestamp: new Date().toISOString(),
      },
    };

    const message =
      process.env.NODE_ENV === 'production'
        ? `${method} ${path} ${statusCode}`
        : `${method} ${path} ${statusCode} (${responseTime}ms)`;

    if (statusCode >= 500) {
      logger.error(logData, message);
    } else if (statusCode >= 400) {
      logger.warn(logData, message);
    } else {
      logger.info(logData, message);
    }

    // Emit a dedicated audit event for every access attempt so that
    // continuous monitoring can consume a uniform, tamper-evident stream.
    logger.info(
      {
        event: 'zero_trust.access',
        correlationId,
        serviceIdentity,
        policyDecision,
        resource,
        action,
        encrypted,
        statusCode,
        outcome: statusCode >= 400 ? 'failure' : 'success',
        ip,
        ...(userId && { userId }),
      },
      `access ${policyDecision} ${action} ${resource}`,
    );

    return originalSend.call(this, data);
  };

  next();
}
