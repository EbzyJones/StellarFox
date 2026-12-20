import { Router, Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';
import { flagDispute, investigateDispute, cancelMarket, resolveDispute, listDisputes, processRefunds, bulkPause, bulkCancel, bulkUpdate, deleteMarket } from '../api/controllers/AdminController';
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
import { auditService } from '../services/audit.service';
import { AuditAction, AuditCategory, AuditOutcome } from '../types/audit.types';

const router = Router();

/**
 * Emit an immutable audit event for an admin action. Never throws so that
 * audit failures cannot break the underlying admin operation.
 */
async function recordAdminAudit(
  req: Request,
  action: AuditAction,
  resourceType: string,
  resourceId: string | undefined,
  metadata: Record<string, unknown> = {},
  outcome: AuditOutcome = AuditOutcome.SUCCESS,
): Promise<void> {
  try {
    const actorId = (req as unknown as Record<string, unknown>).userId as string | undefined;
    await auditService.log({
      category: AuditCategory.ADMIN_ACTION,
      action,
      outcome,
      actorId: actorId ?? 'unknown',
      actorType: 'admin',
      resourceType,
      resourceId,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
      requestId: (req as unknown as Record<string, unknown>).requestId as string | undefined,
      metadata,
    });
  } catch {
    // Audit logging must never break the request path.
  }
}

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
router.delete('/markets/:market_id', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await recordAdminAudit(req, AuditAction.MARKET_DELETE, 'market', req.params.market_id);
    await deleteMarket(req, res);
  } catch (err) {
    await recordAdminAudit(req, AuditAction.MARKET_DELETE, 'market', req.params.market_id, { error: (err as Error).message }, AuditOutcome.FAILURE);
    next(err);
  }
});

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
    await recordAdminAudit(req, AuditAction.DISPUTE_LIST, 'dispute', undefined, { query: req.query });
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
    await recordAdminAudit(req, AuditAction.DISPUTE_FLAG, 'market', req.params.market_id);
    await flagDispute(req, res);
  } catch (err) {
    await recordAdminAudit(req, AuditAction.DISPUTE_FLAG, 'market', req.params.market_id, { error: (err as Error).message }, AuditOutcome.FAILURE);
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
    await recordAdminAudit(req, AuditAction.DISPUTE_INVESTIGATE, 'market', req.params.market_id);
    await investigateDispute(req, res);
  } catch (err) {
    await recordAdminAudit(req, AuditAction.DISPUTE_INVESTIGATE, 'market', req.params.market_id, { error: (err as Error).message }, AuditOutcome.FAILURE);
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
    await recordAdminAudit(req, AuditAction.MARKET_REFUNDS_PROCESS, 'market', req.params.market_id);
    await processRefunds(req, res);
  } catch (err) {
    await recordAdminAudit(req, AuditAction.MARKET_REFUNDS_PROCESS, 'market', req.params.market_id, { error: (err as Error).message }, AuditOutcome.FAILURE);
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
    const { action, newWinningOutcome } = (req.body ?? {}) as { action?: string; newWinningOutcome?: number };
    await recordAdminAudit(req, AuditAction.DISPUTE_RESOLVE, 'market', req.params.market_id, { action, newWinningOutcome });
    await resolveDispute(req, res);
  } catch (err) {
    await recordAdminAudit(req, AuditAction.DISPUTE_RESOLVE, 'market', req.params.market_id, { error: (err as Error).message }, AuditOutcome.FAILURE);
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
    await recordAdminAudit(req, AuditAction.MARKET_CANCEL, 'market', req.params.market_id);
    await cancelMarket(req, res);
  } catch (err) {
    await recordAdminAudit(req, AuditAction.MARKET_CANCEL, 'market', req.params.market_id, { error: (err as Error).message }, AuditOutcome.FAILURE);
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
  try {
    const { marketIds } = (req.body ?? {}) as { marketIds?: string[] };
    await recordAdminAudit(req, AuditAction.MARKET_BULK_PAUSE, 'market', undefined, { marketIds });
    await bulkPause(req, res);
  } catch (err) {
    await recordAdminAudit(req, AuditAction.MARKET_BULK_PAUSE, 'market', undefined, { error: (err as Error).message }, AuditOutcome.FAILURE);
    next(err);
  }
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
  try {
    const { marketIds } = (req.body ?? {}) as { marketIds?: string[] };
    await recordAdminAudit(req, AuditAction.MARKET_BULK_CANCEL, 'market', undefined, { marketIds });
    await bulkCancel(req, res);
  } catch (err) {
    await recordAdminAudit(req, AuditAction.MARKET_BULK_CANCEL, 'market', undefined, { error: (err as Error).message }, AuditOutcome.FAILURE);
    next(err);
  }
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
  try {
    const { updates } = (req.body ?? {}) as { updates?: Array<{ market_id?: string }> };
    await recordAdminAudit(req, AuditAction.MARKET_BULK_UPDATE, 'market', undefined, {
      marketIds: Array.isArray(updates) ? updates.map((u) => u.market_id) : undefined,
    });
    await bulkUpdate(req, res);
  } catch (err) {
    await recordAdminAudit(req, AuditAction.MARKET_BULK_UPDATE, 'market', undefined, { error: (err as Error).message }, AuditOutcome.FAILURE);
    next(err);
  }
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
    await recordAdminAudit(req, AuditAction.DATA_EXPORT, 'export', 'users');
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
    await recordAdminAudit(req, AuditAction.DATA_EXPORT, 'export', 'trades', { from, to });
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
    await recordAdminAudit(req, AuditAction.DATA_EXPORT, 'export', 'treasury');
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
    await recordAdminAudit(req, AuditAction.DATA_EXPORT, 'export', `async:${type}`, { from, to, email });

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
router.post('/oracle/refresh-whitelist', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await recordAdminAudit(req, AuditAction.POLICY_CHANGE, 'oracle_whitelist', 'cache');
    await flushOracleWhitelistCache();
    res.json({ message: 'Oracle whitelist cache flushed. New whitelist will be loaded on next verification.' });
  } catch (err) {
    await recordAdminAudit(req, AuditAction.POLICY_CHANGE, 'oracle_whitelist', 'cache', { error: (err as Error).message }, AuditOutcome.FAILURE);
    next(err);
  }
});

/**
 * @swagger
 * /admin/audit-logs:
 *   get:
 *     summary: Query immutable audit logs (admin only)
 *     description: >
 *       Supports filtering by category, action, actor, resource, outcome and
 *       time range, with cursor/offset pagination. Backed by the audit query
 *       service which is indexed for sub-second queries over a one-year window.
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: category
 *         schema:
 *           type: string
 *       - in: query
 *         name: action
 *         schema:
 *           type: string
 *       - in: query
 *         name: actorId
 *         schema:
 *           type: string
 *       - in: query
 *         name: resourceType
 *         schema:
 *           type: string
 *       - in: query
 *         name: resourceId
 *         schema:
 *           type: string
 *       - in: query
 *         name: outcome
 *         schema:
 *           type: string
 *       - in: query
 *         name: from
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: to
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 200
 *       - in: query
 *         name: offset
 *         schema:
 *           type: integer
 *           minimum: 0
 *     responses:
 *       200:
 *         description: Paginated audit log entries
 *       400:
 *         description: Invalid query parameters
 *       401:
 *         description: Unauthorized
 */
router.get('/audit-logs', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = req.query as Record<string, string | undefined>;
    const limitRaw = q.limit !== undefined ? Number(q.limit) : 50;
    const offsetRaw = q.offset !== undefined ? Number(q.offset) : 0;

    if (!Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > 200) {
      throw new AppError(400, 'limit must be an integer between 1 and 200');
    }
    if (!Number.isInteger(offsetRaw) || offsetRaw < 0) {
      throw new AppError(400, 'offset must be a non-negative integer');
    }

    const from = q.from ? new Date(q.from) : undefined;
    const to = q.to ? new Date(q.to) : undefined;
    if (from && Number.isNaN(from.getTime())) throw new AppError(400, 'from must be a valid ISO date');
    if (to && Number.isNaN(to.getTime())) throw new AppError(400, 'to must be a valid ISO date');

    const result = await auditService.query({
      category: q.category as AuditCategory | undefined,
      action: q.action as AuditAction | undefined,
      actorId: q.actorId,
      resourceType: q.resourceType,
      resourceId: q.resourceId,
      outcome: q.outcome as AuditOutcome | undefined,
      from,
      to,
      limit: limitRaw,
      offset: offsetRaw,
    });

    res.json({
      entries: result.entries,
      total: result.total,
      limit: limitRaw,
      offset: offsetRaw,
      hasMore: offsetRaw + result.entries.length < result.total,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /admin/audit-logs/{id}:
 *   get:
 *     summary: Fetch a single audit log entry by id (admin only)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Audit log entry
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Entry not found
 */
router.get('/audit-logs/:id', requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const entry = await auditService.getById(req.params.id);
    if (!entry) throw new AppError(404, 'Audit log entry not found');
    res.json(entry);
  } catch (err) {
    next(err);
  }
});

export default router;
