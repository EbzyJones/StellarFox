import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { redis } from '../services/cache.service';
import { consumeSlidingWindow } from '../services/sliding-window-limiter';
import { AppError } from '../utils/AppError';
import { recordAuditEvent } from '../services/audit.service';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyBy: 'ip' | 'userId' | 'global';
  scope?: 'route' | 'global';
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
      const result = await consumeSlidingWindow(
        redis,
        key,
        opts.windowMs,
        opts.max,
        randomUUID(),
      );
      const resetAt = Math.ceil(result.resetAt / 1000);
      const resetAfter = Math.max(0, Math.ceil((result.resetAt - Date.now()) / 1000));
      const remaining = result.allowed ? Math.max(0, opts.max - result.count) : 0;

      res.set({
        'RateLimit-Limit': String(opts.max),
        'RateLimit-Remaining': String(remaining),
        'RateLimit-Reset': String(resetAfter),
        'X-RateLimit-Limit': String(opts.max),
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
});

export interface LoginRateLimitOptions {
  /** Sliding window for login attempts per identifier/IP. */
  windowMs?: number;
  /** Max login attempts per window before throttling. */
  max?: number;
  /** Failed attempts before the account is locked out. */
  lockoutThreshold?: number;
  /** Base lockout duration; doubles on each subsequent lockout. */
  baseLockoutMs?: number;
  /** Maximum lockout duration (cap for exponential backoff). */
  maxLockoutMs?: number;
  /** How long a lockout counter survives without failures. */
  failureWindowMs?: number;
}

const LOGIN_DEFAULTS: Required<LoginRateLimitOptions> = {
  windowMs: 60_000,
  max: 10,
  lockoutThreshold: 5,
  baseLockoutMs: 60_000,
  maxLockoutMs: 24 * 60 * 60 * 1000,
  failureWindowMs: 15 * 60 * 1000,
};

function normalizeIdentifier(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : undefined;
}

function extractLoginIdentifier(req: Request): string | undefined {
  const body = (req.body ?? {}) as Record<string, unknown>;
  return (
    normalizeIdentifier(body.email) ??
    normalizeIdentifier(body.username) ??
    normalizeIdentifier(body.identifier) ??
    normalizeIdentifier(body.phone)
  );
}

function lockoutKey(identifier: string): string {
  return `auth:lockout:${identifier}`;
}

function failureKey(identifier: string): string {
  return `auth:failures:${identifier}`;
}

function lockoutCountKey(identifier: string): string {
  return `auth:lockout-count:${identifier}`;
}

/**
 * Login-specific rate limiting with brute-force detection and account lockout.
 *
 * - Applies a sliding-window limit per identifier and per IP.
 * - Tracks failed attempts per identifier; once the threshold is reached the
 *   account is locked with exponential backoff (base * 2^(n-1), capped).
 * - Emits an audit event whenever an account is locked out.
 * - Call `recordLoginFailure` / `recordLoginSuccess` from the auth handler to
 *   feed the brute-force detector.
 */
export function loginRateLimit(opts: LoginRateLimitOptions = {}) {
  const cfg = { ...LOGIN_DEFAULTS, ...opts };
  if (!Number.isInteger(cfg.windowMs) || cfg.windowMs <= 0) {
    throw new RangeError('Rate limit windowMs must be a positive integer');
  }
  if (!Number.isInteger(cfg.max) || cfg.max <= 0) {
    throw new RangeError('Rate limit max must be a positive integer');
  }
  if (!Number.isInteger(cfg.lockoutThreshold) || cfg.lockoutThreshold <= 0) {
    throw new RangeError('lockoutThreshold must be a positive integer');
  }

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const identifier = extractLoginIdentifier(req);
    const ip = req.ip ?? 'unknown';

    try {
      // 1. Account lockout check (fast path, before consuming window budget).
      if (identifier) {
        const lockedUntilRaw = await redis.get(lockoutKey(identifier));
        const lockedUntil = lockedUntilRaw ? Number(lockedUntilRaw) : 0;
        if (lockedUntil > Date.now()) {
          const retryAfter = Math.max(1, Math.ceil((lockedUntil - Date.now()) / 1000));
          res.set('Retry-After', String(retryAfter));
          next(new AppError(423, 'Account temporarily locked due to too many failed login attempts'));
          return;
        }
      }

      // 2. Sliding-window limits per identifier and per IP.
      const keys = identifier
        ? [`rl:login:id:${identifier}`, `rl:login:ip:${ip}`]
        : [`rl:login:ip:${ip}`];

      let allowed = true;
      let resetAfter = 0;
      let remaining = cfg.max;

      for (const key of keys) {
        const result = await consumeSlidingWindow(
          redis,
          key,
          cfg.windowMs,
          cfg.max,
          randomUUID(),
        );
        if (!result.allowed) {
          allowed = false;
          resetAfter = Math.max(
            resetAfter,
            Math.max(0, Math.ceil((result.resetAt - Date.now()) / 1000)),
          );
          remaining = 0;
        } else {
          remaining = Math.min(remaining, Math.max(0, cfg.max - result.count));
        }
      }

      res.set({
        'RateLimit-Limit': String(cfg.max),
        'RateLimit-Remaining': String(remaining),
        'X-RateLimit-Limit': String(cfg.max),
        'X-RateLimit-Remaining': String(remaining),
      });

      if (!allowed) {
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

/**
 * Record a failed login attempt. Increments the failure counter and, once the
 * threshold is reached, locks the account with exponential backoff and emits
 * an audit event.
 */
export async function recordLoginFailure(
  identifier: string | undefined,
  context: { ip?: string; userAgent?: string; reason?: string } = {},
  opts: LoginRateLimitOptions = {},
): Promise<{ locked: boolean; lockedUntil?: number; attempts: number }> {
  const cfg = { ...LOGIN_DEFAULTS, ...opts };
  const normalized = normalizeIdentifier(identifier);
  if (!normalized) return { locked: false, attempts: 0 };

  const fKey = failureKey(normalized);
  const attempts = await redis.incr(fKey);
  if (attempts === 1) {
    await redis.pexpire(fKey, cfg.failureWindowMs);
  }

  if (attempts < cfg.lockoutThreshold) {
    return { locked: false, attempts };
  }

  // Threshold reached: compute exponential backoff lockout.
  const lockoutCount = await redis.incr(lockoutCountKey(normalized));
  await redis.pexpire(lockoutCountKey(normalized), cfg.maxLockoutMs * 2);
  const backoff = Math.min(
    cfg.maxLockoutMs,
    cfg.baseLockoutMs * Math.pow(2, Math.max(0, lockoutCount - 1)),
  );
  const lockedUntil = Date.now() + backoff;

  await redis.set(lockoutKey(normalized), String(lockedUntil), 'PX', backoff);
  await redis.del(fKey);

  await recordAuditEvent({
    action: 'auth.account.locked',
    category: 'authentication',
    severity: 'high',
    outcome: 'failure',
    actor: { type: 'anonymous', identifier: normalized },
    target: { type: 'account', id: normalized },
    metadata: {
      attempts,
      lockoutCount,
      lockoutDurationMs: backoff,
      lockedUntil,
      reason: context.reason ?? 'brute_force_detected',
      ip: context.ip,
      userAgent: context.userAgent,
    },
  });

  return { locked: true, lockedUntil, attempts };
}

/**
 * Clear failure/lockout state after a successful login.
 */
export async function recordLoginSuccess(identifier: string | undefined): Promise<void> {
  const normalized = normalizeIdentifier(identifier);
  if (!normalized) return;
  await redis.del(failureKey(normalized), lockoutKey(normalized), lockoutCountKey(normalized));
}

export const loginLimiter = loginRateLimit();
