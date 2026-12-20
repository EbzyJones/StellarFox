import { Pool, PoolConfig } from 'pg';
import fs from 'fs';

const DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://bankerchanger:bankerchanger@localhost:5432/bankerchanger';

const parseNumber = (value: string | undefined, defaultValue: number): number => {
  if (value) {
    const num = Number(value);
    if (!isNaN(num) && num > 0) {
      return num;
    }
  }
  return defaultValue;
};

const parseBoolean = (value: string | undefined, defaultValue: boolean): boolean => {
  if (value === undefined) {
    return defaultValue;
  }
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) {
    return true;
  }
  if (['0', 'false', 'no', 'off'].includes(normalized)) {
    return false;
  }
  return defaultValue;
};

const isProduction = process.env.NODE_ENV === 'production';

/**
 * Load the CA certificate used to verify the database server certificate.
 * Supports either a PEM string in DB_SSL_CA or a path to a PEM file in
 * DB_SSL_CA_PATH. Returns undefined when neither is configured.
 */
const loadCaCertificate = (): string | undefined => {
  const inlineCa = process.env.DB_SSL_CA;
  if (inlineCa && inlineCa.trim().length > 0) {
    return inlineCa.replace(/\\n/g, '\n');
  }

  const caPath = process.env.DB_SSL_CA_PATH;
  if (caPath && caPath.trim().length > 0) {
    try {
      return fs.readFileSync(caPath, 'utf8');
    } catch (error) {
      throw new Error(
        `Failed to read database CA certificate from DB_SSL_CA_PATH (${caPath}): ${(error as Error).message}`
      );
    }
  }

  return undefined;
};

/**
 * Minimum TLS version enforced for database connections. TLS 1.3 is required
 * by default; it can only be lowered explicitly for non-production
 * environments via DB_SSL_MIN_TLS_VERSION (e.g. "TLSv1.2").
 */
const resolveMinTlsVersion = (): 'TLSv1.3' | 'TLSv1.2' => {
  const configured = process.env.DB_SSL_MIN_TLS_VERSION?.trim();
  if (configured === 'TLSv1.3') {
    return 'TLSv1.3';
  }
  if (configured === 'TLSv1.2') {
    if (isProduction) {
      throw new Error('DB_SSL_MIN_TLS_VERSION cannot be lowered below TLSv1.3 in production');
    }
    return 'TLSv1.2';
  }
  return 'TLSv1.3';
};

const MIN_TLS_VERSION = resolveMinTlsVersion();

/**
 * SSL is mandatory in production. In other environments it is enabled by
 * default and can be disabled explicitly with DB_SSL=false.
 */
const sslEnabled = isProduction ? true : parseBoolean(process.env.DB_SSL, true);

const rejectUnauthorized = parseBoolean(process.env.DB_SSL_REJECT_UNAUTHORIZED, true);

const caCertificate = sslEnabled ? loadCaCertificate() : undefined;

if (sslEnabled && rejectUnauthorized && !caCertificate && isProduction) {
  throw new Error(
    'Database TLS verification is enabled in production but no CA certificate was provided. ' +
      'Set DB_SSL_CA or DB_SSL_CA_PATH.'
  );
}

const sslOptions: PoolConfig['ssl'] = sslEnabled
  ? {
      rejectUnauthorized,
      ...(caCertificate ? { ca: caCertificate } : {}),
      minVersion: MIN_TLS_VERSION,
    }
  : false;

export const pool = new Pool({
  connectionString: DATABASE_URL,
  max: parseNumber(process.env.DB_POOL_MAX, 10),
  idleTimeoutMillis: parseNumber(process.env.DB_POOL_IDLE_TIMEOUT_MS, 30000),
  connectionTimeoutMillis: parseNumber(process.env.DB_POOL_CONNECTION_TIMEOUT_MS, 5000),
  statement_timeout: parseNumber(process.env.DB_STATEMENT_TIMEOUT_MS, 30000),
  query_timeout: parseNumber(process.env.DB_QUERY_TIMEOUT_MS, 30000),
  keepAlive: true,
  keepAliveInitialDelayMillis: parseNumber(process.env.DB_KEEPALIVE_INITIAL_DELAY_MS, 10000),
  ssl: sslOptions,
});

pool.on('error', (error: Error) => {
  // eslint-disable-next-line no-console
  console.error('[db] Unexpected error on idle PostgreSQL client:', error.message);
});

export interface TransportSecurityPosture {
  /** Whether TLS is enabled for database connections. */
  tlsEnabled: boolean;
  /** Whether the server certificate is verified against a trusted CA. */
  rejectUnauthorized: boolean;
  /** Minimum TLS protocol version enforced on the connection. */
  minTlsVersion: 'TLSv1.3' | 'TLSv1.2';
  /** Whether a CA certificate is configured for verification. */
  caConfigured: boolean;
  /** Whether the current posture satisfies the production TLS 1.3 requirement. */
  compliant: boolean;
  /** Human-readable reasons for any compliance failures. */
  issues: string[];
}

/**
 * Returns the transport security posture of the database connection pool.
 * Used by the key-management service to verify that database traffic is
 * protected in transit before handling key material.
 */
export const getTransportSecurityPosture = (): TransportSecurityPosture => {
  const issues: string[] = [];

  if (!sslEnabled) {
    issues.push('TLS is disabled for database connections');
  }
  if (sslEnabled && !rejectUnauthorized) {
    issues.push('Server certificate verification (rejectUnauthorized) is disabled');
  }
  if (MIN_TLS_VERSION !== 'TLSv1.3') {
    issues.push(`Minimum TLS version is ${MIN_TLS_VERSION}, expected TLSv1.3`);
  }
  if (sslEnabled && rejectUnauthorized && !caCertificate) {
    issues.push('No CA certificate configured for server certificate verification');
  }

  return {
    tlsEnabled: sslEnabled,
    rejectUnauthorized,
    minTlsVersion: MIN_TLS_VERSION,
    caConfigured: Boolean(caCertificate),
    compliant: issues.length === 0,
    issues,
  };
};

/**
 * Throws when the database transport security posture does not meet the
 * required TLS 1.3 baseline. Intended to be called by the key-management
 * service before performing key operations.
 */
export const assertTransportSecurity = (): void => {
  const posture = getTransportSecurityPosture();
  if (!posture.compliant) {
    throw new Error(
      `Database transport security posture is not compliant: ${posture.issues.join('; ')}`
    );
  }
};