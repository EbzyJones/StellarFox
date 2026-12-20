import { createHash } from 'crypto';
import { EventEmitter } from 'events';
import { Redis } from 'ioredis';
import { Counter, Histogram, Gauge, Registry } from 'prom-client';

/**
 * IDS/IPS Engine
 *
 * In-process intrusion detection and prevention with:
 *  - precompiled regex signatures (SQLi / XSS)
 *  - Redis-backed sliding-window counters (brute force, DDoS)
 *  - IP reputation / blocklist checks
 *  - geographic anomaly scoring
 *  - device fingerprint mismatch detection
 *  - unusual API pattern detection (endpoint sequence, method, payload size)
 *  - prevention: dynamic rate limits, IP blocklist, CAPTCHA challenges,
 *    temporary account lockouts, configurable WAF rules
 *  - structured security events + Prometheus metrics
 *
 * Detection path is designed to stay under 100ms: precompiled patterns,
 * Redis Lua scripts (single round-trip), and async logging.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ThreatType =
  | 'sql_injection'
  | 'xss'
  | 'brute_force'
  | 'ddos'
  | 'anomalous_traffic'
  | 'unusual_api_pattern'
  | 'geographic_anomaly'
  | 'device_fingerprint_mismatch'
  | 'ip_reputation'
  | 'waf_rule';

export type Severity = 'low' | 'medium' | 'high' | 'critical';

export type PreventionAction =
  | 'none'
  | 'rate_limit'
  | 'block_ip'
  | 'captcha'
  | 'lockout'
  | 'waf_block';

export interface SecurityEvent {
  id: string;
  timestamp: number;
  threatType: ThreatType;
  severity: Severity;
  score: number;
  ip: string;
  userId?: string;
  sessionId?: string;
  endpoint?: string;
  method?: string;
  userAgent?: string;
  country?: string;
  details: Record<string, unknown>;
  action: PreventionAction;
  latencyMs: number;
}

export interface RequestContext {
  ip: string;
  userId?: string;
  sessionId?: string;
  endpoint?: string;
  method?: string;
  userAgent?: string;
  country?: string;
  deviceFingerprint?: string;
  payload?: unknown;
  payloadSize?: number;
  headers?: Record<string, string | string[] | undefined>;
  timestamp?: number;
}

export interface DetectionResult {
  allowed: boolean;
  action: PreventionAction;
  threats: SecurityEvent[];
  captchaRequired: boolean;
  retryAfterSeconds?: number;
  reason?: string;
  latencyMs: number;
}

export interface WafRule {
  id: string;
  name: string;
  enabled: boolean;
  /** Match against endpoint path */
  pathPattern?: RegExp;
  /** Match against HTTP method */
  methods?: string[];
  /** Match against raw payload string */
  payloadPattern?: RegExp;
  /** Match against user agent */
  userAgentPattern?: RegExp;
  /** Match against country code */
  countries?: string[];
  /** Minimum payload size to trigger */
  minPayloadSize?: number;
  /** Action to take when matched */
  action: PreventionAction;
  severity: Severity;
  /** Optional block duration in seconds for block_ip actions */
  blockDurationSeconds?: number;
}

export interface IdsIpsConfig {
  redis: Redis;
  registry?: Registry;
  /** Sliding window for brute force detection (seconds) */
  bruteForceWindowSeconds: number;
  /** Max failed attempts within window before lockout */
  bruteForceThreshold: number;
  /** Lockout duration in seconds */
  lockoutDurationSeconds: number;
  /** Sliding window for DDoS detection (seconds) */
  ddosWindowSeconds: number;
  /** Max requests per IP within window */
  ddosThreshold: number;
  /** Default IP block duration in seconds */
  ipBlockDurationSeconds: number;
  /** Rate limit window in seconds */
  rateLimitWindowSeconds: number;
  /** Base rate limit (requests per window) */
  baseRateLimit: number;
  /** Minimum rate limit when throttled */
  minRateLimit: number;
  /** Max payload size in bytes before flagging */
  maxPayloadSize: number;
  /** Max distinct endpoints per window before flagging unusual API pattern */
  maxDistinctEndpoints: number;
  /** Window for API pattern analysis (seconds) */
  apiPatternWindowSeconds: number;
  /** Geographic anomaly: set of known countries per user */
  geoAnomalyThreshold: number;
  /** Score threshold to trigger prevention */
  blockScoreThreshold: number;
  /** Score threshold to trigger CAPTCHA */
  captchaScoreThreshold: number;
  /** Enable async event logging */
  asyncLogging: boolean;
  /** Custom WAF rules */
  wafRules?: WafRule[];
  /** Known malicious IPs / CIDR prefixes (simple prefix match) */
  ipReputationList?: string[];
  /** Trusted IPs that bypass checks */
  trustedIps?: string[];
}

const DEFAULT_CONFIG: Omit<IdsIpsConfig, 'redis'> = {
  bruteForceWindowSeconds: 300,
  bruteForceThreshold: 5,
  lockoutDurationSeconds: 900,
  ddosWindowSeconds: 60,
  ddosThreshold: 100,
  ipBlockDurationSeconds: 3600,
  rateLimitWindowSeconds: 60,
  baseRateLimit: 60,
  minRateLimit: 10,
  maxPayloadSize: 1024 * 1024, // 1MB
  maxDistinctEndpoints: 30,
  apiPatternWindowSeconds: 60,
  geoAnomalyThreshold: 0.7,
  blockScoreThreshold: 80,
  captchaScoreThreshold: 50,
  asyncLogging: true,
  wafRules: [],
  ipReputationList: [],
  trustedIps: [],
};

// ---------------------------------------------------------------------------
// Precompiled signatures
// ---------------------------------------------------------------------------

const SQLI_PATTERNS: RegExp[] = [
  /(\b(union|select|insert|update|delete|drop|alter|create|truncate|exec|execute)\b[\s\S]*\b(from|into|table|database|where)\b)/i,
  /(\bor\b|\band\b)\s+['"]?\d+['"]?\s*=\s*['"]?\d+/i,
  /['"]\s*(or|and)\s+['"]?\w+['"]?\s*=\s*['"]?\w+/i,
  /;\s*(drop|delete|update|insert|alter|create)\s+/i,
  /(--|\/\*|\*\/|#)\s*$/m,
  /\bwaitfor\s+delay\b/i,
  /\bsleep\s*\(\s*\d+\s*\)/i,
  /\bbenchmark\s*\(/i,
  /\binformation_schema\b/i,
  /\bxp_cmdshell\b/i,
  /\bload_file\s*\(/i,
  /\binto\s+outfile\b/i,
  /'\s*;\s*--/i,
  /\bchar\s*\(\s*\d+\s*\)/i,
  /\bconcat\s*\(\s*0x/i,
];

const XSS_PATTERNS: RegExp[] = [
  /<\s*script\b[^>]*>/i,
  /<\s*\/\s*script\s*>/i,
  /javascript\s*:/i,
  /vbscript\s*:/i,
  /data\s*:\s*text\/html/i,
  /<\s*iframe\b/i,
  /<\s*object\b/i,
  /<\s*embed\b/i,
  /<\s*svg\b[^>]*on\w+\s*=/i,
  /<\s*img\b[^>]*on\w+\s*=/i,
  /<\s*body\b[^>]*on\w+\s*=/i,
  /\bon(load|error|click|mouseover|focus|blur|submit|change|input)\s*=/i,
  /document\.(cookie|domain|write|location)/i,
  /window\.(location|document)/i,
  /eval\s*\(/i,
  /expression\s*\(/i,
  /alert\s*\(/i,
  /prompt\s*\(/i,
  /confirm\s*\(/i,
  /<\s*meta\b[^>]*http-equiv/i,
  /<\s*link\b[^>]*rel\s*=\s*['"]?import/i,
];

// ---------------------------------------------------------------------------
// Lua scripts (single round-trip sliding window)
// ---------------------------------------------------------------------------

/**
 * Sliding-window counter using a sorted set.
 * KEYS[1] = zset key
 * ARGV[1] = now (ms)
 * ARGV[2] = window (ms)
 * ARGV[3] = limit
 * ARGV[4] = unique member
 * Returns: { count, allowed (1/0), ttl_ms }
 */
const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
local count = redis.call('ZCARD', key)
local allowed = 0
if count < limit then
  redis.call('ZADD', key, now, member)
  count = count + 1
  allowed = 1
end
redis.call('PEXPIRE', key, window + 1000)
return { count, allowed, window }
`;

/**
 * Atomic check-and-set for IP blocklist with TTL.
 * KEYS[1] = block key
 * ARGV[1] = ttl seconds
 * ARGV[2] = reason
 * Returns: 1 if newly blocked, 0 if already blocked
 */
const BLOCK_IP_LUA = `
local key = KEYS[1]
local ttl = tonumber(ARGV[1])
local reason = ARGV[2]
local exists = redis.call('EXISTS', key)
redis.call('SET', key, reason, 'EX', ttl)
return exists == 0 and 1 or 0
`;

/**
 * Atomic lockout check-and-set for accounts.
 * KEYS[1] = lockout key
 * ARGV[1] = ttl seconds
 * ARGV[2] = reason
 * Returns: 1 if newly locked, 0 if already locked
 */
const LOCKOUT_LUA = `
local key = KEYS[1]
local ttl = tonumber(ARGV[1])
local reason = ARGV[2]
local exists = redis.call('EXISTS', key)
redis.call('SET', key, reason, 'EX', ttl)
return exists == 0 and 1 or 0
`;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function generateEventId(): string {
  return `sec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function flattenPayload(payload: unknown, maxDepth = 5): string {
  if (payload == null) return '';
  if (typeof payload === 'string') return payload;
  if (typeof payload === 'number' || typeof payload === 'boolean') return String(payload);
  if (maxDepth <= 0) return '';
  if (Array.isArray(payload)) {
    return payload.map((p) => flattenPayload(p, maxDepth - 1)).join(' ');
  }
  if (typeof payload === 'object') {
    const parts: string[] = [];
    for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
      parts.push(k);
      parts.push(flattenPayload(v, maxDepth - 1));
    }
    return parts.join(' ');
  }
  return '';
}

function hashFingerprint(fp: string): string {
  return createHash('sha256').update(fp).digest('hex').slice(0, 32);
}

function severityFromScore(score: number): Severity {
  if (score >= 90) return 'critical';
  if (score >= 70) return 'high';
  if (score >= 40) return 'medium';
  return 'low';
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export class IdsIpsService extends EventEmitter {
  private readonly redis: Redis;
  private readonly config: IdsIpsConfig;
  private readonly registry: Registry;

  // Prometheus metrics
  private readonly detectionsTotal: Counter<string>;
  private readonly preventionActionsTotal: Counter<string>;
  private readonly detectionLatency: Histogram<string>;
  private readonly blockedIpsGauge: Gauge<string>;
  private readonly activeLockoutsGauge: Gauge<string>;
  private readonly requestsTotal: Counter<string>;

  // In-memory caches (short TTL) to reduce Redis round-trips
  private readonly ipBlockCache = new Map<string, { blocked: boolean; expiresAt: number }>();
  private readonly lockoutCache = new Map<string, { locked: boolean; expiresAt: number }>();
  private readonly geoHistoryCache = new Map<string, { countries: Set<string>; expiresAt: number }>();
  private readonly fingerprintCache = new Map<string, { hash: string; expiresAt: number }>();

  private readonly wafRules: WafRule[];
  private readonly ipReputationList: string[];
  private readonly trustedIps: Set<string>;

  constructor(config: IdsIpsConfig) {
    super();
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.redis = config.redis;
    this.registry = config.registry ?? new Registry();
    this.wafRules = this.config.wafRules ?? [];
    this.ipReputationList = this.config.ipReputationList ?? [];
    this.trustedIps = new Set(this.config.trustedIps ?? []);

    this.detectionsTotal = new Counter({
      name: 'ids_ips_detections_total',
      help: 'Total number of threat detections',
      labelNames: ['threat_type', 'severity'],
      registers: [this.registry],
    });

    this.preventionActionsTotal = new Counter({
      name: 'ids_ips_prevention_actions_total',
      help: 'Total number of prevention actions taken',
      labelNames: ['action'],
      registers: [this.registry],
    });

    this.detectionLatency = new Histogram({
      name: 'ids_ips_detection_latency_ms',
      help: 'Detection latency in milliseconds',
      labelNames: ['threat_type'],
      buckets: [1, 5, 10, 25, 50, 75, 100, 250, 500],
      registers: [this.registry],
    });

    this.blockedIpsGauge = new Gauge({
      name: 'ids_ips_blocked_ips',
      help: 'Number of currently blocked IPs (approximate)',
      registers: [this.registry],
    });

    this.activeLockoutsGauge = new Gauge({
      name: 'ids_ips_active_lockouts',
      help: 'Number of active account lockouts (approximate)',
      registers: [this.registry],
    });

    this.requestsTotal = new Counter({
      name: 'ids_ips_requests_total',
      help: 'Total requests inspected',
      labelNames: ['allowed'],
      registers: [this.registry],
    });
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  /**
   * Main entry point. Inspects a request and returns a detection result.
   * Designed to complete in <100ms.
   */
  async inspect(ctx: RequestContext): Promise<DetectionResult> {
    const start = performance.now();
    const now = ctx.timestamp ?? Date.now();
    const threats: SecurityEvent[] = [];
    let action: PreventionAction = 'none';
    let allowed = true;
    let captchaRequired = false;
    let retryAfterSeconds: number | undefined;
    let reason: string | undefined;

    // Trusted IPs bypass all checks
    if (this.trustedIps.has(ctx.ip)) {
      const latencyMs = performance.now() - start;
      this.requestsTotal.inc({ allowed: 'true' });
      return { allowed: true, action: 'none', threats, captchaRequired: false, latencyMs };
    }

    try {
      // 1. IP blocklist check (fast path)
      const blockCheck = await this.isIpBlocked(ctx.ip);
      if (blockCheck) {
        const ev = this.buildEvent('ip_reputation', 100, ctx, {
          reason: 'ip_blocked',
        }, 'block_ip');
        threats.push(ev);
        action = 'block_ip';
        allowed = false;
        reason = 'ip_blocked';
        this.recordThreat(ev, start);
        this.requestsTotal.inc({ allowed: 'false' });
        return { allowed: false, action, threats, captchaRequired, reason, latencyMs: performance.now() - start };
      }

      // 2. IP reputation list check
      if (this.isIpReputable(ctx.ip)) {
        const ev = this.buildEvent('ip_reputation', 85, ctx, {
          reason: 'ip_in_reputation_list',
        }, 'block_ip');
        threats.push(ev);
        action = 'block_ip';
        allowed = false;
        reason = 'ip_reputation';
        await this.blockIp(ctx.ip, this.config.ipBlockDurationSeconds, 'ip_reputation');
        this.recordThreat(ev, start);
        this.requestsTotal.inc({ allowed: 'false' });
        return { allowed: false, action, threats, captchaRequired, reason, latencyMs: performance.now() - start };
      }

      // 3. Account lockout check
      if (ctx.userId) {
        const locked = await this.isAccountLocked(ctx.userId);
        if (locked) {
          const ev = this.buildEvent('brute_force', 90, ctx, {
            reason: 'account_locked',
          }, 'lockout');
          threats.push(ev);
          action = 'lockout';
          allowed = false;
          reason = 'account_locked';
          this.recordThreat(ev, start);
          this.requestsTotal.inc({ allowed: 'false' });
          return { allowed: false, action, threats, captchaRequired, reason, latencyMs: performance.now() - start };
        }
      }

      // 4. Signature-based detection (SQLi / XSS) — synchronous, precompiled
      const payloadStr = flattenPayload(ctx.payload);
      const signatureScore = this.checkSignatures(payloadStr, ctx, threats);

      // 5. WAF rules — synchronous
      const wafScore = this.checkWafRules(ctx, payloadStr, threats);

      // 6. Payload size anomaly — synchronous
      const payloadSize = ctx.payloadSize ?? payloadStr.length;
      if (payloadSize > this.config.maxPayloadSize) {
        const ev = this.buildEvent('anomalous_traffic', 60, ctx, {
          payloadSize,
          maxPayloadSize: this.config.maxPayloadSize,
        }, 'rate_limit');
        threats.push(ev);
      }

      // 7. Device fingerprint mismatch — synchronous + cache
      const fpScore = this.checkDeviceFingerprint(ctx, threats);

      // 8. Geographic anomaly — synchronous + cache
      const geoScore = this.checkGeographicAnomaly(ctx, threats);

      // 9. Redis-backed sliding windows (single round-trip each, parallelized)
      const [ddosResult, bruteForceResult, apiPatternResult] = await Promise.all([
        this.checkDdos(ctx, now),
        ctx.userId ? this.checkBruteForce(ctx, now) : Promise.resolve({ triggered: false, count: 0 }),
        this.checkApiPattern(ctx, now),
      ]);

      if (ddosResult.triggered) {
        const ev = this.buildEvent('ddos', 95, ctx, {
          count: ddosResult.count,
          threshold: this.config.ddosThreshold,
          windowSeconds: this.config.ddosWindowSeconds,
        }, 'block_ip');
        threats.push(ev);
      }

      if (bruteForceResult.triggered) {
        const ev = this.buildEvent('brute_force', 90, ctx, {
          count: bruteForceResult.count,
          threshold: this.config.bruteForceThreshold,
          windowSeconds: this.config.bruteForceWindowSeconds,
        }, 'lockout');
        threats.push(ev);
      }

      if (apiPatternResult.triggered) {
        const ev = this.buildEvent('unusual_api_pattern', 70, ctx, {
          distinctEndpoints: apiPatternResult.distinctEndpoints,
          threshold: this.config.maxDistinctEndpoints,
          windowSeconds: this.config.apiPatternWindowSeconds,
        }, 'rate_limit');
        threats.push(ev);
      }

      // 10. Aggregate score & decide prevention
      const totalScore = Math.min(
        100,
        signatureScore + wafScore + fpScore + geoScore +
        (ddosResult.triggered ? 95 : 0) +
        (bruteForceResult.triggered ? 90 : 0) +
        (apiPatternResult.triggered ? 70 : 0) +
        (payloadSize > this.config.maxPayloadSize ? 60 : 0),
      );

      if (totalScore >= this.config.blockScoreThreshold) {
        // Determine strongest action
        action = this.strongestAction(threats);
        allowed = false;
        reason = threats[threats.length - 1]?.threatType ?? 'blocked';

        if (action === 'block_ip') {
          await this.blockIp(ctx.ip, this.config.ipBlockDurationSeconds, reason);
        } else if (action === 'lockout' && ctx.userId) {
          await this.lockAccount(ctx.userId, this.config.lockoutDurationSeconds, reason);
        } else if (action === 'captcha') {
          captchaRequired = true;
        } else if (action === 'rate_limit') {
          retryAfterSeconds = this.config.rateLimitWindowSeconds;
        }
      } else if (totalScore >= this.config.captchaScoreThreshold) {
        action = 'captcha';
        captchaRequired = true;
        allowed = true; // allow but require CAPTCHA
        reason = 'captcha_required';
      }

      // 11. Dynamic rate limiting (always applied)
      const rateLimitResult = await this.checkRateLimit(ctx, now, totalScore);
      if (!rateLimitResult.allowed) {
        allowed = false;
        if (action === 'none') action = 'rate_limit';
        retryAfterSeconds = rateLimitResult.retryAfterSeconds;
        reason = reason ?? 'rate_limited';
        const ev = this.buildEvent('anomalous_traffic', 55, ctx, {
          count: rateLimitResult.count,
          limit: rateLimitResult.limit,
        }, 'rate_limit');
        threats.push(ev);
      }

      // 12. Record metrics & emit events
      for (const ev of threats) {
        this.recordThreat(ev, start);
      }
      if (action !== 'none') {
        this.preventionActionsTotal.inc({ action });
      }
      this.requestsTotal.inc({ allowed: allowed ? 'true' : 'false' });

      const latencyMs = performance.now() - start;
      if (latencyMs > 100) {
        this.emit('latency_warning', { latencyMs, endpoint: ctx.endpoint, ip: ctx.ip });
      }

      return { allowed, action, threats, captchaRequired, retryAfterSeconds, reason, latencyMs };
    } catch (err) {
      // Fail-open on internal errors to avoid blocking legitimate traffic,
      // but emit an error event for observability.
      this.emit('error', err);
      const latencyMs = performance.now() - start;
      this.requestsTotal.inc({ allowed: 'true' });
      return {
        allowed: true,
        action: 'none',
        threats,
        captchaRequired: false,
        reason: 'internal_error',
        latencyMs,
      };
    }
  }

  /**
   * Record a failed authentication attempt (for brute force detection).
   */
  async recordFailedAuth(userId: string, ip: string): Promise<void> {
    const now = Date.now();
    const key = `ids:bf:${userId}`;
    const member = `${now}:${Math.random().toString(36).slice(2, 8)}`;
    const result = await this.redis.eval(
      SLIDING_WINDOW_LUA,
      1,
      key,
      String(now),
      String(this.config.bruteForceWindowSeconds * 1000),
      String(this.config.bruteForceThreshold),
      member,
    ) as [number, number, number];

    const count = result[0];
    if (count >= this.config.bruteForceThreshold) {
      await this.lockAccount(userId, this.config.lockoutDurationSeconds, 'brute_force');
      const ev = this.buildEvent('brute_force', 90, { ip, userId }, {
        count,
        threshold: this.config.bruteForceThreshold,
      }, 'lockout');
      this.recordThreat(ev, performance.now());
      this.preventionActionsTotal.inc({ action: 'lockout' });
    }
  }

  /**
   * Manually block an IP.
   */
  async blockIp(ip: string, durationSeconds: number, reason: string): Promise<boolean> {
    const key = `ids:block:${ip}`;
    const result = await this.redis.eval(
      BLOCK_IP_LUA,
      1,
      key,
      String(durationSeconds),
      reason,
    ) as number;
    this.ipBlockCache.set(ip, { blocked: true, expiresAt: Date.now() + durationSeconds * 1000 });
    if (result === 1) {
      this.blockedIpsGauge.inc();
      this.emit('ip_blocked', { ip, durationSeconds, reason });
    }
    return result === 1;
  }

  /**
   * Manually unblock an IP.
   */
  async unblockIp(ip: string): Promise<void> {
    await this.redis.del(`ids:block:${ip}`);
    this.ipBlockCache.delete(ip);
    this.emit('ip_unblocked', { ip });
  }

  /**
   * Manually lock an account.
   */
  async lockAccount(userId: string, durationSeconds: number, reason: string): Promise<boolean> {
    const key = `ids:lock:${userId}`;
    const result = await this.redis.eval(
      LOCKOUT_LUA,
      1,
      key,
      String(durationSeconds),
      reason,
    ) as number;
    this.lockoutCache.set(userId, { locked: true, expiresAt: Date.now() + durationSeconds * 1000 });
    if (result === 1) {
      this.activeLockoutsGauge.inc();
      this.emit('account_locked', { userId, durationSeconds, reason });
    }
    return result === 1;
  }

  /**
   * Manually unlock an account.
   */
  async unlockAccount(userId: string): Promise<void> {
    await this.redis.del(`ids:lock:${userId}`);
    this.lockoutCache.delete(userId);
    this.emit('account_unlocked', { userId });
  }

  /**
   * Check if an IP is currently blocked.
   */
  async isIpBlocked(ip: string): Promise<boolean> {
    const cached = this.ipBlockCache.get(ip);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.blocked;
    }
    const exists = await this.redis.exists(`ids:block:${ip}`);
    const blocked = exists === 1;
    this.ipBlockCache.set(ip, { blocked, expiresAt: Date.now() + 5000 });
    return blocked;
  }

  /**
   * Check if an account is currently locked.
   */
  async isAccountLocked(userId: string): Promise<boolean> {
    const cached = this.lockoutCache.get(userId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.locked;
    }
    const exists = await this.redis.exists(`ids:lock:${userId}`);
    const locked = exists === 1;
    this.lockoutCache.set(userId, { locked, expiresAt: Date.now() + 5000 });
    return locked;
  }

  /**
   * Add a WAF rule at runtime.
   */
  addWafRule(rule: WafRule): void {
    this.wafRules.push(rule);
  }

  /**
   * Remove a WAF rule by id.
   */
  removeWafRule(ruleId: string): void {
    const idx = this.wafRules.findIndex((r) => r.id === ruleId);
    if (idx >= 0) this.wafRules.splice(idx, 1);
  }

  /**
   * Get Prometheus metrics registry.
   */
  getMetricsRegistry(): Registry {
    return this.registry;
  }

  // -------------------------------------------------------------------------
  // Detection internals
  // -------------------------------------------------------------------------

  private checkSignatures(payload: string, ctx: RequestContext, threats: SecurityEvent[]): number {
    if (!payload) return 0;
    let score = 0;

    for (const pattern of SQLI_PATTERNS) {
      if (pattern.test(payload)) {
        const ev = this.buildEvent('sql_injection', 85, ctx, {
          pattern: pattern.source,
        }, 'block_ip');
        threats.push(ev);
        score = Math.max(score, 85);
        break; // one match per category is enough
      }
    }

    for (const pattern of XSS_PATTERNS) {
      if (pattern.test(payload)) {
        const ev = this.buildEvent('xss', 80, ctx, {
          pattern: pattern.source,
        }, 'block_ip');
        threats.push(ev);
        score = Math.max(score, 80);
        break;
      }
    }

    return score;
  }

  private checkWafRules(ctx: RequestContext, payload: string, threats: SecurityEvent[]): number {
    let score = 0;
    for (const rule of this.wafRules) {
      if (!rule.enabled) continue;
      let matched = true;

      if (rule.pathPattern && ctx.endpoint) {
        matched = matched && rule.pathPattern.test(ctx.endpoint);
      }
      if (rule.methods && ctx.method) {
        matched = matched && rule.methods.includes(ctx.method.toUpperCase());
      }
      if (rule.payloadPattern) {
        matched = matched && rule.payloadPattern.test(payload);
      }
      if (rule.userAgentPattern && ctx.userAgent) {
        matched = matched && rule.userAgentPattern.test(ctx.userAgent);
      }
      if (rule.countries && ctx.country) {
        matched = matched && rule.countries.includes(ctx.country.toUpperCase());
      }
      if (rule.minPayloadSize !== undefined) {
        matched = matched && (ctx.payloadSize ?? payload.length) >= rule.minPayloadSize;
      }

      if (matched) {
        const ev = this.buildEvent('waf_rule', this.severityToScore(rule.severity), ctx, {
          ruleId: rule.id,
          ruleName: rule.name,
        }, rule.action);
        threats.push(ev);
        score = Math.max(score, this.severityToScore(rule.severity));
      }
    }
    return score;
  }

  private checkDeviceFingerprint(ctx: RequestContext, threats: SecurityEvent[]): number {
    if (!ctx.deviceFingerprint || !ctx.userId) return 0;

    const key = `ids:fp:${ctx.userId}`;
    const hash = hashFingerprint(ctx.deviceFingerprint);
    const cached = this.fingerprintCache.get(key);

    if (cached && cached.expiresAt > Date.now()) {
      if (cached.hash !== hash) {
        const ev = this.buildEvent('device_fingerprint_mismatch', 65, ctx, {
          expectedHash: cached.hash,
          actualHash: hash,
        }, 'captcha');
        threats.push(ev);
        return 65;
      }
      return 0;
    }

    // Store asynchronously; first-seen fingerprint is trusted
    this.fingerprintCache.set(key, { hash, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
    this.redis.set(`ids:fp:${ctx.userId}`, hash, 'EX', 24 * 60 * 60).catch(() => {});
    return 0;
  }

  private checkGeographicAnomaly(ctx: RequestContext, threats: SecurityEvent[]): number {
    if (!ctx.country || !ctx.userId) return 0;

    const key = `ids:geo:${ctx.userId}`;
    const country = ctx.country.toUpperCase();
    const cached = this.geoHistoryCache.get(key);

    if (cached && cached.expiresAt > Date.now()) {
      if (cached.countries.size > 0 && !cached.countries.has(country)) {
        const ev = this.buildEvent('geographic_anomaly', 60, ctx, {
          knownCountries: Array.from(cached.countries),
          actualCountry: country,
        }, 'captcha');
        threats.push(ev);
        return 60;
      }
      cached.countries.add(country);
      return 0;
    }

    // First-seen country is trusted; record it
    const countries = new Set<string>([country]);
    this.geoHistoryCache.set(key, { countries, expiresAt: Date.now() + 60 * 60 * 1000 });
    this.redis.sadd(`ids:geo:${ctx.userId}`, country).catch(() => {});
    this.redis.expire(`ids:geo:${ctx.userId}`, 60 * 60).catch(() => {});
    return 0;
  }

  private async checkDdos(
    ctx: RequestContext,
    now: number,
  ): Promise<{ triggered: boolean; count: number }> {
    const key = `ids:ddos:${ctx.ip}`;
    const member = `${now}:${Math.random().toString(36).slice(2, 8)}`;
    const result = await this.redis.eval(
      SLIDING_WINDOW_LUA,
      1,
      key,
      String(now),
      String(this.config.ddosWindowSeconds * 1000),
      String(this.config.ddosThreshold),
      member,
    ) as [number, number, number];

    const count = result[0];
    return { triggered: count >= this.config.ddosThreshold, count };
  }

  private async checkBruteForce(
    ctx: RequestContext,
    now: number,
  ): Promise<{ triggered: boolean; count: number }> {
    if (!ctx.userId) return { triggered: false, count: 0 };
    const key = `ids:bf:${ctx.userId}`;
    const member = `${now}:${Math.random().toString(36).slice(2, 8)}`;
    const result = await this.redis.eval(
      SLIDING_WINDOW_LUA,
      1,
      key,
      String(now),
      String(this.config.bruteForceWindowSeconds * 1000),
      String(this.config.bruteForceThreshold),
      member,
    ) as [number, number, number];

    const count = result[0];
    return { triggered: count >= this.config.bruteForceThreshold, count };
  }

  private async checkApiPattern(
    ctx: RequestContext,
    now: number,
  ): Promise<{ triggered: boolean; distinctEndpoints: number }> {
    if (!ctx.endpoint) return { triggered: false, distinctEndpoints: 0 };
    const key = `ids:api:${ctx.ip}`;
    const windowMs = this.config.apiPatternWindowSeconds * 1000;

    // Use a sorted set of endpoint hashes with timestamps
    const member = `${ctx.endpoint}:${now}:${Math.random().toString(36).slice(2, 8)}`;
    await this.redis.zadd(key, now, member);
    await this.redis.zremrangebyscore(key, 0, now - windowMs);
    await this.redis.pexpire(key, windowMs + 1000);

    const members = await this.redis.zrange(key, 0, -1);
    const distinct = new Set<string>();
    for (const m of members) {
      const idx = m.indexOf(':');
      if (idx > 0) distinct.add(m.slice(0, idx));
    }

    return {
      triggered: distinct.size > this.config.maxDistinctEndpoints,
      distinctEndpoints: distinct.size,
    };
  }

  private async checkRateLimit(
    ctx: RequestContext,
    now: number,
    threatScore: number,
  ): Promise<{ allowed: boolean; count