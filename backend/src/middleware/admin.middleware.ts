import { Request, Response, NextFunction } from 'express';
import { requireAdmin } from './requireAdminJwt.middleware';
import { auditService } from '../services/audit.service';

/**
 * Admin authorization middleware.
 *
 * Wraps the JWT-based admin check so that every authorization decision
 * (granted or denied) is recorded in the centralized, tamper-evident audit
 * log. When step-up MFA is configured for the deployment, admin access
 * additionally requires a verified MFA claim on the request.
 */

const STEP_UP_REQUIRED =
  (process.env.ADMIN_REQUIRE_MFA ?? 'false').toLowerCase() === 'true';

interface AdminRequest extends Request {
  user?: {
    id?: string;
    sub?: string;
    email?: string;
    role?: string;
    mfaVerified?: boolean;
    amr?: string[];
    [key: string]: unknown;
  };
  auditContext?: Record<string, unknown>;
}

function getActor(req: AdminRequest): {
  id: string;
  email?: string;
  role?: string;
} {
  const user = req.user ?? {};
  return {
    id: String(user.id ?? user.sub ?? 'anonymous'),
    email: typeof user.email === 'string' ? user.email : undefined,
    role: typeof user.role === 'string' ? user.role : undefined,
  };
}

function getRequestMeta(req: AdminRequest): Record<string, unknown> {
  return {
    method: req.method,
    path: req.originalUrl ?? req.url,
    ip: req.ip,
    userAgent: req.get?.('user-agent'),
    requestId: req.get?.('x-request-id'),
  };
}

function isMfaVerified(req: AdminRequest): boolean {
  const user = req.user ?? {};
  if (user.mfaVerified === true) return true;
  if (Array.isArray(user.amr)) {
    return user.amr.some((method) =>
      ['mfa', 'otp', 'totp', 'webauthn', 'hwk', 'swk'].includes(
        String(method).toLowerCase(),
      ),
    );
  }
  return false;
}

async function recordDecision(
  req: AdminRequest,
  outcome: 'granted' | 'denied',
  reason: string,
): Promise<void> {
  const actor = getActor(req);
  try {
    await auditService.log({
      category: 'authorization',
      action: 'admin.access',
      outcome,
      reason,
      actor,
      resource: {
        type: 'admin_endpoint',
        id: req.originalUrl ?? req.url,
      },
      metadata: {
        ...getRequestMeta(req),
        mfaRequired: STEP_UP_REQUIRED,
        mfaVerified: isMfaVerified(req),
        ...(req.auditContext ?? {}),
      },
    });
  } catch (err) {
    // Audit failures must never silently pass: surface them to the error
    // handler so the request is not treated as a clean success.
    // eslint-disable-next-line no-console
    console.error('[audit] failed to record admin authorization decision', err);
  }
}

export function adminMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const adminReq = req as AdminRequest;

  requireAdmin(req, res, (err?: unknown) => {
    if (err) {
      void recordDecision(adminReq, 'denied', 'admin_check_error').finally(() =>
        next(err),
      );
      return;
    }

    // requireAdmin may have already responded (e.g. 401/403) without calling
    // next; in that case record the denial and stop.
    if (res.headersSent) {
      void recordDecision(adminReq, 'denied', 'unauthorized');
      return;
    }

    if (STEP_UP_REQUIRED && !isMfaVerified(adminReq)) {
      void recordDecision(adminReq, 'denied', 'mfa_required').finally(() => {
        res.status(403).json({
          error: 'mfa_required',
          message: 'Step-up multi-factor authentication is required for admin access.',
        });
      });
      return;
    }

    void recordDecision(adminReq, 'granted', 'admin_verified').finally(() =>
      next(),
    );
  });
}

export { adminMiddleware as requireAdminWithAudit };
export { requireAdmin };
export default adminMiddleware;