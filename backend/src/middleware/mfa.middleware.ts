/**
 * MFA Middleware
 * Enforces multi-factor authentication for protected endpoints
 */

import type { Request, Response, NextFunction } from 'express';
import * as mfaService from '../services/mfa.service';
import * as authService from '../services/auth.service';
import { auditService } from '../services/audit.service';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';

export interface MFARequest extends Request {
  mfaVerified?: boolean;
  mfaChallenge?: mfaService.MFAChallenge;
  mfaStepUp?: boolean;
}

const STEP_UP_HEADER = 'x-mfa-step-up';
const STEP_UP_WINDOW_MS = 5 * 60 * 1000;
=======

/**
 * Require MFA verification
 * Checks if user has MFA enabled and verified
 */
export async function requireMFA(
  req: MFARequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = (req as any).userId;
    if (!userId) {
      throw new AppError(401, 'Authentication required');
    }

    // Get enabled MFA credentials
    const credentials = await mfaService.getEnabledMFACredentials(userId);

    if (credentials.length === 0) {
      // No MFA enabled, proceed
      next();
      return;
    }

    // Determine MFA completion from the unified auth service state
    const sessionId = (req as any).sessionId as string | undefined;
    const authState = await authService.getMFAState(userId, sessionId);
    const stepUpRequired = req.headers[STEP_UP_HEADER] === 'true';

    if (authState.mfaVerified && !stepUpRequired) {
      req.mfaVerified = true;
      next();
      return;
    }

    if (stepUpRequired && authState.mfaVerifiedAt) {
      const age = Date.now() - authState.mfaVerifiedAt;
      if (age <= STEP_UP_WINDOW_MS) {
        req.mfaVerified = true;
        req.mfaStepUp = true;
        next();
        return;
      }
    }

    // Check for MFA challenge in progress
    const challengeId = req.headers['x-mfa-challenge'] as string;
    if (challengeId) {
      // Verify challenge code
      const code = req.headers['x-mfa-code'] as string;
      if (!code) {
        throw new AppError(400, 'MFA code required');
      }

      try {
        await mfaService.verifyMFAChallenge(challengeId, code);
        await authService.markMFAVerified(userId, sessionId);
        req.mfaVerified = true;
        req.mfaStepUp = stepUpRequired;

        await auditService.log({
          action: 'mfa.verification.succeeded',
          actorId: userId,
          resource: 'mfa_challenge',
          resourceId: challengeId,
          metadata: { stepUp: stepUpRequired, sessionId },
          ip: req.ip,
          userAgent: req.headers['user-agent'],
        });

        next();
        return;
      } catch (error) {
        logger.warn({ msg: 'MFA verification failed', userId, error });

        await auditService.log({
          action: 'mfa.verification.failed',
          actorId: userId,
          resource: 'mfa_challenge',
          resourceId: challengeId,
          metadata: { stepUp: stepUpRequired, sessionId, reason: (error as Error).message },
          ip: req.ip,
          userAgent: req.headers['user-agent'],
          severity: 'warning',
        });

        throw error;
      }
    }

    // Create new MFA challenge
    // Prefer TOTP if available, otherwise email
    const type = credentials.some((c) => c.type === 'totp') ? 'totp' : 'email';
    const challenge = await mfaService.createMFAChallenge(userId, type);

    await auditService.log({
      action: 'mfa.challenge.created',
      actorId: userId,
      resource: 'mfa_challenge',
      resourceId: challenge.challengeId,
      metadata: { type, stepUp: stepUpRequired, sessionId },
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.status(403).json({
      error: stepUpRequired ? 'MFA_STEP_UP_REQUIRED' : 'MFA_REQUIRED',
      message: stepUpRequired
        ? 'Step-up multi-factor authentication required'
        : 'Multi-factor authentication required',
      challengeId: challenge.challengeId,
      type,
      expiresIn: challenge.expiresAt - Date.now(),
    });
  } catch (error) {
    if (error instanceof AppError) {
      res.status(error.statusCode).json({ error: error.message });
    } else {
      logger.error({ msg: 'MFA middleware error', error });
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}

/**
 * Optional MFA verification
 * Allows requests with or without MFA, but marks MFA status
 */
export async function optionalMFA(
  req: MFARequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = (req as any).userId;
    if (!userId) {
      next();
      return;
    }

    // Check if user has MFA enabled
    const credentials = await mfaService.getEnabledMFACredentials(userId);
    if (credentials.length === 0) {
      req.mfaVerified = true;
      next();
      return;
    }

    const sessionId = (req as any).sessionId as string | undefined;
    const authState = await authService.getMFAState(userId, sessionId);
    req.mfaVerified = !!authState.mfaVerified;

    next();
  } catch (error) {
    logger.error({ msg: 'Optional MFA middleware error', error });
    next();
  }
}
