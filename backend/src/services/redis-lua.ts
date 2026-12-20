// ============================================================
// Redis Lua Script Utility
// Atomic operations using Lua scripts to prevent race conditions
// ============================================================

import type Redis from 'ioredis';
import { logger } from '../utils/logger';

/**
 * Lua script for atomic INCR + EXPIRE operation.
 * 
 * Returns the new incremented value.
 * If the value is 1 (meaning the key was just created), sets the expiration.
 * 
 * @param key - The Redis key to increment
 * @param ttl - Time to live in seconds (only set if key is new)
 * 
 * Equivalent to:
 *   local val = redis.call('INCR', key)
 *   if val == 1 then
 *     redis.call('EXPIRE', key, ttl)
 *   end
 *   return val
 */
const INCR_EXPIRE_SCRIPT = `
local val = redis.call('INCR', KEYS[1])
if val == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
end
return val
`;

/**
 * Loads and executes the INCR + EXPIRE Lua script atomically.
 * 
 * If process crashes between INCR and EXPIRE (separate commands),
 * the key persists forever. This Lua script ensures both operations
 * happen atomically on the Redis side.
 * 
 * @param redis - ioredis client instance
 * @param key - The Redis key to increment
 * @param ttl - Time to live in seconds (only set when key is first created)
 * @returns The new incremented value (always >= 1)
 * 
 * @throws If Redis operation fails
 */
export async function incrWithExpire(
  redis: Redis,
  key: string,
  ttl: number,
): Promise<number> {
  try {
    // EVAL key count key1 arg1 arg2 ...
    // We have 1 key and 1 arg (the TTL)
    const result = await redis.eval(INCR_EXPIRE_SCRIPT, 1, key, ttl);
    return result as number;
  } catch (err) {
    logger.error({ err, key, ttl }, 'incrWithExpire: Redis Lua script failed');
    throw err;
  }
}

/**
 * Registers the Lua script with Redis for optimal performance.
 * Returns the SHA1 hash of the script for later use via EVALSHA.
 * 
 * Note: This is optional. redis.eval() will automatically load the script
 * if not already cached, but pre-registering can improve performance
 * in high-throughput scenarios.
 * 
 * @param redis - ioredis client instance
 * @returns SHA1 hash of the script
 */
export async function registerLuaScripts(redis: Redis): Promise<string> {
  try {
    const sha = await redis.script('LOAD', INCR_EXPIRE_SCRIPT);
    logger.debug({ sha }, 'registerLuaScripts: INCR_EXPIRE script registered');
    return sha as string;
  } catch (err) {
    logger.error({ err }, 'registerLuaScripts: Failed to register Lua scripts');
    throw err;
  }
}

/**
 * Executes the INCR + EXPIRE Lua script using EVALSHA for better performance.
 * Falls back to EVAL if the script is not loaded.
 * 
 * @param redis - ioredis client instance
 * @param sha - SHA1 hash of the script
 * @param key - The Redis key to increment
 * @param ttl - Time to live in seconds
 * @returns The new incremented value
 * 
 * @throws If Redis operation fails
 */
export async function incrWithExpireSha(
  redis: Redis,
  sha: string,
  key: string,
  ttl: number,
): Promise<number> {
  try {
    const result = await redis.evalsha(sha, 1, key, ttl);
    return result as number;
  } catch (err: any) {
    // NOSCRIPT error means script not loaded, fall back to EVAL
    if (err.message && err.message.includes('NOSCRIPT')) {
      logger.debug({ sha }, 'incrWithExpireSha: Script not in cache, falling back to EVAL');
      return incrWithExpire(redis, key, ttl);
    }
    logger.error({ err, key, ttl }, 'incrWithExpireSha: Redis Lua script failed');
    throw err;
  }
}

// ============================================================
// IDS/IPS state helpers
// Atomic Lua scripts for blocklists, threat scores, lockouts
// and CAPTCHA challenges. All operations are single round-trips
// so detection stays well under the 100ms latency budget.
// ============================================================

/**
 * Atomically adds a threat score delta to a key and refreshes its TTL.
 * Returns the new score. If the score reaches or exceeds `threshold`,
 * the key is also added to the blocklist set with the given block TTL.
 *
 * KEYS[1] = score key
 * KEYS[2] = blocklist set key
 * ARGV[1] = delta
 * ARGV[2] = score TTL (seconds)
 * ARGV[3] = threshold
 * ARGV[4] = block TTL (seconds)
 * ARGV[5] = member to add to blocklist (e.g. IP)
 *
 * Returns { newScore, blocked (0|1) }
 */
const THREAT_SCORE_SCRIPT = `
local score = redis.call('INCRBY', KEYS[1], ARGV[1])
redis.call('EXPIRE', KEYS[1], ARGV[2])
local blocked = 0
if score >= tonumber(ARGV[3]) then
  redis.call('ZADD', KEYS[2], tonumber(ARGV[4]) + tonumber(redis.call('TIME')[1]), ARGV[5])
  blocked = 1
end
return { score, blocked }
`;

/**
 * Atomically records a failed attempt and, once the threshold is reached,
 * sets a lockout key with a TTL. Returns { attempts, locked (0|1) }.
 *
 * KEYS[1] = attempts key
 * KEYS[2] = lockout key
 * ARGV[1] = max attempts
 * ARGV[2] = attempts window TTL (seconds)
 * ARGV[3] = lockout TTL (seconds)
 */
const LOCKOUT_SCRIPT = `
local attempts = redis.call('INCR', KEYS[1])
if attempts == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[2])
end
local locked = 0
if attempts >= tonumber(ARGV[1]) then
  redis.call('SET', KEYS[2], '1', 'EX', ARGV[3])
  locked = 1
end
return { attempts, locked }
`;

/**
 * Atomically checks whether an IP is blocked. Expired blocklist entries
 * are pruned lazily. Returns 1 if blocked, 0 otherwise.
 *
 * KEYS[1] = blocklist sorted set key
 * ARGV[1] = member (IP)
 */
const IS_BLOCKED_SCRIPT = `
local now = tonumber(redis.call('TIME')[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)
local score = redis.call('ZSCORE', KEYS[1], ARGV[1])
if score and tonumber(score) > now then
  return 1
end
return 0
`;

/**
 * Atomically stores a CAPTCHA challenge with a TTL and returns 1.
 * Used to avoid a separate SET + EXPIRE round-trip.
 *
 * KEYS[1] = challenge key
 * ARGV[1] = challenge payload
 * ARGV[2] = TTL (seconds)
 */
const STORE_CAPTCHA_SCRIPT = `
redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
return 1
`;

/**
 * Atomically verifies and consumes a CAPTCHA challenge (single use).
 * Returns 1 if the stored payload matched, 0 otherwise.
 *
 * KEYS[1] = challenge key
 * ARGV[1] = expected payload
 */
const VERIFY_CAPTCHA_SCRIPT = `
local stored = redis.call('GET', KEYS[1])
if stored and stored == ARGV[1] then
  redis.call('DEL', KEYS[1])
  return 1
end
return 0
`;

export interface ThreatScoreResult {
  score: number;
  blocked: boolean;
}

/**
 * Increments a threat score atomically and blocks the member when the
 * threshold is reached.
 */
export async function addThreatScore(
  redis: Redis,
  scoreKey: string,
  blocklistKey: string,
  member: string,
  delta: number,
  scoreTtlSeconds: number,
  threshold: number,
  blockTtlSeconds: number,
): Promise<ThreatScoreResult> {
  try {
    const result = (await redis.eval(
      THREAT_SCORE_SCRIPT,
      2,
      scoreKey,
      blocklistKey,
      delta,
      scoreTtlSeconds,
      threshold,
      blockTtlSeconds,
      member,
    )) as [number, number];
    return { score: Number(result[0]), blocked: Number(result[1]) === 1 };
  } catch (err) {
    logger.error({ err, scoreKey, member }, 'addThreatScore: Redis Lua script failed');
    throw err;
  }
}

export interface LockoutResult {
  attempts: number;
  locked: boolean;
}

/**
 * Records a failed attempt and applies a lockout once the threshold is met.
 */
export async function recordFailedAttempt(
  redis: Redis,
  attemptsKey: string,
  lockoutKey: string,
  maxAttempts: number,
  windowTtlSeconds: number,
  lockoutTtlSeconds: number,
): Promise<LockoutResult> {
  try {
    const result = (await redis.eval(
      LOCKOUT_SCRIPT,
      2,
      attemptsKey,
      lockoutKey,
      maxAttempts,
      windowTtlSeconds,
      lockoutTtlSeconds,
    )) as [number, number];
    return { attempts: Number(result[0]), locked: Number(result[1]) === 1 };
  } catch (err) {
    logger.error({ err, attemptsKey }, 'recordFailedAttempt: Redis Lua script failed');
    throw err;
  }
}

/**
 * Checks whether a member is currently blocked (pruning expired entries).
 */
export async function isBlocked(
  redis: Redis,
  blocklistKey: string,
  member: string,
): Promise<boolean> {
  try {
    const result = await redis.eval(IS_BLOCKED_SCRIPT, 1, blocklistKey, member);
    return Number(result) === 1;
  } catch (err) {
    logger.error({ err, blocklistKey, member }, 'isBlocked: Redis Lua script failed');
    throw err;
  }
}

/**
 * Stores a CAPTCHA challenge payload with a TTL.
 */
export async function storeCaptchaChallenge(
  redis: Redis,
  challengeKey: string,
  payload: string,
  ttlSeconds: number,
): Promise<void> {
  try {
    await redis.eval(STORE_CAPTCHA_SCRIPT, 1, challengeKey, payload, ttlSeconds);
  } catch (err) {
    logger.error({ err, challengeKey }, 'storeCaptchaChallenge: Redis Lua script failed');
    throw err;
  }
}

/**
 * Verifies and consumes a CAPTCHA challenge (single use).
 */
export async function verifyCaptchaChallenge(
  redis: Redis,
  challengeKey: string,
  expectedPayload: string,
): Promise<boolean> {
  try {
    const result = await redis.eval(VERIFY_CAPTCHA_SCRIPT, 1, challengeKey, expectedPayload);
    return Number(result) === 1;
  } catch (err) {
    logger.error({ err, challengeKey }, 'verifyCaptchaChallenge: Redis Lua script failed');
    throw err;
  }
}
