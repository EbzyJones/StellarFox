// ============================================================
// BANKERCHANGER — REST Endpoint Group 1: Auth & Identity
// Addresses Issue #429 — REST Endpoint Robustness & Validation
// ============================================================

import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import {
  registerUserGroup1BodySchema,
  loginUserGroup1BodySchema,
  refreshTokenGroup1BodySchema,
  mfaSetupGroup1BodySchema,
  mfaVerifyGroup1BodySchema,
  requestPasswordResetGroup1BodySchema,
  confirmPasswordResetGroup1BodySchema,
  revokeSessionGroup1ParamsSchema,
  listSessionsGroup1QuerySchema,
} from '../schemas/authGroup1.schemas';
import { validateBody, validateParams, validateQuery } from '../api/middleware/validate';
import { requireAuth } from '../middleware/auth.middleware';
import { rateLimit } from '../middleware/rate-limit.middleware';
import { AppError } from '../utils/AppError';
import { pool } from '../config/db';
import { getEnv } from '../config/env';
import { authService } from '../services/auth.service';
import { auditService } from '../services/audit.service';
import { hashToken } from '../utils/tokenHash';

const router = Router();

// Rate limiters for authentication operations
const authLimiter = rateLimit({ windowMs: 60_000, max: 10, keyBy: 'ip' });
const refreshLimiter = rateLimit({ windowMs: 60_000, max: 30, keyBy: 'ip' });
const passwordResetLimiter = rateLimit({ windowMs: 60_000, max: 5, keyBy: 'ip' });
const mfaLimiter = rateLimit({ windowMs: 60_000, max: 5, keyBy: 'ip' });

/**
 * @swagger
 * tags:
 *   name: Auth Group 1
 *   description: Robust Authentication, MFA, Session Management & Password Recovery (API Group 1)
 */

/**
 * @swagger
 * /api/v2/auth/register:
 *   post:
 *     summary: Register a new user account with strong password requirements
 *     tags: [Auth Group 1]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, username, password]
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *               username:
 *                 type: string
 *                 minLength: 3
 *                 maxLength: 30
 *               password:
 *                 type: string
 *                 format: password
 *               stellar_wallet_address:
 *                 type: string
 *     responses:
 *       201:
 *         description: User registered successfully
 *       409:
 *         description: Email or username already registered
 *       422:
 *         description: Validation error
 */
router.post(
  '/register',
  authLimiter,
  validateBody(registerUserGroup1BodySchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, username, password, stellar_wallet_address } = req.body;
      const normalizedEmail = email.toLowerCase();

      // Check for existing user
      const existing = await pool.query(
        'SELECT id FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $2 LIMIT 1',
        [normalizedEmail, username.toLowerCase()]
      );

      if (existing.rows.length > 0) {
        throw new AppError(409, 'A user with this email or username already exists');
      }

      const saltRounds = 12;
      const passwordHash = await bcrypt.hash(password, saltRounds);

      const insertResult = await pool.query(
        `INSERT INTO users (email, username, password_hash, stellar_address, created_at, updated_at)
         VALUES ($1, $2, $3, $4, NOW(), NOW())
         RETURNING id, email, username, stellar_address, created_at`,
        [normalizedEmail, username, passwordHash, stellar_wallet_address || null]
      );

      const createdUser = insertResult.rows[0];

      await auditService.record({
        eventType: 'auth.register',
        actorId: createdUser.id,
        actorType: 'user',
        targetType: 'user',
        targetId: createdUser.id,
        outcome: 'success',
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? null,
        metadata: { email: normalizedEmail },
      });

      res.status(201).json({
        success: true,
        message: 'User registered successfully',
        data: createdUser,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * @swagger
 * /api/v2/auth/login:
 *   post:
 *     summary: Authenticate user credentials and return JWT tokens or 2FA challenge
 *     tags: [Auth Group 1]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *               password:
 *                 type: string
 *     responses:
 *       200:
 *         description: Successful login or 2FA required
 *       401:
 *         description: Invalid credentials
 *       422:
 *         description: Validation error
 */
router.post(
  '/login',
  authLimiter,
  validateBody(loginUserGroup1BodySchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, password } = req.body;
      const normalizedEmail = email.toLowerCase();

      const userRes = await pool.query(
        `SELECT id, email, username, password_hash, mfa_enabled, session_version, role
         FROM users WHERE LOWER(email) = $1 LIMIT 1`,
        [normalizedEmail]
      );

      if (userRes.rows.length === 0) {
        await auditService.record({
          eventType: 'auth.login',
          actorType: 'anonymous',
          outcome: 'failure',
          ipAddress: req.ip,
          userAgent: req.get('user-agent') ?? null,
          metadata: { email: normalizedEmail, reason: 'unknown_user' },
        });
        throw new AppError(401, 'Invalid email or password');
      }

      const user = userRes.rows[0];
      const valid = await bcrypt.compare(password, user.password_hash);
      if (!valid) {
        await auditService.record({
          eventType: 'auth.login',
          actorId: user.id,
          actorType: 'user',
          targetType: 'user',
          targetId: user.id,
          outcome: 'failure',
          ipAddress: req.ip,
          userAgent: req.get('user-agent') ?? null,
          metadata: { reason: 'invalid_password' },
        });
        throw new AppError(401, 'Invalid email or password');
      }

      const env = getEnv();
      const sessionVersion = user.session_version ?? 0;

      if (user.mfa_enabled) {
        const tempToken = jwt.sign(
          { sub: user.id, type: 'temp_mfa', sv: sessionVersion },
          env.JWT_SECRET,
          { expiresIn: '5m' }
        );

        await auditService.record({
          eventType: 'auth.login.mfa_challenge',
          actorId: user.id,
          actorType: 'user',
          targetType: 'user',
          targetId: user.id,
          outcome: 'success',
          ipAddress: req.ip,
          userAgent: req.get('user-agent') ?? null,
        });

        res.status(200).json({
          success: true,
          requiresMfa: true,
          tempToken,
          message: 'Two-factor authentication required',
        });
        return;
      }

      const tokens = await authService.issueSessionTokens({
        userId: user.id,
        role: user.role || 'user',
        sessionVersion,
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? null,
      });

      await auditService.record({
        eventType: 'auth.login',
        actorId: user.id,
        actorType: 'user',
        targetType: 'user',
        targetId: user.id,
        outcome: 'success',
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? null,
        metadata: { sessionId: tokens.sessionId },
      });

      res.status(200).json({
        success: true,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresIn: 900,
        user: {
          id: user.id,
          email: user.email,
          username: user.username,
          role: user.role || 'user',
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * @swagger
 * /api/v2/auth/refresh:
 *   post:
 *     summary: Exchange a valid refresh token for a new access token
 *     tags: [Auth Group 1]
 */
router.post(
  '/refresh',
  refreshLimiter,
  validateBody(refreshTokenGroup1BodySchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { refreshToken } = req.body;

      const rotated = await authService.rotateRefreshToken({
        refreshToken,
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? null,
      });

      await auditService.record({
        eventType: 'auth.token.refresh',
        actorId: rotated.userId,
        actorType: 'user',
        targetType: 'session',
        targetId: rotated.sessionId,
        outcome: 'success',
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? null,
      });

      res.status(200).json({
        success: true,
        accessToken: rotated.accessToken,
        refreshToken: rotated.refreshToken,
        expiresIn: 900,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * @swagger
 * /api/v2/auth/mfa/setup:
 *   post:
 *     summary: Initialize MFA setup and generate a TOTP secret
 *     tags: [Auth Group 1]
 *     security:
 *       - BearerAuth: []
 */
router.post(
  '/mfa/setup',
  mfaLimiter,
  requireAuth,
  validateBody(mfaSetupGroup1BodySchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = (req as unknown as Record<string, unknown>).userId as string;
      const secret = crypto.randomBytes(20).toString('hex');
      const otpAuthUrl = `otpauth://totp/BANKERCHANGER:${userId}?secret=${secret}&issuer=BANKERCHANGER`;

      await pool.query(
        'UPDATE users SET mfa_secret_pending = $1 WHERE id = $2',
        [secret, userId]
      );

      await auditService.record({
        eventType: 'auth.mfa.setup_initiated',
        actorId: userId,
        actorType: 'user',
        targetType: 'user',
        targetId: userId,
        outcome: 'success',
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? null,
      });

      res.status(200).json({
        success: true,
        secret,
        otpAuthUrl,
        message: 'MFA setup initiated. Verify code to enable.',
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * @swagger
 * /api/v2/auth/mfa/verify:
 *   post:
 *     summary: Verify 6-digit TOTP code and finalize MFA login
 *     tags: [Auth Group 1]
 */
router.post(
  '/mfa/verify',
  mfaLimiter,
  validateBody(mfaVerifyGroup1BodySchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { tempToken, code } = req.body;
      const env = getEnv();

      let payload: jwt.JwtPayload;
      try {
        payload = jwt.verify(tempToken, env.JWT_SECRET) as jwt.JwtPayload;
      } catch {
        throw new AppError(401, 'Invalid or expired temporary MFA token');
      }

      if (payload.type !== 'temp_mfa') {
        throw new AppError(401, 'Invalid token purpose');
      }

      const userId = payload.sub as string;
      const userRes = await pool.query(
        'SELECT id, email, username, session_version, role, mfa_secret, mfa_secret_pending FROM users WHERE id = $1 LIMIT 1',
        [userId]
      );

      if (userRes.rows.length === 0) {
        throw new AppError(401, 'User not found');
      }

      const user = userRes.rows[0];
      // Check 6-digit code format
      if (!/^\d{6}$/.test(code)) {
        throw new AppError(422, 'Invalid MFA code format');
      }

      const verified = await authService.verifyMfaCode({
        userId,
        code,
        secret: user.mfa_secret_pending || user.mfa_secret,
      });

      if (!verified) {
        await auditService.record({
          eventType: 'auth.mfa.verify',
          actorId: user.id,
          actorType: 'user',
          targetType: 'user',
          targetId: user.id,
          outcome: 'failure',
          ipAddress: req.ip,
          userAgent: req.get('user-agent') ?? null,
          metadata: { reason: 'invalid_code' },
        });
        throw new AppError(401, 'Invalid MFA code');
      }

      // If completing pending MFA enrollment, activate it
      if (user.mfa_secret_pending && !user.mfa_secret) {
        await pool.query(
          'UPDATE users SET mfa_secret = mfa_secret_pending, mfa_secret_pending = NULL, mfa_enabled = true WHERE id = $1',
          [userId]
        );
      }

      const sessionVersion = user.session_version ?? 0;
      const tokens = await authService.issueSessionTokens({
        userId: user.id,
        role: user.role || 'user',
        sessionVersion,
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? null,
      });

      await auditService.record({
        eventType: 'auth.mfa.verify',
        actorId: user.id,
        actorType: 'user',
        targetType: 'user',
        targetId: user.id,
        outcome: 'success',
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? null,
        metadata: { sessionId: tokens.sessionId },
      });

      res.status(200).json({
        success: true,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresIn: 900,
        user: {
          id: user.id,
          email: user.email,
          username: user.username,
          role: user.role || 'user',
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * @swagger
 * /api/v2/auth/password/reset-request:
 *   post:
 *     summary: Request password reset instructions via email
 *     tags: [Auth Group 1]
 */
router.post(
  '/password/reset-request',
  passwordResetLimiter,
  validateBody(requestPasswordResetGroup1BodySchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email } = req.body;
      const normalizedEmail = email.toLowerCase();
      const resetToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashToken(resetToken);
      const expiresAt = new Date(Date.now() + 3600_000); // 1 hour

      const updated = await pool.query(
        `UPDATE users
         SET password_reset_token = $1, password_reset_expires_at = $2
         WHERE LOWER(email) = $3
         RETURNING id`,
        [tokenHash, expiresAt, normalizedEmail]
      );

      await auditService.record({
        eventType: 'auth.password.reset_requested',
        actorId: updated.rows[0]?.id ?? null,
        actorType: updated.rows[0] ? 'user' : 'anonymous',
        targetType: 'user',
        targetId: updated.rows[0]?.id ?? null,
        outcome: 'success',
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? null,
        metadata: { email: normalizedEmail, userFound: updated.rows.length > 0 },
      });

      // Return generic 200 response to prevent user enumeration
      res.status(200).json({
        success: true,
        message: 'If the email exists in our records, password reset instructions have been sent',
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * @swagger
 * /api/v2/auth/password/reset-confirm:
 *   post:
 *     summary: Complete password reset with verification token
 *     tags: [Auth Group 1]
 */
router.post(
  '/password/reset-confirm',
  passwordResetLimiter,
  validateBody(confirmPasswordResetGroup1BodySchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { token, newPassword } = req.body;
      const tokenHash = hashToken(token);

      const userRes = await pool.query(
        `SELECT id FROM users
         WHERE password_reset_token = $1 AND password_reset_expires_at > NOW()
         LIMIT 1`,
        [tokenHash]
      );

      if (userRes.rows.length === 0) {
        await auditService.record({
          eventType: 'auth.password.reset_confirmed',
          actorType: 'anonymous',
          outcome: 'failure',
          ipAddress: req.ip,
          userAgent: req.get('user-agent') ?? null,
          metadata: { reason: 'invalid_or_expired_token' },
        });
        throw new AppError(400, 'Invalid or expired password reset token');
      }

      const userId = userRes.rows[0].id;
      const passwordHash = await bcrypt.hash(newPassword, 12);

      // Update password and invalidate all active sessions
      await pool.query(
        `UPDATE users
         SET password_hash = $1,
             password_reset_token = NULL,
             password_reset_expires_at = NULL,
             session_version = COALESCE(session_version, 0) + 1,
             updated_at = NOW()
         WHERE id = $2`,
        [passwordHash, userId]
      );

      await authService.revokeAllSessions(userId, 'password_reset');

      await auditService.record({
        eventType: 'auth.password.reset_confirmed',
        actorId: userId,
        actorType: 'user',
        targetType: 'user',
        targetId: userId,
        outcome: 'success',
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? null,
        metadata: { sessionsRevoked: true },
      });

      res.status(200).json({
        success: true,
        message: 'Password has been reset successfully. Please log in with your new password.',
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * @swagger
 * /api/v2/auth/sessions:
 *   get:
 *     summary: List all active sessions for the authenticated user
 *     tags: [Auth Group 1]
 *     security:
 *       - BearerAuth: []
 */
router.get(
  '/sessions',
  requireAuth,
  validateQuery(listSessionsGroup1QuerySchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = (req as unknown as Record<string, unknown>).userId as string;
      const { page, limit } = req.query as unknown as { page: number; limit: number };
      const offset = (page - 1) * limit;

      const { sessions, total } = await authService.listSessions({
        userId,
        limit,
        offset,
      });

      res.status(200).json({
        success: true,
        data: sessions,
        pagination: {
          page,
          limit,
          total,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * @swagger
 * /api/v2/auth/sessions/{sessionId}:
 *   delete:
 *     summary: Revoke a specific active session
 *     tags: [Auth Group 1]
 *     security:
 *       - BearerAuth: []
 */
router.delete(
  '/sessions/:sessionId',
  requireAuth,
  validateParams(revokeSessionGroup1ParamsSchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = (req as unknown as Record<string, unknown>).userId as string;
      const { sessionId } = req.params;

      const revoked = await authService.revokeSession({ userId, sessionId });

      await auditService.record({
        eventType: 'auth.session.revoked',
        actorId: userId,
        actorType: 'user',
        targetType: 'session',
        targetId: sessionId,
        outcome: revoked ? 'success' : 'failure',
        ipAddress: req.ip,
        userAgent: req.get('user-agent') ?? null,
        metadata: { reason: 'user_requested', found: revoked },
      });

      if (!revoked) {
        throw new AppError(404, 'Session not found');
      }

      res.status(200).json({
        success: true,
        message: 'Session revoked successfully',
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
