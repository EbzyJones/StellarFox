import { randomUUID } from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import * as authService from '../services/auth.service';
import { AppError } from '../utils/AppError';
import { getEnv } from '../config/env';
import { authenticatedUserRateLimit } from './rate-limit.middleware';
import { logger } from '../utils/logger';
import { auditLogger } from '../services/audit.service';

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

interface SessionContext {
  sessionId?: string;
  deviceId?: string;
  deviceFingerprint?: string;
  ipAddress?: string;
  userAgent?: string;
}

function extractSessionContext(req: Request, payload: jwt.JwtPayload): SessionContext {
  const headerValue = (name: string): string | undefined => {
    const raw = req.headers[name];
    return Array.isArray(raw) ? raw[0] : raw;
  };

  const ipAddress =
    headerValue('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.ip ||
    req.socket?.remoteAddress;

  return {
    sessionId: typeof payload.sid === 'string' ? payload.sid : undefined,
    deviceId: typeof payload.did === 'string' ? payload.did : headerValue('x-device-id'),
    deviceFingerprint: headerValue('x-device-fingerprint'),
    ipAddress,
    userAgent: headerValue('user-agent'),
  };
}

function attachSessionContext(req: Request, ctx: SessionContext): void {
  const r = req as unknown as Record<string, unknown>;
  r.sessionId = ctx.sessionId;
  r.deviceId = ctx.deviceId;
  r.deviceFingerprint = ctx.deviceFingerprint;
  r.ipAddress = ctx.ipAddress;
  r.userAgent = ctx.userAgent;
}

async function emitAuthAudit(
  action: string,
  outcome: 'success' | 'failure',
  req: Request,
  details: Record<string, unknown>,
): Promise<void> {
  try {
    await auditLogger.log({
      category: 'authentication',
      action,
      outcome,
      correlationId: (req as unknown as Record<string, unknown>).correlationId as string | undefined,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      resource: req.originalUrl,
      method: req.method,
      ...details,
    });
  } catch (auditErr) {
    // Audit failures must never break the request path, but must be surfaced.
    logger.error({
      correlationId: (req as unknown as Record<string, unknown>).correlationId,
      msg: 'auth.middleware: failed to emit audit event',
      action,
      error: (auditErr as Error).message,
    });
  }
}

async function verifyAccessToken(
  token: string,
  correlationId: string,
  context: string,
): Promise<jwt.JwtPayload> {
  const secret = resolveSecret();

  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, secret) as jwt.JwtPayload;
  } catch (jwtErr) {
    logger.warn({ correlationId, msg: `${context}: JWT verification failed`, error: (jwtErr as Error).message });
    throw new AppError(401, 'Invalid or expired token');
  }

  if (payload.type !== 'access') {
    logger.warn({ correlationId, userId: payload.sub, msg: `${context}: wrong token type`, type: payload.type });
    throw new AppError(401, 'Invalid token type');
  }

  if (!payload.sub) {
    logger.warn({ correlationId, msg: `${context}: token missing subject` });
    throw new AppError(401, 'Invalid token');
  }

  return payload;
}

async function assertSessionActive(
  userId: string,
  sessionVersion: number,
  sessionId: string | undefined,
  correlationId: string,
  context: string,
): Promise<void> {
  const revoked = await authService.isSessionRevoked(userId, sessionVersion);
  if (revoked) {
    logger.warn({ correlationId, userId, sessionVersion, sessionId, msg: `${context}: session has been invalidated` });
    throw new AppError(401, 'Session has been invalidated');
  }

  if (sessionId && typeof authService.isSessionIdRevoked === 'function') {
    const sessionRevoked = await authService.isSessionIdRevoked(sessionId);
    if (sessionRevoked) {
      logger.warn({ correlationId, userId, sessionId, msg: `${context}: session id has been revoked` });
      throw new AppError(401, 'Session has been invalidated');
    }
  }
}

// ---------------------------------------------------------------------------
// requireAuth — validates JWT and attaches userId / sessionVersion / correlationId
// ---------------------------------------------------------------------------

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const correlationId = attachCorrelationId(req);

  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      logger.warn({ correlationId, msg: 'requireAuth: missing or invalid Authorization header' });
      await emitAuthAudit('auth.token.missing', 'failure', req, { reason: 'missing_authorization_header' });
      throw new AppError(401, 'Missing or invalid Authorization header');
    }

    const token = authHeader.slice(7);
    const payload = await verifyAccessToken(token, correlationId, 'requireAuth');

    const userId = payload.sub as string;
    const sessionVersion: number = payload.sv ?? 0;
    const sessionCtx = extractSessionContext(req, payload);

    await assertSessionActive(userId, sessionVersion, sessionCtx.sessionId, correlationId, 'requireAuth');

    const r = req as unknown as Record<string, unknown>;
    r.userId = userId;
    r.sessionVersion = sessionVersion;
    attachSessionContext(req, sessionCtx);

    await emitAuthAudit('auth.token.verified', 'success', req, {
      userId,
      sessionId: sessionCtx.sessionId,
      deviceId: sessionCtx.deviceId,
      sessionVersion,
    });

    return authenticatedUserRateLimit(req, _res, next);
  } catch (err) {
    const appErr = err instanceof AppError ? err : new AppError(401, 'Invalid or expired token');
    await emitAuthAudit('auth.token.rejected', 'failure', req, {
      reason: appErr.message,
      statusCode: appErr.statusCode,
    });
    next(appErr);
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
      const authHeader = req.headers.authorization;
      if (!authHeader?.startsWith('Bearer ')) {
        logger.warn({ correlationId, role, msg: 'requireRole: missing or invalid Authorization header' });
        await emitAuthAudit('authz.role.denied', 'failure', req, { requiredRole: role, reason: 'missing_authorization_header' });
        throw new AppError(401, 'Missing or invalid Authorization header');
      }

      const token = authHeader.slice(7);
      const payload = await verifyAccessToken(token, correlationId, 'requireRole');

      const userId = payload.sub as string;
      const sessionVersion: number = payload.sv ?? 0;
      const sessionCtx = extractSessionContext(req, payload);

      await assertSessionActive(userId, sessionVersion, sessionCtx.sessionId, correlationId, 'requireRole');

      if (payload.role !== role) {
        logger.warn({ correlationId, userId, requiredRole: role, actualRole: payload.role, msg: 'requireRole: insufficient role' });
        await emitAuthAudit('authz.role.denied', 'failure', req, {
          userId,
          sessionId: sessionCtx.sessionId,
          requiredRole: role,
          actualRole: payload.role,
          reason: 'insufficient_role',
        });
        throw new AppError(403, `Forbidden: ${role} role required`);
      }

      r.userId = userId;
      r.sessionVersion = sessionVersion;
      attachSessionContext(req, sessionCtx);

      await emitAuthAudit('authz.role.granted', 'success', req, {
        userId,
        sessionId: sessionCtx.sessionId,
        deviceId: sessionCtx.deviceId,
        requiredRole: role,
      });

      next();
    } catch (err) {
      const appErr = err instanceof AppError ? err : new AppError(401, 'Invalid or expired token');
      if (appErr.statusCode !== 403) {
        await emitAuthAudit('authz.role.denied', 'failure', req, {
          requiredRole: role,
          reason: appErr.message,
          statusCode: appErr.statusCode,
        });
      }
      next(appErr);
    }
  };
}

// ---------------------------------------------------------------------------
// optionalAuth — sets userId if a valid Bearer token is present; never rejects
// ---------------------------------------------------------------------------

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const correlationId = attachCorrelationId(req);

  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    // No token — continue without userId
    return next();
  }

  try {
    const token = authHeader.slice(7);
    const payload = await verifyAccessToken(token, correlationId, 'optionalAuth');

    const userId = payload.sub as string;
    const sessionVersion: number = payload.sv ?? 0;
    const sessionCtx = extractSessionContext(req, payload);

    await assertSessionActive(userId, sessionVersion, sessionCtx.sessionId, correlationId, 'optionalAuth');

    const r = req as unknown as Record<string, unknown>;
    r.userId = userId;
    r.sessionVersion = sessionVersion;
    attachSessionContext(req, sessionCtx);
  } catch (err) {
    // Silently ignore invalid tokens for optional auth, but record the attempt.
    await emitAuthAudit('auth.token.optional_rejected', 'failure', req, {
      reason: err instanceof AppError ? err.message : 'invalid_token',
    });
  }

  next();
}
