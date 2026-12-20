import { Request, Response, NextFunction } from 'express';
import { idsIpsService } from '../services/ids-ips.service';
import { logger } from '../utils/logger';
import { metrics } from '../utils/metrics';

/**
 * IDS/IPS Middleware
 *
 * Runs early in the request pipeline. Invokes the intrusion detection and
 * prevention service and enforces prevention responses (block, rate-limit,
 * CAPTCHA challenge, lockout) with appropriate HTTP status codes and error
 * codes. Includes a fast path that skips inspection for static/health
 * endpoints and records detection latency metrics.
 */

export interface IdsIpsMiddlewareOptions {
  /** Paths that bypass inspection entirely (static assets, health checks). */
  skipPaths?: string[];
  /** Path prefixes that bypass inspection entirely. */
  skipPrefixes?: string[];
  /** Maximum allowed detection latency in milliseconds (default 100ms). */
  maxDetectionLatencyMs?: number;
}

const DEFAULT_SKIP_PATHS = [
  '/health',
  '/healthz',
  '/ready',
  '/readiness',
  '/liveness',
  '/metrics',
  '/favicon.ico',
];

const DEFAULT_SKIP_PREFIXES = [
  '/static/',
  '/assets/',
  '/public/',
  '/_next/',
  '/images/',
  '/css/',
  '/js/',
];

const STATIC_EXTENSION_RE =
  /\.(?:css|js|mjs|map|png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|eot|otf|mp4|webm|mp3|wav|pdf|txt|xml)$/i;

function normalizePath(path: string): string {
  // Strip query string and trailing slash (except root) for matching.
  const withoutQuery = path.split('?')[0] || '/';
  if (withoutQuery.length > 1 && withoutQuery.endsWith('/')) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery;
}

function shouldSkipInspection(
  req: Request,
  skipPaths: Set<string>,
  skipPrefixes: string[],
): boolean {
  const method = req.method.toUpperCase();
  // Only GET/HEAD requests can take the static fast path.
  if (method !== 'GET' && method !== 'HEAD') {
    return false;
  }

  const path = normalizePath(req.path || req.originalUrl || '/');

  if (skipPaths.has(path)) {
    return true;
  }

  for (const prefix of skipPrefixes) {
    if (path.startsWith(prefix)) {
      return true;
    }
  }

  if (STATIC_EXTENSION_RE.test(path)) {
    return true;
  }

  return false;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return forwarded[0].split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function getRequestContext(req: Request) {
  return {
    ip: getClientIp(req),
    method: req.method.toUpperCase(),
    path: normalizePath(req.path || req.originalUrl || '/'),
    originalUrl: req.originalUrl || req.url || '/',
    query: req.query,
    headers: req.headers,
    body: req.body,
    userAgent: req.headers['user-agent'] as string | undefined,
    referer: req.headers['referer'] as string | undefined,
    origin: req.headers['origin'] as string | undefined,
    acceptLanguage: req.headers['accept-language'] as string | undefined,
    deviceFingerprint: (req.headers['x-device-fingerprint'] as string | undefined) || undefined,
    sessionId: (req.headers['x-session-id'] as string | undefined) || undefined,
    userId: (req as any).user?.id || (req as any).userId || undefined,
    timestamp: Date.now(),
  };
}

function sendPreventionResponse(
  res: Response,
  decision: {
    action: string;
    statusCode?: number;
    errorCode?: string;
    message?: string;
    retryAfterSeconds?: number;
    captchaChallenge?: string;
    lockoutUntil?: number;
    ruleId?: string;
    reason?: string;
  },
): void {
  const statusCode = decision.statusCode || 403;
  const errorCode = decision.errorCode || 'SECURITY_BLOCKED';

  if (decision.retryAfterSeconds !== undefined) {
    res.setHeader('Retry-After', String(Math.max(0, Math.ceil(decision.retryAfterSeconds))));
  }

  if (decision.lockoutUntil !== undefined) {
    const retryAfter = Math.max(0, Math.ceil((decision.lockoutUntil - Date.now()) / 1000));
    res.setHeader('Retry-After', String(retryAfter));
  }

  const body: Record<string, unknown> = {
    error: errorCode,
    message: decision.message || 'Request blocked by security policy',
  };

  if (decision.action === 'captcha') {
    body.captchaRequired = true;
    if (decision.captchaChallenge) {
      body.captchaChallenge = decision.captchaChallenge;
    }
  }

  if (decision.ruleId) {
    body.ruleId = decision.ruleId;
  }

  if (decision.lockoutUntil !== undefined) {
    body.lockoutUntil = new Date(decision.lockoutUntil).toISOString();
  }

  res.status(statusCode).json(body);
}

export function idsIpsMiddleware(options: IdsIpsMiddlewareOptions = {}) {
  const skipPaths = new Set<string>([
    ...DEFAULT_SKIP_PATHS,
    ...(options.skipPaths || []),
  ]);
  const skipPrefixes = [
    ...DEFAULT_SKIP_PREFIXES,
    ...(options.skipPrefixes || []),
  ];
  const maxDetectionLatencyMs = options.maxDetectionLatencyMs ?? 100;

  return async function idsIps(req: Request, res: Response, next: NextFunction): Promise<void> {
    // Fast path: skip inspection for static/health endpoints.
    if (shouldSkipInspection(req, skipPaths, skipPrefixes)) {
      metrics.increment('ids_ips.skipped', { reason: 'static_or_health' });
      return next();
    }

    const start = process.hrtime.bigint();

    try {
      const context = getRequestContext(req);
      const decision = await idsIpsService.inspect(context);

      const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;

      // Record detection latency metrics.
      metrics.histogram('ids_ips.detection_latency_ms', elapsedMs, {
        action: decision.action,
      });

      if (elapsedMs > maxDetectionLatencyMs) {
        metrics.increment('ids_ips.latency_exceeded', {
          action: decision.action,
        });
        logger.warn('IDS/IPS detection latency exceeded threshold', {
          elapsedMs: Math.round(elapsedMs * 100) / 100,
          thresholdMs: maxDetectionLatencyMs,
          path: context.path,
          method: context.method,
          action: decision.action,
        });
      }

      if (decision.action === 'allow') {
        metrics.increment('ids_ips.allowed');
        return next();
      }

      metrics.increment('ids_ips.blocked', {
        action: decision.action,
        ruleId: decision.ruleId || 'unknown',
      });

      logger.warn('IDS/IPS prevention action enforced', {
        action: decision.action,
        ruleId: decision.ruleId,
        reason: decision.reason,
        ip: context.ip,
        method: context.method,
        path: context.path,
        statusCode: decision.statusCode,
        elapsedMs: Math.round(elapsedMs * 100) / 100,
      });

      switch (decision.action) {
        case 'block':
          sendPreventionResponse(res, {
            ...decision,
            statusCode: decision.statusCode || 403,
            errorCode: decision.errorCode || 'SECURITY_BLOCKED',
            message: decision.message || 'Request blocked by security policy',
          });
          return;

        case 'rate_limit':
          sendPreventionResponse(res, {
            ...decision,
            statusCode: decision.statusCode || 429,
            errorCode: decision.errorCode || 'RATE_LIMIT_EXCEEDED',
            message: decision.message || 'Too many requests. Please try again later.',
          });
          return;

        case 'captcha':
          sendPreventionResponse(res, {
            ...decision,
            statusCode: decision.statusCode || 429,
            errorCode: decision.errorCode || 'CAPTCHA_REQUIRED',
            message: decision.message || 'Additional verification required.',
          });
          return;

        case 'lockout':
          sendPreventionResponse(res, {
            ...decision,
            statusCode: decision.statusCode || 423,
            errorCode: decision.errorCode || 'ACCOUNT_LOCKED',
            message: decision.message || 'Access temporarily locked due to suspicious activity.',
          });
          return;

        default:
          // Unknown action: fail closed with a generic block.
          sendPreventionResponse(res, {
            ...decision,
            statusCode: decision.statusCode || 403,
            errorCode: decision.errorCode || 'SECURITY_BLOCKED',
            message: decision.message || 'Request blocked by security policy',
          });
          return;
      }
    } catch (err) {
      const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
      metrics.histogram('ids_ips.detection_latency_ms', elapsedMs, { action: 'error' });
      metrics.increment('ids_ips.errors');

      logger.error('IDS/IPS inspection failed', {
        error: err instanceof Error ? err.message : String(err),
        elapsedMs: Math.round(elapsedMs * 100) / 100,
        path: req.path,
        method: req.method,
      });

      // Fail open to avoid taking down the service on inspection errors,
      // while still recording the failure for alerting.
      return next();
    }
  };
}

export default idsIpsMiddleware;