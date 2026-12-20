import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { auditLogger } from '../utils/auditLogger';

const isProd = process.env.NODE_ENV === 'production';

/**
 * Security error codes mapped to HTTP statuses.
 * Keeps key-management / encryption / audit failures from surfacing as 500s
 * or leaking internal detail to clients.
 */
const SECURITY_ERROR_STATUS: Record<string, number> = {
  ENCRYPTION_FAILED: 500,
  DECRYPTION_FAILED: 500,
  KEY_NOT_FOUND: 500,
  KEY_ROTATION_FAILED: 500,
  KEY_EXPIRED: 500,
  KEY_ACCESS_DENIED: 403,
  HSM_UNAVAILABLE: 503,
  HSM_OPERATION_FAILED: 503,
  INVALID_KEY_MATERIAL: 500,
  AUDIT_WRITE_FAILED: 500,
  AUDIT_TAMPER_DETECTED: 500,
  INVALID_SIGNATURE: 401,
  INVALID_TOKEN: 401,
  TOKEN_EXPIRED: 401,
  INSUFFICIENT_PERMISSIONS: 403,
  POLICY_VIOLATION: 403,
};

/** Patterns that indicate sensitive material which must never be echoed back. */
const SENSITIVE_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{8,}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, // JWT
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\b(?:api[_-]?key|secret|password|passwd|token|authorization)\s*[:=]\s*\S+/gi,
  /\bBearer\s+[A-Za-z0-9._~+/-]{8,}=*/gi,
];

/** Redact sensitive material from any string before it is logged or returned. */
export function redactSensitive(input: string): string {
  let out = input;
  for (const pattern of SENSITIVE_PATTERNS) {
    out = out.replace(pattern, '[REDACTED]');
  }
  return out;
}

/** Recursively redact sensitive values from arbitrary detail objects. */
function redactDetails(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[TRUNCATED]';
  if (typeof value === 'string') return redactSensitive(value);
  if (Array.isArray(value)) return value.map((v) => redactDetails(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (/key|secret|token|password|credential|authorization/i.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactDetails(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function resolveStatusCode(err: AppError): number {
  if (err.code && SECURITY_ERROR_STATUS[err.code] !== undefined) {
    return SECURITY_ERROR_STATUS[err.code];
  }
  return err.statusCode;
}

function isSecurityRelevant(err: AppError): boolean {
  if (err.code && SECURITY_ERROR_STATUS[err.code] !== undefined) return true;
  return err.statusCode === 401 || err.statusCode === 403;
}

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = (_req as Request & { requestId?: string }).requestId;

  if (err instanceof AppError) {
    const statusCode = resolveStatusCode(err);
    const safeMessage = redactSensitive(err.message);
    const safeDetails =
      err.details !== undefined ? redactDetails(err.details) : undefined;

    if (statusCode >= 500) {
      logger.error({
        message: safeMessage,
        statusCode,
        code: err.code,
        details: safeDetails,
        requestId,
        ...(!isProd && { stack: err.stack }),
      });
    }

    // Emit an audit event for security-relevant failures (authn/authz, key ops, audit integrity).
    if (isSecurityRelevant(err)) {
      try {
        auditLogger.log({
          action: 'SECURITY_ERROR',
          category: 'security',
          outcome: 'failure',
          actor: (_req as Request & { user?: { id?: string } }).user?.id ?? 'anonymous',
          resource: `${_req.method} ${_req.originalUrl ?? _req.url}`,
          requestId,
          ip: _req.ip,
          userAgent: _req.get?.('user-agent'),
          metadata: {
            code: err.code,
            statusCode,
            message: safeMessage,
          },
        });
      } catch (auditErr) {
        // Never let audit failures mask the original error response.
        logger.error({
          message: 'Failed to emit security audit event',
          requestId,
          error: auditErr instanceof Error ? auditErr.message : String(auditErr),
        });
      }
    }

    // Never include stack trace in response body for any environment.
    // Stack traces are only logged server-side. Details are redacted so key
    // material, tokens and credentials can never leak to the client.
    res.status(statusCode).json({
      error: {
        statusCode,
        message: safeMessage,
        ...(err.code && { code: err.code }),
        ...(safeDetails !== undefined && { details: safeDetails }),
        ...(requestId && { requestId }),
      },
    });
    return;
  }

  const rawMessage = err instanceof Error ? err.message : 'Internal server error';
  const message = redactSensitive(rawMessage);
  logger.error({
    message,
    requestId,
    ...(!isProd && { stack: err instanceof Error ? err.stack : undefined }),
  });

  // In production, return generic error message.
  // In development, include the redacted error message but never the stack trace.
  res.status(500).json({
    error: {
      statusCode: 500,
      message: isProd ? 'Internal server error' : message,
      ...(requestId && { requestId }),
    },
  });
}
