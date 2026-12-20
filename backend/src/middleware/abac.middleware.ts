/**
 * ABAC Middleware
 * Enforces attribute-based access control for protected endpoints
 */

import type { Request, Response, NextFunction } from 'express';
import * as abacService from '../services/abac.service';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';

export interface ABACRequest extends Request {
  attributes?: Record<string, any>;
}

export interface ABACDecisionRecord {
  timestamp: string;
  userId?: string;
  role?: string;
  resourceType: string;
  resourceId: string;
  action: string;
  allowed: boolean;
  reason?: string;
  policies: string[];
  ip?: string;
  method?: string;
  path?: string;
  requestId?: string;
}

type DecisionHook = (record: ABACDecisionRecord) => void | Promise<void>;

const decisionHooks: DecisionHook[] = [];

/**
 * Register a continuous-monitoring hook invoked for every ABAC decision
 * (allow or deny). Hooks are isolated: a failing hook never blocks access
 * decisions, but is logged for security review.
 */
export function registerDecisionHook(hook: DecisionHook): () => void {
  decisionHooks.push(hook);
  return () => {
    const idx = decisionHooks.indexOf(hook);
    if (idx >= 0) decisionHooks.splice(idx, 1);
  };
}

async function emitDecision(record: ABACDecisionRecord): Promise<void> {
  // Structured audit log for every access decision (zero-trust: audit all access)
  const logPayload = { msg: 'ABAC decision', ...record };
  if (record.allowed) {
    logger.info(logPayload);
  } else {
    logger.warn(logPayload);
  }

  for (const hook of decisionHooks) {
    try {
      await hook(record);
    } catch (hookError) {
      logger.error({ msg: 'ABAC decision hook failed', error: hookError });
    }
  }
}

/**
 * Check authorization using ABAC
 * Can be used as endpoint-specific middleware
 */
export function checkAccess(
  resourceType: string,
  actionName: string,
) {
  return async (req: ABACRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = (req as any).userId;
      if (!userId) {
        throw new AppError(401, 'Authentication required');
      }

      // Construct subject with user attributes
      const subject: abacService.Subject = {
        id: userId,
        type: 'user',
        attributes: {
          userId,
          role: (req as any).role || 'user',
          email: (req as any).email,
          ...(req.attributes || {}),
        },
      };

      // Construct resource
      const resourceId = req.params.id || req.body.resourceId || 'unknown';
      const resource: abacService.Resource = {
        id: resourceId,
        type: resourceType,
        attributes: {
          type: resourceType,
          owner: (req as any).ownerId,
          ...(req.body?.resourceAttributes || {}),
        },
      };

      // Construct action
      const action: abacService.Action = {
        name: actionName,
      };

      // Evaluate access (verify every request; no implicit trust)
      const evaluation = await abacService.evaluateAccess(
        subject,
        action,
        resource,
        req.headers as Record<string, any>,
      );

      const decision: ABACDecisionRecord = {
        timestamp: new Date().toISOString(),
        userId,
        role: subject.attributes?.role,
        resourceType,
        resourceId: String(resourceId),
        action: actionName,
        allowed: !!evaluation.allowed,
        reason: evaluation.reason,
        policies: evaluation.policies || [],
        ip: req.ip,
        method: req.method,
        path: req.originalUrl || req.path,
        requestId: (req as any).requestId || req.headers['x-request-id'] as string | undefined,
      };

      // Audit every decision (allow and deny) and notify monitoring hooks
      await emitDecision(decision);

      if (!evaluation.allowed) {
        throw new AppError(403, evaluation.reason || 'Access denied');
      }

      // Store policies that allowed access for audit
      (req as any).allowedPolicies = evaluation.policies;
      (req as any).abacDecision = decision;

      next();
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json({ error: error.message });
      } else {
        logger.error({ msg: 'ABAC middleware error', error });
        res.status(500).json({ error: 'Internal server error' });
      }
    }
  };
}

/**
 * Require admin role (shorthand for ABAC)
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const role = (req as any).role;
  const allowed = role === 'admin';
  void emitDecision({
    timestamp: new Date().toISOString(),
    userId: (req as any).userId,
    role,
    resourceType: 'admin',
    resourceId: req.params?.id || 'unknown',
    action: 'admin',
    allowed,
    reason: allowed ? undefined : 'Admin access required',
    policies: allowed ? ['requireAdmin'] : [],
    ip: req.ip,
    method: req.method,
    path: req.originalUrl || req.path,
    requestId: (req as any).requestId || req.headers['x-request-id'] as string | undefined,
  });
  if (!allowed) {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }
  next();
}

/**
 * Require specific roles
 */
export function requireRoles(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const userRole = (req as any).role;
    const allowed = roles.includes(userRole);
    void emitDecision({
      timestamp: new Date().toISOString(),
      userId: (req as any).userId,
      role: userRole,
      resourceType: 'role-gated',
      resourceId: req.params?.id || 'unknown',
      action: `requireRoles(${roles.join(',')})`,
      allowed,
      reason: allowed ? undefined : 'Insufficient permissions',
      policies: allowed ? ['requireRoles'] : [],
      ip: req.ip,
      method: req.method,
      path: req.originalUrl || req.path,
      requestId: (req as any).requestId || req.headers['x-request-id'] as string | undefined,
    });
    if (!allowed) {
      res.status(403).json({ error: 'Insufficient permissions' });
      return;
    }
    next();
  };
}

/**
 * Require resource ownership or admin
 */
export function requireOwnershipOrAdmin(req: Request, res: Response, next: NextFunction): void {
  const userId = (req as any).userId;
  const ownerId = req.params.userId || req.body.userId;
  const role = (req as any).role;

  const allowed = role === 'admin' || (!!userId && userId === ownerId);
  void emitDecision({
    timestamp: new Date().toISOString(),
    userId,
    role,
    resourceType: 'owned-resource',
    resourceId: String(ownerId || 'unknown'),
    action: 'access',
    allowed,
    reason: allowed ? undefined : 'Access denied',
    policies: allowed ? ['requireOwnershipOrAdmin'] : [],
    ip: req.ip,
    method: req.method,
    path: req.originalUrl || req.path,
    requestId: (req as any).requestId || req.headers['x-request-id'] as string | undefined,
  });

  if (allowed) {
    next();
  } else {
    res.status(403).json({ error: 'Access denied' });
  }
}
