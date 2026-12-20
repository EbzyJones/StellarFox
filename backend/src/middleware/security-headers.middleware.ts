import { Request, Response, NextFunction, RequestHandler } from 'express';
import crypto from 'crypto';

/**
 * Centralized security header middleware.
 *
 * Applies a strict Content-Security-Policy (with a per-request nonce and
 * violation reporting), X-Frame-Options, X-Content-Type-Options, HSTS,
 * Referrer-Policy and Permissions-Policy to every response, and exposes the
 * generated nonce on `res.locals.cspNonce` for template rendering.
 */

export interface SecurityHeadersOptions {
  /** Whether to emit HSTS. Defaults to true in production. */
  hsts?: boolean;
  /** Max-age for HSTS in seconds. Defaults to one year. */
  hstsMaxAge?: number;
  /** Whether to include subdomains in HSTS. Defaults to true. */
  hstsIncludeSubDomains?: boolean;
  /** Whether to request HSTS preload inclusion. Defaults to true. */
  hstsPreload?: boolean;
  /** Origin(s) allowed to load scripts from, in addition to 'self' and nonce. */
  scriptSrc?: string[];
  /** Origin(s) allowed to load styles from, in addition to 'self'. */
  styleSrc?: string[];
  /** Origin(s) allowed to load images from, in addition to 'self' and data:. */
  imgSrc?: string[];
  /** Origin(s) allowed to connect to (fetch/XHR/WebSocket). */
  connectSrc?: string[];
  /** Origin(s) allowed to frame the application. Defaults to 'none'. */
  frameAncestors?: string[];
  /** URL that CSP violation reports are sent to. */
  reportUri?: string;
  /** Endpoint name for the modern Reporting API (`report-to`). */
  reportTo?: string;
  /** Whether to enable CSP in report-only mode. Defaults to false. */
  reportOnly?: boolean;
  /** Permissions-Policy directives. */
  permissionsPolicy?: Record<string, string[]>;
}

const DEFAULT_PERMISSIONS_POLICY: Record<string, string[]> = {
  accelerometer: [],
  camera: [],
  geolocation: [],
  gyroscope: [],
  magnetometer: [],
  microphone: [],
  payment: [],
  usb: [],
  interestCohort: [],
};

const DEFAULT_REPORT_URI = '/api/security/csp-report';
const DEFAULT_REPORT_TO = 'csp-endpoint';

/**
 * Generates a cryptographically strong, URL-safe nonce.
 */
export function generateNonce(): string {
  return crypto.randomBytes(16).toString('base64');
}

/**
 * Serializes a Permissions-Policy directive map into a header value.
 */
function serializePermissionsPolicy(policy: Record<string, string[]>): string {
  return Object.entries(policy)
    .map(([feature, allowlist]) => {
      if (!allowlist || allowlist.length === 0) {
        return `${feature}=()`;
      }
      const values = allowlist.map((value) => {
        if (value === 'self') return 'self';
        if (value === '*') return '*';
        return `"${value}"`;
      });
      return `${feature}=(${values.join(' ')})`;
    })
    .join(', ');
}

/**
 * Builds the Content-Security-Policy header value for a given nonce.
 */
export function buildCspHeader(
  nonce: string,
  options: SecurityHeadersOptions = {},
): string {
  const scriptSrc = ["'self'", `'nonce-${nonce}'`, ...(options.scriptSrc ?? [])];
  const styleSrc = ["'self'", ...(options.styleSrc ?? [])];
  const imgSrc = ["'self'", 'data:', ...(options.imgSrc ?? [])];
  const connectSrc = ["'self'", ...(options.connectSrc ?? [])];
  const frameAncestors = options.frameAncestors ?? ["'none'"];
  const reportUri = options.reportUri ?? DEFAULT_REPORT_URI;
  const reportTo = options.reportTo ?? DEFAULT_REPORT_TO;

  const directives: string[] = [
    "default-src 'self'",
    `script-src ${scriptSrc.join(' ')}`,
    `style-src ${styleSrc.join(' ')}`,
    `img-src ${imgSrc.join(' ')}`,
    "font-src 'self' data:",
    `connect-src ${connectSrc.join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${frameAncestors.join(' ')}`,
    "frame-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    'upgrade-insecure-requests',
    `report-uri ${reportUri}`,
    `report-to ${reportTo}`,
  ];

  return directives.join('; ');
}

/**
 * Express middleware that applies security headers to every response.
 */
export function securityHeaders(
  options: SecurityHeadersOptions = {},
): RequestHandler {
  const isProduction = process.env.NODE_ENV === 'production';
  const hstsEnabled = options.hsts ?? isProduction;
  const hstsMaxAge = options.hstsMaxAge ?? 31536000; // 1 year
  const hstsIncludeSubDomains = options.hstsIncludeSubDomains ?? true;
  const hstsPreload = options.hstsPreload ?? true;
  const reportOnly = options.reportOnly ?? false;
  const reportUri = options.reportUri ?? DEFAULT_REPORT_URI;
  const reportTo = options.reportTo ?? DEFAULT_REPORT_TO;
  const permissionsPolicy = {
    ...DEFAULT_PERMISSIONS_POLICY,
    ...(options.permissionsPolicy ?? {}),
  };

  const hstsValue = [
    `max-age=${hstsMaxAge}`,
    hstsIncludeSubDomains ? 'includeSubDomains' : null,
    hstsPreload ? 'preload' : null,
  ]
    .filter(Boolean)
    .join('; ');

  const permissionsPolicyValue = serializePermissionsPolicy(permissionsPolicy);

  return (req: Request, res: Response, next: NextFunction): void => {
    const nonce = generateNonce();

    // Expose the nonce for template rendering (e.g. <script nonce="...">).
    res.locals.cspNonce = nonce;
    res.locals.securityNonce = nonce;

    const cspHeader = buildCspHeader(nonce, {
      ...options,
      reportUri,
      reportTo,
    });

    if (reportOnly) {
      res.setHeader('Content-Security-Policy-Report-Only', cspHeader);
    } else {
      res.setHeader('Content-Security-Policy', cspHeader);
    }

    // Reporting API endpoint declaration.
    res.setHeader(
      'Report-To',
      JSON.stringify({
        group: reportTo,
        max_age: 10886400,
        endpoints: [{ url: reportUri }],
        include_subdomains: true,
      }),
    );

    // Prevent clickjacking.
    res.setHeader('X-Frame-Options', 'DENY');

    // Prevent MIME type sniffing.
    res.setHeader('X-Content-Type-Options', 'nosniff');

    // Enforce HTTPS.
    if (hstsEnabled) {
      res.setHeader('Strict-Transport-Security', hstsValue);
    }

    // Control referrer information.
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    // Restrict browser feature access.
    res.setHeader('Permissions-Policy', permissionsPolicyValue);

    // Additional hardening headers.
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');

    next();
  };
}

/**
 * Express handler for CSP violation reports.
 *
 * Accepts both the legacy `application/csp-report` payload and the modern
 * Reporting API `application/reports+json` payload.
 */
export function cspViolationHandler(
  req: Request,
  res: Response,
  _next?: NextFunction,
): void {
  try {
    const contentType = req.headers['content-type'] ?? '';
    const body = req.body as Record<string, unknown> | undefined;

    if (contentType.includes('application/reports+json') && Array.isArray(body)) {
      for (const report of body as Array<Record<string, unknown>>) {
        const reportBody = (report.body ?? {}) as Record<string, unknown>;
        logViolation({
          type: String(report.type ?? 'csp-violation'),
          documentUri: String(reportBody.documentURL ?? ''),
          blockedUri: String(reportBody.blockedURL ?? ''),
          violatedDirective: String(reportBody.effectiveDirective ?? ''),
          originalPolicy: String(reportBody.originalPolicy ?? ''),
          sourceFile: String(reportBody.sourceFile ?? ''),
          lineNumber: Number(reportBody.lineNumber ?? 0),
          columnNumber: Number(reportBody.columnNumber ?? 0),
          disposition: String(reportBody.disposition ?? ''),
        });
      }
    } else if (body && typeof body === 'object') {
      const cspReport = (body['csp-report'] ?? body) as Record<string, unknown>;
      logViolation({
        type: 'csp-violation',
        documentUri: String(cspReport['document-uri'] ?? ''),
        blockedUri: String(cspReport['blocked-uri'] ?? ''),
        violatedDirective: String(cspReport['violated-directive'] ?? ''),
        originalPolicy: String(cspReport['original-policy'] ?? ''),
        sourceFile: String(cspReport['source-file'] ?? ''),
        lineNumber: Number(cspReport['line-number'] ?? 0),
        columnNumber: Number(cspReport['column-number'] ?? 0),
        disposition: String(cspReport['disposition'] ?? ''),
      });
    }

    res.status(204).end();
  } catch {
    // Never fail a violation report; always acknowledge receipt.
    res.status(204).end();
  }
}

interface ViolationRecord {
  type: string;
  documentUri: string;
  blockedUri: string;
  violatedDirective: string;
  originalPolicy: string;
  sourceFile: string;
  lineNumber: number;
  columnNumber: number;
  disposition: string;
}

function logViolation(record: ViolationRecord): void {
  // Structured logging for security monitoring/alerting.
  // eslint-disable-next-line no-console
  console.warn('[CSP-VIOLATION]', JSON.stringify(record));
}

export default securityHeaders;