import { randomUUID } from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';
import { auditService, type AuditEventInput } from '../services/audit.service';

const SENSITIVE_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/reset-password',
  '/api/oracle/submit',
  '/api/admin',
];

const SENSITIVE_QUERY_PARAMS = ['password', 'token', 'secret', 'api_key', 'apikey'];

const SENSITIVE_HEADERS = [
  'authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'proxy-authorization',
];

function sanitizeQuery(query: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(query)) {
    sanitized[key] = SENSITIVE_QUERY_PARAMS.includes(key.toLowerCase()) ? '[REDACTED]' : value;
  }
  return sanitized;
}

function sanitizeHeaders(headers: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(headers)) {
    sanitized[key] = SENSITIVE_HEADERS.includes(key.toLowerCase()) ? '[REDACTED]' : value;
  }
  return sanitized;
}

function isSecurityRelevant(method: string, path: string, statusCode: number): boolean {
  if (statusCode === 401 || statusCode === 403) return true;
  if (statusCode >= 500) return true;
  if (SENSITIVE_PATHS.some((p) => path.startsWith(p))) return true;
  if (path.startsWith('/api/admin')) return true;
  if (path.startsWith('/api/keys') || path.startsWith('/api/api-keys')) return true;
  if (path.startsWith('/api/policies')) return true;
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') return true;
  return false;
}

function resolveActor(req: Request): { actorId?: string; actorType: AuditEventInput['actorType'] } {
  const userId = (req as any).userId as string | undefined;
  if (userId) return { actorId: userId, actorType: 'user' };
  const apiKeyId = (req as any).apiKeyId as string | undefined;
  if (apiKeyId) return { actorId: apiKeyId, actorType: 'api_key' };
  return { actorType: 'anonymous' };
}

function resolveRoute(req: Request): string {
  const route = (req as any).route?.path as string | undefined;
  if (route) {
    const base = (req as any).baseUrl ?? '';
    return `${base}${route}`;
  }
  return req.path;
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

    const sanitizedHeaders = sanitizeHeaders(req.headers as Record<string, unknown>);
    const route = resolveRoute(req);
    const { actorId, actorType } = resolveActor(req);

    const logData: Record<string, unknown> = {
      correlationId,
      method,
      path,
      route,
      statusCode,
      responseTime: `${responseTime}ms`,
      ip,
      ...(requestId && { requestId }),
      ...(isSensitive && { body }),
      ...(sanitizedQuery && { query: sanitizedQuery }),
      body,
      headers: sanitizedHeaders,
      ...(displayAuthHeader && { authorization: displayAuthHeader }),
      ...(userId && { userId }),
      ...(actorId && { actorId }),
      actorType,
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

    // Forward security-relevant events to the immutable audit log.
    if (isSecurityRelevant(method, path, statusCode)) {
      try {
        auditService.record({
          eventType: statusCode === 401 || statusCode === 403 ? 'authorization' : 'data_access',
          action: `${method} ${route}`,
          outcome: statusCode >= 400 ? 'failure' : 'success',
          actorId,
          actorType,
          ipAddress: ip,
          userAgent: req.get('user-agent'),
          requestId: requestId ?? correlationId,
          correlationId,
          resource: route,
          statusCode,
          latencyMs: responseTime,
          metadata: {
            method,
            path,
            ...(sanitizedQuery && { query: sanitizedQuery }),
          },
        });
      } catch (auditError) {
        logger.error({ err: auditError, correlationId }, 'Failed to record audit event');
      }
    }

    return originalSend.call(this, data);
  };

  next();
}
