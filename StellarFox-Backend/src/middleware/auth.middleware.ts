import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import * as authService from '../services/auth.service';
import { AppError } from '../utils/AppError';
import { getEnv } from '../config/env';
import { authenticatedUserRateLimit } from './rate-limit.middleware';
import { auditLogger } from '../services/audit.service';

interface AuthContext {
  userId: string;
  sessionVersion: number;
  sessionId?: string;
  deviceId?: string;
  deviceFingerprint?: string;
  ip?: string;
  userAgent?: string;
  authMethod?: string;
  roles?: string[];
  permissions?: string[];
}

function extractClientIp(req: Request): string | undefined {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return forwarded[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || undefined;
}

function extractDeviceContext(req: Request): {
  deviceId?: string;
  deviceFingerprint?: string;
  userAgent?: string;
} {
  const deviceIdHeader = req.headers['x-device-id'];
  const fingerprintHeader = req.headers['x-device-fingerprint'];
  return {
    deviceId: typeof deviceIdHeader === 'string' ? deviceIdHeader : undefined,
    deviceFingerprint: typeof fingerprintHeader === 'string' ? fingerprintHeader : undefined,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
  };
}

async function emitAudit(
  action: string,
  outcome: 'success' | 'failure',
  req: Request,
  context: Partial<AuthContext>,
  reason?: string,
): Promise<void> {
  try {
    await auditLogger.log({
      category: 'authentication',
      action,
      outcome,
      actorId: context.userId,
      sessionId: context.sessionId,
      deviceId: context.deviceId,
      deviceFingerprint: context.deviceFingerprint,
      ip: context.ip ?? extractClientIp(req),
      userAgent: context.userAgent,
      method: req.method,
      path: req.originalUrl || req.url,
      reason,
      timestamp: new Date().toISOString(),
    });
  } catch {
    // Audit failures must never break the auth path; the audit service
    // is responsible for durable buffering/retry.
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const device = extractDeviceContext(req);
  const ip = extractClientIp(req);
  const baseContext: Partial<AuthContext> = {
    ip,
    userAgent: device.userAgent,
    deviceId: device.deviceId,
    deviceFingerprint: device.deviceFingerprint,
  };

  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      await emitAudit('auth.token.missing', 'failure', req, baseContext, 'missing_authorization_header');
      throw new AppError(401, 'Missing or invalid Authorization header');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      await emitAudit('auth.token.missing', 'failure', req, baseContext, 'empty_token');
      throw new AppError(401, 'Missing or invalid Authorization header');
    }

    const { JWT_SECRET } = getEnv();
    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(token, JWT_SECRET, {
        algorithms: ['HS256', 'HS384', 'HS512'],
      }) as jwt.JwtPayload;
    } catch (verifyErr) {
      const reason = verifyErr instanceof jwt.TokenExpiredError ? 'token_expired' : 'token_invalid';
      await emitAudit('auth.token.verify', 'failure', req, baseContext, reason);
      throw new AppError(401, 'Invalid or expired token');
    }

    if (!payload || typeof payload !== 'object') {
      await emitAudit('auth.token.verify', 'failure', req, baseContext, 'malformed_payload');
      throw new AppError(401, 'Invalid or expired token');
    }

    if (payload.type !== 'access') {
      await emitAudit('auth.token.type', 'failure', req, baseContext, 'invalid_token_type');
      throw new AppError(401, 'Invalid token type');
    }

    const userId = payload.sub;
    if (typeof userId !== 'string' || userId.length === 0) {
      await emitAudit('auth.token.subject', 'failure', req, baseContext, 'missing_subject');
      throw new AppError(401, 'Invalid or expired token');
    }

    const sessionVersion: number = typeof payload.sv === 'number' ? payload.sv : 0;
    const sessionId = typeof payload.sid === 'string' ? payload.sid : undefined;
    const tokenDeviceId = typeof payload.did === 'string' ? payload.did : undefined;
    const authMethod = typeof payload.amr === 'string' ? payload.amr : undefined;
    const roles = Array.isArray(payload.roles) ? (payload.roles as string[]) : undefined;
    const permissions = Array.isArray(payload.perms) ? (payload.perms as string[]) : undefined;

    const context: Partial<AuthContext> = {
      ...baseContext,
      userId,
      sessionVersion,
      sessionId,
      deviceId: device.deviceId ?? tokenDeviceId,
      authMethod,
      roles,
      permissions,
    };

    // Session revocation check (global user-level revocation / version bump).
    const revoked = await authService.isSessionRevoked(userId, sessionVersion);
    if (revoked) {
      await emitAudit('auth.session.revoked', 'failure', req, context, 'session_revoked');
      throw new AppError(401, 'Session has been invalidated');
    }

    // Per-session revocation / device binding check when session id is present.
    if (sessionId && typeof authService.isSessionActive === 'function') {
      const active = await authService.isSessionActive(userId, sessionId, sessionVersion);
      if (!active) {
        await emitAudit('auth.session.inactive', 'failure', req, context, 'session_inactive');
        throw new AppError(401, 'Session has been invalidated');
      }
    }

    // Device binding: if the token was issued for a specific device and the
    // request presents a different device id, reject.
    if (tokenDeviceId && device.deviceId && tokenDeviceId !== device.deviceId) {
      await emitAudit('auth.device.mismatch', 'failure', req, context, 'device_mismatch');
      throw new AppError(401, 'Session has been invalidated');
    }

    const reqRecord = req as unknown as Record<string, unknown>;
    reqRecord.userId = userId;
    reqRecord.sessionVersion = sessionVersion;
    reqRecord.sessionId = sessionId;
    reqRecord.deviceId = context.deviceId;
    reqRecord.deviceFingerprint = context.deviceFingerprint;
    reqRecord.authMethod = authMethod;
    reqRecord.roles = roles ?? [];
    reqRecord.permissions = permissions ?? [];
    reqRecord.authContext = context;

    await emitAudit('auth.access.granted', 'success', req, context);

    return authenticatedUserRateLimit(req, res, next);
  } catch (err) {
    if (!(err instanceof AppError)) {
      await emitAudit('auth.access.error', 'failure', req, baseContext, 'unexpected_error');
      next(new AppError(401, 'Invalid or expired token'));
      return;
    }
    next(err);
  }
}

export function requireRole(...allowedRoles: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const reqRecord = req as unknown as Record<string, unknown>;
    const userId = reqRecord.userId as string | undefined;
    const roles = (reqRecord.roles as string[] | undefined) ?? [];
    const context = (reqRecord.authContext as Partial<AuthContext> | undefined) ?? {};

    if (!userId) {
      void emitAudit('authz.role.denied', 'failure', req, context, 'unauthenticated');
      next(new AppError(401, 'Authentication required'));
      return;
    }

    const permitted = allowedRoles.length === 0 || allowedRoles.some((role) => roles.includes(role));
    if (!permitted) {
      void emitAudit('authz.role.denied', 'failure', req, { ...context, userId }, 'insufficient_role');
      next(new AppError(403, 'Insufficient permissions'));
      return;
    }

    void emitAudit('authz.role.granted', 'success', req, { ...context, userId });
    next();
  };
}

export function requirePermission(...requiredPermissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const reqRecord = req as unknown as Record<string, unknown>;
    const userId = reqRecord.userId as string | undefined;
    const permissions = (reqRecord.permissions as string[] | undefined) ?? [];
    const context = (reqRecord.authContext as Partial<AuthContext> | undefined) ?? {};

    if (!userId) {
      void emitAudit('authz.permission.denied', 'failure', req, context, 'unauthenticated');
      next(new AppError(401, 'Authentication required'));
      return;
    }

    const permitted =
      requiredPermissions.length === 0 ||
      requiredPermissions.every((perm) => permissions.includes(perm));
    if (!permitted) {
      void emitAudit('authz.permission.denied', 'failure', req, { ...context, userId }, 'insufficient_permission');
      next(new AppError(403, 'Insufficient permissions'));
      return;
    }

    void emitAudit('authz.permission.granted', 'success', req, { ...context, userId });
    next();
  };
}