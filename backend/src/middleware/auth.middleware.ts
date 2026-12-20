import { randomUUID } from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import * as authService from '../services/auth.service';
import { AppError } from '../utils/AppError';
import { getEnv } from '../config/env';
import { authenticatedUserRateLimit } from './rate-limit.middleware';
import { logger } from '../utils/logger';
import { verifyServiceToken } from '../services/service-auth.service';
import { auditAccess } from '../services/audit.service';

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function resolveSecret(): string {
  const { JWT_ACCESS_SECRET, JWT_SECRET } = getEnv();
  return JWT_ACCESS_SECRET || JWT_SECRET;
}

function attachCorrelationId(req: Request): string {
  const existing = req.headers['x-correlation-id'];
  const correlationId = (Array.isArray(existing) ? existing[0] : existing) ?? randomUUID();
  (req as unknown as Record<string, unknown>).correlationId = correlationId;
  return correlationId;
}

// ---------------------------------------------------------------------------
// Zero-trust helpers — least-privilege attribute extraction & access auditing
// ---------------------------------------------------------------------------

interface ZeroTrustContext {
  subject: string;
  subjectType: 'user' | 'service';
  roles: string[];
  scopes: string[];
  sessionVersion: number;
  correlationId: string;
}

function extractScopes(payload: jwt.JwtPayload): string[] {
  const raw = (payload as unknown as Record<string, unknown>).scopes;
  if (Array.isArray(raw)) {
    return raw.filter((s): s is string => typeof s === 'string');
  }
  if (typeof raw === 'string') {
    return raw.split(/\s+/).filter(Boolean);
  }
  return [];
}

function extractRoles(payload: jwt.JwtPayload): string[] {
  const raw = (payload as unknown as Record<string, unknown>).roles;
  if (Array.isArray(raw)) {
    return raw.filter((r): r is string => typeof r === 'string');
  }
  if (typeof payload.role === 'string') {
    return [payload.role];
  }
  return [];
}

function attachZeroTrustContext(req: Request, ctx: ZeroTrustContext): void {
  const r = req as unknown as Record<string, unknown>;
  r.userId = ctx.subject;
  r.sessionVersion = ctx.sessionVersion;
  r.subjectType = ctx.subjectType;
  r.roles = ctx.roles;
  r.scopes = ctx.scopes;
  r.correlationId = ctx.correlationId;
}

async function emitAccessAudit(
  req: Request,
  ctx: ZeroTrustContext,
  outcome: 'allow' | 'deny',
  reason?: string,
): Promise<void> {
  try {
    await auditAccess({
      subject: ctx.subject,
      subjectType: ctx.subjectType,
      roles: ctx.roles,
      scopes: ctx.scopes,
      method: req.method,
      path: req.originalUrl ?? req.url,
      ip: req.ip,
      correlationId: ctx.correlationId,
      outcome,
      reason,
    });
  } catch (auditErr) {
    // Auditing must never break request handling, but failures are surfaced.
    logger.error({
      correlationId: ctx.correlationId,
      msg: 'zero-trust: failed to emit access audit event',
      error: (auditErr as Error).message,
    });
  }
}

/**
 * Attempts to authenticate the caller as a service using the service-to-service
 * token header. Returns the verified service identity or null when no service
 * credentials are present. Throws AppError(401) when credentials are present
 * but invalid (fail-closed).
 */
async function tryServiceAuth(req: Request, correlationId: string): Promise<ZeroTrustContext | null> {
  const rawHeader = req.headers['x-service-token'];
  const serviceToken = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (!serviceToken) {
    return null;
  }

  const verified = await verifyServiceToken(serviceToken);
  if (!verified) {
    logger.warn({ correlationId, msg: 'zero-trust: invalid service token presented' });
    throw new AppError(401, 'Invalid service credentials');
  }

  return {
    subject: verified.serviceId,
    subjectType: 'service',
    roles: verified.roles ?? [],
    scopes: verified.scopes ?? [],
    sessionVersion: 0,
    correlationId,
  };
}

// ---------------------------------------------------------------------------
// requireAuth — validates JWT and attaches userId / sessionVersion / correlationId
// ---------------------------------------------------------------------------

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const correlationId = attachCorrelationId(req);

  try {
    // Zero-trust: verify service-to-service credentials first when present.
    const serviceCtx = await tryServiceAuth(req, correlationId);
    if (serviceCtx) {
      attachZeroTrustContext(req, serviceCtx);
      await emitAccessAudit(req, serviceCtx, 'allow');
      return authenticatedUserRateLimit(req, _res, next);
    }

    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      logger.warn({ correlationId, msg: 'requireAuth: missing or invalid Authorization header' });
      await emitAccessAudit(
        req,
        { subject: 'anonymous', subjectType: 'user', roles: [], scopes: [], sessionVersion: 0, correlationId },
        'deny',
        'missing_authorization',
      );
      throw new AppError(401, 'Missing or invalid Authorization header');
    }

    const token = authHeader.slice(7);
    const secret = resolveSecret();

    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(token, secret) as jwt.JwtPayload;
    } catch (jwtErr) {
      logger.warn({ correlationId, msg: 'requireAuth: JWT verification failed', error: (jwtErr as Error).message });
      await emitAccessAudit(
        req,
        { subject: 'unknown', subjectType: 'user', roles: [], scopes: [], sessionVersion: 0, correlationId },
        'deny',
        'invalid_token',
      );
      throw new AppError(401, 'Invalid or expired token');
    }

    if (payload.type !== 'access') {
      logger.warn({ correlationId, userId: payload.sub, msg: 'requireAuth: wrong token type', type: payload.type });
      await emitAccessAudit(
        req,
        { subject: String(payload.sub ?? 'unknown'), subjectType: 'user', roles: [], scopes: [], sessionVersion: 0, correlationId },
        'deny',
        'wrong_token_type',
      );
      throw new AppError(401, 'Invalid token type');
    }

    const userId = payload.sub as string;
    const sessionVersion: number = payload.sv ?? 0;

    const revoked = await authService.isSessionRevoked(userId, sessionVersion);
    if (revoked) {
      logger.warn({ correlationId, userId, sessionVersion, msg: 'requireAuth: session has been invalidated' });
      await emitAccessAudit(
        req,
        { subject: userId, subjectType: 'user', roles: extractRoles(payload), scopes: extractScopes(payload), sessionVersion, correlationId },
        'deny',
        'session_revoked',
      );
      throw new AppError(401, 'Session has been invalidated');
    }

    const ctx: ZeroTrustContext = {
      subject: userId,
      subjectType: 'user',
      roles: extractRoles(payload),
      scopes: extractScopes(payload),
      sessionVersion,
      correlationId,
    };
    attachZeroTrustContext(req, ctx);
    await emitAccessAudit(req, ctx, 'allow');

    return authenticatedUserRateLimit(req, _res, next);
  } catch (err) {
    next(err instanceof AppError ? err : new AppError(401, 'Invalid or expired token'));
  }
}

// ---------------------------------------------------------------------------
// requireRole — middleware factory for role-based access control
// ---------------------------------------------------------------------------

export function requireRole(role: string) {
  return async function (req: Request, _res: Response, next: NextFunction): Promise<void> {
    const r = req as unknown as Record<string, unknown>;
    const correlationId = (r.correlationId as string | undefined) ?? attachCorrelationId(req);

    try {
      // Zero-trust: service identities are verified and checked against roles too.
      const serviceCtx = await tryServiceAuth(req, correlationId);
      if (serviceCtx) {
        if (!serviceCtx.roles.includes(role)) {
          logger.warn({ correlationId, role, serviceId: serviceCtx.subject, msg: 'requireRole: service lacks required role' });
          await emitAccessAudit(req, serviceCtx, 'deny', 'insufficient_role');
          throw new AppError(403, `Forbidden: ${role} role required`);
        }
        attachZeroTrustContext(req, serviceCtx);
        await emitAccessAudit(req, serviceCtx, 'allow');
        return next();
      }

      const authHeader = req.headers.authorization;
      if (!authHeader?.startsWith('Bearer ')) {
        logger.warn({ correlationId, role, msg: 'requireRole: missing or invalid Authorization header' });
        await emitAccessAudit(
          req,
          { subject: 'anonymous', subjectType: 'user', roles: [], scopes: [], sessionVersion: 0, correlationId },
          'deny',
          'missing_authorization',
        );
        throw new AppError(401, 'Missing or invalid Authorization header');
      }

      const token = authHeader.slice(7);
      const secret = resolveSecret();

      let payload: jwt.JwtPayload;
      try {
        payload = jwt.verify(token, secret) as jwt.JwtPayload;
      } catch (jwtErr) {
        logger.warn({ correlationId, role, msg: 'requireRole: JWT verification failed', error: (jwtErr as Error).message });
        await emitAccessAudit(
          req,
          { subject: 'unknown', subjectType: 'user', roles: [], scopes: [], sessionVersion: 0, correlationId },
          'deny',
          'invalid_token',
        );
        throw new AppError(401, 'Invalid or expired token');
      }

      if (payload.type !== 'access') {
        logger.warn({ correlationId, role, msg: 'requireRole: wrong token type', type: payload.type });
        await emitAccessAudit(
          req,
          { subject: String(payload.sub ?? 'unknown'), subjectType: 'user', roles: [], scopes: [], sessionVersion: 0, correlationId },
          'deny',
          'wrong_token_type',
        );
        throw new AppError(401, 'Invalid token type');
      }

      const roles = extractRoles(payload);
      if (!roles.includes(role)) {
        logger.warn({ correlationId, userId: payload.sub, requiredRole: role, actualRole: payload.role, msg: 'requireRole: insufficient role' });
        await emitAccessAudit(
          req,
          { subject: String(payload.sub ?? 'unknown'), subjectType: 'user', roles, scopes: extractScopes(payload), sessionVersion: payload.sv ?? 0, correlationId },
          'deny',
          'insufficient_role',
        );
        throw new AppError(403, `Forbidden: ${role} role required`);
      }

      const userId = payload.sub as string;
      const sessionVersion: number = payload.sv ?? 0;

      const revoked = await authService.isSessionRevoked(userId, sessionVersion);
      if (revoked) {
        logger.warn({ correlationId, userId, sessionVersion, msg: 'requireRole: session has been invalidated' });
        await emitAccessAudit(
          req,
          { subject: userId, subjectType: 'user', roles, scopes: extractScopes(payload), sessionVersion, correlationId },
          'deny',
          'session_revoked',
        );
        throw new AppError(401, 'Session has been invalidated');
      }

      const ctx: ZeroTrustContext = {
        subject: userId,
        subjectType: 'user',
        roles,
        scopes: extractScopes(payload),
        sessionVersion,
        correlationId,
      };
      attachZeroTrustContext(req, ctx);
      await emitAccessAudit(req, ctx, 'allow');

      next();
    } catch (err) {
      next(err instanceof AppError ? err : new AppError(401, 'Invalid or expired token'));
    }
  };
}

// ---------------------------------------------------------------------------
// optionalAuth — sets userId if a valid Bearer token is present; never rejects
// ---------------------------------------------------------------------------

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const correlationId = attachCorrelationId(req);

  // Zero-trust: if service credentials are presented they must be valid.
  try {
    const serviceCtx = await tryServiceAuth(req, correlationId);
    if (serviceCtx) {
      attachZeroTrustContext(req, serviceCtx);
      await emitAccessAudit(req, serviceCtx, 'allow');
      return next();
    }
  } catch {
    // Invalid service credentials on an optional route: continue unauthenticated.
  }

  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    // No token — continue without userId
    return next();
  }

  try {
    const token = authHeader.slice(7);
    const secret = resolveSecret();
    const payload = jwt.verify(token, secret) as jwt.JwtPayload;

    if (payload.type === 'access' && payload.sub) {
      const ctx: ZeroTrustContext = {
        subject: payload.sub as string,
        subjectType: 'user',
        roles: extractRoles(payload),
        scopes: extractScopes(payload),
        sessionVersion: payload.sv ?? 0,
        correlationId,
      };
      attachZeroTrustContext(req, ctx);
      await emitAccessAudit(req, ctx, 'allow');
    }
  } catch {
    // Silently ignore invalid tokens for optional auth
  }

  next();
}
