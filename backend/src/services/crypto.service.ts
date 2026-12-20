import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
  createHash,
  timingSafeEqual,
} from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const DEK_LENGTH = 32;
const KEK_LENGTH = 32;

/** Rotation interval for data encryption keys (90 days). */
export const KEY_ROTATION_INTERVAL_MS = 90 * 24 * 60 * 60 * 1000;

/** Maximum number of DEK versions retained for decryption of historical data. */
const MAX_RETAINED_DEK_VERSIONS = 8;

/**
 * Legacy static key. Kept for backwards compatibility with values encrypted by
 * the original single-key implementation. New writes never use this key.
 */
const LEGACY_KEY = scryptSync(
  process.env.ENCRYPTION_KEY ?? 'dev-secret-change-me',
  'salt',
  KEK_LENGTH,
);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Categories of sensitive data that may be encrypted at the field level. */
export type DataClassification =
  | 'pii'
  | 'financial'
  | 'api_key'
  | 'credential'
  | 'general';

/** Metadata describing a data encryption key (DEK). */
export interface DekRecord {
  /** Monotonically increasing version identifier. */
  version: number;
  /** DEK wrapped (encrypted) by the active KEK. */
  wrappedKey: string;
  /** Identifier of the KEK that wrapped this DEK. */
  kekId: string;
  /** ISO timestamp when the DEK was created. */
  createdAt: string;
  /** ISO timestamp when the DEK was last rotated. */
  rotatedAt: string;
  /** Whether this DEK is the active key for new encryptions. */
  active: boolean;
}

/** Envelope produced by encryptField(). Safe to persist in the database. */
export interface EncryptedEnvelope {
  /** Format version marker, allows future migrations. */
  v: 1;
  /** DEK version used to encrypt the payload. */
  keyVersion: number;
  /** Data classification of the plaintext. */
  classification: DataClassification;
  /** Base64 payload: IV | auth tag | ciphertext. */
  data: string;
}

/** Result of a key rotation pass. */
export interface RotationResult {
  rotated: boolean;
  previousVersion: number | null;
  currentVersion: number;
  rotatedAt: string;
}

/** Result of a lazy re-encryption check. */
export interface ReencryptResult {
  value: string;
  reencrypted: boolean;
  keyVersion: number;
}

/**
 * Abstraction over a key management backend (HSM, cloud KMS, or local dev).
 * Implementations must never expose raw KEK material outside the provider.
 */
export interface KeyProvider {
  /** Stable identifier for the active KEK (e.g. key ARN or local id). */
  readonly kekId: string;
  /** Wraps a plaintext DEK with the KEK, returning a base64 ciphertext. */
  wrapKey(plaintextDek: Buffer): Promise<string>;
  /** Unwraps a wrapped DEK using the KEK identified by kekId. */
  unwrapKey(wrappedDek: string, kekId: string): Promise<Buffer>;
  /** Generates a fresh random DEK. */
  generateDek(): Buffer;
}

// ---------------------------------------------------------------------------
// Redaction helpers
// ---------------------------------------------------------------------------

const REDACTED = '[REDACTED]';

/**
 * Removes key material and sensitive values from arbitrary objects before
 * they are logged or returned in API responses.
 */
export function redact<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    // Never echo anything that looks like a wrapped key or envelope payload.
    return (value.length > 0 ? REDACTED : value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redact(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (isSensitiveKeyName(k)) {
        out[k] = REDACTED;
      } else {
        out[k] = redact(v);
      }
    }
    return out as T;
  }
  return value;
}

const SENSITIVE_KEY_PATTERN =
  /(key|secret|token|password|passwd|credential|dek|kek|private|auth|signature|salt|iv|tag)/i;

function isSensitiveKeyName(name: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(name);
}

/**
 * Produces a safe, non-reversible fingerprint of a key for audit logs.
 * Never returns any portion of the key material itself.
 */
export function keyFingerprint(material: Buffer | string): string {
  const buf = typeof material === 'string' ? Buffer.from(material, 'utf8') : material;
  return createHash('sha256').update(buf).digest('hex').slice(0, 12);
}

// ---------------------------------------------------------------------------
// Low-level AES-256-GCM helpers
// ---------------------------------------------------------------------------

function aesEncrypt(plaintext: Buffer, key: Buffer, aad?: Buffer): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  if (aad) cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Layout: iv (0..12) | tag (12..28) | ciphertext (28..)
  return Buffer.concat([iv, tag, encrypted]).toString('base64');
}

function aesDecrypt(payload: string, key: Buffer, aad?: Buffer): Buffer {
  const buf = Buffer.from(payload, 'base64');
  if (buf.length < IV_LENGTH + TAG_LENGTH) {
    throw new Error('Invalid ciphertext: payload too short');
  }
  const iv = buf.subarray(0, IV_LENGTH);
  const tag = buf.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const encrypted = buf.subarray(IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  if (aad) decipher.setAAD(aad);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

// ---------------------------------------------------------------------------
// Key providers
// ---------------------------------------------------------------------------

/**
 * Local development / fallback provider. Derives a KEK from an environment
 * variable and keeps it in process memory. Not suitable for production —
 * production deployments should use an HSM or cloud KMS provider.
 */
export class LocalKeyProvider implements KeyProvider {
  readonly kekId: string;
  private readonly kek: Buffer;

  constructor(secret?: string, kekId = 'local-dev-kek-v1') {
    const source =
      secret ??
      process.env.KEK_MASTER_SECRET ??
      process.env.ENCRYPTION_KEY ??
      'dev-secret-change-me';
    this.kek = scryptSync(source, 'kek-salt-v1', KEK_LENGTH);
    this.kekId = kekId;
  }

  async wrapKey(plaintextDek: Buffer): Promise<string> {
    return aesEncrypt(plaintextDek, this.kek, Buffer.from(this.kekId, 'utf8'));
  }

  async unwrapKey(wrappedDek: string, kekId: string): Promise<Buffer> {
    if (kekId !== this.kekId) {
      throw new Error(`Unknown KEK id: ${kekId}`);
    }
    return aesDecrypt(wrappedDek, this.kek, Buffer.from(kekId, 'utf8'));
  }

  generateDek(): Buffer {
    return randomBytes(DEK_LENGTH);
  }
}

/**
 * Placeholder HSM/KMS provider. Wire this to your cloud KMS or PKCS#11 HSM
 * client in production. The interface intentionally keeps raw KEK material
 * inside the external system.
 */
export class HsmKeyProvider implements KeyProvider {
  readonly kekId: string;

  constructor(kekId: string, private readonly client: HsmClient) {
    this.kekId = kekId;
  }

  async wrapKey(plaintextDek: Buffer): Promise<string> {
    return this.client.encrypt(this.kekId, plaintextDek);
  }

  async unwrapKey(wrappedDek: string, kekId: string): Promise<Buffer> {
    return this.client.decrypt(kekId, wrappedDek);
  }

  generateDek(): Buffer {
    return randomBytes(DEK_LENGTH);
  }
}

/** Minimal contract for an external HSM/KMS client. */
export interface HsmClient {
  encrypt(kekId: string, plaintext: Buffer): Promise<string>;
  decrypt(kekId: string, ciphertext: string): Promise<Buffer>;
}

// ---------------------------------------------------------------------------
// Key manager
// ---------------------------------------------------------------------------

/**
 * Manages the KEK/DEK hierarchy, key versioning, rotation and envelope
 * encryption. All DEKs are stored wrapped; plaintext DEKs exist only in memory
 * for the duration of an operation.
 */
export class KeyManager {
  private readonly provider: KeyProvider;
  private readonly deks = new Map<number, DekRecord>();
  private nextVersion = 1;
  private activeVersion: number | null = null;
  private readonly now: () => Date;

  constructor(provider: KeyProvider, now: () => Date = () => new Date()) {
    this.provider = provider;
    this.now = now;
  }

  /** Returns the active DEK version, creating one if none exists. */
  async getActiveVersion(): Promise<number> {
    if (this.activeVersion === null) {
      await this.rotateKeys();
    }
    return this.activeVersion as number;
  }

  /** Returns metadata for all known DEK versions (wrapped keys redacted). */
  listVersions(): Array<Omit<DekRecord, 'wrappedKey'>> {
    return Array.from(this.deks.values()).map(({ wrappedKey: _w, ...rest }) => rest);
  }

  /** Returns the active DEK record metadata (without key material). */
  getActiveRecord(): Omit<DekRecord, 'wrappedKey'> | null {
    if (this.activeVersion === null) return null;
    const rec = this.deks.get(this.activeVersion);
    if (!rec) return null;
    const { wrappedKey: _w, ...rest } = rec;
    return rest;
  }

  /**
   * Generates a new DEK, wraps it with the active KEK, marks it active and
   * deactivates the previous version. Old versions are retained for decrypting
   * historical data.
   */
  async rotateKeys(): Promise<RotationResult> {
    const previousVersion = this.activeVersion;
    const version = this.nextVersion++;
    const dek = this.provider.generateDek();
    const wrappedKey = await this.provider.wrapKey(dek);
    const timestamp = this.now().toISOString();

    if (previousVersion !== null) {
      const prev = this.deks.get(previousVersion);
      if (prev) prev.active = false;
    }

    this.deks.set(version, {
      version,
      wrappedKey,
      kekId: this.provider.kekId,
      createdAt: timestamp,
      rotatedAt: timestamp,
      active: true,
    });
    this.activeVersion = version;

    // Prune oldest versions beyond the retention window.
    if (this.deks.size > MAX_RETAINED_DEK_VERSIONS) {
      const versions = Array.from(this.deks.keys()).sort((a, b) => a - b);
      const excess = versions.slice(0, this.deks.size - MAX_RETAINED_DEK_VERSIONS);
      for (const v of excess) {
        if (v !== this.activeVersion) this.deks.delete(v);
      }
    }

    return {
      rotated: true,
      previousVersion,
      currentVersion: version,
      rotatedAt: timestamp,
    };
  }

  /** Returns true when the active DEK is older than the rotation interval. */
  needsRotation(): boolean {
    if (this.activeVersion === null) return true;
    const rec = this.deks.get(this.activeVersion);
    if (!rec) return true;
    const age = this.now().getTime() - new Date(rec.rotatedAt).getTime();
    return age >= KEY_ROTATION_INTERVAL_MS;
  }

  /** Rotates the active DEK if it has exceeded the rotation interval. */
  async rotateIfNeeded(): Promise<RotationResult | null> {
    if (!this.needsRotation()) return null;
    return this.rotateKeys();
  }

  private async unwrapVersion(version: number): Promise<Buffer> {
    const rec = this.deks.get(version);
    if (!rec) {
      throw new Error(`Unknown DEK version: ${version}`);
    }
    return this.provider.unwrapKey(rec.wrappedKey, rec.kekId);
  }

  /** Encrypts a plaintext string with the active DEK. */
  async encrypt(plaintext: string, classification: DataClassification = 'general'): Promise<EncryptedEnvelope> {
    const version = await this.getActiveVersion();
    const dek = await this.unwrapVersion(version);
    const aad = Buffer.from(`${version}:${classification}`, 'utf8');
    const data = aesEncrypt(Buffer.from(plaintext, 'utf8'), dek, aad);
    return { v: 1, keyVersion: version, classification, data };
  }

  /** Decrypts an envelope produced by encrypt(). */
  async decrypt(envelope: EncryptedEnvelope): Promise<string> {
    const dek = await this.unwrapVersion(envelope.keyVersion);
    const aad = Buffer.from(`${envelope.keyVersion}:${envelope.classification}`, 'utf8');
    return aesDecrypt(envelope.data, dek, aad).toString('utf8');
  }

  /**
   * Lazy re-encryption: if the envelope was produced with a non-active DEK,
   * decrypts and re-encrypts it with the active DEK.
   */
  async reencryptIfNeeded(envelope: EncryptedEnvelope): Promise<{
    envelope: EncryptedEnvelope;
    reencrypted: boolean;
  }> {
    const active = await this.getActiveVersion();
    if (envelope.keyVersion === active) {
      return { envelope, reencrypted: false };
    }
    const plaintext = await this.decrypt(envelope);
    const fresh = await this.encrypt(plaintext, envelope.classification);
    return { envelope: fresh, reencrypted: true };
  }
}

// ---------------------------------------------------------------------------
// Default manager instance
// ---------------------------------------------------------------------------

let defaultManager: KeyManager | null = null;

/** Returns the process-wide KeyManager, creating a local provider by default. */
export function getKeyManager(): KeyManager {
  if (!defaultManager) {
    defaultManager = new KeyManager(new LocalKeyProvider());
  }
  return defaultManager;
}

/** Replaces the default manager (used for HSM/KMS wiring and tests). */
export function setKeyManager(manager: KeyManager): void {
  defaultManager = manager;
}

// ---------------------------------------------------------------------------
// Envelope encryption helpers (field-level)
// ---------------------------------------------------------------------------

/**
 * Encrypts a sensitive field value (PII, financial data, API keys, credentials)
 * using envelope encryption. Returns a self-describing envelope safe to store.
 */
export async function encryptField(
  plaintext: string,
  classification: DataClassification = 'general',
): Promise<EncryptedEnvelope> {
  return getKeyManager().encrypt(plaintext, classification);
}

/** Decrypts a field envelope produced by encryptField(). */
export async function decryptField(envelope: EncryptedEnvelope): Promise<string> {
  return getKeyManager().decrypt(envelope);
}

/**
 * Serializes an envelope to a compact string for storage in a text column.
 * The output contains no key material.
 */
export function serializeEnvelope(envelope: EncryptedEnvelope): string {
  return Buffer.from(JSON.stringify(envelope), 'utf8').toString('base64');
}

/** Parses a serialized envelope produced by serializeEnvelope(). */
export function parseEnvelope(serialized: string): EncryptedEnvelope {
  const parsed = JSON.parse(Buffer.from(serialized, 'base64').toString('utf8'));
  if (
    !parsed ||
    parsed.v !== 1 ||
    typeof parsed.keyVersion !== 'number' ||
    typeof parsed.classification !== 'string' ||
    typeof parsed.data !== 'string'
  ) {
    throw new Error('Invalid encrypted envelope');
  }
  return parsed as EncryptedEnvelope;
}

/**
 * Lazy re-encryption helper for stored field values. Returns the (possibly
 * updated) serialized envelope and whether it was re-encrypted.
 */
export async function reencryptFieldIfNeeded(serialized: string): Promise<ReencryptResult> {
  const envelope = parseEnvelope(serialized);
  const { envelope: updated, reencrypted } = await getKeyManager().reencryptIfNeeded(envelope);
  return {
    value: reencrypted ? serializeEnvelope(updated) : serialized,
    reencrypted,
    keyVersion: updated.keyVersion,
  };
}

// ---------------------------------------------------------------------------
// Legacy single-key API (backwards compatible)
// ---------------------------------------------------------------------------

/**
 * Encrypts plaintext with AES-256-GCM using the legacy static key.
 *
 * Stored format (base64): [ IV (12 bytes) | GCM auth tag (16 bytes) | ciphertext ]
 *
 * The IV is always prepended so that key rotation and re-encryption are possible
 * without storing the IV separately. Both encrypt() and decrypt() must agree on
 * this layout — do not change the byte offsets without a migration.
 *
 * @deprecated Use encryptField() with envelope encryption for new data.
 */
export function encrypt(plaintext: string): string {
  return aesEncrypt(Buffer.from(plaintext, 'utf8'), LEGACY_KEY);
}

/**
 * Decrypts a value produced by encrypt().
 * Expects base64 input with the layout: IV (12 bytes) | GCM auth tag (16 bytes) | ciphertext.
 *
 * @deprecated Use decryptField() with envelope encryption for new data.
 */
export function decrypt(ciphertext: string): string {
  return aesDecrypt(ciphertext, LEGACY_KEY).toString('utf8');
}

// ---------------------------------------------------------------------------
// Constant-time comparison utility
// ---------------------------------------------------------------------------

/** Constant-time string comparison for secrets and tokens. */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}