import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { redis } from '../services/cache.service';
import { consumeSlidingWindow } from '../services/sliding-window-limiter';
import { AppError } from '../utils/AppError';
import { auditLogger } from '../services/audit-log.service';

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
  /** Sliding window for per-IP and per-account login attempts. */
  windowMs?: number;
  /** Max login attempts per IP within the window. */
  ipMax?: number;
  /** Max login attempts per account within the window. */
  accountMax?: number;
  /** Failed attempts before an account is locked out. */
  lockoutThreshold?: number;
  /** Base lockout duration; doubles on each successive lockout. */
  baseLockoutMs?: number;
  /** Upper bound for exponential backoff lockout duration. */
  maxLockoutMs?: number;
  /** How long failed-attempt counters are retained. */
  failureTtlMs?: number;
}

const LOGIN_DEFAULTS: Required<LoginRateLimitOptions> = {
  windowMs: 60_000,
  ipMax: 20,
  accountMax: 10,
  lockoutThreshold: 5,
  baseLockoutMs: 60_000,
  maxLockoutMs: 60 * 60_000,
  failureTtlMs: 24 * 60 * 60_000,
};

const LOCKOUT_KEY = (account: string) => `auth:lockout:${account}`;
const FAILURES_KEY = (account: string) => `auth:failures:${account}`;
const LOCKOUT_COUNT_KEY = (account: string) => `auth:lockout:count:${account}`;

export interface LoginRateLimitRequest extends Request {
  userId?: string;
  user?: { id?: string; userId?: string };
  body?: { email?: string; username?: string };
}

function normalizeAccount(req: LoginRateLimitRequest): string | undefined {
  const raw = req.body?.email ?? req.body?.username;
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : undefined;
}

function clientIp(req: Request): string {
  return req.ip ?? req.socket?.remoteAddress ?? 'unknown';
}

/**
 * Enforces per-IP and per-account login rate limits, tracks failed attempts,
 * and applies exponential-backoff account lockout. Emits audit events when an
 * account is locked out.
 */
export function loginRateLimit(opts: LoginRateLimitOptions = {}) {
  const cfg = { ...LOGIN_DEFAULTS, ...opts };
  if (!Number.isInteger(cfg.windowMs) || cfg.windowMs <= 0) {
    throw new RangeError('Rate limit windowMs must be a positive integer');
  }
  if (!Number.isInteger(cfg.ipMax) || cfg.ipMax <= 0) {
    throw new RangeError('Rate limit ipMax must be a positive integer');
  }
  if (!Number.isInteger(cfg.accountMax) || cfg.accountMax <= 0) {
    throw new RangeError('Rate limit accountMax must be a positive integer');
  }
  if (!Number.isInteger(cfg.lockoutThreshold) || cfg.lockoutThreshold <= 0) {
    throw new RangeError('Rate limit lockoutThreshold must be a positive integer');
  }

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const loginReq = req as LoginRateLimitRequest;
    const ip = clientIp(req);
    const account = normalizeAccount(loginReq);

    try {
      // 1. Lockout check takes precedence over everything else.
      if (account) {
        const lockedUntilRaw = await redis.get(LOCKOUT_KEY(account));
        if (lockedUntilRaw) {
          const lockedUntil = Number(lockedUntilRaw);
          if (Number.isFinite(lockedUntil) && lockedUntil > Date.now()) {
            const retryAfter = Math.max(1, Math.ceil((lockedUntil - Date.now()) / 1000));
            res.set('Retry-After', String(retryAfter));
            next(new AppError(423, 'Account Locked', 'ACCOUNT_LOCKED'));
            return;
          }
          await redis.del(LOCKOUT_KEY(account));
        }
      }

      // 2. Per-IP sliding window.
      const ipResult = await consumeSlidingWindow(
        redis,
        `rl:login:ip:${ip}`,
        cfg.windowMs,
        cfg.ipMax,
        randomUUID(),
      );
      if (!ipResult.allowed) {
        const resetAfter = Math.max(1, Math.ceil((ipResult.resetAt - Date.now()) / 1000));
        res.set('Retry-After', String(resetAfter));
        next(new AppError(429, 'Too Many Requests', 'LOGIN_RATE_LIMITED'));
        return;
      }

      // 3. Per-account sliding window.
      if (account) {
        const accountResult = await consumeSlidingWindow(
          redis,
          `rl:login:account:${account}`,
          cfg.windowMs,
          cfg.accountMax,
          randomUUID(),
        );
        if (!accountResult.allowed) {
          const resetAfter = Math.max(1, Math.ceil((accountResult.resetAt - Date.now()) / 1000));
          res.set('Retry-After', String(resetAfter));
          next(new AppError(429, 'Too Many Requests', 'LOGIN_RATE_LIMITED'));
          return;
        }
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Records a failed login attempt for the given account and locks the account
 * out with exponential backoff once the threshold is reached.
 * Returns the lockout duration in ms if the account is now locked, else 0.
 */
export async function recordLoginFailure(
  account: string,
  opts: LoginRateLimitOptions = {},
): Promise<number> {
  const cfg = { ...LOGIN_DEFAULTS, ...opts };
  const normalized = account.trim().toLowerCase();
  if (!normalized) return 0;

  const failures = await redis.incr(FAILURES_KEY(normalized));
  if (failures === 1) {
    await redis.pexpire(FAILURES_KEY(normalized), cfg.failureTtlMs);
  }

  if (failures < cfg.lockoutThreshold) {
    return 0;
  }

  const lockoutCount = await redis.incr(LOCKOUT_COUNT_KEY(normalized));
  if (lockoutCount === 1) {
    await redis.pexpire(LOCKOUT_COUNT_KEY(normalized), cfg.failureTtlMs);
  }

  const backoff = Math.min(
    cfg.maxLockoutMs,
    cfg.baseLockoutMs * Math.pow(2, Math.max(0, lockoutCount - 1)),
  );
  const lockedUntil = Date.now() + backoff;
  await redis.set(LOCKOUT_KEY(normalized), String(lockedUntil), 'PX', backoff);
  await redis.del(FAILURES_KEY(normalized));

  await auditLogger.log({
    event: 'auth.account.locked',
    severity: 'high',
    actor: normalized,
    outcome: 'failure',
    metadata: {
      lockoutCount,
      lockoutDurationMs: backoff,
      lockedUntil,
    },
  });

  return backoff;
}

/**
 * Clears failed-attempt and lockout counters after a successful login.
 */
export async function recordLoginSuccess(account: string): Promise<void> {
  const normalized = account.trim().toLowerCase();
  if (!normalized) return;
  await redis.del(FAILURES_KEY(normalized), LOCKOUT_KEY(normalized), LOCKOUT_COUNT_KEY(normalized));
}

export const defaultLoginRateLimit = loginRateLimit();
