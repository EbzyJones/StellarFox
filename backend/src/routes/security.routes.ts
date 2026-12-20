/**
 * Security Routes
 * Endpoints for security scanning and ABAC policies
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import * as scanService from '../services/security-scanning.service';
import * as abacService from '../services/abac.service';
import * as auditService from '../services/audit-log.service';
import * as securityHeadersService from '../services/security-headers.service';
import { AppError } from '../utils/AppError';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/abac.middleware';
import { validateBody } from '../api/middleware/validate';
import { logger } from '../utils/logger';

const router = Router();

const AUDIT_QUERY_MAX_LIMIT = 500;
const AUDIT_QUERY_DEFAULT_LIMIT = 50;
const AUDIT_QUERY_MAX_RANGE_DAYS = 366;

const auditQuerySchema = z.object({
  eventType: z.string().optional(),
  category: z.string().optional(),
  action: z.string().optional(),
  outcome: z.enum(['success', 'failure', 'denied', 'error']).optional(),
  actorId: z.string().optional(),
  actorType: z.string().optional(),
  resourceType: z.string().optional(),
  resourceId: z.string().optional(),
  ipAddress: z.string().optional(),
  requestId: z.string().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(AUDIT_QUERY_MAX_LIMIT).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  cursor: z.string().optional(),
  sort: z.enum(['asc', 'desc']).optional(),
});

const cspReportSchema = z.object({
  'csp-report': z
    .object({
      'document-uri': z.string().optional(),
      'violated-directive': z.string().optional(),
      'effective-directive': z.string().optional(),
      'original-policy': z.string().optional(),
      'blocked-uri': z.string().optional(),
      'source-file': z.string().optional(),
      'line-number': z.number().optional(),
      'column-number': z.number().optional(),
      'script-sample': z.string().max(2048).optional(),
    })
    .passthrough(),
});

function getActorId(req: Request): string | undefined {
  return (req as any).userId || (req as any).user?.id;
}

function getActorType(req: Request): string {
  return getActorId(req) ? 'user' : 'anonymous';
}

function getClientIp(req: Request): string | undefined {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip;
}

async function emitAuditEvent(
  req: Request,
  event: {
    eventType: string;
    category: string;
    action: string;
    outcome: 'success' | 'failure' | 'denied' | 'error';
    resourceType?: string;
    resourceId?: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await auditService.recordEvent({
      ...event,
      actorId: getActorId(req),
      actorType: getActorType(req),
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'],
      requestId: (req as any).requestId || req.headers['x-request-id'],
      method: req.method,
      path: req.originalUrl,
    });
  } catch (error) {
    // Audit failures must never break the request path, but must be visible.
    logger.error('Failed to emit audit event', {
      eventType: event.eventType,
      action: event.action,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
=======

// Schemas
const scanSchema = z.object({
  type: z.enum(['sast', 'dast', 'dependency', 'container']),
  target: z.string().optional(),
});

const createPolicySchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  effect: z.enum(['allow', 'deny']),
  subject: z.object({
    operator: z.string(),
    value: z.any().optional(),
  }),
  action: z.object({
    operator: z.string(),
    value: z.any().optional(),
  }),
  resource: z.object({
    operator: z.string(),
    value: z.any().optional(),
  }),
  priority: z.number().int().optional(),
});

/**
 * @swagger
 * tags:
 *   name: Security
 *   description: Security Scanning and ABAC Management
 */

/**
 * POST /security/scan
 * Trigger a security scan (admin only)
 */
router.post(
  '/scan',
  requireAuth,
  requireAdmin,
  validateBody(scanSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { type, target } = req.body;

      let scan;
      switch (type) {
        case 'sast':
          scan = await scanService.runSAST(target || process.cwd());
          break;
        case 'dast':
          if (!target) throw new AppError(400, 'Target URL required for DAST');
          scan = await scanService.runDAST(target);
          break;
        case 'dependency':
          scan = await scanService.runDependencyScan(target || process.cwd());
          break;
        case 'container':
          if (!target) throw new AppError(400, 'Image ID required for container scan');
          scan = await scanService.runContainerScan(target);
          break;
        default:
          throw new AppError(400, 'Invalid scan type');
      }

      res.status(202).json({
        scanId: scan.id,
        type: scan.type,
        status: scan.status,
        startedAt: scan.startedAt,
        message: 'Security scan started',
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /security/scan/:scanId
 * Get scan results
 */
router.get(
  '/scan/:scanId',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { scanId } = req.params;

      const scan = await scanService.getScanResults(scanId);

      if (!scan) {
        throw new AppError(404, 'Scan not found');
      }

      const vulnerabilities = await scanService.getScanVulnerabilities(scanId);

      res.json({
        scan,
        vulnerabilities,
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /security/policies
 * Create an ABAC policy (admin only)
 */
router.post(
  '/policies',
  requireAuth,
  requireAdmin,
  validateBody(createPolicySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const { name, description, effect, subject, action, resource, priority } = req.body;

      const policy = await abacService.createPolicy(
        name,
        effect,
        subject,
        action,
        resource,
        userId,
        description,
        undefined,
        priority || 0,
      );

      await emitAuditEvent(req, {
        eventType: 'policy.created',
        category: 'policy_change',
        action: 'create',
        outcome: 'success',
        resourceType: 'abac_policy',
        resourceId: policy.id,
        metadata: { name, effect, priority: policy.priority },
      });

      res.status(201).json({
        id: policy.id,
        name: policy.name,
        effect: policy.effect,
        priority: policy.priority,
        message: 'Policy created successfully',
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /security/policies
 * List all ABAC policies (admin only)
 */
router.get(
  '/policies',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // TODO: Implement fetching all policies
      const policies = [];

      res.json({ policies });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * PUT /security/policies/:policyId
 * Update an ABAC policy (admin only)
 */
router.put(
  '/policies/:policyId',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const { policyId } = req.params;

      const policy = await abacService.updatePolicy(policyId, req.body, userId);

      await emitAuditEvent(req, {
        eventType: 'policy.updated',
        category: 'policy_change',
        action: 'update',
        outcome: 'success',
        resourceType: 'abac_policy',
        resourceId: policy.id,
        metadata: { changedFields: Object.keys(req.body || {}) },
      });

      res.json({
        id: policy.id,
        message: 'Policy updated successfully',
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * DELETE /security/policies/:policyId
 * Delete an ABAC policy (admin only)
 */
router.delete(
  '/policies/:policyId',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const { policyId } = req.params;

      await abacService.deletePolicy(policyId, userId);

      await emitAuditEvent(req, {
        eventType: 'policy.deleted',
        category: 'policy_change',
        action: 'delete',
        outcome: 'success',
        resourceType: 'abac_policy',
        resourceId: policyId,
      });

      res.json({ message: 'Policy deleted successfully' });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /security/audit-log
 * Get security audit log (admin only)
 */
router.get(
  '/audit-log',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const resourceId = req.query.resourceId as string;
      const limit = parseInt((req.query.limit as string) || '50');

      const auditLog = await abacService.getABACAuditLog(
        resourceId,
        Math.min(limit, 500),
      );

      res.json({ auditLog });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /security/csp-report
 * Receive Content-Security-Policy violation reports (browsers send these
 * without credentials, so this endpoint is intentionally unauthenticated but
 * rate limited at the edge and strictly validated).
 */
router.post(
  '/csp-report',
  validateBody(cspReportSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const report = (req.body as any)['csp-report'] || {};

      await emitAuditEvent(req, {
        eventType: 'security.csp_violation',
        category: 'security',
        action: 'csp_report',
        outcome: 'failure',
        resourceType: 'csp_report',
        metadata: {
          documentUri: report['document-uri'],
          violatedDirective:
            report['violated-directive'] || report['effective-directive'],
          blockedUri: report['blocked-uri'],
          sourceFile: report['source-file'],
          lineNumber: report['line-number'],
          columnNumber: report['column-number'],
          scriptSample: report['script-sample'],
        },
      });

      // 204 is the conventional response for CSP report delivery.
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /security/audit-log/query
 * Query immutable audit logs with filtering and pagination (admin only).
 * Backed by indexed columns so a 1-year window resolves in < 1s.
 */
router.get(
  '/audit-log/query',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = auditQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'Invalid audit log query parameters');
      }

      const query = parsed.data;
      const limit = query.limit ?? AUDIT_QUERY_DEFAULT_LIMIT;

      let from = query.from ? new Date(query.from) : undefined;
      let to = query.to ? new Date(query.to) : undefined;

      if (!from && !to) {
        // Default to the last 30 days to keep scans bounded.
        to = new Date();
        from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
      } else if (from && !to) {
        to = new Date();
      } else if (!from && to) {
        from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
      }

      if (from && to) {
        if (from.getTime() > to.getTime()) {
          throw new AppError(400, '`from` must be earlier than `to`');
        }
        const maxRangeMs = AUDIT_QUERY_MAX_RANGE_DAYS * 24 * 60 * 60 * 1000;
        if (to.getTime() - from.getTime() > maxRangeMs) {
          throw new AppError(
            400,
            `Audit query range cannot exceed ${AUDIT_QUERY_MAX_RANGE_DAYS} days`,
          );
        }
      }

      const startedAt = Date.now();
      const result = await auditService.queryEvents({
        eventType: query.eventType,
        category: query.category,
        action: query.action,
        outcome: query.outcome,
        actorId: query.actorId,
        actorType: query.actorType,
        resourceType: query.resourceType,
        resourceId: query.resourceId,
        ipAddress: query.ipAddress,
        requestId: query.requestId,
        from,
        to,
        limit,
        offset: query.offset,
        cursor: query.cursor,
        sort: query.sort || 'desc',
      });
      const durationMs = Date.now() - startedAt;

      await emitAuditEvent(req, {
        eventType: 'audit_log.queried',
        category: 'data_access',
        action: 'query',
        outcome: 'success',
        resourceType: 'audit_log',
        metadata: {
          filters: {
            eventType: query.eventType,
            category: query.category,
            actorId: query.actorId,
            resourceType: query.resourceType,
            resourceId: query.resourceId,
            from: from?.toISOString(),
            to: to?.toISOString(),
          },
          limit,
          offset: query.offset,
          durationMs,
          returned: Array.isArray(result?.events) ? result.events.length : 0,
        },
      });

      res.json({
        events: result?.events ?? [],
        pagination: {
          limit,
          offset: query.offset ?? 0,
          nextCursor: result?.nextCursor ?? null,
          hasMore: Boolean(result?.hasMore),
        },
        queryDurationMs: durationMs,
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /security/posture
 * Report the current security header / policy posture and audit score (admin only).
 */
router.get(
  '/posture',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const posture = await securityHeadersService.getSecurityPosture();

      await emitAuditEvent(req, {
        eventType: 'security.posture_viewed',
        category: 'security',
        action: 'read',
        outcome: 'success',
        resourceType: 'security_posture',
        metadata: { score: posture?.score },
      });

      res.json(posture);
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /security/headers/verify
 * Verify that a response (or the configured policy) emits all required
 * security headers (admin only).
 */
router.get(
  '/headers/verify',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetUrl = typeof req.query.url === 'string' ? req.query.url : undefined;

      const verification = await securityHeadersService.verifySecurityHeaders(
        targetUrl,
      );

      await emitAuditEvent(req, {
        eventType: 'security.headers_verified',
        category: 'security',
        action: 'verify',
        outcome: verification?.compliant ? 'success' : 'failure',
        resourceType: 'security_headers',
        metadata: {
          targetUrl,
          compliant: verification?.compliant,
          missing: verification?.missing,
          score: verification?.score,
        },
      });

      res.json(verification);
    } catch (error) {
      next(error);
    }
  },
);

export default router;
