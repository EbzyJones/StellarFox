import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { redis } from '../services/cache.service';
import { consumeSlidingWindow } from '../services/sliding-window-limiter';
import { AppError } from '../utils/AppError';
import { idsService } from '../services/ids.service';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyBy: 'ip' | 'userId' | 'global';
  scope?: 'route' | 'global';
  /** When true, threat scores from the IDS/IPS tighten limits for flagged clients. */
  dynamic?: boolean;
}

/**
 * Threat-score driven tightening: a score of 0 leaves limits untouched, higher
 * scores shrink the effective max and window so flagged clients are throttled
 * well before normal traffic. Keeps detection latency low (in-memory lookup).
 */
function applyThreatAdjustment(
  opts: RateLimitOptions,
  threatScore: number,
): { max: number; windowMs: number } {
  if (!opts.dynamic || threatScore <= 0) {
    return { max: opts.max, windowMs: opts.windowMs };
  }
  const clamped = Math.min(1, threatScore);
  const factor = Math.max(0.05, 1 - clamped * 0.95);
  return {
    max: Math.max(1, Math.floor(opts.max * factor)),
    windowMs: Math.max(1_000, Math.floor(opts.windowMs * Math.max(0.25, factor))),
  };
}

export function rateLimit(opts: RateLimitOptions) {
  if (!Number.isInteger(opts.windowMs) || opts.windowMs <= 0) {
    throw new RangeError('Rate limit windowMs must be a positive integer');
  }
  if (!Number.isInteger(opts.max) || opts.max <= 0) {
    throw new RangeError('Rate limit max must be a positive integer');
  }

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authenticatedReq = req as Request & {
      userId?: string;
      user?: { id?: string; userId?: string };
    };
    const id =
      opts.keyBy === 'global'
        ? undefined
        : opts.keyBy === 'userId'
          ? authenticatedReq.userId ??
            authenticatedReq.user?.userId ??
            authenticatedReq.user?.id ??
            req.ip
          : req.ip;
    const key =
      opts.keyBy === 'global'
        ? 'rl:global'
        : opts.scope === 'global'
          ? `rl:${opts.keyBy}:${id}`
          : `rl:${req.path}:${id}`;

    try {
      // IP blocklist check runs before any token is consumed.
      const clientIp = req.ip;
      if (clientIp && idsService.isIpBlocked(clientIp)) {
        res.set('Retry-After', String(Math.max(1, Math.ceil(opts.windowMs / 1000))));
        next(new AppError(403, 'Forbidden'));
        return;
      }

      const threatScore = opts.dynamic
        ? idsService.getThreatScore({ ip: clientIp, userId: authenticatedReq.userId ?? authenticatedReq.user?.userId ?? authenticatedReq.user?.id })
        : 0;
      const { max, windowMs } = applyThreatAdjustment(opts, threatScore);

      const result = await consumeSlidingWindow(
        redis,
        key,
        windowMs,
        max,
        randomUUID(),
      );
      const resetAt = Math.ceil(result.resetAt / 1000);
      const resetAfter = Math.max(0, Math.ceil((result.resetAt - Date.now()) / 1000));
      const remaining = result.allowed ? Math.max(0, max - result.count) : 0;

      res.set({
        'RateLimit-Limit': String(max),
        'RateLimit-Remaining': String(remaining),
        'RateLimit-Reset': String(resetAfter),
        'X-RateLimit-Limit': String(max),
        'X-RateLimit-Remaining': String(remaining),
        'X-RateLimit-Reset': String(resetAt),
      });

      if (!result.allowed) {
        res.set('Retry-After', String(Math.max(1, resetAfter)));
        next(new AppError(429, 'Too Many Requests'));
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

export const authenticatedUserRateLimit = rateLimit({
  windowMs: 60_000,
  max: 100,
  keyBy: 'userId',
  scope: 'global',
  dynamic: true,
});
