/**
 * Machine-readable error codes for API responses
 * These codes help API consumers identify error types programmatically
 * without parsing error message strings
 */

export const ERROR_CODES = {
  // Validation Errors (4xx)
  INVALID_REQUEST: 'INVALID_REQUEST',
  INVALID_MARKET_ID: 'INVALID_MARKET_ID',
  INVALID_BET_AMOUNT: 'INVALID_BET_AMOUNT',
  INVALID_BET_SIDE: 'INVALID_BET_SIDE',
  INSUFFICIENT_BALANCE: 'INSUFFICIENT_BALANCE',

  // Market State Errors
  MARKET_NOT_FOUND: 'MARKET_NOT_FOUND',
  MARKET_LOCKED: 'MARKET_LOCKED',
  MARKET_RESOLVED: 'MARKET_RESOLVED',
  MARKET_DISPUTED: 'MARKET_DISPUTED',

  // Betting Errors
  BET_BELOW_MINIMUM: 'BET_BELOW_MINIMUM',
  BET_ABOVE_MAXIMUM: 'BET_ABOVE_MAXIMUM',
  BET_WINDOW_CLOSED: 'BET_WINDOW_CLOSED',

  // Claim/Withdrawal Errors
  NO_WINNINGS_TO_CLAIM: 'NO_WINNINGS_TO_CLAIM',
  ALREADY_CLAIMED: 'ALREADY_CLAIMED',
  WITHDRAWAL_LIMIT_EXCEEDED: 'WITHDRAWAL_LIMIT_EXCEEDED',
  CLAIM_FAILED: 'CLAIM_FAILED',

  // Authentication & Authorization
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',

  // Authentication: Account & Lockout
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
  ACCOUNT_NOT_VERIFIED: 'ACCOUNT_NOT_VERIFIED',
  EMAIL_ALREADY_REGISTERED: 'EMAIL_ALREADY_REGISTERED',
  WEAK_PASSWORD: 'WEAK_PASSWORD',
  BRUTE_FORCE_DETECTED: 'BRUTE_FORCE_DETECTED',

  // Authentication: MFA
  MFA_REQUIRED: 'MFA_REQUIRED',
  MFA_INVALID_CODE: 'MFA_INVALID_CODE',
  MFA_ALREADY_ENABLED: 'MFA_ALREADY_ENABLED',
  MFA_NOT_ENABLED: 'MFA_NOT_ENABLED',
  MFA_CHALLENGE_EXPIRED: 'MFA_CHALLENGE_EXPIRED',
  MFA_ATTEMPTS_EXCEEDED: 'MFA_ATTEMPTS_EXCEEDED',

  // Authentication: Magic Links
  MAGIC_LINK_INVALID: 'MAGIC_LINK_INVALID',
  MAGIC_LINK_EXPIRED: 'MAGIC_LINK_EXPIRED',
  MAGIC_LINK_ALREADY_USED: 'MAGIC_LINK_ALREADY_USED',

  // Authentication: Sessions & Tokens
  SESSION_NOT_FOUND: 'SESSION_NOT_FOUND',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  SESSION_LIMIT_EXCEEDED: 'SESSION_LIMIT_EXCEEDED',
  TOKEN_INVALID: 'TOKEN_INVALID',
  TOKEN_REVOKED: 'TOKEN_REVOKED',
  REFRESH_TOKEN_INVALID: 'REFRESH_TOKEN_INVALID',
  REFRESH_TOKEN_REUSED: 'REFRESH_TOKEN_REUSED',

  // Authentication: OAuth2
  OAUTH_PROVIDER_UNSUPPORTED: 'OAUTH_PROVIDER_UNSUPPORTED',
  OAUTH_STATE_MISMATCH: 'OAUTH_STATE_MISMATCH',
  OAUTH_EXCHANGE_FAILED: 'OAUTH_EXCHANGE_FAILED',
  OAUTH_ACCOUNT_UNLINKED: 'OAUTH_ACCOUNT_UNLINKED',

  // Authentication: WebAuthn / FIDO2
  WEBAUTHN_REGISTRATION_FAILED: 'WEBAUTHN_REGISTRATION_FAILED',
  WEBAUTHN_AUTHENTICATION_FAILED: 'WEBAUTHN_AUTHENTICATION_FAILED',
  WEBAUTHN_CREDENTIAL_NOT_FOUND: 'WEBAUTHN_CREDENTIAL_NOT_FOUND',
  WEBAUTHN_CHALLENGE_EXPIRED: 'WEBAUTHN_CHALLENGE_EXPIRED',

  // Rate Limiting
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',

  // Audit & Security
  AUDIT_LOG_WRITE_FAILED: 'AUDIT_LOG_WRITE_FAILED',
  AUDIT_LOG_NOT_FOUND: 'AUDIT_LOG_NOT_FOUND',
  AUDIT_QUERY_INVALID: 'AUDIT_QUERY_INVALID',
  AUDIT_INTEGRITY_VIOLATION: 'AUDIT_INTEGRITY_VIOLATION',
  SECURITY_POLICY_VIOLATION: 'SECURITY_POLICY_VIOLATION',
  API_KEY_INVALID: 'API_KEY_INVALID',
  API_KEY_REVOKED: 'API_KEY_REVOKED',
  API_KEY_EXPIRED: 'API_KEY_EXPIRED',
  API_KEY_LIMIT_EXCEEDED: 'API_KEY_LIMIT_EXCEEDED',

  // Admin/Oracle Errors
  ADMIN_ONLY: 'ADMIN_ONLY',
  ORACLE_ONLY: 'ORACLE_ONLY',
  ORACLE_CONSENSUS_FAILED: 'ORACLE_CONSENSUS_FAILED',

  // Resource Errors
  NOT_FOUND: 'NOT_FOUND',
  RESOURCE_ALREADY_EXISTS: 'RESOURCE_ALREADY_EXISTS',

  // Database/Persistence Errors
  DATABASE_ERROR: 'DATABASE_ERROR',
  TRANSACTION_FAILED: 'TRANSACTION_FAILED',

  // Blockchain/Smart Contract Errors
  CONTRACT_EXECUTION_FAILED: 'CONTRACT_EXECUTION_FAILED',
  TRANSACTION_FAILED_ON_CHAIN: 'TRANSACTION_FAILED_ON_CHAIN',
  INSUFFICIENT_STELLAR_BALANCE: 'INSUFFICIENT_STELLAR_BALANCE',

  // Server Errors (5xx)
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  REQUEST_TIMEOUT: 'REQUEST_TIMEOUT',
} as const;

export type ErrorCode = typeof ERROR_CODES[keyof typeof ERROR_CODES];

/**
 * Error code descriptions for documentation
 */
export const ERROR_CODE_DESCRIPTIONS: Record<ErrorCode, string> = {
  // Validation
  INVALID_REQUEST: 'The request body is invalid or missing required fields',
  INVALID_MARKET_ID: 'The provided market ID is invalid or not a number',
  INVALID_BET_AMOUNT: 'The bet amount is invalid (must be a positive number)',
  INVALID_BET_SIDE: 'The bet side is invalid (must be FIGHTER_A, FIGHTER_B, or DRAW)',
  INSUFFICIENT_BALANCE: 'User has insufficient balance for this operation',

  // Market State
  MARKET_NOT_FOUND: 'The market with the given ID does not exist',
  MARKET_LOCKED: 'The market is currently locked and does not accept new bets',
  MARKET_RESOLVED: 'The market has been resolved and no longer accepts bets',
  MARKET_DISPUTED: 'The market outcome is being disputed and awaiting admin resolution',

  // Betting
  BET_BELOW_MINIMUM: 'The bet amount is below the market minimum',
  BET_ABOVE_MAXIMUM: 'The bet amount exceeds the market maximum',
  BET_WINDOW_CLOSED: 'Betting window has closed for this market',

  // Claims
  NO_WINNINGS_TO_CLAIM: 'User has no winnings to claim in this market',
  ALREADY_CLAIMED: 'User has already claimed winnings from this market',
  WITHDRAWAL_LIMIT_EXCEEDED: 'Daily withdrawal limit has been exceeded',
  CLAIM_FAILED: 'Claim operation failed during execution',

  // Auth
  UNAUTHORIZED: 'User is not authenticated',
  FORBIDDEN: 'User does not have permission to access this resource',
  INVALID_CREDENTIALS: 'Provided credentials are invalid',
  TOKEN_EXPIRED: 'Authentication token has expired',

  // Auth: Account & Lockout
  ACCOUNT_LOCKED: 'The account is temporarily locked due to too many failed attempts',
  ACCOUNT_DISABLED: 'The account has been disabled by an administrator',
  ACCOUNT_NOT_VERIFIED: 'The account email address has not been verified',
  EMAIL_ALREADY_REGISTERED: 'An account with this email address already exists',
  WEAK_PASSWORD: 'The provided password does not meet the password policy',
  BRUTE_FORCE_DETECTED: 'Repeated failed authentication attempts detected; access is blocked',

  // Auth: MFA
  MFA_REQUIRED: 'Multi-factor authentication is required to complete this request',
  MFA_INVALID_CODE: 'The provided multi-factor authentication code is invalid',
  MFA_ALREADY_ENABLED: 'Multi-factor authentication is already enabled for this account',
  MFA_NOT_ENABLED: 'Multi-factor authentication is not enabled for this account',
  MFA_CHALLENGE_EXPIRED: 'The multi-factor authentication challenge has expired',
  MFA_ATTEMPTS_EXCEEDED: 'Too many invalid multi-factor authentication attempts',

  // Auth: Magic Links
  MAGIC_LINK_INVALID: 'The magic link is invalid',
  MAGIC_LINK_EXPIRED: 'The magic link has expired',
  MAGIC_LINK_ALREADY_USED: 'The magic link has already been used',

  // Auth: Sessions & Tokens
  SESSION_NOT_FOUND: 'The requested session does not exist',
  SESSION_EXPIRED: 'The session has expired and must be re-established',
  SESSION_LIMIT_EXCEEDED: 'Maximum number of concurrent sessions reached',
  TOKEN_INVALID: 'The provided token is malformed or invalid',
  TOKEN_REVOKED: 'The provided token has been revoked',
  REFRESH_TOKEN_INVALID: 'The refresh token is invalid',
  REFRESH_TOKEN_REUSED: 'Refresh token reuse detected; all sessions have been revoked',

  // Auth: OAuth2
  OAUTH_PROVIDER_UNSUPPORTED: 'The requested OAuth2 provider is not supported',
  OAUTH_STATE_MISMATCH: 'OAuth2 state parameter does not match; request rejected',
  OAUTH_EXCHANGE_FAILED: 'Failed to exchange authorization code with the OAuth2 provider',
  OAUTH_ACCOUNT_UNLINKED: 'The OAuth2 account is not linked to any user',

  // Auth: WebAuthn / FIDO2
  WEBAUTHN_REGISTRATION_FAILED: 'WebAuthn credential registration failed',
  WEBAUTHN_AUTHENTICATION_FAILED: 'WebAuthn authentication failed',
  WEBAUTHN_CREDENTIAL_NOT_FOUND: 'The referenced WebAuthn credential was not found',
  WEBAUTHN_CHALLENGE_EXPIRED: 'The WebAuthn challenge has expired',

  // Rate Limiting
  RATE_LIMIT_EXCEEDED: 'Too many requests; please retry later',

  // Audit & Security
  AUDIT_LOG_WRITE_FAILED: 'Failed to persist the audit log entry',
  AUDIT_LOG_NOT_FOUND: 'The requested audit log entry was not found',
  AUDIT_QUERY_INVALID: 'The audit log query parameters are invalid',
  AUDIT_INTEGRITY_VIOLATION: 'Audit log integrity verification failed',
  SECURITY_POLICY_VIOLATION: 'The request violates a security policy',
  API_KEY_INVALID: 'The provided API key is invalid',
  API_KEY_REVOKED: 'The provided API key has been revoked',
  API_KEY_EXPIRED: 'The provided API key has expired',
  API_KEY_LIMIT_EXCEEDED: 'The API key has exceeded its usage limit',

  // Admin/Oracle
  ADMIN_ONLY: 'This operation requires admin privileges',
  ORACLE_ONLY: 'This operation can only be performed by an oracle',
  ORACLE_CONSENSUS_FAILED: 'Oracle consensus not reached for market resolution',

  // Resources
  NOT_FOUND: 'The requested resource was not found',
  RESOURCE_ALREADY_EXISTS: 'A resource with this identifier already exists',

  // Database
  DATABASE_ERROR: 'A database operation failed',
  TRANSACTION_FAILED: 'Database transaction failed',

  // Blockchain
  CONTRACT_EXECUTION_FAILED: 'Smart contract execution failed',
  TRANSACTION_FAILED_ON_CHAIN: 'Transaction failed on the blockchain',
  INSUFFICIENT_STELLAR_BALANCE: 'Insufficient XLM balance to complete transaction',

  // Server
  INTERNAL_ERROR: 'An internal server error occurred',
  SERVICE_UNAVAILABLE: 'Service is temporarily unavailable',
  REQUEST_TIMEOUT: 'Request processing timed out',
};
