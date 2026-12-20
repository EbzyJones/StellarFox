/**
 * Alerting API Routes
 * Endpoints for alert management and on-call scheduling
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { logger } from '../utils/logger';
import { getAlertService } from '../services/alert.service';
import { getOnCallService } from '../services/oncall.service';
import { getPagerDutyService } from '../services/pagerduty.service';
import {
  AlertTriggerRequest,
  AlertSeverity,
  AlertChannel,
  ScheduleType,
} from '../types/alerting.types';
import {
  getAlertRuleService,
  getAlertSilenceService,
  getAlertCorrelationService,
  getRunbookService,
  getNotificationService,
} from '../services/alerting';

const router = Router();

// Validation schemas
const alertTriggerSchema = z.object({
  title: z.string().min(1).max(255),
  description: z.string().min(1).max(5000),
  severity: z.enum([
    AlertSeverity.CRITICAL,
    AlertSeverity.HIGH,
    AlertSeverity.MEDIUM,
    AlertSeverity.LOW,
    AlertSeverity.INFO,
  ]),
  source: z.string().min(1).max(255),
  tags: z.record(z.string()).optional(),
  channels: z.array(z.enum(Object.values(AlertChannel))).optional(),
  metadata: z.record(z.any()).optional(),
});

const createScheduleSchema = z.object({
  name: z.string().min(1).max(255),
  type: z.enum([ScheduleType.WEEKLY, ScheduleType.BIWEEKLY, ScheduleType.CUSTOM]),
  timezone: z.string(),
});

const addLayerSchema = z.object({
  name: z.string().min(1).max(255),
  rotationTurnLength: z.number().int().positive(),
  members: z.array(
    z.object({
      name: z.string(),
      email: z.string().email(),
      phone: z.string().optional(),
      slackId: z.string().optional(),
    }),
  ),
});

const alertRuleSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(5000).optional(),
  severity: z.enum([
    AlertSeverity.CRITICAL,
    AlertSeverity.HIGH,
    AlertSeverity.MEDIUM,
    AlertSeverity.LOW,
    AlertSeverity.INFO,
  ]),
  source: z.string().min(1).max(255).optional(),
  condition: z.record(z.any()),
  channels: z.array(z.enum(Object.values(AlertChannel))).optional(),
  escalationPolicyId: z.string().optional(),
  runbookId: z.string().optional(),
  deduplicationWindowSeconds: z.number().int().positive().optional(),
  enabled: z.boolean().optional(),
  tags: z.record(z.string()).optional(),
  metadata: z.record(z.any()).optional(),
});

const alertRuleUpdateSchema = alertRuleSchema.partial();

const silenceSchema = z.object({
  matchers: z.record(z.string()).optional(),
  alertId: z.string().optional(),
  reason: z.string().min(1).max(1000),
  createdBy: z.string().min(1).max(255),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime(),
});

const escalationPolicySchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(2000).optional(),
  levels: z.array(z.record(z.any())).min(1),
});

const runbookExecutionSchema = z.object({
  alertId: z.string().optional(),
  triggeredBy: z.string().min(1).max(255),
  parameters: z.record(z.any()).optional(),
  dryRun: z.boolean().optional(),
});

function handleValidationError(error: unknown, res: Response): boolean {
  if (error instanceof z.ZodError) {
    res.status(400).json({
      success: false,
      error: 'Validation failed',
      details: error.errors,
    });
    return true;
  }
  return false;
}

// Error handler middleware
function asyncHandler(fn: Function) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// ============================================================================
// ALERT ENDPOINTS
// ============================================================================

/**
 * Trigger a new alert
 * POST /api/alerts/trigger
 */
router.post(
  '/trigger',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const validatedData = alertTriggerSchema.parse(req.body);

      const alertService = getAlertService();
      const alert = await alertService.triggerAlert(validatedData as AlertTriggerRequest);

      res.status(201).json({
        success: true,
        alert,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({
          success: false,
          error: 'Validation failed',
          details: error.errors,
        });
      } else {
        throw error;
      }
    }
  }),
);

/**
 * Get alert by ID
 * GET /api/alerts/:id
 */
router.get(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const alertService = getAlertService();
    const alert = await alertService.getAlert(req.params.id);

    if (!alert) {
      return res.status(404).json({
        success: false,
        error: 'Alert not found',
      });
    }

    res.json({
      success: true,
      alert,
    });
  }),
);

/**
 * List alert instances with filtering
 * GET /api/alerts
 */
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const alertService = getAlertService();
    const alerts = await alertService.getActiveAlerts();

    const { severity, status, source, tag, includeResolved } = req.query;
    let filtered = alerts;

    if (severity) {
      const severities = (severity as string).split(',');
      filtered = filtered.filter((a: any) => severities.includes(a.severity));
    }
    if (status) {
      const statuses = (status as string).split(',');
      filtered = filtered.filter((a: any) => statuses.includes(a.status));
    }
    if (source) {
      filtered = filtered.filter((a: any) => a.source === source);
    }
    if (tag) {
      const [key, value] = (tag as string).split('=');
      filtered = filtered.filter((a: any) => {
        const tags = a.tags || {};
        return value === undefined ? key in tags : tags[key] === value;
      });
    }
    if (includeResolved !== 'true') {
      filtered = filtered.filter((a: any) => a.status !== 'resolved');
    }

    res.json({
      success: true,
      alerts: filtered,
      count: filtered.length,
    });
  }),
);

/**
 * Acknowledge alert
 * PUT /api/alerts/:id/acknowledge
 */
router.put(
  '/:id/acknowledge',
  asyncHandler(async (req: Request, res: Response) => {
    const { acknowledgedBy } = req.body;

    if (!acknowledgedBy) {
      return res.status(400).json({
        success: false,
        error: 'acknowledgedBy is required',
      });
    }

    const alertService = getAlertService();
    const alert = await alertService.acknowledgeAlert(req.params.id, acknowledgedBy);

    res.json({
      success: true,
      alert,
    });
  }),
);

/**
 * Resolve alert
 * PUT /api/alerts/:id/resolve
 */
router.put(
  '/:id/resolve',
  asyncHandler(async (req: Request, res: Response) => {
    const { resolvedBy } = req.body;

    const alertService = getAlertService();
    const alert = await alertService.resolveAlert(req.params.id, resolvedBy);

    res.json({
      success: true,
      alert,
    });
  }),
);

/**
 * Get notification delivery status for an alert
 * GET /api/alerts/:id/notifications
 */
router.get(
  '/:id/notifications',
  asyncHandler(async (req: Request, res: Response) => {
    const alertService = getAlertService();
    const alert = await alertService.getAlert(req.params.id);

    if (!alert) {
      return res.status(404).json({
        success: false,
        error: 'Alert not found',
      });
    }

    const notificationService = getNotificationService();
    const deliveries = await notificationService.getDeliveryStatus(req.params.id);

    res.json({
      success: true,
      alertId: req.params.id,
      deliveries,
      count: deliveries.length,
    });
  }),
);

/**
 * Retry failed notification deliveries for an alert
 * POST /api/alerts/:id/notifications/retry
 */
router.post(
  '/:id/notifications/retry',
  asyncHandler(async (req: Request, res: Response) => {
    const alertService = getAlertService();
    const alert = await alertService.getAlert(req.params.id);

    if (!alert) {
      return res.status(404).json({
        success: false,
        error: 'Alert not found',
      });
    }

    const notificationService = getNotificationService();
    const result = await notificationService.retryFailedDeliveries(req.params.id);

    res.json({
      success: true,
      alertId: req.params.id,
      ...result,
    });
  }),
);

// ============================================================================
// ALERT RULE ENDPOINTS
// ============================================================================

/**
 * Create alert rule
 * POST /api/alerts/rules
 */
router.post(
  '/rules',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const validatedData = alertRuleSchema.parse(req.body);
      const ruleService = getAlertRuleService();
      const rule = await ruleService.createRule(validatedData as any);

      res.status(201).json({
        success: true,
        rule,
      });
    } catch (error) {
      if (!handleValidationError(error, res)) {
        throw error;
      }
    }
  }),
);

/**
 * List alert rules
 * GET /api/alerts/rules
 */
router.get(
  '/rules',
  asyncHandler(async (req: Request, res: Response) => {
    const { enabled, severity, source } = req.query;
    const ruleService = getAlertRuleService();
    const rules = await ruleService.listRules({
      enabled: enabled === undefined ? undefined : enabled === 'true',
      severity: severity as string | undefined,
      source: source as string | undefined,
    });

    res.json({
      success: true,
      rules,
      count: rules.length,
    });
  }),
);

/**
 * Get alert rule
 * GET /api/alerts/rules/:ruleId
 */
router.get(
  '/rules/:ruleId',
  asyncHandler(async (req: Request, res: Response) => {
    const ruleService = getAlertRuleService();
    const rule = await ruleService.getRule(req.params.ruleId);

    if (!rule) {
      return res.status(404).json({
        success: false,
        error: 'Alert rule not found',
      });
    }

    res.json({
      success: true,
      rule,
    });
  }),
);

/**
 * Update alert rule
 * PUT /api/alerts/rules/:ruleId
 */
router.put(
  '/rules/:ruleId',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const validatedData = alertRuleUpdateSchema.parse(req.body);
      const ruleService = getAlertRuleService();
      const rule = await ruleService.updateRule(req.params.ruleId, validatedData as any);

      if (!rule) {
        return res.status(404).json({
          success: false,
          error: 'Alert rule not found',
        });
      }

      res.json({
        success: true,
        rule,
      });
    } catch (error) {
      if (!handleValidationError(error, res)) {
        throw error;
      }
    }
  }),
);

/**
 * Delete alert rule
 * DELETE /api/alerts/rules/:ruleId
 */
router.delete(
  '/rules/:ruleId',
  asyncHandler(async (req: Request, res: Response) => {
    const ruleService = getAlertRuleService();
    const deleted = await ruleService.deleteRule(req.params.ruleId);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: 'Alert rule not found',
      });
    }

    res.json({
      success: true,
      deleted: true,
    });
  }),
);

// ============================================================================
// SILENCE ENDPOINTS
// ============================================================================

/**
 * Create silence
 * POST /api/alerts/silences
 */
router.post(
  '/silences',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const validatedData = silenceSchema.parse(req.body);
      const silenceService = getAlertSilenceService();
      const silence = await silenceService.createSilence({
        ...validatedData,
        startsAt: validatedData.startsAt ? new Date(validatedData.startsAt) : new Date(),
        endsAt: new Date(validatedData.endsAt),
      } as any);

      res.status(201).json({
        success: true,
        silence,
      });
    } catch (error) {
      if (!handleValidationError(error, res)) {
        throw error;
      }
    }
  }),
);

/**
 * List silences
 * GET /api/alerts/silences
 */
router.get(
  '/silences',
  asyncHandler(async (req: Request, res: Response) => {
    const { active } = req.query;
    const silenceService = getAlertSilenceService();
    const silences = await silenceService.listSilences({
      active: active === undefined ? undefined : active === 'true',
    });

    res.json({
      success: true,
      silences,
      count: silences.length,
    });
  }),
);

/**
 * Delete silence
 * DELETE /api/alerts/silences/:silenceId
 */
router.delete(
  '/silences/:silenceId',
  asyncHandler(async (req: Request, res: Response) => {
    const silenceService = getAlertSilenceService();
    const deleted = await silenceService.deleteSilence(req.params.silenceId);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: 'Silence not found',
      });
    }

    res.json({
      success: true,
      deleted: true,
    });
  }),
);

// ============================================================================
// CORRELATION ENDPOINTS
// ============================================================================

/**
 * Inspect alert correlations
 * GET /api/alerts/correlations
 */
router.get(
  '/correlations',
  asyncHandler(async (req: Request, res: Response) => {
    const { windowSeconds, minGroupSize } = req.query;
    const correlationService = getAlertCorrelationService();
    const groups = await correlationService.getCorrelatedGroups({
      windowSeconds: windowSeconds ? parseInt(windowSeconds as string, 10) : undefined,
      minGroupSize: minGroupSize ? parseInt(minGroupSize as string, 10) : undefined,
    });

    res.json({
      success: true,
      groups,
      count: groups.length,
    });
  }),
);

/**
 * Get correlation group for an alert
 * GET /api/alerts/:id/correlations
 */
router.get(
  '/:id/correlations',
  asyncHandler(async (req: Request, res: Response) => {
    const correlationService = getAlertCorrelationService();
    const group = await correlationService.getCorrelationGroupForAlert(req.params.id);

    res.json({
      success: true,
      alertId: req.params.id,
      group,
    });
  }),
);

// ============================================================================
// RUNBOOK ENDPOINTS
// ============================================================================

/**
 * Execute runbook
 * POST /api/alerts/runbooks/:runbookId/execute
 */
router.post(
  '/runbooks/:runbookId/execute',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const validatedData = runbookExecutionSchema.parse(req.body);
      const runbookService = getRunbookService();
      const execution = await runbookService.executeRunbook(req.params.runbookId, validatedData as any);

      res.status(202).json({
        success: true,
        execution,
      });
    } catch (error) {
      if (!handleValidationError(error, res)) {
        throw error;
      }
    }
  }),
);

/**
 * Get runbook execution status
 * GET /api/alerts/runbooks/executions/:executionId
 */
router.get(
  '/runbooks/executions/:executionId',
  asyncHandler(async (req: Request, res: Response) => {
    const runbookService = getRunbookService();
    const execution = await runbookService.getExecution(req.params.executionId);

    if (!execution) {
      return res.status(404).json({
        success: false,
        error: 'Runbook execution not found',
      });
    }

    res.json({
      success: true,
      execution,
    });
  }),
);

// ============================================================================
// ON-CALL SCHEDULE ENDPOINTS
// ============================================================================

/**
 * Create on-call schedule
 * POST /api/schedules
 */
router.post(
  '/schedules',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const validatedData = createScheduleSchema.parse(req.body);

      const onCallService = getOnCallService();
      const schedule = await onCallService.createSchedule(
        validatedData.name,
        validatedData.type,
        validatedData.timezone,
      );

      res.status(201).json({
        success: true,
        schedule,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({
          success: false,
          error: 'Validation failed',
          details: error.errors,
        });
      } else {
        throw error;
      }
    }
  }),
);

/**
 * List on-call schedules
 * GET /api/schedules
 */
router.get(
  '/schedules',
  asyncHandler(async (req: Request, res: Response) => {
    const onCallService = getOnCallService();
    const schedules = await onCallService.listSchedules();

    res.json({
      success: true,
      schedules,
      count: schedules.length,
    });
  }),
);

/**
 * Get specific schedule
 * GET /api/schedules/:id
 */
router.get(
  '/schedules/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const onCallService = getOnCallService();
    const schedule = await onCallService.getSchedule(req.params.id);

    if (!schedule) {
      return res.status(404).json({
        success: false,
        error: 'Schedule not found',
      });
    }

    res.json({
      success: true,
      schedule,
    });
  }),
);

/**
 * Add layer to schedule
 * POST /api/schedules/:id/layers
 */
router.post(
  '/schedules/:id/layers',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const validatedData = addLayerSchema.parse(req.body);

      const onCallService = getOnCallService();
      const layer = await onCallService.addLayer(
        req.params.id,
        validatedData.name,
        new Date(req.body.startDate || Date.now()),
        validatedData.rotationTurnLength,
        validatedData.members.map((m, i) => ({
          id: `${req.params.id}-member-${i}`,
          ...m,
          position: i,
          active: true,
        })),
      );

      res.status(201).json({
        success: true,
        layer,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({
          success: false,
          error: 'Validation failed',
          details: error.errors,
        });
      } else {
        throw error;
      }
    }
  }),
);

/**
 * Get current on-call person
 * GET /api/schedules/:id/oncall
 */
router.get(
  '/schedules/:id/oncall',
  asyncHandler(async (req: Request, res: Response) => {
    const onCallService = getOnCallService();
    const member = await onCallService.getCurrentOnCall(req.params.id);

    res.json({
      success: true,
      onCallMember: member,
    });
  }),
);

/**
 * Get schedule for date range
 * GET /api/schedules/:id/range
 */
router.get(
  '/schedules/:id/range',
  asyncHandler(async (req: Request, res: Response) => {
    const { startDate, endDate } = req.query;

    if (!startDate || !endDate) {
      return res.status(400).json({
        success: false,
        error: 'startDate and endDate query parameters are required',
      });
    }

    const onCallService = getOnCallService();
    const assignments = await onCallService.getScheduleForRange(
      req.params.id,
      new Date(startDate as string),
      new Date(endDate as string),
    );

    res.json({
      success: true,
      assignments,
    });
  }),
);

// ============================================================================
// ESCALATION POLICY ENDPOINTS
// ============================================================================

/**
 * Create escalation policy
 * POST /api/escalation-policies
 */
router.post(
  '/escalation-policies',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const validatedData = escalationPolicySchema.parse(req.body);

      const onCallService = getOnCallService();
      const policy = await onCallService.createEscalationPolicy(
        validatedData.name,
        validatedData.levels,
      );

      res.status(201).json({
        success: true,
        policy,
      });
    } catch (error) {
      if (!handleValidationError(error, res)) {
        throw error;
      }
    }
  }),
);

/**
 * List escalation policies
 * GET /api/escalation-policies
 */
router.get(
  '/escalation-policies',
  asyncHandler(async (req: Request, res: Response) => {
    const onCallService = getOnCallService();
    const policies = await onCallService.listEscalationPolicies();

    res.json({
      success: true,
      policies,
      count: policies.length,
    });
  }),
);

/**
 * Update escalation policy
 * PUT /api/escalation-policies/:id
 */
router.put(
  '/escalation-policies/:id',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const validatedData = escalationPolicySchema.partial().parse(req.body);
      const onCallService = getOnCallService();
      const policy = await onCallService.updateEscalationPolicy(req.params.id, validatedData);

      if (!policy) {
        return res.status(404).json({
          success: false,
          error: 'Escalation policy not found',
        });
      }

      res.json({
        success: true,
        policy,
      });
    } catch (error) {
      if (!handleValidationError(error, res)) {
        throw error;
      }
    }
  }),
);

/**
 * Delete escalation policy
 * DELETE /api/escalation-policies/:id
 */
router.delete(
  '/escalation-policies/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const onCallService = getOnCallService();
    const deleted = await onCallService.deleteEscalationPolicy(req.params.id);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: 'Escalation policy not found',
      });
    }

    res.json({
      success: true,
      deleted: true,
    });
  }),
);

/**
 * Get escalation policy
 * GET /api/escalation-policies/:id
 */
router.get(
  '/escalation-policies/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const onCallService = getOnCallService();
    const policy = await onCallService.getEscalationPolicy(req.params.id);

    if (!policy) {
      return res.status(404).json({
        success: false,
        error: 'Escalation policy not found',
      });
    }

    res.json({
      success: true,
      policy,
    });
  }),
);

/**
 * Test escalation policy
 * POST /api/escalation-policies/:id/test
 */
router.post(
  '/escalation-policies/:id/test',
  asyncHandler(async (req: Request, res: Response) => {
    const onCallService = getOnCallService();
    const result = await onCallService.testEscalationPolicy(req.params.id);

    res.json({
      success: true,
      ...result,
    });
  }),
);

// ============================================================================
// PAGERDUTY INTEGRATION ENDPOINTS
// ============================================================================

/**
 * Get PagerDuty health status
 * GET /api/integrations/pagerduty/health
 */
router.get(
  '/integrations/pagerduty/health',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const pagerDuty = getPagerDutyService();
      const isHealthy = await pagerDuty.healthCheck();

      res.json({
        success: true,
        status: isHealthy ? 'healthy' : 'unhealthy',
        pagerdutyHealthy: isHealthy,
      });
    } catch (error) {
      res.json({
        success: false,
        status: 'error',
        pagerdutyHealthy: false,
        error: 'Failed to check PagerDuty health',
      });
    }
  }),
);

/**
 * List PagerDuty incidents
 * GET /api/integrations/pagerduty/incidents
 */
router.get(
  '/integrations/pagerduty/incidents',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const { statuses, limit = '25', offset = '0' } = req.query;

      const pagerDuty = getPagerDutyService();
      const result = await pagerDuty.listIncidents({
        statuses: statuses ? (statuses as string).split(',') : undefined,
        limit: parseInt(limit as string),
        offset: parseInt(offset as string),
      });

      res.json({
        success: true,
        incidents: result.incidents,
        pagination: {
          limit: result.limit,
          offset: result.offset,
          total: result.total,
        },
      });
    } catch (error) {
      logger.error('Failed to list PagerDuty incidents', { error });
      res.status(500).json({
        success: false,
        error: 'Failed to list incidents',
      });
    }
  }),
);

/**
 * Get PagerDuty incident
 * GET /api/integrations/pagerduty/incidents/:incidentId
 */
router.get(
  '/integrations/pagerduty/incidents/:incidentId',
  asyncHandler(async (req: Request, res: Response) => {
    try {
      const pagerDuty = getPagerDutyService();
      const incident = await pagerDuty.getIncident(req.params.incidentId);

      res.json({
        success: true,
        incident,
      });
    } catch (error) {
      logger.error('Failed to get incident', { error });
      res.status(500).json({
        success: false,
        error: 'Failed to get incident',
      });
    }
  }),
);

export default router;
