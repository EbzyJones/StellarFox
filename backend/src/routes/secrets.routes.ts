/**
 * Secrets Management Routes
 * Endpoints for managing encrypted secrets
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import * as secretsService from '../services/secrets.service';
import * as keyManagementService from '../services/keyManagement.service';
import { AppError } from '../utils/AppError';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/abac.middleware';
import { validateBody } from '../api/middleware/validate';
import { logger } from '../utils/logger';
import { auditService } from '../services/audit.service';

const router = Router();

// Schemas
const createSecretSchema = z.object({
  name: z.string().min(1).max(255),
  type: z.enum(['api_key', 'database_url', 'token', 'custom']),
  value: z.string().min(1),
  rotationInterval: z.number().int().positive().optional(),
  expiresAt: z.string().datetime().optional(),
});

const rotateSecretSchema = z.object({
  secretId: z.string().min(1),
  newValue: z.string().min(1),
  reason: z.string().optional(),
});

const deleteSecretSchema = z.object({
  secretId: z.string().min(1),
});

const revokeSecretSchema = z.object({
  secretId: z.string().min(1),
  reason: z.string().optional(),
});

/**
 * Emit an immutable audit event for every API key / credential operation.
 * Never includes secret material in the event payload.
 */
async function emitSecretAuditEvent(
  req: Request,
  action: string,
  outcome: 'success' | 'failure',
  metadata: Record<string, unknown>,
): Promise<void> {
  try {
    await auditService.logEvent({
      category: 'api_key_operation',
      action,
      outcome,
      actorId: (req as any).userId,
      actorType: 'user',
      resourceType: 'secret',
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
      requestId: (req as any).requestId,
      metadata,
    });
  } catch (auditError) {
    // Audit failures must be visible but must not leak secret material.
    logger.error('Failed to emit secret audit event', {
      action,
      error: auditError instanceof Error ? auditError.message : 'unknown',
    });
  }
}

/**
 * @swagger
 * tags:
 *   name: Secrets
 *   description: Encrypted Secrets Management
 */

/**
 * POST /secrets/create
 * Create a new encrypted secret (admin only)
 */
router.post(
  '/create',
  requireAuth,
  requireAdmin,
  validateBody(createSecretSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const { name, type, value, rotationInterval, expiresAt } = req.body;

      // Encrypt the secret value at rest using the KEK/DEK key hierarchy
      // before it is persisted. Plaintext is never stored or returned.
      const encrypted = await keyManagementService.encryptSecret(value, {
        purpose: 'secret_at_rest',
        secretType: type,
        ownerId: userId,
      });

      const secret = await secretsService.createSecret(
        name,
        type,
        encrypted.ciphertext,
        userId,
        rotationInterval,
        expiresAt ? new Date(expiresAt) : undefined,
        {
          keyId: encrypted.keyId,
          algorithm: encrypted.algorithm,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
        },
      );

      await emitSecretAuditEvent(req, 'secret.create', 'success', {
        secretId: secret.id,
        name: secret.name,
        type: secret.type,
        keyId: encrypted.keyId,
      });

      res.status(201).json({
        id: secret.id,
        name: secret.name,
        type: secret.type,
        rotationInterval: secret.rotationInterval,
        nextRotationAt: secret.nextRotationAt,
        expiresAt: secret.expiresAt,
        message: 'Secret created successfully',
      });
    } catch (error) {
      await emitSecretAuditEvent(req, 'secret.create', 'failure', {
        name: req.body?.name,
        type: req.body?.type,
        error: error instanceof Error ? error.message : 'unknown',
      });
      next(error);
    }
  },
);

/**
 * GET /secrets/:identifier
 * Retrieve a secret by ID or name (admin only)
 */
router.get(
  '/:identifier',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const { identifier } = req.params;

      const secret = await secretsService.getSecretMetadata(identifier, userId);

      if (!secret) {
        await emitSecretAuditEvent(req, 'secret.read_metadata', 'failure', {
          identifier,
          error: 'not_found',
        });
        throw new AppError(404, 'Secret not found');
      }

      // Plaintext secret values are never returned over the API.
      // Consumers must resolve secrets server-side via the key management service.
      await emitSecretAuditEvent(req, 'secret.read_metadata', 'success', {
        secretId: secret.id,
        name: secret.name,
        type: secret.type,
      });

      res.json({
        id: secret.id,
        name: secret.name,
        type: secret.type,
        rotationInterval: secret.rotationInterval,
        nextRotationAt: secret.nextRotationAt,
        expiresAt: secret.expiresAt,
        createdAt: secret.createdAt,
        updatedAt: secret.updatedAt,
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * POST /secrets/rotate
 * Rotate a secret (admin only)
 */
router.post(
  '/rotate',
  requireAuth,
  requireAdmin,
  validateBody(rotateSecretSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const { secretId, newValue, reason } = req.body;

      // Re-encrypt the new value under the current active DEK.
      const encrypted = await keyManagementService.encryptSecret(newValue, {
        purpose: 'secret_at_rest',
        secretId,
        ownerId: userId,
      });

      const rotation = await secretsService.rotateSecret(
        secretId,
        encrypted.ciphertext,
        userId,
        reason || 'manual_rotation',
        {
          keyId: encrypted.keyId,
          algorithm: encrypted.algorithm,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
        },
      );

      await emitSecretAuditEvent(req, 'secret.rotate', 'success', {
        secretId: rotation.secretId,
        rotationId: rotation.id,
        reason: reason || 'manual_rotation',
        keyId: encrypted.keyId,
      });

      res.json({
        rotationId: rotation.id,
        secretId: rotation.secretId,
        rotatedAt: rotation.rotatedAt,
        status: rotation.status,
        message: 'Secret rotated successfully',
      });
    } catch (error) {
      await emitSecretAuditEvent(req, 'secret.rotate', 'failure', {
        secretId: req.body?.secretId,
        reason: req.body?.reason || 'manual_rotation',
        error: error instanceof Error ? error.message : 'unknown',
      });
      next(error);
    }
  },
);

/**
 * POST /secrets/delete
 * Delete/archive a secret (admin only)
 */
router.post(
  '/delete',
  requireAuth,
  requireAdmin,
  validateBody(deleteSecretSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const { secretId } = req.body;

      await secretsService.deleteSecret(secretId, userId);

      await emitSecretAuditEvent(req, 'secret.revoke', 'success', {
        secretId,
      });

      res.json({ message: 'Secret deleted successfully' });
    } catch (error) {
      await emitSecretAuditEvent(req, 'secret.revoke', 'failure', {
        secretId: req.body?.secretId,
        error: error instanceof Error ? error.message : 'unknown',
      });
      next(error);
    }
  },
);

/**
 * POST /secrets/revoke
 * Revoke an API key / credential (admin only)
 */
router.post(
  '/revoke',
  requireAuth,
  requireAdmin,
  validateBody(revokeSecretSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;
      const { secretId, reason } = req.body;

      await secretsService.revokeSecret(secretId, userId, reason || 'manual_revocation');

      await emitSecretAuditEvent(req, 'secret.revoke', 'success', {
        secretId,
        reason: reason || 'manual_revocation',
      });

      res.json({ message: 'Secret revoked successfully' });
    } catch (error) {
      await emitSecretAuditEvent(req, 'secret.revoke', 'failure', {
        secretId: req.body?.secretId,
        reason: req.body?.reason || 'manual_revocation',
        error: error instanceof Error ? error.message : 'unknown',
      });
      next(error);
    }
  },
);

/**
 * GET /secrets
 * List all secrets (admin only, without values)
 */
router.get(
  '/',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).userId;

      const secrets = await secretsService.listSecrets(userId);

      // Ensure no secret material is ever included in list responses.
      const sanitized = secrets.map((secret: any) => ({
        id: secret.id,
        name: secret.name,
        type: secret.type,
        rotationInterval: secret.rotationInterval,
        nextRotationAt: secret.nextRotationAt,
        expiresAt: secret.expiresAt,
        createdAt: secret.createdAt,
        updatedAt: secret.updatedAt,
      }));

      await emitSecretAuditEvent(req, 'secret.list', 'success', {
        count: sanitized.length,
      });

      res.json({ secrets: sanitized });
    } catch (error) {
      await emitSecretAuditEvent(req, 'secret.list', 'failure', {
        error: error instanceof Error ? error.message : 'unknown',
      });
      next(error);
    }
  },
);

/**
 * GET /secrets/:secretId/audit-log
 * Get audit log for a secret (admin only)
 */
router.get(
  '/:secretId/audit-log',
  requireAuth,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { secretId } = req.params;
      const limit = parseInt((req.query.limit as string) || '50');

      const auditLog = await secretsService.getSecretAuditLog(secretId, Math.min(limit, 500));

      await emitSecretAuditEvent(req, 'secret.read_audit_log', 'success', {
        secretId,
        limit: Math.min(limit, 500),
      });

      res.json({ auditLog });
    } catch (error) {
      await emitSecretAuditEvent(req, 'secret.read_audit_log', 'failure', {
        secretId: req.params?.secretId,
        error: error instanceof Error ? error.message : 'unknown',
      });
      next(error);
    }
  },
);

export default router;
