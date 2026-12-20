import * as OTPAuth from 'otpauth';
import * as QRCode from 'qrcode';
import * as crypto from 'crypto';
import { KeyManagementService } from './key-management.service';

/**
 * TOTP secret storage format.
 *
 * Secrets are encrypted at rest using the key-management service (KEK/DEK
 * hierarchy) so that a database dump never exposes raw TOTP seeds.
 */
export interface EncryptedSecret {
  /** Ciphertext produced by the key-management service. */
  ciphertext: string;
  /** Identifier of the key version used to encrypt the secret. */
  keyId: string;
  /** Algorithm marker for forward compatibility. */
  algorithm: 'aes-256-gcm';
}

/**
 * Result of a successful TOTP verification.
 */
export interface TotpVerificationResult {
  valid: boolean;
  /** Time-step delta that matched (0 = current step). Useful for replay tracking. */
  delta?: number;
  /** Reason for failure when valid === false. */
  reason?: 'invalid_token' | 'replayed' | 'malformed';
}

/**
 * Replay-protection store contract.
 *
 * Implementations must be shared across all application instances (e.g. Redis)
 * so that a code consumed on one node cannot be replayed on another.
 */
export interface ReplayStore {
  /** Returns true if the key was newly set (not previously present). */
  setIfAbsent(key: string, ttlSeconds: number): Promise<boolean>;
}

/**
 * In-memory replay store used as a safe default for single-instance
 * deployments and tests. Production deployments should inject a distributed
 * implementation (e.g. Redis SET NX EX).
 */
export class InMemoryReplayStore implements ReplayStore {
  private readonly entries = new Map<string, number>();

  async setIfAbsent(key: string, ttlSeconds: number): Promise<boolean> {
    const now = Date.now();
    this.prune(now);
    if (this.entries.has(key)) {
      return false;
    }
    this.entries.set(key, now + ttlSeconds * 1000);
    return true;
  }

  private prune(now: number): void {
    for (const [key, expiresAt] of this.entries) {
      if (expiresAt <= now) {
        this.entries.delete(key);
      }
    }
  }
}

/**
 * Unified MFA provider interface so TOTP can be registered alongside SMS and
 * email providers in the authentication service.
 */
export interface MfaProvider {
  readonly type: 'totp' | 'sms' | 'email';
  /** Begin enrollment for a user; returns provider-specific setup data. */
  enroll(userId: string, accountName: string): Promise<Record<string, unknown>>;
  /** Verify a user-supplied challenge response. */
  verify(userId: string, credential: string, token: string): Promise<TotpVerificationResult>;
  /** Revoke/disable the provider for a user. */
  revoke(userId: string): Promise<void>;
}

const TOTP_ISSUER = 'BANKERCHANGER';
const TOTP_DIGITS = 6;
const TOTP_PERIOD = 30;
const TOTP_ALGORITHM = 'SHA1' as const;

/** Number of single-use backup codes generated per enrollment. */
export const BACKUP_CODE_COUNT = 10;
/** Backup code length in characters (excluding separator). */
const BACKUP_CODE_LENGTH = 10;

let keyManagementService: KeyManagementService | null = null;
let replayStore: ReplayStore = new InMemoryReplayStore();

/**
 * Configure the shared key-management service used for secret encryption.
 * Must be called during application bootstrap before any enrollment occurs.
 */
export function configureKeyManagement(service: KeyManagementService): void {
  keyManagementService = service;
}

/**
 * Configure the replay-protection store. Production deployments should inject
 * a distributed store (e.g. Redis-backed) so replay protection is global.
 */
export function configureReplayStore(store: ReplayStore): void {
  replayStore = store;
}

function requireKeyManagement(): KeyManagementService {
  if (!keyManagementService) {
    throw new Error(
      'KeyManagementService is not configured. Call configureKeyManagement() during bootstrap.',
    );
  }
  return keyManagementService;
}

export function generateSecret(accountName: string): { secret: string; otpauthUrl: string } {
  const totp = new OTPAuth.TOTP({
    issuer: TOTP_ISSUER,
    label: accountName,
    algorithm: TOTP_ALGORITHM,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD,
    secret: new OTPAuth.Secret(),
  });
  return { secret: totp.secret.base32, otpauthUrl: totp.toString() };
}

export async function generateQRCode(otpauthUrl: string): Promise<string> {
  return QRCode.toDataURL(otpauthUrl);
}

/**
 * Encrypt a base32 TOTP secret for storage at rest.
 */
export async function encryptSecret(secret: string): Promise<EncryptedSecret> {
  const kms = requireKeyManagement();
  const { ciphertext, keyId } = await kms.encrypt(secret, { purpose: 'totp-secret' });
  return { ciphertext, keyId, algorithm: 'aes-256-gcm' };
}

/**
 * Decrypt a stored TOTP secret. Supports key rotation because the key
 * identifier is persisted alongside the ciphertext.
 */
export async function decryptSecret(encrypted: EncryptedSecret): Promise<string> {
  const kms = requireKeyManagement();
  return kms.decrypt(encrypted.ciphertext, { keyId: encrypted.keyId, purpose: 'totp-secret' });
}

/**
 * Verify a TOTP token.
 *
 * @param secret  Base32-encoded TOTP secret
 * @param token   The 6-digit code to verify
 * @param window  Allowed time-step deviation (default 0 = current step only =
 *                30 s window).  A wider window tolerates clock skew but
 *                increases the replay window, which is undesirable for a
 *                financial platform.  Only increase when clients are known
 *                to have unreliable clocks.
 *
 * The default is overridable via the TOTP_WINDOW environment variable.
 */
export function verifyToken(secret: string, token: string, window?: number): boolean {
  const effectiveWindow = window ?? parseInt(process.env.TOTP_WINDOW ?? '0', 10);
  const totp = new OTPAuth.TOTP({
    algorithm: TOTP_ALGORITHM,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD,
    secret: OTPAuth.Secret.fromBase32(secret),
  });
  // delta null means invalid
  return totp.validate({ token, window: effectiveWindow }) !== null;
}

/**
 * Verify a TOTP token with replay protection.
 *
 * A successfully validated code is recorded in the replay store keyed by
 * (userId, time-step) so the same code cannot be accepted twice within its
 * validity window.
 */
export async function verifyTokenWithReplayProtection(
  userId: string,
  secret: string,
  token: string,
  window?: number,
): Promise<TotpVerificationResult> {
  if (!/^\d{6}$/.test(token)) {
    return { valid: false, reason: 'malformed' };
  }

  const effectiveWindow = window ?? parseInt(process.env.TOTP_WINDOW ?? '0', 10);
  const totp = new OTPAuth.TOTP({
    algorithm: TOTP_ALGORITHM,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD,
    secret: OTPAuth.Secret.fromBase32(secret),
  });

  const delta = totp.validate({ token, window: effectiveWindow });
  if (delta === null) {
    return { valid: false, reason: 'invalid_token' };
  }

  // Compute the absolute time-step this code belongs to so replays within the
  // same step are rejected even if the window spans multiple steps.
  const currentStep = Math.floor(Date.now() / 1000 / TOTP_PERIOD);
  const matchedStep = currentStep + delta;
  const replayKey = `totp:replay:${userId}:${matchedStep}`;
  // TTL covers the full validity window plus a safety margin.
  const ttlSeconds = TOTP_PERIOD * (2 * effectiveWindow + 1) + 5;

  const accepted = await replayStore.setIfAbsent(replayKey, ttlSeconds);
  if (!accepted) {
    return { valid: false, delta, reason: 'replayed' };
  }

  return { valid: true, delta };
}

/**
 * Generate single-use backup codes for account recovery when the TOTP device
 * is unavailable. Codes are returned in plaintext exactly once; callers must
 * store only hashed versions (see hashBackupCode).
 */
export function generateBackupCodes(count: number = BACKUP_CODE_COUNT): string[] {
  const codes: string[] = [];
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // unambiguous characters
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(BACKUP_CODE_LENGTH);
    let code = '';
    for (let j = 0; j < BACKUP_CODE_LENGTH; j++) {
      code += alphabet[bytes[j] % alphabet.length];
    }
    codes.push(`${code.slice(0, 5)}-${code.slice(5)}`);
  }
  return codes;
}

/**
 * Hash a backup code for storage. Uses SHA-256 with a per-code salt; backup
 * codes are high-entropy so a fast hash is acceptable, but the salt prevents
 * cross-user rainbow tables.
 */
export function hashBackupCode(code: string): string {
  const normalized = code.replace(/[-\s]/g, '').toUpperCase();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.createHash('sha256').update(`${salt}:${normalized}`).digest('hex');
  return `${salt}:${hash}`;
}

/**
 * Verify a backup code against a stored hash produced by hashBackupCode.
 * Uses constant-time comparison to avoid timing side channels.
 */
export function verifyBackupCode(code: string, storedHash: string): boolean {
  const [salt, expected] = storedHash.split(':');
  if (!salt || !expected) {
    return false;
  }
  const normalized = code.replace(/[-\s]/g, '').toUpperCase();
  const actual = crypto.createHash('sha256').update(`${salt}:${normalized}`).digest('hex');
  const actualBuf = Buffer.from(actual, 'hex');
  const expectedBuf = Buffer.from(expected, 'hex');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * TOTP implementation of the unified MFA provider interface.
 *
 * Secrets are encrypted at rest via the key-management service and every
 * verification is replay-protected.
 */
export class TotpMfaProvider implements MfaProvider {
  readonly type = 'totp' as const;

  async enroll(userId: string, accountName: string): Promise<Record<string, unknown>> {
    const { secret, otpauthUrl } = generateSecret(accountName);
    const encrypted = await encryptSecret(secret);
    const qrCode = await generateQRCode(otpauthUrl);
    const backupCodes = generateBackupCodes();
    const hashedBackupCodes = backupCodes.map(hashBackupCode);

    return {
      userId,
      encryptedSecret: encrypted,
      otpauthUrl,
      qrCode,
      backupCodes,
      hashedBackupCodes,
    };
  }

  async verify(
    userId: string,
    credential: string,
    token: string,
  ): Promise<TotpVerificationResult> {
    // `credential` is the serialized EncryptedSecret for the user.
    let encrypted: EncryptedSecret;
    try {
      encrypted = JSON.parse(credential) as EncryptedSecret;
    } catch {
      return { valid: false, reason: 'malformed' };
    }
    const secret = await decryptSecret(encrypted);
    return verifyTokenWithReplayProtection(userId, secret, token);
  }

  async revoke(_userId: string): Promise<void> {
    // Revocation is handled by the caller deleting the stored encrypted
    // secret and clearing any replay entries; nothing to do in-process.
  }
}

export const totpMfaProvider = new TotpMfaProvider();