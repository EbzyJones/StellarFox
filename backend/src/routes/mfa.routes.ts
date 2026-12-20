/**
 * MFA Routes
 * Endpoints for managing multi-factor authentication
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import * as mfaService from '../services/mfa.service';
import * as authService from '../services/auth.service';
import { AppError } from '../utils/AppError';
import { requireAuth } from '../middleware/auth.middleware';
import { validateBody } from '../api/middleware/validate';
import { logger } from '../utils/logger';
import { auditService } from '../services/audit.service';

const router = Router();

// Schemas
const registerMFASchema = z.object({
  type: z.enum(['totp', 'sms', 'email', 'biometric']),
  metadata: z.record(z.any()).optional(),
  phoneNumber: z.string().min(5).max(32).optional(),
});

const verifyMFASchema = z.object({
  credentialId: z.string().min(1),
  code: z.string().min(4).max(10),
});

const disableMFASchema = z.object({
  credentialId: z.string().min(1),
});

const regenerateBackupCodesSchema = z.object({
  code: z.string().min(4).max(10),
});

/**
 * Emit an audit event for every MFA operation.
 * Failures to write the audit log must never break the request path,
 * but they are surfaced to the logger for alerting.
 */
async function recordMfaAudit(
  req: Request,
  action: string,
  outcome: 'success' | 'failure',
  details: Record<string, unknown> = {},
): Promise<void> {
  try {
    await auditService.log({
      category: 'authentication',
      action: `mfa.${action}`,
      outcome,
      actorId: (req as any).userId,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
      metadata: details,
    });
  } catch (auditError) {
    logger.error('Failed to write MFA audit event', {
      action,
      error: auditError instanceof Error ? auditError.message : String(auditError),
    });
  }
}

/**
 * @swagger
 * tags:
 *   name: MFA
 *   description: Multi-Factor Authentication
 */

/**
 * POST /mfa/register
 * Register a new MFA credential
 */
router.post(
  '/register',
  requireAuth,
  validateBody(registerMFASchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const { type, metadata, phoneNumber } = req.body;

      if (type === 'biometric') {
        throw new AppError(
          'Biometric factors must be enrolled through the WebAuthn endpoints',
          400,
        );
      }

      if (type === 'sms' && !phoneNumber) {
        throw new AppError('phoneNumber is required for SMS MFA enrollment', 400);
      }

      // Delegate to the unified auth service MFA providers
      const enrollment = await authService.enrollMfaFactor(userId, {
        type,
        phoneNumber,
        email: (req as any).email,
        metadata,
      });

      await recordMfaAudit(req, 'enroll', 'success', {
        factorType: type,
        credentialId: enrollment.credentialId,
      });

      res.status(201).json({
        credentialId: enrollment.credentialId,
        type,
        secret: enrollment.secret,
        qrCode: enrollment.qrCode,
        message: 'MFA factor enrolled. Complete verification to enable.',
      });
    } catch (error) {
      await recordMfaAudit(req, 'enroll', 'failure', {
        factorType: req.body?.type,
        reason: error instanceof Error ? error.message : 'unknown',
      });
      next(error);
    }
  },
);

/**
 * POST /mfa/verify
 * Verify and enable an MFA credential
 */
router.post(
  '/verify',
  requireAuth,
  validateBody(verifyMFASchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const { credentialId, code } = req.body;

      const result = await authService.verifyMfaFactor(userId, credentialId, code);

      if (!result.verified) {
        await recordMfaAudit(req, 'verify', 'failure', { credentialId });
        throw new AppError('Invalid MFA verification code', 401);
      }

      await recordMfaAudit(req, 'verify', 'success', { credentialId });

      res.json({
        verified: true,
        backupCodes: result.backupCodes,
        message: 'MFA credential verified and enabled',
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /mfa/backup-codes/regenerate
 * Regenerate backup codes (requires a valid MFA code)
 */
router.post(
  '/backup-codes/regenerate',
  requireAuth,
  validateBody(regenerateBackupCodesSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const { code } = req.body;

      const backupCodes = await authService.regenerateMfaBackupCodes(userId, code);

      await recordMfaAudit(req, 'backup_codes.regenerate', 'success', {
        count: backupCodes.length,
      });

      res.json({ backupCodes });
    } catch (error) {
      await recordMfaAudit(req, 'backup_codes.regenerate', 'failure', {
        reason: error instanceof Error ? error.message : 'unknown',
      });
      next(error);
    }
  },
);

/**
 * POST /mfa/disable
 * Disable an MFA credential
 */
router.post(
  '/disable',
  requireAuth,
  validateBody(disableMFASchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const { credentialId } = req.body;

      await authService.removeMfaFactor(userId, credentialId);

      await recordMfaAudit(req, 'remove', 'success', { credentialId });

      res.json({ message: 'MFA credential disabled' });
    } catch (error) {
      await recordMfaAudit(req, 'remove', 'failure', {
        credentialId: req.body?.credentialId,
        reason: error instanceof Error ? error.message : 'unknown',
      });
      next(error);
    }
  },
);

/**
 * GET /mfa/credentials
 * Get all enabled MFA credentials for current user
 */
router.get(
  '/credentials',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;

      const credentials = await mfaService.getEnabledMFACredentials(userId);

      res.json({
        credentials: credentials.map((c) => ({
          id: c.id,
          type: c.type,
          isVerified: c.isVerified,
          isEnabled: c.isEnabled,
          createdAt: c.createdAt,
          lastUsedAt: c.lastUsedAt,
        })),
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * GET /mfa/audit-log
 * Get MFA audit log for current user
 */
router.get(
  '/audit-log',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const limit = parseInt((req.query.limit as string) || '50');

      const auditLog = await mfaService.getMFAAuditLog(userId, Math.min(limit, 500));

      res.json({ auditLog });
    } catch (error) {
      next(error);
    }
  },
);

export default router;
