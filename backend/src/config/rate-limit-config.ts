/**
 * Per-Endpoint Rate Limit Configuration
 * 
 * Defines granular rate limiting policies for different endpoint categories
 * and traffic patterns. Can be extended or overridden per environment.
 */

import { TokenBucketConfig, tokenBucketPresets } from '../services/token-bucket-limiter';

export interface EndpointRateLimitPolicy {
  /** Route path pattern (supports wildcards) */
  path: string;
  /** HTTP methods to apply limit to (empty = all) */
  methods?: string[];
  /** Token bucket configuration */
  config: TokenBucketConfig;
  /** Key generation strategy */
  keyStrategy: 'ip' | 'userId' | 'api-key' | 'global' | 'combined';
  /** Whether to bypass the limiter for specific conditions */
  bypass?: (context: RateLimitContext) => boolean;
  /** Description for monitoring/logging */
  description?: string;
}

export interface RateLimitContext {
  method: string;
  path: string;
  ip: string;
  userId?: string;
  apiKey?: string;
  isAdmin?: boolean;
  isService?: boolean;
}

/**
 * IDS/IPS and WAF configuration
 *
 * Tunable per environment. All detection thresholds are expressed so that
 * detection can complete well under the 100ms latency budget.
 */
export interface IntrusionDetectionConfig {
  /** Master switch for attack detection */
  enabled: boolean;
  /** Maximum time allowed for a detection pass (ms) */
  detectionLatencyBudgetMs: number;

  /** Brute-force detection thresholds */
  bruteForce: {
    /** Failed attempts within the window before flagging */
    failureThreshold: number;
    /** Sliding window for counting failures (ms) */
    windowMs: number;
    /** Lockout duration after threshold is exceeded (ms) */
    lockoutDurationMs: number;
    /** Escalating lockout multiplier for repeat offenders */
    lockoutEscalationFactor: number;
    /** Maximum lockout duration (ms) */
    maxLockoutDurationMs: number;
    /** Paths monitored for brute-force attempts */
    monitoredPaths: string[];
  };

  /** DDoS / volumetric burst detection */
  ddos: {
    /** Requests per IP within the burst window before flagging */
    burstThreshold: number;
    /** Burst measurement window (ms) */
    burstWindowMs: number;
    /** Global requests per second across all clients before flagging */
    globalRpsThreshold: number;
    /** Connection count per IP before flagging */
    maxConnectionsPerIp: number;
    /** Duration of temporary IP block after DDoS detection (ms) */
    blockDurationMs: number;
  };

  /** CAPTCHA challenge thresholds */
  captcha: {
    enabled: boolean;
    /** Suspicion score (0-100) at which a CAPTCHA is required */
    challengeScoreThreshold: number;
    /** Number of requests allowed before challenge on sensitive paths */
    requestsBeforeChallenge: number;
    /** How long a solved challenge remains valid (ms) */
    challengeTtlMs: number;
    /** Paths that always require a challenge when suspicious */
    protectedPaths: string[];
  };

  /** SQL injection / XSS / anomalous payload detection */
  payloadInspection: {
    enabled: boolean;
    /** Block (true) or only log (false) detected payloads */
    blockOnDetection: boolean;
    /** Maximum payload size inspected (bytes) */
    maxInspectBytes: number;
    /** Detection categories to enable */
    categories: {
      sqlInjection: boolean;
      xss: boolean;
      pathTraversal: boolean;
      commandInjection: boolean;
    };
  };

  /** Unusual API pattern detection */
  apiPatterns: {
    enabled: boolean;
    /** Requests per minute above which a client is considered anomalous */
    anomalousRequestRate: number;
    /** Number of distinct endpoints per minute considered enumeration */
    endpointEnumerationThreshold: number;
    /** Number of 4xx responses per minute considered probing */
    errorRateThreshold: number;
    /** Score added per anomaly (0-100 scale) */
    anomalyScoreIncrement: number;
  };

  /** Geographic anomaly detection */
  geo: {
    enabled: boolean;
    /** Block requests from sanctioned/denied country codes */
    deniedCountries: string[];
    /** Alert when a user authenticates from a new country */
    alertOnNewCountry: boolean;
    /** Maximum distinct countries per user per day before flagging */
    maxCountriesPerUserPerDay: number;
    /** Impossible-travel speed threshold (km/h) */
    impossibleTravelKmPerHour: number;
  };

  /** Device fingerprint mismatch detection */
  deviceFingerprint: {
    enabled: boolean;
    /** Flag when a session's fingerprint changes mid-session */
    detectMidSessionChange: boolean;
    /** Maximum tolerated fingerprint mismatches before blocking */
    mismatchThreshold: number;
    /** Score added per mismatch (0-100 scale) */
    mismatchScoreIncrement: number;
  };

  /** IP blocking behaviour */
  ipBlocking: {
    enabled: boolean;
    /** Default block duration (ms) */
    defaultBlockDurationMs: number;
    /** Score (0-100) at which an IP is automatically blocked */
    autoBlockScoreThreshold: number;
    /** Allowlist of IPs/CIDRs that are never blocked */
    allowlist: string[];
  };

  /** WAF rule toggles */
  waf: {
    enabled: boolean;
    /** Run WAF in detection-only mode (log, never block) */
    detectionOnly: boolean;
    rules: {
      sqlInjection: boolean;
      xss: boolean;
      pathTraversal: boolean;
      commandInjection: boolean;
      requestSizeLimit: boolean;
      methodAllowlist: boolean;
      userAgentBlocklist: boolean;
      headerInjection: boolean;
    };
    /** Maximum allowed request body size (bytes) */
    maxRequestBodyBytes: number;
    /** Allowed HTTP methods */
    allowedMethods: string[];
    /** Blocked user-agent substrings */
    blockedUserAgents: string[];
  };
}

/**
 * Default IDS/IPS and WAF configuration
 */
export const defaultIntrusionDetectionConfig: IntrusionDetectionConfig = {
  enabled: true,
  detectionLatencyBudgetMs: 100,

  bruteForce: {
    failureThreshold: 5,
    windowMs: 60_000,
    lockoutDurationMs: 15 * 60_000,
    lockoutEscalationFactor: 2,
    maxLockoutDurationMs: 24 * 60 * 60_000,
    monitoredPaths: ['/auth/login', '/auth/mfa/verify', '/auth/password-reset'],
  },

  ddos: {
    burstThreshold: 200,
    burstWindowMs: 10_000,
    globalRpsThreshold: 5000,
    maxConnectionsPerIp: 50,
    blockDurationMs: 10 * 60_000,
  },

  captcha: {
    enabled: true,
    challengeScoreThreshold: 60,
    requestsBeforeChallenge: 10,
    challengeTtlMs: 5 * 60_000,
    protectedPaths: ['/auth/login', '/auth/register', '/auth/password-reset'],
  },

  payloadInspection: {
    enabled: true,
    blockOnDetection: true,
    maxInspectBytes: 16 * 1024,
    categories: {
      sqlInjection: true,
      xss: true,
      pathTraversal: true,
      commandInjection: true,
    },
  },

  apiPatterns: {
    enabled: true,
    anomalousRequestRate: 300,
    endpointEnumerationThreshold: 40,
    errorRateThreshold: 50,
    anomalyScoreIncrement: 15,
  },

  geo: {
    enabled: true,
    deniedCountries: [],
    alertOnNewCountry: true,
    maxCountriesPerUserPerDay: 3,
    impossibleTravelKmPerHour: 900,
  },

  deviceFingerprint: {
    enabled: true,
    detectMidSessionChange: true,
    mismatchThreshold: 3,
    mismatchScoreIncrement: 20,
  },

  ipBlocking: {
    enabled: true,
    defaultBlockDurationMs: 15 * 60_000,
    autoBlockScoreThreshold: 80,
    allowlist: [],
  },

  waf: {
    enabled: true,
    detectionOnly: false,
    rules: {
      sqlInjection: true,
      xss: true,
      pathTraversal: true,
      commandInjection: true,
      requestSizeLimit: true,
      methodAllowlist: true,
      userAgentBlocklist: true,
      headerInjection: true,
    },
    maxRequestBodyBytes: 1024 * 1024,
    allowedMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'],
    blockedUserAgents: ['sqlmap', 'nikto', 'nmap', 'masscan', 'acunetix'],
  },
};

/**
 * Default rate limit policies for common endpoint categories
 */
export const defaultRateLimitPolicies: EndpointRateLimitPolicy[] = [
  // Authentication endpoints - very strict
  {
    path: '/auth/login',
    methods: ['POST'],
    config: tokenBucketPresets.sensitive(),
    keyStrategy: 'ip',
    description: 'Login attempts - 5 per minute with burst of 2',
  },
  {
    path: '/auth/register',
    methods: ['POST'],
    config: tokenBucketPresets.sensitive(),
    keyStrategy: 'ip',
    description: 'Registration attempts - 5 per minute with burst of 2',
  },
  {
    path: '/auth/password-reset',
    methods: ['POST'],
    config: tokenBucketPresets.sensitive(),
    keyStrategy: 'ip',
    description: 'Password reset - 5 per minute with burst of 2',
  },
  {
    path: '/auth/mfa/verify',
    methods: ['POST'],
    config: tokenBucketPresets.sensitive(),
    keyStrategy: 'userId',
    description: 'MFA verification - 5 attempts per minute with burst of 2',
  },

  // API endpoints - standard limit for authenticated users
  {
    path: '/api/users/*',
    methods: ['GET'],
    config: tokenBucketPresets.standard(),
    keyStrategy: 'combined', // Combine userId and IP for better security
    description: 'User profile endpoints - 100 per minute with burst of 20',
  },
  {
    path: '/api/users/*',
    methods: ['POST', 'PUT', 'PATCH', 'DELETE'],
    config: {
      capacity: 10,
      tokensPerInterval: 20,
      refillInterval: 60_000,
    },
    keyStrategy: 'userId',
    description: 'User modification endpoints - 20 per minute with burst of 10',
  },

  // Market data endpoints - generous for public data
  {
    path: '/api/markets',
    methods: ['GET'],
    config: tokenBucketPresets.generous(),
    keyStrategy: 'ip',
    description: 'Market data - 1000 per minute with burst of 200',
  },
  {
    path: '/api/markets/:id',
    methods: ['GET'],
    config: tokenBucketPresets.generous(),
    keyStrategy: 'ip',
    description: 'Market detail - 1000 per minute with burst of 200',
  },

  // Trading endpoints - moderate, per-user limit
  {
    path: '/api/claims/create',
    methods: ['POST'],
    config: {
      capacity: 5,
      tokensPerInterval: 20,
      refillInterval: 60_000,
    },
    keyStrategy: 'userId',
    description: 'Create claim/bet - 20 per minute with burst of 5',
  },
  {
    path: '/api/claims/:id/resolve',
    methods: ['POST'],
    config: tokenBucketPresets.heavyCompute(),
    keyStrategy: 'userId',
    description: 'Resolve claim - 10 per minute with burst of 2',
  },

  // Withdrawal endpoints - very strict
  {
    path: '/wallet/withdraw',
    methods: ['POST'],
    config: {
      capacity: 1,
      tokensPerInterval: 2,
      refillInterval: 60_000,
    },
    keyStrategy: 'userId',
    description: 'Withdrawals - 2 per minute with burst of 1',
    bypass: (context) => context.isAdmin === true, // Admins bypass
  },

  // Admin endpoints - strict per admin
  {
    path: '/api/admin/*',
    config: {
      capacity: 50,
      tokensPerInterval: 100,
      refillInterval: 60_000,
    },
    keyStrategy: 'combined',
    description: 'Admin operations - 100 per minute with burst of 50',
    bypass: (context) => context.isService === true, // Internal services bypass
  },

  // Batch operations - moderate, encourage batching
  {
    path: '/api/batch',
    methods: ['POST'],
    config: {
      capacity: 10,
      tokensPerInterval: 30,
      refillInterval: 60_000,
    },
    keyStrategy: 'userId',
    description: 'Batch operations - 30 per minute with burst of 10',
  },

  // WebSocket endpoints - permissive for real-time updates
  {
    path: '/ws',
    config: tokenBucketPresets.generous(),
    keyStrategy: 'userId',
    description: 'WebSocket connections - 1000 per minute with burst of 200',
  },

  // Health check - no limit
  {
    path: '/health',
    methods: ['GET'],
    config: {
      capacity: 1000,
      tokensPerInterval: 10000,
      refillInterval: 60_000,
    },
    keyStrategy: 'global',
    description: 'Health checks - no practical limit',
  },

  // Metrics export - limited access
  {
    path: '/metrics',
    methods: ['GET'],
    config: {
      capacity: 10,
      tokensPerInterval: 20,
      refillInterval: 60_000,
    },
    keyStrategy: 'ip',
    bypass: (context) => context.isService === true,
    description: 'Metrics endpoint - 20 per minute with burst of 10',
  },
];

/**
 * Rate limit policy matcher
 * Finds the matching policy for a given context
 */
export function findMatchingPolicy(
  context: RateLimitContext,
  policies: EndpointRateLimitPolicy[] = defaultRateLimitPolicies,
): EndpointRateLimitPolicy | null {
  // Sort by specificity (longer paths first)
  const sorted = [...policies].sort((a, b) => b.path.length - a.path.length);

  for (const policy of sorted) {
    if (pathMatches(context.path, policy.path)) {
      if (policy.methods && !policy.methods.includes(context.method.toUpperCase())) {
        continue;
      }
      if (policy.bypass && policy.bypass(context)) {
        return null; // Policy matched but bypassed
      }
      return policy;
    }
  }

  return null;
}

/**
 * Simple path matching with wildcard support
 * Examples:
 * - "/api/users" matches "/api/users"
 * - "/api/users/*" matches "/api/users/123" or "/api/users/profile"
 * - "/api/users/:id" matches "/api/users/123" or "/api/users/john"
 */
export function pathMatches(actual: string, pattern: string): boolean {
  // Exact match
  if (actual === pattern) return true;

  // Replace wildcard patterns with regex
  const regexPattern = pattern
    .replace(/\*/g, '[^/]+') // * matches any characters except /
    .replace(/:[a-zA-Z_]+/g, '[^/]+'); // :param matches any characters except /

  const regex = new RegExp(`^${regexPattern}(/.*)?$`);
  return regex.test(actual);
}

/**
 * Generates a rate limit key based on the strategy
 */
export function generateRateLimitKey(
  context: RateLimitContext,
  strategy: EndpointRateLimitPolicy['keyStrategy'],
): string {
  switch (strategy) {
    case 'ip':
      return `ip:${context.ip}`;
    case 'userId':
      return `user:${context.userId || context.ip}`;
    case 'api-key':
      return `key:${context.apiKey || context.userId || context.ip}`;
    case 'combined':
      // Combine userId and IP for defense-in-depth
      return `combined:${context.userId || 'anon'}:${context.ip}`;
    case 'global':
      return 'global';
    default:
      return `unknown:${context.ip}`;
  }
}

/**
 * Preset configurations for common scenarios
 */
export const rateLimitPresets = {
  /**
   * Strict security-focused configuration
   * Tight limits on sensitive operations, permissive on reads
   */
  security: {
    defaultConfig: tokenBucketPresets.sensitive(),
    policies: defaultRateLimitPolicies.map((p) => ({
      ...p,
      config: p.path.includes('auth') ? tokenBucketPresets.sensitive() : p.config,
    })),
  },

  /**
   * Balanced configuration suitable for most applications
   */
  balanced: {
    defaultConfig: tokenBucketPresets.standard(),
    policies: defaultRateLimitPolicies,
  },

  /**
   * Permissive configuration for high-throughput scenarios
   */
  highThroughput: {
    defaultConfig: tokenBucketPresets.generous(),
    policies: defaultRateLimitPolicies.map((p) => ({
      ...p,
      config: {
        ...p.config,
        tokensPerInterval: p.config.tokensPerInterval * 2,
        capacity: Math.ceil(p.config.capacity * 1.5),
      },
    })),
  },

  /**
   * Development configuration - very permissive
   */
  development: {
    defaultConfig: {
      capacity: 10000,
      tokensPerInterval: 100000,
      refillInterval: 60_000,
    },
    policies: [],
  },
};

/**
 * Per-environment IDS/IPS and WAF tuning
 */
export const intrusionDetectionPresets: Record<
  'production' | 'staging' | 'development' | 'test',
  IntrusionDetectionConfig
> = {
  production: defaultIntrusionDetectionConfig,

  staging: {
    ...defaultIntrusionDetectionConfig,
    bruteForce: {
      ...defaultIntrusionDetectionConfig.bruteForce,
      failureThreshold: 10,
      lockoutDurationMs: 5 * 60_000,
    },
    ddos: {
      ...defaultIntrusionDetectionConfig.ddos,
      burstThreshold: 400,
      globalRpsThreshold: 2000,
    },
    captcha: {
      ...defaultIntrusionDetectionConfig.captcha,
      challengeScoreThreshold: 75,
    },
    waf: {
      ...defaultIntrusionDetectionConfig.waf,
      detectionOnly: true,
    },
  },

  development: {
    ...defaultIntrusionDetectionConfig,
    enabled: false,
    bruteForce: {
      ...defaultIntrusionDetectionConfig.bruteForce,
      failureThreshold: 50,
      lockoutDurationMs: 60_000,
    },
    ddos: {
      ...defaultIntrusionDetectionConfig.ddos,
      burstThreshold: 5000,
      globalRpsThreshold: 100_000,
    },
    captcha: {
      ...defaultIntrusionDetectionConfig.captcha,
      enabled: false,
    },
    ipBlocking: {
      ...defaultIntrusionDetectionConfig.ipBlocking,
      enabled: false,
    },
    waf: {
      ...defaultIntrusionDetectionConfig.waf,
      detectionOnly: true,
    },
  },

  test: {
    ...defaultIntrusionDetectionConfig,
    enabled: false,
    ipBlocking: {
      ...defaultIntrusionDetectionConfig.ipBlocking,
      enabled: false,
    },
    waf: {
      ...defaultIntrusionDetectionConfig.waf,
      detectionOnly: true,
    },
  },
};
