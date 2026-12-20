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

  // Registration & Account
  EMAIL_ALREADY_REGISTERED: 'EMAIL_ALREADY_REGISTERED',
  USERNAME_ALREADY_TAKEN: 'USERNAME_ALREADY_TAKEN',
  WEAK_PASSWORD: 'WEAK_PASSWORD',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  ACCOUNT_TEMPORARILY_LOCKED: 'ACCOUNT_TEMPORARILY_LOCKED',
  BRUTE_FORCE_DETECTED: 'BRUTE_FORCE_DETECTED',

  // MFA
  MFA_REQUIRED: 'MFA_REQUIRED',
  MFA_NOT_ENABLED: 'MFA_NOT_ENABLED',
  MFA_ALREADY_ENABLED: 'MFA_ALREADY_ENABLED',
  MFA_INVALID_CODE: 'MFA_INVALID_CODE',
  MFA_CODE_EXPIRED: 'MFA_CODE_EXPIRED',
  MFA_CHALLENGE_NOT_FOUND: 'MFA_CHALLENGE_NOT_FOUND',
  MFA_CHALLENGE_EXPIRED: 'MFA_CHALLENGE_EXPIRED',
  MFA_MAX_ATTEMPTS_EXCEEDED: 'MFA_MAX_ATTEMPTS_EXCEEDED',
  MFA_METHOD_NOT_SUPPORTED: 'MFA_METHOD_NOT_SUPPORTED',
  MFA_SETUP_FAILED: 'MFA_SETUP_FAILED',

  // Sessions & Tokens
  INVALID_TOKEN: 'INVALID_TOKEN',
  REFRESH_TOKEN_INVALID: 'REFRESH_TOKEN_INVALID',
  REFRESH_TOKEN_EXPIRED: 'REFRESH_TOKEN_EXPIRED',
  REFRESH_TOKEN_REVOKED: 'REFRESH_TOKEN_REVOKED',
  REFRESH_TOKEN_REUSE_DETECTED: 'REFRESH_TOKEN_REUSE_DETECTED',
  SESSION_NOT_FOUND: 'SESSION_NOT_FOUND',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  SESSION_REVOKED: 'SESSION_REVOKED',
  SESSION_LIMIT_EXCEEDED: 'SESSION_LIMIT_EXCEEDED',
  DEVICE_NOT_RECOGNIZED: 'DEVICE_NOT_RECOGNIZED',

  // Magic Links
  MAGIC_LINK_INVALID: 'MAGIC_LINK_INVALID',
  MAGIC_LINK_EXPIRED: 'MAGIC_LINK_EXPIRED',
  MAGIC_LINK_ALREADY_USED: 'MAGIC_LINK_ALREADY_USED',

  // OAuth2
  OAUTH_PROVIDER_NOT_SUPPORTED: 'OAUTH_PROVIDER_NOT_SUPPORTED',
  OAUTH_STATE_INVALID: 'OAUTH_STATE_INVALID',
  OAUTH_CODE_INVALID: 'OAUTH_CODE_INVALID',
  OAUTH_EXCHANGE_FAILED: 'OAUTH_EXCHANGE_FAILED',
  OAUTH_ACCOUNT_NOT_LINKED: 'OAUTH_ACCOUNT_NOT_LINKED',
  OAUTH_ACCOUNT_ALREADY_LINKED: 'OAUTH_ACCOUNT_ALREADY_LINKED',

  // WebAuthn / FIDO2
  WEBAUTHN_REGISTRATION_FAILED: 'WEBAUTHN_REGISTRATION_FAILED',
  WEBAUTHN_AUTHENTICATION_FAILED: 'WEBAUTHN_AUTHENTICATION_FAILED',
  WEBAUTHN_CHALLENGE_INVALID: 'WEBAUTHN_CHALLENGE_INVALID',
  WEBAUTHN_CHALLENGE_EXPIRED: 'WEBAUTHN_CHALLENGE_EXPIRED',
  WEBAUTHN_CREDENTIAL_NOT_FOUND: 'WEBAUTHN_CREDENTIAL_NOT_FOUND',
  WEBAUTHN_CREDENTIAL_REVOKED: 'WEBAUTHN_CREDENTIAL_REVOKED',
  WEBAUTHN_NOT_SUPPORTED: 'WEBAUTHN_NOT_SUPPORTED',

  // Rate Limiting
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',

  // Encryption & Secrets
  ENCRYPTION_FAILED: 'ENCRYPTION_FAILED',
  DECRYPTION_FAILED: 'DECRYPTION_FAILED',
  INVALID_ENCRYPTION_KEY: 'INVALID_ENCRYPTION_KEY',
  SECRET_NOT_FOUND: 'SECRET_NOT_FOUND',

  // Audit Logging
  AUDIT_LOG_WRITE_FAILED: 'AUDIT_LOG_WRITE_FAILED',
  AUDIT_LOG_NOT_FOUND: 'AUDIT_LOG_NOT_FOUND',
  AUDIT_LOG_INTEGRITY_FAILED: 'AUDIT_LOG_INTEGRITY_FAILED',
  AUDIT_QUERY_INVALID: 'AUDIT_QUERY_INVALID',
  AUDIT_RETENTION_VIOLATION: 'AUDIT_RETENTION_VIOLATION',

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

  // Registration & Account
  EMAIL_ALREADY_REGISTERED: 'An account with this email address already exists',
  USERNAME_ALREADY_TAKEN: 'The requested username is already in use',
  WEAK_PASSWORD: 'The provided password does not meet security requirements',
  EMAIL_NOT_VERIFIED: 'Email address has not been verified',
  ACCOUNT_DISABLED: 'The account has been disabled by an administrator',
  ACCOUNT_LOCKED: 'The account is locked due to suspicious activity',
  ACCOUNT_TEMPORARILY_LOCKED: 'The account is temporarily locked after too many failed attempts',
  BRUTE_FORCE_DETECTED: 'Repeated failed authentication attempts detected; access temporarily blocked',

  // MFA
  MFA_REQUIRED: 'Multi-factor authentication is required to complete this request',
  MFA_NOT_ENABLED: 'Multi-factor authentication is not enabled for this account',
  MFA_ALREADY_ENABLED: 'Multi-factor authentication is already enabled for this account',
  MFA_INVALID_CODE: 'The provided multi-factor authentication code is invalid',
  MFA_CODE_EXPIRED: 'The multi-factor authentication code has expired',
  MFA_CHALLENGE_NOT_FOUND: 'The multi-factor authentication challenge was not found',
  MFA_CHALLENGE_EXPIRED: 'The multi-factor authentication challenge has expired',
  MFA_MAX_ATTEMPTS_EXCEEDED: 'Maximum number of multi-factor authentication attempts exceeded',
  MFA_METHOD_NOT_SUPPORTED: 'The requested multi-factor authentication method is not supported',
  MFA_SETUP_FAILED: 'Failed to set up multi-factor authentication',

  // Sessions & Tokens
  INVALID_TOKEN: 'The provided token is invalid',
  REFRESH_TOKEN_INVALID: 'The refresh token is invalid',
  REFRESH_TOKEN_EXPIRED: 'The refresh token has expired',
  REFRESH_TOKEN_REVOKED: 'The refresh token has been revoked',
  REFRESH_TOKEN_REUSE_DETECTED: 'Refresh token reuse detected; all sessions have been revoked',
  SESSION_NOT_FOUND: 'The requested session was not found',
  SESSION_EXPIRED: 'The session has expired',
  SESSION_REVOKED: 'The session has been revoked',
  SESSION_LIMIT_EXCEEDED: 'Maximum number of concurrent sessions exceeded',
  DEVICE_NOT_RECOGNIZED: 'The device is not recognized for this account',

  // Magic Links
  MAGIC_LINK_INVALID: 'The magic link is invalid',
  MAGIC_LINK_EXPIRED: 'The magic link has expired',
  MAGIC_LINK_ALREADY_USED: 'The magic link has already been used',

  // OAuth2
  OAUTH_PROVIDER_NOT_SUPPORTED: 'The requested OAuth provider is not supported',
  OAUTH_STATE_INVALID: 'The OAuth state parameter is invalid or has expired',
  OAUTH_CODE_INVALID: 'The OAuth authorization code is invalid',
  OAUTH_EXCHANGE_FAILED: 'Failed to exchange OAuth authorization code for tokens',
  OAUTH_ACCOUNT_NOT_LINKED: 'No account is linked to this OAuth identity',
  OAUTH_ACCOUNT_ALREADY_LINKED: 'This OAuth identity is already linked to another account',

  // WebAuthn / FIDO2
  WEBAUTHN_REGISTRATION_FAILED: 'Failed to register the WebAuthn credential',
  WEBAUTHN_AUTHENTICATION_FAILED: 'WebAuthn authentication failed',
  WEBAUTHN_CHALLENGE_INVALID: 'The WebAuthn challenge is invalid',
  WEBAUTHN_CHALLENGE_EXPIRED: 'The WebAuthn challenge has expired',
  WEBAUTHN_CREDENTIAL_NOT_FOUND: 'The WebAuthn credential was not found',
  WEBAUTHN_CREDENTIAL_REVOKED: 'The WebAuthn credential has been revoked',
  WEBAUTHN_NOT_SUPPORTED: 'WebAuthn is not supported for this request',

  // Rate Limiting
  RATE_LIMIT_EXCEEDED: 'Rate limit exceeded; please retry later',
  TOO_MANY_REQUESTS: 'Too many requests; please slow down and retry later',

  // Encryption & Secrets
  ENCRYPTION_FAILED: 'Failed to encrypt the provided data',
  DECRYPTION_FAILED: 'Failed to decrypt the provided data',
  INVALID_ENCRYPTION_KEY: 'The encryption key is invalid or unavailable',
  SECRET_NOT_FOUND: 'The requested secret was not found',

  // Audit Logging
  AUDIT_LOG_WRITE_FAILED: 'Failed to write the audit log entry',
  AUDIT_LOG_NOT_FOUND: 'The requested audit log entry was not found',
  AUDIT_LOG_INTEGRITY_FAILED: 'Audit log integrity verification failed',
  AUDIT_QUERY_INVALID: 'The audit log query parameters are invalid',
  AUDIT_RETENTION_VIOLATION: 'The requested operation violates audit log retention policy',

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
