/**
 * Security Routes
 * Endpoints for security scanning and ABAC policies
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import * as scanService from '../services/security-scanning.service';
import * as abacService from '../services/abac.service';
import { AppError } from '../utils/AppError';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/abac.middleware';
import { validateBody } from '../api/middleware/validate';
import { logger } from '../utils/logger';
import * as idsService from '../services/ids-ips.service';
import * as zeroTrustService from '../services/zero-trust.service';
import * as trainingService from '../services/security-training.service';
import * as pentestService from '../services/pentest.service';

const router = Router();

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

const blockIpSchema = z.object({
  ip: z.string().min(1),
  reason: z.string().min(1),
  durationMinutes: z.number().int().positive().optional(),
});

const wafRuleSchema = z.object({
  name: z.string().min(1),
  pattern: z.string().min(1),
  action: z.enum(['block', 'log', 'challenge']),
  category: z.enum(['sqli', 'xss', 'traversal', 'rce', 'custom']),
  enabled: z.boolean().optional(),
});

const trainingModuleSchema = z.object({
  title: z.string().min(1),
  category: z.enum(['phishing', 'social_engineering', 'secure_coding', 'incident_response']),
  content: z.string().optional(),
  passingScore: z.number().int().min(0).max(100).optional(),
});

const trainingCompletionSchema = z.object({
  moduleId: z.string().min(1),
  score: z.number().int().min(0).max(100),
});

const simulatedCampaignSchema = z.object({
  name: z.string().min(1),
  type: z.enum(['phishing', 'social_engineering']),
  targetUserIds: z.array(z.string()).optional(),
});

const pentestFindingSchema = z.object({
  title: z.string().min(1),
  severity: z.enum(['critical', 'high', 'medium', 'low', 'info']),
  category: z.enum(['network', 'application', 'infrastructure', 'social_engineering']),
  description: z.string().optional(),
  remediation: z.string().optional(),
  ownerId: z.string().optional(),
  dueDate: z.string().optional(),
});

const pentestRemediationSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved', 'accepted_risk']),
  notes: z.string().optional(),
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
 * GET /security/ids/events
 * List recent intrusion detection events (admin only)
 */
router.get(
  '/ids/events',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const limit = Math.min(parseInt((req.query.limit as string) || '100'), 500);
      const type = req.query.type as string | undefined;
      const events = await idsService.listSecurityEvents({ limit, type });
      res.json({ events });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /security/ids/blocklist
 * List blocked IPs (admin only)
 */
router.get(
  '/ids/blocklist',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const blocklist = await idsService.listBlockedIps();
      res.json({ blocklist });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /security/ids/blocklist
 * Block an IP address (admin only)
 */
router.post(
  '/ids/blocklist',
  requireAuth,
  requireAdmin,
  validateBody(blockIpSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { ip, reason, durationMinutes } = req.body;
      const entry = await idsService.blockIp(ip, reason, durationMinutes);
      res.status(201).json({ entry, message: 'IP blocked' });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * DELETE /security/ids/blocklist/:ip
 * Unblock an IP address (admin only)
 */
router.delete(
  '/ids/blocklist/:ip',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await idsService.unblockIp(req.params.ip);
      res.json({ message: 'IP unblocked' });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /security/ids/waf-rules
 * List WAF rules (admin only)
 */
router.get(
  '/ids/waf-rules',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rules = await idsService.listWafRules();
      res.json({ rules });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /security/ids/waf-rules
 * Create a WAF rule (admin only)
 */
router.post(
  '/ids/waf-rules',
  requireAuth,
  requireAdmin,
  validateBody(wafRuleSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rule = await idsService.createWafRule(req.body);
      res.status(201).json({ rule, message: 'WAF rule created' });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /security/ids/status
 * CAPTCHA and lockout status summary (admin only)
 */
router.get(
  '/ids/status',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const status = await idsService.getProtectionStatus();
      res.json(status);
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /security/zero-trust/audit-log
 * Query zero-trust access audit log (admin only)
 */
router.get(
  '/zero-trust/audit-log',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const limit = Math.min(parseInt((req.query.limit as string) || '100'), 500);
      const principalId = req.query.principalId as string | undefined;
      const resource = req.query.resource as string | undefined;
      const entries = await zeroTrustService.queryAccessAuditLog({
        limit,
        principalId,
        resource,
      });
      res.json({ entries });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /security/training/modules
 * List security awareness training modules (admin only)
 */
router.get(
  '/training/modules',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const modules = await trainingService.listModules();
      res.json({ modules });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /security/training/modules
 * Create a training module (admin only)
 */
router.post(
  '/training/modules',
  requireAuth,
  requireAdmin,
  validateBody(trainingModuleSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const module = await trainingService.createModule(req.body);
      res.status(201).json({ module, message: 'Training module created' });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /security/training/completions
 * Record a training completion and test score (admin only)
 */
router.post(
  '/training/completions',
  requireAuth,
  requireAdmin,
  validateBody(trainingCompletionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const { moduleId, score } = req.body;
      const completion = await trainingService.recordCompletion(userId, moduleId, score);
      res.status(201).json({ completion });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /security/training/completions
 * List training completions and pass rates (admin only)
 */
router.get(
  '/training/completions',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const completions = await trainingService.listCompletions();
      const passRate = await trainingService.getPassRate();
      res.json({ completions, passRate });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /security/training/campaigns
 * Launch a simulated attack campaign (admin only)
 */
router.post(
  '/training/campaigns',
  requireAuth,
  requireAdmin,
  validateBody(simulatedCampaignSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const campaign = await trainingService.launchSimulatedCampaign(req.body);
      res.status(201).json({ campaign, message: 'Simulated campaign launched' });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /security/training/campaigns
 * List simulated attack campaigns (admin only)
 */
router.get(
  '/training/campaigns',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const campaigns = await trainingService.listSimulatedCampaigns();
      res.json({ campaigns });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /security/pentest/findings
 * List penetration test findings (admin only)
 */
router.get(
  '/pentest/findings',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const status = req.query.status as string | undefined;
      const findings = await pentestService.listFindings({ status });
      res.json({ findings });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /security/pentest/findings
 * Create a penetration test finding (admin only)
 */
router.post(
  '/pentest/findings',
  requireAuth,
  requireAdmin,
  validateBody(pentestFindingSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const finding = await pentestService.createFinding(req.body);
      res.status(201).json({ finding, message: 'Finding recorded' });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * PUT /security/pentest/findings/:findingId/remediation
 * Update remediation status for a finding (admin only)
 */
router.put(
  '/pentest/findings/:findingId/remediation',
  requireAuth,
  requireAdmin,
  validateBody(pentestRemediationSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const finding = await pentestService.updateRemediation(
        req.params.findingId,
        req.body,
        userId,
      );
      res.json({ finding, message: 'Remediation updated' });
    } catch (error) {
      next(error);
    }
  },
);

export default router;
