import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import * as authService from '../services/auth.service';
import { AppError } from '../utils/AppError';
import { validateBody } from '../api/middleware/validate';
import { rateLimit } from '../middleware/rate-limit.middleware';
import { requireAuth } from '../middleware/auth.middleware';
import { auditLog, AuditEvent } from '../services/audit.service';

const router = Router();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const clientIp = (req: Request): string =>
  (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
  req.ip ||
  'unknown';

const userAgent = (req: Request): string => (req.headers['user-agent'] as string) || 'unknown';

const deviceInfo = (req: Request) => ({
  ip: clientIp(req),
  userAgent: userAgent(req),
  deviceId: (req.headers['x-device-id'] as string) || undefined,
});

const requestContext = (req: Request) => ({
  ip: clientIp(req),
  userAgent: userAgent(req),
  requestId: (req.headers['x-request-id'] as string) || undefined,
});

const emitAudit = (event: AuditEvent, req: Request, details: Record<string, unknown> = {}) => {
  // Fire-and-forget: audit failures must never break the auth flow
  void auditLog(event, { ...requestContext(req), ...details }).catch(() => undefined);
};

/**
 * @swagger
 * tags:
 *   name: Auth
 *   description: Authentication and 2FA
 */

// ---------------------------------------------------------------------------
// Zod schemas for request validation
// ---------------------------------------------------------------------------
const otpSchema = z.object({
  otp: z.string().min(1),
});

const verifySchema = z.object({
  tempToken: z.string().min(1),
  otp: z.string().min(1),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const refreshBody = z.object({
  refreshToken: z.string().min(1),
});

const logoutBody = z.object({
  refreshToken: z.string().min(1),
});

const magicLinkRequestSchema = z.object({
  email: z.string().email(),
});

const magicLinkVerifySchema = z.object({
  token: z.string().min(1),
});

const oauthCallbackSchema = z.object({
  provider: z.enum(['google', 'github', 'apple', 'microsoft']),
  code: z.string().min(1),
  state: z.string().min(1),
  redirectUri: z.string().url().optional(),
});

const webauthnRegisterVerifySchema = z.object({
  credential: z.record(z.unknown()),
  challengeId: z.string().min(1),
});

const webauthnLoginOptionsSchema = z.object({
  email: z.string().email(),
});

const webauthnLoginVerifySchema = z.object({
  email: z.string().email(),
  credential: z.record(z.unknown()),
  challengeId: z.string().min(1),
});

const sessionsQuerySchema = z.object({
  includeRevoked: z.coerce.boolean().optional(),
});

// ---------------------------------------------------------------------------
// POST /auth/login
// ---------------------------------------------------------------------------
/**
 * @swagger
 * /auth/login:
 *   post:
 *     summary: Login with email and password
 *     tags: [Auth]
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
 *         description: Access token (or tempToken if 2FA enabled)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 accessToken:
 *                   type: string
 *                 tempToken:
 *                   type: string
 *       400:
 *         description: Missing credentials
 *       401:
 *         description: Invalid credentials
 */
router.post(
  '/login',
  rateLimit({ windowMs: 15 * 60_000, max: 10, keyBy: 'ip' }),
  validateBody(loginSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    const { email, password } = req.body;
    try {
      const result = await authService.login(email, password, deviceInfo(req));
      emitAudit(AuditEvent.AUTH_LOGIN_SUCCESS, req, {
        email,
        userId: (result as Record<string, unknown>).userId,
        mfaRequired: Boolean((result as Record<string, unknown>).tempToken),
      });
      res.json(result);
    } catch (err) {
      emitAudit(AuditEvent.AUTH_LOGIN_FAILURE, req, {
        email,
        reason: err instanceof AppError ? err.message : 'unknown',
      });
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /auth/refresh
// ---------------------------------------------------------------------------
/**
 * @swagger
 * /auth/refresh:
 *   post:
 *     summary: Exchange a refresh token for a new access token
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [refreshToken]
 *             properties:
 *               refreshToken:
 *                 type: string
 *     responses:
 *       200:
 *         description: New access token
 *       401:
 *         description: Invalid, expired, or revoked refresh token
 */
router.post('/refresh', validateBody(refreshBody), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await authService.refreshAccessToken(req.body.refreshToken, deviceInfo(req));
    emitAudit(AuditEvent.AUTH_TOKEN_REFRESH, req, {
      userId: (result as Record<string, unknown>).userId,
    });
    res.json(result);
  } catch (err) {
    emitAudit(AuditEvent.AUTH_TOKEN_REFRESH_FAILURE, req, {
      reason: err instanceof AppError ? err.message : 'unknown',
    });
    next(err);
  }
});

// ---------------------------------------------------------------------------
// POST /auth/logout
// ---------------------------------------------------------------------------
/**
 * @swagger
 * /auth/logout:
 *   post:
 *     summary: Revoke a refresh token server-side
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [refreshToken]
 *             properties:
 *               refreshToken:
 *                 type: string
 *     responses:
 *       200:
 *         description: Refresh token revoked
 */
router.post('/logout', validateBody(logoutBody), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await authService.logout(req.body.refreshToken);
    emitAudit(AuditEvent.AUTH_LOGOUT, req);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// POST /auth/logout-all — revoke every active session for the user
// ---------------------------------------------------------------------------
router.post('/logout-all', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as unknown as Record<string, unknown>).userId as string;
    const revoked = await authService.revokeAllSessions(userId);
    emitAudit(AuditEvent.AUTH_SESSIONS_REVOKED, req, { userId, revoked });
    res.json({ success: true, revoked });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// GET /auth/sessions — list active sessions / devices for the current user
// ---------------------------------------------------------------------------
router.get('/sessions', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as unknown as Record<string, unknown>).userId as string;
    const { includeRevoked } = sessionsQuerySchema.parse(req.query);
    const sessions = await authService.listSessions(userId, { includeRevoked });
    res.json({ sessions });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// DELETE /auth/sessions/:sessionId — revoke a single session/device
// ---------------------------------------------------------------------------
router.delete('/sessions/:sessionId', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as unknown as Record<string, unknown>).userId as string;
    const { sessionId } = req.params;
    await authService.revokeSession(userId, sessionId);
    emitAudit(AuditEvent.AUTH_SESSION_REVOKED, req, { userId, sessionId });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// POST /auth/forgot-password
// Stricter rate limit: 5 requests per 15 minutes per IP
// ---------------------------------------------------------------------------
/**
 * @swagger
 * /auth/forgot-password:
 *   post:
 *     summary: Request a password reset email
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email]
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *     responses:
 *       200:
 *         description: Reset link sent (always, to avoid email enumeration)
 */
router.post(
  '/forgot-password',
  rateLimit({ windowMs: 15 * 60_000, max: 5, keyBy: 'ip' }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email } = req.body;
      if (!email || typeof email !== 'string') {
        throw new AppError(400, 'Email is required');
      }

      // Always fire-and-forget — never reveal whether the email exists
      await authService.forgotPassword(email.trim().toLowerCase());
      emitAudit(AuditEvent.AUTH_PASSWORD_RESET_REQUESTED, req, { email: email.trim().toLowerCase() });

      res.json({ message: 'If that email exists, a reset link has been sent.' });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// POST /auth/reset-password
// Stricter rate limit: 10 attempts per 15 minutes per IP
// ---------------------------------------------------------------------------
/**
 * @swagger
 * /auth/reset-password:
 *   post:
 *     summary: Reset password using a reset token
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [token, newPassword]
 *             properties:
 *               token:
 *                 type: string
 *               newPassword:
 *                 type: string
 *                 minLength: 8
 *     responses:
 *       200:
 *         description: Password updated
 *       400:
 *         description: Invalid or expired token
 */
router.post(
  '/reset-password',
  rateLimit({ windowMs: 15 * 60_000, max: 10, keyBy: 'ip' }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { token, newPassword } = req.body;

      if (!token || typeof token !== 'string') {
        throw new AppError(400, 'Reset token is required');
      }
      if (!newPassword || typeof newPassword !== 'string') {
        throw new AppError(400, 'New password is required');
      }
      if (newPassword.length < 8) {
        throw new AppError(400, 'Password must be at least 8 characters');
      }

      await authService.resetPassword(token, newPassword);
      emitAudit(AuditEvent.AUTH_PASSWORD_RESET_COMPLETED, req);

      res.json({ message: 'Password updated successfully. Please log in again.' });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// 2FA routes
// ---------------------------------------------------------------------------
/**
 * @swagger
 * /auth/2fa/setup:
 *   post:
 *     summary: Generate a TOTP secret and QR code for 2FA setup
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: TOTP secret and QR code URI
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 secret:
 *                   type: string
 *                 qrCodeUrl:
 *                   type: string
 *       401:
 *         description: Unauthorized
 */
router.post('/2fa/setup', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as unknown as Record<string, unknown>).userId as string;
    const result = await authService.setup2FA(userId);
    emitAudit(AuditEvent.AUTH_MFA_SETUP_STARTED, req, { userId });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /auth/2fa/enable:
 *   post:
 *     summary: Enable 2FA after verifying the TOTP code
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [otp]
 *             properties:
 *               otp:
 *                 type: string
 *     responses:
 *       200:
 *         description: 2FA enabled
 *       401:
 *         description: Unauthorized or invalid OTP
 */
router.post('/2fa/enable', requireAuth, validateBody(otpSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as unknown as Record<string, unknown>).userId as string;
    await authService.enable2FA(userId, req.body.otp);
    emitAudit(AuditEvent.AUTH_MFA_ENABLED, req, { userId });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /auth/2fa/disable:
 *   post:
 *     summary: Disable 2FA
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [otp]
 *             properties:
 *               otp:
 *                 type: string
 *     responses:
 *       200:
 *         description: 2FA disabled
 *       401:
 *         description: Unauthorized or invalid OTP
 */
router.post('/2fa/disable', requireAuth, validateBody(otpSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as unknown as Record<string, unknown>).userId as string;
    await authService.disable2FA(userId, req.body.otp);
    emitAudit(AuditEvent.AUTH_MFA_DISABLED, req, { userId });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /auth/2fa/verify:
 *   post:
 *     summary: Complete login by verifying 2FA OTP
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [tempToken, otp]
 *             properties:
 *               tempToken:
 *                 type: string
 *               otp:
 *                 type: string
 *     responses:
 *       200:
 *         description: Access token issued
 *       401:
 *         description: Invalid temp token or OTP
 */
router.post(
  '/2fa/verify',
  rateLimit({ windowMs: 15 * 60_000, max: 5, keyBy: 'ip' }),
  validateBody(verifySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.verify2FA(req.body.tempToken, req.body.otp, deviceInfo(req));
      emitAudit(AuditEvent.AUTH_MFA_VERIFIED, req, {
        userId: (result as Record<string, unknown>).userId,
      });
      res.json(result);
    } catch (err) {
      emitAudit(AuditEvent.AUTH_MFA_FAILURE, req, {
        reason: err instanceof AppError ? err.message : 'unknown',
      });
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// Magic link routes
// ---------------------------------------------------------------------------
router.post(
  '/magic-link/request',
  rateLimit({ windowMs: 15 * 60_000, max: 5, keyBy: 'ip' }),
  validateBody(magicLinkRequestSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const email = req.body.email.trim().toLowerCase();
      await authService.requestMagicLink(email, requestContext(req));
      emitAudit(AuditEvent.AUTH_MAGIC_LINK_REQUESTED, req, { email });
      res.json({ message: 'If that email exists, a magic link has been sent.' });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/magic-link/verify',
  rateLimit({ windowMs: 15 * 60_000, max: 10, keyBy: 'ip' }),
  validateBody(magicLinkVerifySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.verifyMagicLink(req.body.token, deviceInfo(req));
      emitAudit(AuditEvent.AUTH_MAGIC_LINK_VERIFIED, req, {
        userId: (result as Record<string, unknown>).userId,
      });
      res.json(result);
    } catch (err) {
      emitAudit(AuditEvent.AUTH_MAGIC_LINK_FAILURE, req, {
        reason: err instanceof AppError ? err.message : 'unknown',
      });
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// OAuth2 routes
// ---------------------------------------------------------------------------
router.get('/oauth/:provider/authorize', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const provider = req.params.provider;
    const result = await authService.getOAuthAuthorizeUrl(provider, requestContext(req));
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/oauth/callback',
  rateLimit({ windowMs: 15 * 60_000, max: 20, keyBy: 'ip' }),
  validateBody(oauthCallbackSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { provider, code, state, redirectUri } = req.body;
      const result = await authService.handleOAuthCallback(
        provider,
        code,
        state,
        redirectUri,
        deviceInfo(req),
      );
      emitAudit(AuditEvent.AUTH_OAUTH_LOGIN, req, {
        provider,
        userId: (result as Record<string, unknown>).userId,
      });
      res.json(result);
    } catch (err) {
      emitAudit(AuditEvent.AUTH_OAUTH_FAILURE, req, {
        provider: req.body?.provider,
        reason: err instanceof AppError ? err.message : 'unknown',
      });
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// WebAuthn / FIDO2 routes
// ---------------------------------------------------------------------------
router.post('/webauthn/register/options', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as unknown as Record<string, unknown>).userId as string;
    const result = await authService.getWebAuthnRegistrationOptions(userId);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/webauthn/register/verify',
  requireAuth,
  validateBody(webauthnRegisterVerifySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as unknown as Record<string, unknown>).userId as string;
      const result = await authService.verifyWebAuthnRegistration(
        userId,
        req.body.credential,
        req.body.challengeId,
      );
      emitAudit(AuditEvent.AUTH_WEBAUTHN_REGISTERED, req, { userId });
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/webauthn/login/options',
  rateLimit({ windowMs: 15 * 60_000, max: 20, keyBy: 'ip' }),
  validateBody(webauthnLoginOptionsSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.getWebAuthnLoginOptions(req.body.email.trim().toLowerCase());
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/webauthn/login/verify',
  rateLimit({ windowMs: 15 * 60_000, max: 10, keyBy: 'ip' }),
  validateBody(webauthnLoginVerifySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.verifyWebAuthnLogin(
        req.body.email.trim().toLowerCase(),
        req.body.credential,
        req.body.challengeId,
        deviceInfo(req),
      );
      emitAudit(AuditEvent.AUTH_WEBAUTHN_LOGIN, req, {
        userId: (result as Record<string, unknown>).userId,
      });
      res.json(result);
    } catch (err) {
      emitAudit(AuditEvent.AUTH_WEBAUTHN_FAILURE, req, {
        email: req.body?.email,
        reason: err instanceof AppError ? err.message : 'unknown',
      });
      next(err);
    }
  },
);

export default router;
