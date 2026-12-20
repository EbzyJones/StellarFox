/**
 * User Repository
 *
 * Data access layer for user profile operations.
 * Provides methods for querying and updating user account information.
 */

import { users } from '../services/auth.service.js';
import { AppError } from '../utils/AppError.js';
import { UserTier } from '../types/auth.types.js';
import { fieldEncryption } from '../services/encryption.service.js';

// Extended user metadata not stored on UserRecord
const userMeta = new Map<string, {
  tier: UserTier;
  isActive: boolean;
  username?: string;
  avatarUrl?: string;
  createdAt: Date;
  failedLoginAttempts: number;
  lockedUntil?: Date;
  sessionVersion: number;
  mfaFactors: MfaFactor[];
  encryptedPii?: EncryptedField;
  encryptedFinancial?: EncryptedField;
}>();

// Secondary indexes for O(1) lookups
const emailIndex = new Map<string, string>(); // normalized email -> userId
const usernameIndex = new Map<string, string>(); // username -> userId

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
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
    });
  }
  return userMeta.get(userId)!;
}

export type MfaFactorType = 'totp' | 'sms' | 'email' | 'webauthn';

export interface MfaFactor {
  id: string;
  userId: string;
  type: MfaFactorType;
  label?: string;
  secretEncrypted?: string;
  credentialId?: string;
  publicKey?: string;
  phoneNumberEncrypted?: string;
  verified: boolean;
  createdAt: Date;
  lastUsedAt?: Date;
}

export interface EncryptedField {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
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
  failedLoginAttempts: number;
  lockedUntil?: Date;
  sessionVersion: number;
  mfaEnabled: boolean;
}

export interface PiiData {
  fullName?: string;
  phone?: string;
  address?: string;
  dateOfBirth?: string;
  nationalId?: string;
}

export interface FinancialData {
  bankAccount?: string;
  routingNumber?: string;
  taxId?: string;
  payoutWallet?: string;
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
      failedLoginAttempts: meta.failedLoginAttempts,
      lockedUntil: meta.lockedUntil,
      sessionVersion: meta.sessionVersion,
      mfaEnabled: meta.mfaFactors.some((f) => f.verified),
    };
  }

  /**
   * Find user by email (indexed lookup)
   */
  async findByEmail(email: string): Promise<UserRecord | null> {
    const key = normalizeEmail(email);
    const indexedId = emailIndex.get(key);
    if (indexedId) {
      return this.findById(indexedId);
    }

    // Fallback scan for records created before index population
    const user = [...users.values()].find((u) => normalizeEmail(u.email) === key);
    if (!user) return null;
    emailIndex.set(key, user.id);

    const meta = getMeta(user.id);
    return {
      id: user.id,
      email: user.email,
      tier: meta.tier,
      isActive: meta.isActive,
      username: meta.username,
      avatarUrl: meta.avatarUrl,
      emailVerified: user.emailVerified,
      createdAt: meta.createdAt,
      failedLoginAttempts: meta.failedLoginAttempts,
      lockedUntil: meta.lockedUntil,
      sessionVersion: meta.sessionVersion,
      mfaEnabled: meta.mfaFactors.some((f) => f.verified),
    };
  }

  /**
   * Find user by username (indexed lookup)
   */
  async findByUsername(username: string): Promise<UserRecord | null> {
    const userId = usernameIndex.get(username);
    if (!userId) return null;
    return this.findById(userId);
  }

  /**
   * Record a failed login attempt and lock the account when threshold is reached
   */
  async recordFailedLogin(
    userId: string,
    opts: { maxAttempts?: number; lockDurationMs?: number } = {}
  ): Promise<{ failedLoginAttempts: number; lockedUntil?: Date }> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const meta = getMeta(userId);
    const maxAttempts = opts.maxAttempts ?? 5;
    const lockDurationMs = opts.lockDurationMs ?? 15 * 60 * 1000;

    meta.failedLoginAttempts += 1;
    if (meta.failedLoginAttempts >= maxAttempts) {
      meta.lockedUntil = new Date(Date.now() + lockDurationMs);
    }

    return {
      failedLoginAttempts: meta.failedLoginAttempts,
      lockedUntil: meta.lockedUntil,
    };
  }

  /**
   * Clear failed login attempts and unlock the account
   */
  async resetFailedLogins(userId: string): Promise<void> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const meta = getMeta(userId);
    meta.failedLoginAttempts = 0;
    meta.lockedUntil = undefined;
  }

  /**
   * Check whether an account is currently locked
   */
  async isLocked(userId: string): Promise<boolean> {
    const meta = getMeta(userId);
    if (!meta.lockedUntil) return false;
    if (meta.lockedUntil.getTime() <= Date.now()) {
      meta.lockedUntil = undefined;
      meta.failedLoginAttempts = 0;
      return false;
    }
    return true;
  }

  /**
   * Bump session version to invalidate all existing sessions/tokens
   */
  async bumpSessionVersion(userId: string): Promise<number> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const meta = getMeta(userId);
    meta.sessionVersion += 1;
    return meta.sessionVersion;
  }

  /**
   * Get current session version
   */
  async getSessionVersion(userId: string): Promise<number> {
    return getMeta(userId).sessionVersion;
  }

  /**
   * List MFA factors for a user
   */
  async listMfaFactors(userId: string): Promise<MfaFactor[]> {
    return [...getMeta(userId).mfaFactors];
  }

  /**
   * Add an MFA factor
   */
  async addMfaFactor(
    userId: string,
    factor: Omit<MfaFactor, 'id' | 'userId' | 'createdAt'>
  ): Promise<MfaFactor> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const meta = getMeta(userId);
    const created: MfaFactor = {
      ...factor,
      id: `mfa_${userId}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
      userId,
      createdAt: new Date(),
    };
    meta.mfaFactors.push(created);
    return created;
  }

  /**
   * Update an MFA factor (e.g. mark verified, set lastUsedAt)
   */
  async updateMfaFactor(
    userId: string,
    factorId: string,
    updates: Partial<Pick<MfaFactor, 'label' | 'verified' | 'lastUsedAt' | 'secretEncrypted' | 'credentialId' | 'publicKey' | 'phoneNumberEncrypted'>>
  ): Promise<MfaFactor> {
    const meta = getMeta(userId);
    const factor = meta.mfaFactors.find((f) => f.id === factorId);
    if (!factor) throw new AppError(404, 'MFA factor not found');

    Object.assign(factor, updates);
    return factor;
  }

  /**
   * Remove an MFA factor
   */
  async removeMfaFactor(userId: string, factorId: string): Promise<void> {
    const meta = getMeta(userId);
    const idx = meta.mfaFactors.findIndex((f) => f.id === factorId);
    if (idx === -1) throw new AppError(404, 'MFA factor not found');
    meta.mfaFactors.splice(idx, 1);
  }

  /**
   * Store PII data encrypted at rest
   */
  async setPiiData(userId: string, data: PiiData): Promise<void> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const meta = getMeta(userId);
    meta.encryptedPii = fieldEncryption.encryptObject(data, `user:${userId}:pii`);
  }

  /**
   * Read and decrypt PII data
   */
  async getPiiData(userId: string): Promise<PiiData | null> {
    const meta = getMeta(userId);
    if (!meta.encryptedPii) return null;
    return fieldEncryption.decryptObject<PiiData>(meta.encryptedPii, `user:${userId}:pii`);
  }

  /**
   * Store financial data encrypted at rest
   */
  async setFinancialData(userId: string, data: FinancialData): Promise<void> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const meta = getMeta(userId);
    meta.encryptedFinancial = fieldEncryption.encryptObject(data, `user:${userId}:financial`);
  }

  /**
   * Read and decrypt financial data
   */
  async getFinancialData(userId: string): Promise<FinancialData | null> {
    const meta = getMeta(userId);
    if (!meta.encryptedFinancial) return null;
    return fieldEncryption.decryptObject<FinancialData>(
      meta.encryptedFinancial,
      `user:${userId}:financial`
    );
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
      // Check for duplicate username via index
      const existingId = usernameIndex.get(updates.username);
      if (existingId && existingId !== userId) {
        throw new AppError(409, 'Username already taken');
      }
      const meta = getMeta(userId);
      if (meta.username) usernameIndex.delete(meta.username);
      meta.username = updates.username;
      usernameIndex.set(updates.username, userId);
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
      entries = entries.filter(([, u]) => {
        const meta = getMeta(u.id);
        return (
          u.email.toLowerCase().includes(q) ||
          (meta.username?.toLowerCase().includes(q) ?? false)
        );
      });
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
    // Invalidate all active sessions on suspension
    meta.sessionVersion += 1;
  }

  /**
   * Update user tier/role
   */
  async updateRole(userId: string, role: UserTier): Promise<UserRecord> {
    const user = users.get(userId);
    if (!user) throw new AppError(404, 'User not found');

    const meta = getMeta(userId);
    meta.tier = role;
    // Privilege change invalidates existing sessions
    meta.sessionVersion += 1;
    return this.findById(userId) as Promise<UserRecord>;
  }
}
