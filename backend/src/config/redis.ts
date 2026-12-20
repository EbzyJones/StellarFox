import Redis from 'ioredis';
import { logger } from '../utils/logger';

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';

export const redis = new Redis(REDIS_URL, {
  lazyConnect: true,
  // Sensible retry/timeout behaviour so auth hot paths stay under 200ms
  connectTimeout: 2000,
  commandTimeout: 150,
  maxRetriesPerRequest: 2,
  enableOfflineQueue: false,
  retryStrategy: (times) => {
    if (times > 10) {
      logger.error({ times }, 'Redis retry limit reached, giving up');
      return null;
    }
    return Math.min(times * 100, 2000);
  },
});

// Error event handler - prevents uncaught exception crash
redis.on('error', (err) => {
  logger.error({ err }, 'Redis client error');
});

// Reconnecting event handler - logs reconnection attempts
redis.on('reconnecting', (info) => {
  logger.info({ attempt: info.attempt, delay: info.delay }, 'Redis client reconnecting');
});

// Connection established
redis.on('connect', () => {
  logger.info('Redis client connected');
});

// Connection ready and authenticated
redis.on('ready', () => {
  logger.info('Redis client ready');
});

// ---------------------------------------------------------------------------
// Key namespaces
// ---------------------------------------------------------------------------

const NS = {
  session: 'auth:session',
  userSessions: 'auth:user-sessions',
  loginAttempts: 'auth:login-attempts',
  lockout: 'auth:lockout',
  magicLink: 'auth:magic-link',
  oauthState: 'auth:oauth-state',
  keyRotationLock: 'keys:rotation-lock',
  keyRotationLeader: 'keys:rotation-leader',
} as const;

// ---------------------------------------------------------------------------
// Session store
// ---------------------------------------------------------------------------

export interface SessionRecord {
  sessionId: string;
  userId: string;
  /** SHA-256 hash of the refresh token — never store the raw token. */
  refreshTokenHash: string;
  deviceId?: string;
  userAgent?: string;
  ipAddress?: string;
  createdAt: number;
  expiresAt: number;
  revoked?: boolean;
  revokedAt?: number;
  revokedReason?: string;
}

const sessionKey = (sessionId: string) => `${NS.session}:${sessionId}`;
const userSessionsKey = (userId: string) => `${NS.userSessions}:${userId}`;

/**
 * Persist a session. Also registers it in the user's session index and, when
 * `maxConcurrentSessions` is provided, evicts the oldest sessions beyond the cap.
 */
export async function createSession(
  session: SessionRecord,
  maxConcurrentSessions?: number,
): Promise<void> {
  const ttlSeconds = Math.max(1, Math.ceil((session.expiresAt - Date.now()) / 1000));
  const pipeline = redis.pipeline();
  pipeline.set(sessionKey(session.sessionId), JSON.stringify(session), 'EX', ttlSeconds);
  pipeline.zadd(userSessionsKey(session.userId), session.createdAt, session.sessionId);
  pipeline.expire(userSessionsKey(session.userId), ttlSeconds);
  await pipeline.exec();

  if (maxConcurrentSessions && maxConcurrentSessions > 0) {
    await evictOldestSessions(session.userId, maxConcurrentSessions);
  }
}

/** Evict the oldest sessions for a user until at most `max` remain. */
export async function evictOldestSessions(userId: string, max: number): Promise<string[]> {
  const indexKey = userSessionsKey(userId);
  const count = await redis.zcard(indexKey);
  if (count <= max) return [];

  const excess = count - max;
  const oldest = await redis.zrange(indexKey, 0, excess - 1);
  if (oldest.length === 0) return [];

  const pipeline = redis.pipeline();
  for (const sessionId of oldest) {
    pipeline.del(sessionKey(sessionId));
    pipeline.zrem(indexKey, sessionId);
  }
  await pipeline.exec();
  return oldest;
}

export async function getSession(sessionId: string): Promise<SessionRecord | null> {
  const raw = await redis.get(sessionKey(sessionId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SessionRecord;
  } catch (err) {
    logger.error({ err, sessionId }, 'Failed to parse session record');
    return null;
  }
}

export async function revokeSession(sessionId: string, reason?: string): Promise<boolean> {
  const session = await getSession(sessionId);
  if (!session) return false;

  session.revoked = true;
  session.revokedAt = Date.now();
  session.revokedReason = reason;

  const ttlSeconds = Math.max(1, Math.ceil((session.expiresAt - Date.now()) / 1000));
  const pipeline = redis.pipeline();
  pipeline.set(sessionKey(sessionId), JSON.stringify(session), 'EX', ttlSeconds);
  pipeline.zrem(userSessionsKey(session.userId), sessionId);
  await pipeline.exec();
  return true;
}

/** Revoke every session belonging to a user. Returns the number revoked. */
export async function revokeAllUserSessions(userId: string, reason?: string): Promise<number> {
  const indexKey = userSessionsKey(userId);
  const sessionIds = await redis.zrange(indexKey, 0, -1);
  if (sessionIds.length === 0) return 0;

  const now = Date.now();
  const pipeline = redis.pipeline();
  for (const sessionId of sessionIds) {
    const raw = await redis.get(sessionKey(sessionId));
    if (raw) {
      try {
        const session = JSON.parse(raw) as SessionRecord;
        session.revoked = true;
        session.revokedAt = now;
        session.revokedReason = reason;
        const ttlSeconds = Math.max(1, Math.ceil((session.expiresAt - now) / 1000));
        pipeline.set(sessionKey(sessionId), JSON.stringify(session), 'EX', ttlSeconds);
      } catch (err) {
        logger.error({ err, sessionId }, 'Failed to parse session during revokeAll');
      }
    }
    pipeline.zrem(indexKey, sessionId);
  }
  await pipeline.exec();
  return sessionIds.length;
}

export async function listUserSessions(userId: string): Promise<SessionRecord[]> {
  const sessionIds = await redis.zrange(userSessionsKey(userId), 0, -1);
  if (sessionIds.length === 0) return [];

  const raws = await redis.mget(sessionIds.map(sessionKey));
  const sessions: SessionRecord[] = [];
  for (const raw of raws) {
    if (!raw) continue;
    try {
      sessions.push(JSON.parse(raw) as SessionRecord);
    } catch (err) {
      logger.error({ err }, 'Failed to parse session record in listUserSessions');
    }
  }
  return sessions;
}

// ---------------------------------------------------------------------------
// Login attempt / brute-force / lockout tracking
// ---------------------------------------------------------------------------

export interface LoginAttemptState {
  attempts: number;
  lockedUntil?: number;
  lastAttemptAt?: number;
}

const loginAttemptsKey = (identifier: string) => `${NS.loginAttempts}:${identifier}`;
const lockoutKey = (identifier: string) => `${NS.lockout}:${identifier}`;

const BASE_BACKOFF_MS = 500;
const MAX_BACKOFF_MS = 15 * 60 * 1000;
const DEFAULT_LOCKOUT_THRESHOLD = 5;
const DEFAULT_LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const ATTEMPT_WINDOW_SECONDS = 60 * 60;

/** Exponential backoff delay for the Nth failed attempt. */
export function computeBackoffMs(attempts: number): number {
  if (attempts <= 0) return 0;
  return Math.min(BASE_BACKOFF_MS * 2 ** (attempts - 1), MAX_BACKOFF_MS);
}

export async function getLoginAttemptState(identifier: string): Promise<LoginAttemptState> {
  const [attemptsRaw, lockedUntilRaw] = await Promise.all([
    redis.get(loginAttemptsKey(identifier)),
    redis.get(lockoutKey(identifier)),
  ]);
  const attempts = attemptsRaw ? Number.parseInt(attemptsRaw, 10) || 0 : 0;
  const lockedUntil = lockedUntilRaw ? Number.parseInt(lockedUntilRaw, 10) || undefined : undefined;
  return { attempts, lockedUntil };
}

export async function isAccountLocked(identifier: string): Promise<boolean> {
  const lockedUntilRaw = await redis.get(lockoutKey(identifier));
  if (!lockedUntilRaw) return false;
  const lockedUntil = Number.parseInt(lockedUntilRaw, 10);
  if (Number.isNaN(lockedUntil)) return false;
  if (lockedUntil <= Date.now()) {
    await redis.del(lockoutKey(identifier));
    return false;
  }
  return true;
}

/**
 * Record a failed login attempt. Returns the updated state including the
 * backoff delay to apply and whether the account is now locked.
 */
export async function recordFailedLogin(
  identifier: string,
  options: {
    lockoutThreshold?: number;
    lockoutDurationMs?: number;
  } = {},
): Promise<LoginAttemptState & { backoffMs: number; locked: boolean }> {
  const threshold = options.lockoutThreshold ?? DEFAULT_LOCKOUT_THRESHOLD;
  const lockoutDurationMs = options.lockoutDurationMs ?? DEFAULT_LOCKOUT_DURATION_MS;

  const attemptsKey = loginAttemptsKey(identifier);
  const attempts = await redis.incr(attemptsKey);
  if (attempts === 1) {
    await redis.expire(attemptsKey, ATTEMPT_WINDOW_SECONDS);
  }

  const backoffMs = computeBackoffMs(attempts);
  let lockedUntil: number | undefined;
  let locked = false;

  if (attempts >= threshold) {
    lockedUntil = Date.now() + lockoutDurationMs;
    await redis.set(lockoutKey(identifier), String(lockedUntil), 'PX', lockoutDurationMs);
    locked = true;
  }

  return { attempts, lockedUntil, lastAttemptAt: Date.now(), backoffMs, locked };
}

/** Clear failed-attempt and lockout state after a successful login. */
export async function clearLoginAttempts(identifier: string): Promise<void> {
  await redis.del(loginAttemptsKey(identifier), lockoutKey(identifier));
}

// ---------------------------------------------------------------------------
// Magic-link and OAuth state nonce storage
// ---------------------------------------------------------------------------

const magicLinkKey = (tokenHash: string) => `${NS.magicLink}:${tokenHash}`;
const oauthStateKey = (state: string) => `${NS.oauthState}:${state}`;

export interface MagicLinkRecord {
  userId: string;
  email?: string;
  createdAt: number;
  expiresAt: number;
  consumed?: boolean;
}

/** Store a magic-link token (keyed by its hash) with a TTL. */
export async function storeMagicLink(
  tokenHash: string,
  record: MagicLinkRecord,
  ttlSeconds?: number,
): Promise<void> {
  const ttl = ttlSeconds ?? Math.max(1, Math.ceil((record.expiresAt - Date.now()) / 1000));
  await redis.set(magicLinkKey(tokenHash), JSON.stringify(record), 'EX', ttl);
}

/** Atomically consume a magic link. Returns the record only on first use. */
export async function consumeMagicLink(tokenHash: string): Promise<MagicLinkRecord | null> {
  const key = magicLinkKey(tokenHash);
  const raw = await redis.get(key);
  if (!raw) return null;

  let record: MagicLinkRecord;
  try {
    record = JSON.parse(raw) as MagicLinkRecord;
  } catch (err) {
    logger.error({ err }, 'Failed to parse magic link record');
    await redis.del(key);
    return null;
  }

  if (record.consumed || record.expiresAt <= Date.now()) {
    await redis.del(key);
    return null;
  }

  // Delete to guarantee single use (atomic via DEL return value).
  const deleted = await redis.del(key);
  if (deleted === 0) return null;
  return record;
}

export interface OAuthStateRecord {
  provider: string;
  redirectUri?: string;
  codeVerifier?: string;
  createdAt: number;
  expiresAt: number;
}

/** Store an OAuth2 state nonce (with optional PKCE verifier) with a TTL. */
export async function storeOAuthState(
  state: string,
  record: OAuthStateRecord,
  ttlSeconds?: number,
): Promise<void> {
  const ttl = ttlSeconds ?? Math.max(1, Math.ceil((record.expiresAt - Date.now()) / 1000));
  await redis.set(oauthStateKey(state), JSON.stringify(record), 'EX', ttl);
}

/** Atomically consume an OAuth2 state nonce. Returns the record only on first use. */
export async function consumeOAuthState(state: string): Promise<OAuthStateRecord | null> {
  const key = oauthStateKey(state);
  const raw = await redis.get(key);
  if (!raw) return null;

  let record: OAuthStateRecord;
  try {
    record = JSON.parse(raw) as OAuthStateRecord;
  } catch (err) {
    logger.error({ err }, 'Failed to parse OAuth state record');
    await redis.del(key);
    return null;
  }

  const deleted = await redis.del(key);
  if (deleted === 0) return null;
  if (record.expiresAt <= Date.now()) return null;
  return record;
}

// ---------------------------------------------------------------------------
// Key-rotation lock / leader election
// ---------------------------------------------------------------------------

const KEY_ROTATION_LOCK_TTL_MS = 60_000;
const KEY_ROTATION_LEADER_TTL_MS = 30_000;

/**
 * Acquire the key-rotation lock (SET NX PX). Returns true if this caller now
 * holds the lock. The lock value should be a unique token so it can be
 * released safely with `releaseKeyRotationLock`.
 */
export async function acquireKeyRotationLock(
  ownerToken: string,
  ttlMs: number = KEY_ROTATION_LOCK_TTL_MS,
): Promise<boolean> {
  const result = await redis.set(NS.keyRotationLock, ownerToken, 'PX', ttlMs, 'NX');
  return result === 'OK';
}

/** Release the key-rotation lock only if still owned by `ownerToken`. */
export async function releaseKeyRotationLock(ownerToken: string): Promise<boolean> {
  const script = `
    if redis.call("get", KEYS[1]) == ARGV[1] then
      return redis.call("del", KEYS[1])
    else
      return 0
    end
  `;
  const released = await redis.eval(script, 1, NS.keyRotationLock, ownerToken);
  return released === 1;
}

/** Extend the key-rotation lock TTL if still owned by `ownerToken`. */
export async function refreshKeyRotationLock(
  ownerToken: string,
  ttlMs: number = KEY_ROTATION_LOCK_TTL_MS,
): Promise<boolean> {
  const script = `
    if redis.call("get", KEYS[1]) == ARGV[1] then
      return redis.call("pexpire", KEYS[1], ARGV[2])
    else
      return 0
    end
  `;
  const refreshed = await redis.eval(script, 1, NS.keyRotationLock, ownerToken, String(ttlMs));
  return refreshed === 1;
}

/**
 * Attempt to become the key-rotation leader. Returns true if this instance
 * holds leadership (or already held it and refreshed the lease).
 */
export async function acquireKeyRotationLeadership(
  instanceId: string,
  ttlMs: number = KEY_ROTATION_LEADER_TTL_MS,
): Promise<boolean> {
  const script = `
    local current = redis.call("get", KEYS[1])
    if not current or current == ARGV[1] then
      redis.call("set", KEYS[1], ARGV[1], "PX", ARGV[2])
      return 1
    else
      return 0
    end
  `;
  const acquired = await redis.eval(script, 1, NS.keyRotationLeader, instanceId, String(ttlMs));
  return acquired === 1;
}

export async function getKeyRotationLeader(): Promise<string | null> {
  return redis.get(NS.keyRotationLeader);
}

export async function releaseKeyRotationLeadership(instanceId: string): Promise<boolean> {
  const script = `
    if redis.call("get", KEYS[1]) == ARGV[1] then
      return redis.call("del", KEYS[1])
    else
      return 0
    end
  `;
  const released = await redis.eval(script, 1, NS.keyRotationLeader, instanceId);
  return released === 1;
}