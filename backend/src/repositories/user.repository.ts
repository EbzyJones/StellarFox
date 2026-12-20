/**
 * User Repository
 *
 * Data access layer for user profile operations.
 * Provides methods for querying and updating user account information.
 */

import { users } from '../services/auth.service.js';
import { AppError } from '../utils/AppError.js';
import { UserTier } from '../types/auth.types.js';
import { keyManagementService } from '../services/key-management.service.js';

// Extended user metadata not stored on UserRecord
const userMeta = new Map<string, {
  tier: UserTier;
  isActive: boolean;
  username?: string;
  avatarUrl?: string;
  createdAt: Date;
  passwordHash?: string;
  failedLoginAttempts: number;
  lockedUntil?: Date;
  lastLoginAt?: Date;
  sessionVersion: number;
  mfaFactors: MfaFactorRecord[];
  encryptedFields: Map<string, string>;
}>();

export type MfaFactorType = 'totp' | 'sms' | 'email' | 'webauthn';

export interface MfaFactorRecord {
  id: string;
  userId: string;
  type: MfaFactorType;
  /** Encrypted secret material (never returned in plaintext) */
  secret: string;
  label?: string;
  verified: boolean;
  createdAt: Date;
  lastUsedAt?: Date;
}

/** Fields that are encrypted at rest via the key-management service. */
export type EncryptedUserField = 'email' | 'phone' | 'financialIdentifier';

// Secondary indexes for fast lookups
const emailIndex = new Map<string, string>(); // email -> userId
const phoneIndex = new Map<string, string>(); // phone -> userId

function indexEmail(email: string, userId: string): void {
  emailIndex.set(email.toLowerCase(), userId);
}

function indexPhone(phone: string, userId: string): void {
  phoneIndex.set(phone, userId);
}

function encryptField(field: EncryptedUserField, value: string): string {
  return keyManagementService.encrypt(value, `user.${field}`);
}

function decryptField(field: EncryptedUserField, ciphertext: string): string {
  return keyManagementService.decrypt(ciphertext, `user.${field}`);
}

function getMeta(userId: string) {
  if (!userMeta.has(userId)) {
    userMeta.set(userId, {
      tier: UserTier.BEGINNER,
      isActive: true,
      createdAt: new Date(),
      failedLoginAttempts: 0,
      sessionVersion: 1,
      mfaFactors: [],
      encryptedFields: new Map(),
    });
  }
  return userMeta.get(userId)!;
}

export interface UserRecord {
  id: string;
  email: string;
  tier: UserTier;
  isActive: boolean;
  username?: string;
  avatarUrl?: string;
  emailVerified: boolean;
  createdAt: Date;
}

export class UserRepository {
  /**
   * Find user by ID
   */
  async findById(userId: string): Promise<UserRecord | null> {
    const user = users.get(userId);
    if (!user) return null;

    const meta = getMeta(userId);
    return {
      id: user.id,
      email: user.email,
      tier: meta.tier,
      isActive: meta.isActive,
      username: meta.username,
      avatarUrl: meta.avatarUrl,
      emailVerified: user.emailVerified,
      createdAt: meta.createdAt,
    };
  }

  /**
   * Find user by email (indexed fast path, falls back to scan)
   */
  async findByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.toLowerCase();
    const indexedId = emailIndex.get(normalized);
    if (indexedId) {
      const indexed = await this.findById(indexedId);
      if (indexed && indexed.email.toLowerCase() === normalized) return indexed;
    }

    const user = [...users.values()].find((u) => u.email.toLowerCase() === normalized);
    if (!user) return null;

    indexEmail(user.email, user.id);
    return this.findById(user.id);
  }

  /**
   * Find user by phone number (indexed fast path)
   */
  async findByPhone(phone: string): Promise<UserRecord | null> {
    const userId = phoneIndex.get(phone);
    if (!userId) return null;
    return this.findById(userId);
  }

  /**
   * Read the password hash for authentication verification.
   */
  async getPasswordHash(userId: string): Promise<string | null> {
    const user = users.get(userId);
    if (!user) return null;
    return getMeta(userId).passwordHash ?? null;
  }

  /**
   * Update the stored password hash (bcrypt) and bump session version.
   */
  async updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const meta = getMeta(userId);
    meta.passwordHash = passwordHash;
    meta.sessionVersion += 1;
  }

  /**
   * Record a failed login attempt and apply lockout when threshold is reached.
   */
  async recordFailedLogin(
    userId: string,
    opts: { maxAttempts: number; lockoutMs: number }
  ): Promise<{ failedLoginAttempts: number; lockedUntil?: Date }> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const meta = getMeta(userId);
    meta.failedLoginAttempts += 1;

    if (meta.failedLoginAttempts >= opts.maxAttempts) {
      meta.lockedUntil = new Date(Date.now() + opts.lockoutMs);
    }

    return {
      failedLoginAttempts: meta.failedLoginAttempts,
      lockedUntil: meta.lockedUntil,
    };
  }

  /**
   * Clear failed login attempts after a successful authentication.
   */
  async clearFailedLogins(userId: string): Promise<void> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const meta = getMeta(userId);
    meta.failedLoginAttempts = 0;
    meta.lockedUntil = undefined;
    meta.lastLoginAt = new Date();
  }

  /**
   * Return lockout state for a user.
   */
  async getLockoutState(
    userId: string
  ): Promise<{ failedLoginAttempts: number; lockedUntil?: Date; isLocked: boolean }> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const meta = getMeta(userId);
    const isLocked = !!meta.lockedUntil && meta.lockedUntil.getTime() > Date.now();
    return {
      failedLoginAttempts: meta.failedLoginAttempts,
      lockedUntil: meta.lockedUntil,
      isLocked,
    };
  }

  /**
   * Bump session version to globally revoke all active sessions/tokens.
   */
  async bumpSessionVersion(userId: string): Promise<number> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const meta = getMeta(userId);
    meta.sessionVersion += 1;
    return meta.sessionVersion;
  }

  /**
   * Read the current session version for token validation.
   */
  async getSessionVersion(userId: string): Promise<number> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');
    return getMeta(userId).sessionVersion;
  }

  /**
   * List MFA factors for a user (secrets remain encrypted).
   */
  async listMfaFactors(userId: string): Promise<MfaFactorRecord[]> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');
    return [...getMeta(userId).mfaFactors];
  }

  /**
   * Create an MFA factor. The secret is encrypted before storage.
   */
  async createMfaFactor(
    userId: string,
    factor: {
      type: MfaFactorType;
      secret: string;
      label?: string;
      verified?: boolean;
    }
  ): Promise<MfaFactorRecord> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const record: MfaFactorRecord = {
      id: `mfa_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
      userId,
      type: factor.type,
      secret: keyManagementService.encrypt(factor.secret, 'mfa.secret'),
      label: factor.label,
      verified: factor.verified ?? false,
      createdAt: new Date(),
    };

    getMeta(userId).mfaFactors.push(record);
    return record;
  }

  /**
   * Mark an MFA factor as verified.
   */
  async verifyMfaFactor(userId: string, factorId: string): Promise<MfaFactorRecord> {
    const factor = getMeta(userId).mfaFactors.find((f) => f.id === factorId);
    if (!factor) throw new AppError(404, 'MFA factor not found');

    factor.verified = true;
    factor.lastUsedAt = new Date();
    return factor;
  }

  /**
   * Delete an MFA factor.
   */
  async deleteMfaFactor(userId: string, factorId: string): Promise<void> {
    const meta = getMeta(userId);
    const idx = meta.mfaFactors.findIndex((f) => f.id === factorId);
    if (idx === -1) throw new AppError(404, 'MFA factor not found');
    meta.mfaFactors.splice(idx, 1);
  }

  /**
   * Decrypt an MFA factor secret for verification (never expose to clients).
   */
  async getMfaFactorSecret(userId: string, factorId: string): Promise<string> {
    const factor = getMeta(userId).mfaFactors.find((f) => f.id === factorId);
    if (!factor) throw new AppError(404, 'MFA factor not found');
    return keyManagementService.decrypt(factor.secret, 'mfa.secret');
  }

  /**
   * Write an encrypted PII/financial field. Transparently encrypts on write.
   */
  async setEncryptedField(
    userId: string,
    field: EncryptedUserField,
    value: string
  ): Promise<void> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const meta = getMeta(userId);
    meta.encryptedFields.set(field, encryptField(field, value));

    if (field === 'email') {
      indexEmail(value, userId);
    } else if (field === 'phone') {
      indexPhone(value, userId);
    }
  }

  /**
   * Read and decrypt an encrypted PII/financial field.
   */
  async getEncryptedField(
    userId: string,
    field: EncryptedUserField
  ): Promise<string | null> {
    const user = users.get(userId);
    if (!user) return null;

    const ciphertext = getMeta(userId).encryptedFields.get(field);
    if (!ciphertext) return null;
    return decryptField(field, ciphertext);
  }

  /**
   * Update user profile (username, avatar)
   */
  async updateProfile(
    userId: string,
    updates: { username?: string; avatarUrl?: string }
  ): Promise<UserRecord> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    if (updates.username) {
      // Check for duplicate username
      const taken = [...userMeta.entries()].some(
        ([id, m]) => id !== userId && m.username === updates.username
      );
      if (taken) throw new AppError(409, 'Username already taken');
      getMeta(userId).username = updates.username;
    }

    if (updates.avatarUrl !== undefined) {
      getMeta(userId).avatarUrl = updates.avatarUrl;
    }

    return this.findById(userId) as Promise<UserRecord>;
  }

  /**
   * List users with filters
   */
  async listUsers(opts: {
    page: number;
    limit: number;
    role?: UserTier;
    status?: 'active' | 'suspended';
    search?: string;
  }): Promise<{ users: UserRecord[]; total: number; page: number; limit: number }> {
    let entries = [...users.entries()];

    if (opts.role) {
      entries = entries.filter(([id]) => getMeta(id).tier === opts.role);
    }

    if (opts.status) {
      const active = opts.status === 'active';
      entries = entries.filter(([id]) => getMeta(id).isActive === active);
    }

    if (opts.search) {
      const q = opts.search.toLowerCase();
      entries = entries.filter(([, u]) => u.email.toLowerCase().includes(q));
    }

    // Keep email index warm for fast authentication lookups
    for (const [, u] of entries) {
      if (!emailIndex.has(u.email.toLowerCase())) {
        indexEmail(u.email, u.id);
      }
    }

    const total = entries.length;
    const page = opts.page;
    const limit = opts.limit;
    const slice = entries.slice((page - 1) * limit, page * limit);

    const results = await Promise.all(
      slice.map(([id]) => this.findById(id) as Promise<UserRecord>)
    );

    return { users: results, total, page, limit };
  }

  /**
   * Suspend user (mark as inactive)
   */
  async suspendUser(userId: string): Promise<void> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const meta = getMeta(userId);
    meta.isActive = false;
    // Revoke all active sessions on suspension
    meta.sessionVersion += 1;
  }

  /**
   * Update user tier/role
   */
  async updateRole(userId: string, role: UserTier): Promise<UserRecord> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    getMeta(userId).tier = role;
    return this.findById(userId) as Promise<UserRecord>;
  }
}
