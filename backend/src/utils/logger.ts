import pino from 'pino';

const isDev = process.env.NODE_ENV !== 'production';

/**
 * Paths whose values must never be written to logs.
 * Covers credentials, tokens, keys, MFA secrets and PII.
 */
const REDACT_PATHS: string[] = [
  // Passwords / secrets
  'password',
  '*.password',
  '*.*.password',
  'passwd',
  '*.passwd',
  'secret',
  '*.secret',
  'clientSecret',
  '*.clientSecret',
  'client_secret',
  '*.client_secret',

  // Tokens
  'token',
  '*.token',
  '*.*.token',
  'accessToken',
  '*.accessToken',
  'access_token',
  '*.access_token',
  'refreshToken',
  '*.refreshToken',
  'refresh_token',
  '*.refresh_token',
  'idToken',
  '*.idToken',
  'id_token',
  '*.id_token',
  'sessionToken',
  '*.sessionToken',
  'session_token',
  '*.session_token',
  'authorization',
  '*.authorization',
  'headers.authorization',
  'req.headers.authorization',
  'req.headers.cookie',
  'headers.cookie',

  // API keys
  'apiKey',
  '*.apiKey',
  'api_key',
  '*.api_key',
  'x-api-key',
  '*.x-api-key',
  'headers["x-api-key"]',
  'req.headers["x-api-key"]',

  // Encryption / signing keys
  'encryptionKey',
  '*.encryptionKey',
  'encryption_key',
  '*.encryption_key',
  'privateKey',
  '*.privateKey',
  'private_key',
  '*.private_key',
  'kek',
  '*.kek',
  'dek',
  '*.dek',
  'masterKey',
  '*.masterKey',
  'signingKey',
  '*.signingKey',
  'webhookSecret',
  '*.webhookSecret',
  'webhook_secret',
  '*.webhook_secret',

  // MFA / OTP
  'mfaSecret',
  '*.mfaSecret',
  'mfa_secret',
  '*.mfa_secret',
  'totpSecret',
  '*.totpSecret',
  'otp',
  '*.otp',
  'backupCodes',
  '*.backupCodes',

  // PII
  'ssn',
  '*.ssn',
  'socialSecurityNumber',
  '*.socialSecurityNumber',
  'creditCard',
  '*.creditCard',
  'cardNumber',
  '*.cardNumber',
  'card_number',
  '*.card_number',
  'cvv',
  '*.cvv',
  'cvc',
  '*.cvc',
  'iban',
  '*.iban',
  'bankAccount',
  '*.bankAccount',
  'bank_account',
  '*.bank_account',
  'dateOfBirth',
  '*.dateOfBirth',
  'dob',
  '*.dob',
  'passportNumber',
  '*.passportNumber',
  'driverLicense',
  '*.driverLicense',
  'email',
  '*.email',
  'phone',
  '*.phone',
  'phoneNumber',
  '*.phoneNumber',
  'address',
  '*.address',
  'ipAddress',
  '*.ipAddress',
];

const REDACTED = '[REDACTED]';

/**
 * Serializer that masks sensitive values while preserving shape for debugging.
 */
const maskValue = (value: unknown): string => {
  if (value === null || value === undefined) return REDACTED;
  return REDACTED;
};

const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  redact: {
    paths: REDACT_PATHS,
    censor: REDACTED,
    remove: false,
  },
  serializers: {
    // Never serialize raw request headers/cookies/auth
    req(req: any) {
      if (!req) return req;
      return {
        id: req.id,
        method: req.method,
        url: req.url,
        route: req.route?.path ?? req.route,
        ip: req.ip ? maskValue(req.ip) : undefined,
        userAgent: req.headers?.['user-agent'],
      };
    },
    res(res: any) {
      if (!res) return res;
      return {
        statusCode: res.statusCode,
      };
    },
    err(err: any) {
      if (!err) return err;
      return {
        type: err.type ?? err.name,
        message: err.message,
        code: err.code,
        stack: isDev ? err.stack : undefined,
      };
    },
    // Generic serializer for objects that may carry secrets
    secret(value: unknown) {
      return maskValue(value);
    },
  },
  // Defense in depth: strip any key that looks sensitive even if not in redact paths
  hooks: {
    logMethod(inputArgs, method) {
      const sanitize = (obj: unknown): unknown => {
        if (obj === null || typeof obj !== 'object') return obj;
        if (Array.isArray(obj)) return obj.map(sanitize);
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
          if (/password|secret|token|apikey|api_key|privatekey|private_key|kek|dek|ssn|creditcard|cardnumber|cvv|cvc|iban|mfa|otp/i.test(k)) {
            out[k] = REDACTED;
          } else {
            out[k] = sanitize(v);
          }
        }
        return out;
      };
      const sanitized = inputArgs.map((arg) => (typeof arg === 'object' && arg !== null ? sanitize(arg) : arg));
      return method.apply(this, sanitized as Parameters<typeof method>);
    },
  },
  ...(isDev && {
    transport: { target: 'pino-pretty', options: { colorize: true } },
  }),
});

export { logger };

/**
 * Structured security event categories consumed by the audit service.
 */
export type SecurityEventCategory =
  | 'auth'
  | 'authorization'
  | 'data_access'
  | 'data_modification'
  | 'admin_action'
  | 'policy_change'
  | 'api_key'
  | 'encryption'
  | 'key_rotation';

export type SecurityEventOutcome = 'success' | 'failure' | 'denied';

export interface SecurityEvent {
  /** Category of the security event. */
  category: SecurityEventCategory;
  /** Short machine-readable action name, e.g. "login", "key.rotate". */
  action: string;
  /** Outcome of the action. */
  outcome: SecurityEventOutcome;
  /** Actor performing the action (user id, service id, or "system"). */
  actorId?: string;
  /** Actor type for attribution. */
  actorType?: 'user' | 'service' | 'system' | 'anonymous';
  /** Target resource identifier (e.g. resource id, key id). */
  resourceType?: string;
  resourceId?: string;
  /** Tenant / organization scope. */
  tenantId?: string;
  /** Correlation / request id for tracing. */
  requestId?: string;
  /** Source IP (will be redacted by logger serializers if sensitive). */
  ip?: string;
  /** Additional non-sensitive metadata. */
  metadata?: Record<string, unknown>;
  /** Error message when outcome is failure/denied. */
  error?: string;
}

/**
 * Emit a structured security event. The audit service subscribes to the
 * `security.audit` child logger and persists events to tamper-proof storage.
 */
export function logSecurityEvent(event: SecurityEvent): void {
  const auditLogger = logger.child({ audit: true, component: 'security' });
  const level = event.outcome === 'success' ? 'info' : 'warn';
  auditLogger[level](
    {
      securityEvent: {
        ...event,
        timestamp: new Date().toISOString(),
      },
    },
    `security.${event.category}.${event.action}`,
  );
}

/**
 * Convenience helper for authentication events.
 */
export function logAuthEvent(
  action: string,
  outcome: SecurityEventOutcome,
  details: Omit<SecurityEvent, 'category' | 'action' | 'outcome'> = {},
): void {
  logSecurityEvent({ category: 'auth', action, outcome, ...details });
}

/**
 * Convenience helper for authorization decisions.
 */
export function logAuthorizationEvent(
  action: string,
  outcome: SecurityEventOutcome,
  details: Omit<SecurityEvent, 'category' | 'action' | 'outcome'> = {},
): void {
  logSecurityEvent({ category: 'authorization', action, outcome, ...details });
}

/**
 * Convenience helper for API key operations.
 */
export function logApiKeyEvent(
  action: string,
  outcome: SecurityEventOutcome,
  details: Omit<SecurityEvent, 'category' | 'action' | 'outcome'> = {},
): void {
  logSecurityEvent({ category: 'api_key', action, outcome, ...details });
}

/**
 * Convenience helper for encryption / key management operations.
 */
export function logEncryptionEvent(
  action: string,
  outcome: SecurityEventOutcome,
  details: Omit<SecurityEvent, 'category' | 'action' | 'outcome'> = {},
): void {
  logSecurityEvent({ category: 'encryption', action, outcome, ...details });
}

export default logger;