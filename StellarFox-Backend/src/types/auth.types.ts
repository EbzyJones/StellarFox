// backend/src/types/auth.types.ts
import { Request } from 'express';

export enum UserTier {
  BEGINNER = 'BEGINNER',
  ADVANCED = 'ADVANCED',
  EXPERT = 'EXPERT',
  LEGENDARY = 'LEGENDARY',
}

export interface JwtUser {
  userId: string;
  email: string;
  sessionVersion: number;
  isAdmin?: boolean;
  /** Identifier of the session this token belongs to (for revocation / device tracking). */
  sessionId?: string;
  /** Identifier of the device bound to the session, when known. */
  deviceId?: string;
  /** Whether the session has satisfied the account's MFA requirement. */
  mfaVerified?: boolean;
  /** Authentication methods satisfied for this session (e.g. 'password', 'totp', 'webauthn'). */
  amr?: AuthMethod[];
  /** Issued-at (seconds since epoch). */
  iat?: number;
  /** Expiry (seconds since epoch). */
  exp?: number;
}

export type AuthMethod =
  | 'password'
  | 'magic_link'
  | 'oauth'
  | 'totp'
  | 'sms'
  | 'email_otp'
  | 'webauthn'
  | 'refresh_token';

export type MfaFactorType = 'totp' | 'sms' | 'email';

export interface MfaFactor {
  id: string;
  userId: string;
  type: MfaFactorType;
  /** Human readable label, e.g. masked phone number or email address. */
  label?: string;
  /** Whether the factor has been confirmed by the user. */
  verified: boolean;
  createdAt: Date;
  lastUsedAt?: Date;
}

export interface MfaState {
  enabled: boolean;
  /** Factors the user has registered. */
  factors: MfaFactor[];
  /** Whether the current authentication attempt still requires a second factor. */
  required: boolean;
  /** Whether the current session/attempt has completed MFA. */
  verified: boolean;
  /** Preferred factor for challenges. */
  preferredFactor?: MfaFactorType;
}

export interface DeviceContext {
  deviceId: string;
  /** User agent string reported by the client. */
  userAgent?: string;
  /** Coarse device type derived from the user agent. */
  deviceType?: 'desktop' | 'mobile' | 'tablet' | 'unknown';
  ipAddress?: string;
  /** Optional human friendly device name supplied by the client. */
  name?: string;
  /** Whether the device has been seen/trusted before. */
  trusted?: boolean;
  firstSeenAt?: Date;
  lastSeenAt?: Date;
}

export interface SessionContext {
  sessionId: string;
  userId: string;
  deviceId?: string;
  device?: DeviceContext;
  /** Session version used to invalidate all tokens for a user. */
  sessionVersion: number;
  createdAt: Date;
  lastActivityAt?: Date;
  expiresAt: Date;
  revokedAt?: Date;
  revokedReason?: string;
  ipAddress?: string;
  userAgent?: string;
  mfaVerified?: boolean;
  amr?: AuthMethod[];
}

export interface RefreshTokenPayload {
  userId: string;
  sessionId: string;
  tokenId: string;
  sessionVersion: number;
  deviceId?: string;
  expiresAt: Date;
}

export interface OAuthProfile {
  provider: OAuthProvider;
  providerAccountId: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
  avatarUrl?: string;
  raw?: Record<string, unknown>;
}

export type OAuthProvider = 'google' | 'github' | 'apple' | 'discord' | 'twitter';

export interface OAuthStatePayload {
  provider: OAuthProvider;
  state: string;
  codeVerifier?: string;
  redirectUri?: string;
  returnTo?: string;
  createdAt: Date;
}

export interface WebAuthnCredential {
  id: string;
  userId: string;
  /** Base64url encoded credential public key. */
  publicKey: string;
  /** Monotonically increasing signature counter. */
  counter: number;
  transports?: Array<'usb' | 'nfc' | 'ble' | 'internal'>;
  name?: string;
  createdAt: Date;
  lastUsedAt?: Date;
}

export interface WebAuthnRegistrationPayload {
  userId: string;
  challenge: string;
  rpId: string;
  rpName: string;
  userName: string;
  userDisplayName?: string;
  excludeCredentialIds?: string[];
}

export interface WebAuthnAuthenticationPayload {
  challenge: string;
  rpId: string;
  allowCredentialIds?: string[];
  userId?: string;
}

export interface MagicLinkPayload {
  token: string;
  email: string;
  expiresAt: Date;
  redirectTo?: string;
  ipAddress?: string;
}

export interface AuditContext {
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
  deviceId?: string;
  sessionId?: string;
  /** Correlation id for tracing a single authentication flow. */
  flowId?: string;
  timestamp?: Date;
}

export interface AuthenticatedRequest extends Request {
  user?: JwtUser;
  session?: SessionContext;
  device?: DeviceContext;
  mfa?: MfaState;
  audit?: AuditContext;
}