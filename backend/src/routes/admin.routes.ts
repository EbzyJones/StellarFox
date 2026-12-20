import { Router, Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';
import { flagDispute, investigateDispute, cancelMarket, resolveDispute, listDisputes, processRefunds, bulkPause, bulkCancel, bulkUpdate } from '../api/controllers/AdminController';
import { flagDispute, investigateDispute, cancelMarket, resolveDispute, listDisputes, processRefunds, bulkPause, bulkCancel, deleteMarket } from '../api/controllers/AdminController';
import {
  scheduleTraining,
  listTrainingSchedules,
  recordTrainingCompletion,
  getTrainingCompletionReport,
  launchPhishingSimulation,
  listPhishingSimulations,
  getPhishingSimulationResults,
  getKnowledgeTestPassRate,
  triggerPentestRun,
  listPentestRuns,
  listPentestFindings,
  updateFindingRemediation,
  generatePentestReport,
} from '../api/controllers/SecurityComplianceController';
import {
  logExportAudit,
  streamUsersExport,
  streamTradesExport,
  streamTreasuryExport,
  buildTradesCsv,
} from '../services/export.service';
import { sendExportReadyEmail } from '../services/email.service';
import { flushOracleWhitelistCache } from '../oracle/OracleService';
import { requireAdmin } from '../middleware/requireAdminJwt.middleware';

const router = Router();

/**
 * @swagger
 * /api/admin/markets/{market_id}:
 *   delete:
 *     summary: Soft-delete a market while preserving its history (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: market_id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Market hidden from public API
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Market not found
 */
router.delete('/markets/:market_id', requireAdmin, deleteMarket);

/**
 * @swagger
 * tags:
 *   name: Admin
 *   description: Admin-only operations
 */

/**
 * @swagger
 * /admin/disputes:
 *   get:
 *     summary: List all disputes (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of disputes
 *       401:
 *         description: Unauthorized
 */
router.get('/disputes', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await listDisputes(req, res);
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /admin/dispute/{market_id}:
 *   post:
 *     summary: Flag a market dispute (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: market_id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Dispute flagged
 *       401:
 *         description: Unauthorized
 */
router.post('/dispute/:market_id', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await flagDispute(req, res);
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /admin/dispute/{market_id}/investigate:
 *   post:
 *     summary: Mark a dispute as under investigation (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: market_id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Dispute under investigation
 *       401:
 *         description: Unauthorized
 */
router.post('/dispute/:market_id/investigate', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await investigateDispute(req, res);
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /admin/cancel/{market_id}/refunds:
 *   post:
 *     summary: Process refunds for a cancelled market (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: market_id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Refunds processed
 *       401:
 *         description: Unauthorized
 */
router.post('/cancel/:market_id/refunds', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await processRefunds(req, res);
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /admin/resolve-dispute/{market_id}:
 *   post:
 *     summary: Resolve a dispute for a market (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: market_id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [action]
 *             properties:
 *               action:
 *                 type: string
 *                 enum: [DISMISS, RESOLVE_NEW_OUTCOME]
 *               newWinningOutcome:
 *                 type: integer
 *                 enum: [0, 1]
 *     responses:
 *       200:
 *         description: Dispute resolved
 *       401:
 *         description: Unauthorized
 */
router.post('/resolve-dispute/:market_id', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await resolveDispute(req, res);
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /admin/cancel/{market_id}:
 *   post:
 *     summary: Cancel a market (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: market_id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Market cancelled
 *       401:
 *         description: Unauthorized
 */
router.post('/cancel/:market_id', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await cancelMarket(req, res);
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /admin/markets/bulk-pause:
 *   post:
 *     summary: Pause multiple markets (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [marketIds]
 *             properties:
 *               marketIds:
 *                 type: array
 *                 items:
 *                   type: string
 *     responses:
 *       200:
 *         description: Markets paused
 *       401:
 *         description: Unauthorized
 */
router.post('/markets/bulk-pause', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await bulkPause(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/markets/bulk-cancel:
 *   post:
 *     summary: Cancel multiple markets (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [marketIds]
 *             properties:
 *               marketIds:
 *                 type: array
 *                 items:
 *                   type: string
 *     responses:
 *       200:
 *         description: Markets cancelled
 *       401:
 *         description: Unauthorized
 */
router.post('/markets/bulk-cancel', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await bulkCancel(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/markets/bulk-update:
 *   post:
 *     summary: Update multiple markets in a single request (admin only)
 *     description: >
 *       Updates up to 50 markets at once. Supported fields: fee_bps,
 *       lock_before_secs, scheduled_at, venue, status. Status transitions
 *       are validated against the market state machine.
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [updates]
 *             properties:
 *               updates:
 *                 type: array
 *                 maxItems: 50
 *                 items:
 *                   type: object
 *                   required: [market_id]
 *                   properties:
 *                     market_id:
 *                       type: string
 *                     fee_bps:
 *                       type: integer
 *                       minimum: 0
 *                       maximum: 1000
 *                     lock_before_secs:
 *                       type: integer
 *                       minimum: 60
 *                       maximum: 86400
 *                     scheduled_at:
 *                       type: string
 *                       format: date-time
 *                     venue:
 *                       type: string
 *                       maxLength: 100
 *                     status:
 *                       type: string
 *                       enum: [open, locked, cancelled]
 *     responses:
 *       200:
 *         description: Bulk update result with succeeded/failed arrays
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 succeeded:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id: { type: string }
 *                       updated: { type: array, items: { type: string } }
 *                 failed:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id: { type: string }
 *                       reason: { type: string }
 *       401:
 *         description: Unauthorized
 *       422:
 *         description: Validation error
 */
router.post('/markets/bulk-update', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await bulkUpdate(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/export/users:
 *   get:
 *     summary: Stream users CSV export (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: CSV file stream
 *         content:
 *           text/csv:
 *             schema:
 *               type: string
 *       401:
 *         description: Unauthorized
 */
router.get('/export/users', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adminId = (req as unknown as Record<string, unknown>).userId as string;
    await logExportAudit(adminId, 'users');
    await streamUsersExport(res);
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /admin/export/trades:
 *   get:
 *     summary: Stream trades CSV export (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: from
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: to
 *         schema:
 *           type: string
 *           format: date
 *     responses:
 *       200:
 *         description: CSV file stream
 *         content:
 *           text/csv:
 *             schema:
 *               type: string
 *       401:
 *         description: Unauthorized
 */
router.get('/export/trades', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adminId = (req as unknown as Record<string, unknown>).userId as string;
    const { from, to } = req.query as { from?: string; to?: string };
    await logExportAudit(adminId, 'trades', { from, to });
    await streamTradesExport(res, from, to);
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /admin/export/treasury:
 *   get:
 *     summary: Stream treasury CSV export (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: CSV file stream
 *         content:
 *           text/csv:
 *             schema:
 *               type: string
 *       401:
 *         description: Unauthorized
 */
router.get('/export/treasury', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adminId = (req as unknown as Record<string, unknown>).userId as string;
    await logExportAudit(adminId, 'treasury');
    await streamTreasuryExport(res);
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /admin/export/request:
 *   post:
 *     summary: Queue an async export and email it when ready (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [type, email]
 *             properties:
 *               type:
 *                 type: string
 *                 enum: [trades]
 *               email:
 *                 type: string
 *                 format: email
 *               from:
 *                 type: string
 *                 format: date
 *               to:
 *                 type: string
 *                 format: date
 *     responses:
 *       202:
 *         description: Export queued
 *       400:
 *         description: Invalid request
 *       401:
 *         description: Unauthorized
 */
router.post('/export/request', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adminId = (req as unknown as Record<string, unknown>).userId as string;
    const { type, from, to, email } = req.body as { type: string; from?: string; to?: string; email: string };

    if (!email || typeof email !== 'string') throw new AppError(400, 'email is required');
    if (type !== 'trades') throw new AppError(400, 'type must be "trades"');

    await logExportAudit(adminId, `async:${type}`, { from, to, email });

    // Respond immediately; build + send in background
    res.status(202).json({ message: 'Export queued. You will receive an email when ready.' });

    setImmediate(async () => {
      try {
        const csv = await buildTradesCsv(from, to);
        await sendExportReadyEmail(email, type, csv);
      } catch (err) {
        // Background failure — already responded 202, just log
        const { logger } = await import('../utils/logger');
        logger.error({ msg: 'Async export failed', err });
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /admin/oracle/refresh-whitelist:
 *   post:
 *     summary: Force-flush the oracle whitelist Redis cache (admin only)
 *     description: >
 *       Deletes the cached oracle whitelist from Redis so the next
 *       verification call re-reads ORACLE_WHITELIST env var and repopulates
 *       the cache. Use this immediately after removing a compromised oracle
 *       from the env config so all instances propagate the change within
 *       one TTL cycle.
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Cache flushed successfully
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Redis error
 */
router.post('/oracle/refresh-whitelist', requireAdmin, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await flushOracleWhitelistCache();
    res.json({ message: 'Oracle whitelist cache flushed. New whitelist will be loaded on next verification.' });
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /admin/security/training/schedules:
 *   post:
 *     summary: Create a quarterly security awareness training schedule (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [quarter, year, topics]
 *             properties:
 *               quarter:
 *                 type: integer
 *                 enum: [1, 2, 3, 4]
 *               year:
 *                 type: integer
 *               topics:
 *                 type: array
 *                 items:
 *                   type: string
 *                   enum: [phishing, social_engineering, secure_coding, incident_response]
 *               dueAt:
 *                 type: string
 *                 format: date-time
 *     responses:
 *       201:
 *         description: Training schedule created
 *       400:
 *         description: Invalid request
 *       401:
 *         description: Unauthorized
 */
router.post('/security/training/schedules', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await scheduleTraining(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/security/training/schedules:
 *   get:
 *     summary: List security awareness training schedules (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of training schedules
 *       401:
 *         description: Unauthorized
 */
router.get('/security/training/schedules', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await listTrainingSchedules(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/security/training/completions:
 *   post:
 *     summary: Record a user's training completion (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [scheduleId, userId, passed]
 *             properties:
 *               scheduleId:
 *                 type: string
 *               userId:
 *                 type: string
 *               passed:
 *                 type: boolean
 *               score:
 *                 type: number
 *     responses:
 *       201:
 *         description: Completion recorded
 *       400:
 *         description: Invalid request
 *       401:
 *         description: Unauthorized
 */
router.post('/security/training/completions', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await recordTrainingCompletion(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/security/training/completions/report:
 *   get:
 *     summary: Get training completion and knowledge test pass-rate report (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Completion and pass-rate report
 *       401:
 *         description: Unauthorized
 */
router.get('/security/training/completions/report', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await getTrainingCompletionReport(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/security/training/knowledge-tests/pass-rate:
 *   get:
 *     summary: Get security knowledge test pass rate (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Pass-rate metrics
 *       401:
 *         description: Unauthorized
 */
router.get('/security/training/knowledge-tests/pass-rate', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await getKnowledgeTestPassRate(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/security/phishing/simulations:
 *   post:
 *     summary: Launch a simulated phishing campaign (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, templateId]
 *             properties:
 *               name:
 *                 type: string
 *               templateId:
 *                 type: string
 *               targetUserIds:
 *                 type: array
 *                 items:
 *                   type: string
 *     responses:
 *       201:
 *         description: Simulation launched
 *       400:
 *         description: Invalid request
 *       401:
 *         description: Unauthorized
 */
router.post('/security/phishing/simulations', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await launchPhishingSimulation(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/security/phishing/simulations:
 *   get:
 *     summary: List simulated phishing campaigns (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of simulations
 *       401:
 *         description: Unauthorized
 */
router.get('/security/phishing/simulations', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await listPhishingSimulations(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/security/phishing/simulations/{simulationId}/results:
 *   get:
 *     summary: Get results for a simulated phishing campaign (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: simulationId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Simulation results
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Simulation not found
 */
router.get('/security/phishing/simulations/:simulationId/results', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await getPhishingSimulationResults(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/security/pentest/runs:
 *   post:
 *     summary: Trigger a penetration test run (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [scope]
 *             properties:
 *               scope:
 *                 type: array
 *                 items:
 *                   type: string
 *                   enum: [network, applications, infrastructure, social_engineering]
 *               scheduledFor:
 *                 type: string
 *                 format: date-time
 *     responses:
 *       202:
 *         description: Pentest run queued
 *       400:
 *         description: Invalid request
 *       401:
 *         description: Unauthorized
 */
router.post('/security/pentest/runs', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await triggerPentestRun(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/security/pentest/runs:
 *   get:
 *     summary: List penetration test runs (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of pentest runs
 *       401:
 *         description: Unauthorized
 */
router.get('/security/pentest/runs', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await listPentestRuns(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/security/pentest/findings:
 *   get:
 *     summary: List penetration test findings (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: runId
 *         schema:
 *           type: string
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [open, in_progress, remediated, accepted_risk]
 *     responses:
 *       200:
 *         description: List of findings
 *       401:
 *         description: Unauthorized
 */
router.get('/security/pentest/findings', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await listPentestFindings(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/security/pentest/findings/{findingId}/remediation:
 *   patch:
 *     summary: Update remediation status of a pentest finding (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: findingId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [open, in_progress, remediated, accepted_risk]
 *               notes:
 *                 type: string
 *     responses:
 *       200:
 *         description: Remediation status updated
 *       400:
 *         description: Invalid request
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Finding not found
 */
router.patch('/security/pentest/findings/:findingId/remediation', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await updateFindingRemediation(req, res); } catch (err) { next(err); }
});

/**
 * @swagger
 * /admin/security/pentest/runs/{runId}/report:
 *   get:
 *     summary: Generate a penetration test report (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: runId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Pentest report
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Run not found
 */
router.get('/security/pentest/runs/:runId/report', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try { await generatePentestReport(req, res); } catch (err) { next(err); }
});

export default router;
