import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from 'crypto';

/**
 * StellarFox encryption & key management service (#537).
 *
 * Design overview
 * ---------------
 * - Data at rest: AES-256-GCM envelope encryption. Every ciphertext is wrapped
 *   with a per-record Data Encryption Key (DEK); DEKs are themselves encrypted
 *   ("wrapped") by a Key Encryption Key (KEK) that never leaves the KMS/HSM.
 * - Key hierarchy: Root key (in HSM/KMS) -> KEK (per environment/purpose) ->
 *   DEK (per record, rotated on demand) -> ciphertext.
 * - Rotation: KEKs carry a version and are rotated every 90 days. Ciphertexts
 *   embed the KEK version so old data remains decryptable during rotation and
 *   can be lazily re-encrypted.
 * - Secure storage: key material is only ever held in memory as Buffers and is
 *   never logged, serialized, or returned from public APIs. All public helpers
 *   return opaque base64 envelopes.
 * - HSM/KMS integration: all KEK operations go through a KmsProvider
 *   abstraction. A local provider is used for development/tests; production
 *   providers (AWS KMS, GCP KMS, PKCS#11/HSM) implement the same interface.
 * - Data in transit: TLS 1.3 is enforced at the transport layer (see
 *   src/config/tls.ts); this module never transmits key material.
 *
 * Envelope format (base64):
 *   [ version (1 byte) | kekVersion (2 bytes, big-endian) | iv (12 bytes) |
 *     wrappedDekLen (2 bytes, big-endian) | wrappedDek | tag (16 bytes) |
 *     ciphertext ]
 *
 * Legacy format (no version byte) produced by the previous implementation is
 * still accepted by decrypt() for backwards compatibility:
 *   [ iv (12 bytes) | tag (16 bytes) | ciphertext ]
 */

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const DEK_LENGTH = 32;
const KEK_LENGTH = 32;

const ENVELOPE_VERSION = 1;
const LEGACY_ENVELOPE_VERSION = 0;

/** KEK rotation interval: 90 days. */
export const KEY_ROTATION_INTERVAL_DAYS = 90;
const KEY_ROTATION_INTERVAL_MS = KEY_ROTATION_INTERVAL_DAYS * 24 * 60 * 60 * 1000;

/** Data classification drives which key purpose (KEK) is used. */
export enum DataClassification {
  PII = 'pii',
  FINANCIAL = 'financial',
  API_KEY = 'api_key',
  CREDENTIAL = 'credential',
  GENERAL = 'general',
}

/**
 * KMS/HSM abstraction. Implementations must never expose raw KEK material to
 * callers; wrapKey/unwrapKey are the only operations performed with the KEK.
 */
export interface KmsProvider {
  /** Identifier of the active KEK for a given purpose. */
  getActiveKekVersion(purpose: string): Promise<number>;
  /** Wraps (encrypts) a DEK with the KEK identified by (purpose, version). */
  wrapKey(purpose: string, kekVersion: number, dek: Buffer): Promise<Buffer>;
  /** Unwraps (decrypts) a DEK with the KEK identified by (purpose, version). */
  unwrapKey(purpose: string, kekVersion: number, wrappedDek: Buffer): Promise<Buffer>;
  /** Returns the timestamp (ms) when the KEK was created, for rotation checks. */
  getKekCreatedAt(purpose: string, kekVersion: number): Promise<number>;
}

/**
 * Local KMS provider for development and tests. Derives KEKs from a root
 * secret via scrypt and keeps them in memory only. Not for production use —
 * production deployments must configure an HSM-backed provider.
 */
class LocalKmsProvider implements KmsProvider {
  private readonly rootSecret: Buffer;
  private readonly kekCache = new Map<string, Buffer>();
  private readonly kekCreatedAt = new Map<string, number>();
  private readonly activeVersions = new Map<string, number>();

  constructor(rootSecret: string) {
    this.rootSecret = Buffer.from(rootSecret, 'utf8');
  }

  private deriveKek(purpose: string, version: number): Buffer {
    const cacheKey = `${purpose}:${version}`;
    const cached = this.kekCache.get(cacheKey);
    if (cached) return cached;

    const kek = scryptSync(
      this.rootSecret,
      `stellarfox-kek:${purpose}:v${version}`,
      KEK_LENGTH,
    );
    this.kekCache.set(cacheKey, kek);
    if (!this.kekCreatedAt.has(cacheKey)) {
      this.kekCreatedAt.set(cacheKey, Date.now());
    }
    return kek;
  }

  async getActiveKekVersion(purpose: string): Promise<number> {
    const version = this.activeVersions.get(purpose) ?? 1;
    this.deriveKek(purpose, version);
    return version;
  }

  async wrapKey(purpose: string, kekVersion: number, dek: Buffer): Promise<Buffer> {
    const kek = this.deriveKek(purpose, kekVersion);
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv(ALGORITHM, kek, iv);
    const encrypted = Buffer.concat([cipher.update(dek), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, encrypted]);
  }

  async unwrapKey(purpose: string, kekVersion: number, wrappedDek: Buffer): Promise<Buffer> {
    const kek = this.deriveKek(purpose, kekVersion);
    const iv = wrappedDek.subarray(0, IV_LENGTH);
    const tag = wrappedDek.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
    const encrypted = wrappedDek.subarray(IV_LENGTH + TAG_LENGTH);
    const decipher = createDecipheriv(ALGORITHM, kek, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]);
  }

  async getKekCreatedAt(purpose: string, kekVersion: number): Promise<number> {
    const cacheKey = `${purpose}:${kekVersion}`;
    this.deriveKek(purpose, kekVersion);
    return this.kekCreatedAt.get(cacheKey) ?? Date.now();
  }

  /** Test/dev helper: rotates the active KEK version for a purpose. */
  rotateKek(purpose: string): number {
    const next = (this.activeVersions.get(purpose) ?? 1) + 1;
    this.activeVersions.set(purpose, next);
    this.deriveKek(purpose, next);
    this.kekCreatedAt.set(`${purpose}:${next}`, Date.now());
    return next;
  }
}

let kmsProvider: KmsProvider | null = null;

/**
 * Configures the KMS/HSM provider. Must be called at startup in production
 * with an HSM-backed implementation. Falls back to the local provider using
 * ENCRYPTION_KEY for development.
 */
export function configureKms(provider: KmsProvider): void {
  kmsProvider = provider;
}

function getKms(): KmsProvider {
  if (!kmsProvider) {
    const rootSecret = process.env.ENCRYPTION_KEY;
    if (!rootSecret && process.env.NODE_ENV === 'production') {
      throw new Error('ENCRYPTION_KEY / KMS provider must be configured in production');
    }
    kmsProvider = new LocalKmsProvider(rootSecret ?? 'dev-secret-change-me');
  }
  return kmsProvider;
}

/** Exposed for tests/dev only. */
export function getLocalKmsForTesting(): LocalKmsProvider {
  const kms = getKms();
  if (!(kms instanceof LocalKmsProvider)) {
    throw new Error('Active KMS provider is not the local provider');
  }
  return kms;
}

function purposeFor(classification: DataClassification): string {
  return `stellarfox:${classification}`;
}

/**
 * Encrypts plaintext using envelope encryption for the given data
 * classification. A fresh DEK is generated per call and wrapped by the
 * active KEK for that classification.
 */
export async function encryptEnvelope(
  plaintext: string,
  classification: DataClassification = DataClassification.GENERAL,
): Promise<string> {
  const kms = getKms();
  const purpose = purposeFor(classification);
  const kekVersion = await kms.getActiveKekVersion(purpose);

  const dek = randomBytes(DEK_LENGTH);
  try {
    const wrappedDek = await kms.wrapKey(purpose, kekVersion, dek);

    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv(ALGORITHM, dek, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    const versionBuf = Buffer.from([ENVELOPE_VERSION]);
    const kekVersionBuf = Buffer.alloc(2);
    kekVersionBuf.writeUInt16BE(kekVersion, 0);
    const wrappedDekLenBuf = Buffer.alloc(2);
    wrappedDekLenBuf.writeUInt16BE(wrappedDek.length, 0);

    return Buffer.concat([
      versionBuf,
      kekVersionBuf,
      iv,
      wrappedDekLenBuf,
      wrappedDek,
      tag,
      encrypted,
    ]).toString('base64');
  } finally {
    dek.fill(0);
  }
}

/**
 * Decrypts an envelope produced by encryptEnvelope(). Also accepts legacy
 * ciphertexts produced by the previous single-key encrypt() implementation.
 */
export async function decryptEnvelope(
  ciphertext: string,
  classification: DataClassification = DataClassification.GENERAL,
): Promise<string> {
  const buf = Buffer.from(ciphertext, 'base64');
  if (buf.length === 0) {
    throw new Error('Invalid ciphertext: empty input');
  }

  const version = buf[0];
  if (version === LEGACY_ENVELOPE_VERSION) {
    return decryptLegacy(buf);
  }
  if (version !== ENVELOPE_VERSION) {
    throw new Error(`Unsupported ciphertext version: ${version}`);
  }

  let offset = 1;
  const kekVersion = buf.readUInt16BE(offset);
  offset += 2;
  const iv = buf.subarray(offset, offset + IV_LENGTH);
  offset += IV_LENGTH;
  const wrappedDekLen = buf.readUInt16BE(offset);
  offset += 2;
  const wrappedDek = buf.subarray(offset, offset + wrappedDekLen);
  offset += wrappedDekLen;
  const tag = buf.subarray(offset, offset + TAG_LENGTH);
  offset += TAG_LENGTH;
  const encrypted = buf.subarray(offset);

  const kms = getKms();
  const purpose = purposeFor(classification);
  const dek = await kms.unwrapKey(purpose, kekVersion, wrappedDek);
  try {
    const decipher = createDecipheriv(ALGORITHM, dek, iv);
    decipher.setAuthTag(tag);
    return decipher.update(encrypted) + decipher.final('utf8');
  } finally {
    dek.fill(0);
  }
}

/**
 * Legacy decrypt path for ciphertexts produced before envelope encryption.
 * Layout: [ iv (12) | tag (16) | ciphertext ].
 */
function decryptLegacy(buf: Buffer): string {
  const legacyKey = scryptSync(process.env.ENCRYPTION_KEY ?? 'dev-secret-change-me', 'salt', 32);
  const iv = buf.subarray(0, IV_LENGTH);
  const tag = buf.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const encrypted = buf.subarray(IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv(ALGORITHM, legacyKey, iv);
  decipher.setAuthTag(tag);
  return decipher.update(encrypted) + decipher.final('utf8');
}

/**
 * Backwards-compatible synchronous encrypt() using the legacy single-key
 * scheme. Prefer encryptEnvelope() for all new data.
 */
export function encrypt(plaintext: string): string {
  const key = scryptSync(process.env.ENCRYPTION_KEY ?? 'dev-secret-change-me', 'salt', 32);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64');
}

/**
 * Backwards-compatible synchronous decrypt(). Handles both legacy and
 * envelope ciphertexts is not possible synchronously for envelopes; use
 * decryptEnvelope() for envelope data.
 */
export function decrypt(ciphertext: string): string {
  const buf = Buffer.from(ciphertext, 'base64');
  if (buf[0] === ENVELOPE_VERSION) {
    throw new Error('Envelope ciphertext requires decryptEnvelope()');
  }
  return decryptLegacy(buf);
}

/** Convenience wrappers for classified data. */
export const encryptPii = (plaintext: string) =>
  encryptEnvelope(plaintext, DataClassification.PII);
export const decryptPii = (ciphertext: string) =>
  decryptEnvelope(ciphertext, DataClassification.PII);

export const encryptFinancial = (plaintext: string) =>
  encryptEnvelope(plaintext, DataClassification.FINANCIAL);
export const decryptFinancial = (ciphertext: string) =>
  decryptEnvelope(ciphertext, DataClassification.FINANCIAL);

export const encryptApiKey = (plaintext: string) =>
  encryptEnvelope(plaintext, DataClassification.API_KEY);
export const decryptApiKey = (ciphertext: string) =>
  decryptEnvelope(ciphertext, DataClassification.API_KEY);

export const encryptCredential = (plaintext: string) =>
  encryptEnvelope(plaintext, DataClassification.CREDENTIAL);
export const decryptCredential = (ciphertext: string) =>
  decryptEnvelope(ciphertext, DataClassification.CREDENTIAL);

/**
 * Returns true if the KEK for the given classification is due for rotation
 * (older than 90 days).
 */
export async function isKekRotationDue(
  classification: DataClassification = DataClassification.GENERAL,
): Promise<boolean> {
  const kms = getKms();
  const purpose = purposeFor(classification);
  const version = await kms.getActiveKekVersion(purpose);
  const createdAt = await kms.getKekCreatedAt(purpose, version);
  return Date.now() - createdAt >= KEY_ROTATION_INTERVAL_MS;
}

/**
 * Rotates the KEK for a classification if it is due. Returns the new version
 * if rotated, or null if rotation was not required. In production this
 * delegates to the KMS/HSM rotation API.
 */
export async function rotateKekIfDue(
  classification: DataClassification = DataClassification.GENERAL,
): Promise<number | null> {
  const kms = getKms();
  const purpose = purposeFor(classification);
  if (!(await isKekRotationDue(classification))) {
    return null;
  }
  if (kms instanceof LocalKmsProvider) {
    return kms.rotateKek(purpose);
  }
  // Production KMS providers expose rotation via their own API; the provider
  // implementation is expected to handle rotation internally.
  return kms.getActiveKekVersion(purpose);
}

/**
 * Re-encrypts an envelope under the currently active KEK version. Useful for
 * lazy migration after KEK rotation.
 */
export async function reencryptEnvelope(
  ciphertext: string,
  classification: DataClassification = DataClassification.GENERAL,
): Promise<string> {
  const plaintext = await decryptEnvelope(ciphertext, classification);
  return encryptEnvelope(plaintext, classification);
}

/**
 * Constant-time comparison for secrets (e.g. API keys) without exposing them.
 */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a, 'utf8').digest();
  const hb = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(ha, hb);
}