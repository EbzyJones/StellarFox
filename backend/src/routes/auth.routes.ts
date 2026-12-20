import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import * as authService from '../services/auth.service';
import { AppError } from '../utils/AppError';
import { validateBody } from '../api/middleware/validate';
import { rateLimit } from '../middleware/rate-limit.middleware';
import { requireAuth } from '../middleware/auth.middleware';
import {
  emailLoginBody,
  refreshBody,
  logoutBody,
  passwordSchema,
} from '../schemas/validation.schemas';
import { ERROR_CODES } from '../constants/errorCodes';

const router = Router();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const getUserId = (req: Request): string =>
  (req as unknown as Record<string, unknown>).userId as string;

const getDeviceInfo = (req: Request): authService.DeviceInfo => ({
  userAgent: req.headers['user-agent'] ?? 'unknown',
  ip: (req.ip ?? req.socket?.remoteAddress ?? 'unknown') as string,
});

const getClientIp = (req: Request): string =>
  (req.ip ?? req.socket?.remoteAddress ?? 'unknown') as string;

// Login rate limiting: 10 attempts per 15 minutes per IP + per-email brute-force tracking
const loginRateLimit = rateLimit({ windowMs: 15 * 60_000, max: 10, keyBy: 'ip' });

// ---------------------------------------------------------------------------
// Zod schemas for request validation
// ---------------------------------------------------------------------------
const registerSchema = z.object({
  email: z.string().email('Invalid email address').min(5).max(254),
  password: passwordSchema,
  name: z.string().min(1).max(120).optional(),
});

const forgotPasswordSchema = z.object({
  email: z.string().email('Invalid email address').min(5).max(254),
});

const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  newPassword: passwordSchema,
});

const otpSchema = z.object({
  otp: z.string().min(1),
});

const verifySchema = z.object({
  tempToken: z.string().min(1),
  otp: z.string().min(1),
});

const magicLinkRequestSchema = z.object({
  email: z.string().email('Invalid email address').min(5).max(254),
});

const magicLinkVerifySchema = z.object({
  token: z.string().min(1, 'Magic link token is required'),
});

const oauthStartSchema = z.object({
  provider: z.enum(['google', 'github', 'microsoft', 'apple']),
  redirectUri: z.string().url().optional(),
});

const oauthCallbackSchema = z.object({
  provider: z.enum(['google', 'github', 'microsoft', 'apple']),
  code: z.string().min(1),
  state: z.string().min(1),
  redirectUri: z.string().url().optional(),
});

const webauthnRegisterVerifySchema = z.object({
  credential: z.record(z.unknown()),
  challengeId: z.string().min(1),
  deviceName: z.string().max(120).optional(),
});

const webauthnAssertionVerifySchema = z.object({
  credential: z.record(z.unknown()),
  challengeId: z.string().min(1),
});

const sessionIdSchema = z.object({
  sessionId: z.string().min(1),
});

// ---------------------------------------------------------------------------
// POST /auth/register
// ---------------------------------------------------------------------------
/**
 * @swagger
 * /auth/register:
 *   post:
 *     summary: Register a new account with email and password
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
 *                 minLength: 8
 *               name:
 *                 type: string
 *     responses:
 *       201:
 *         description: Account created and tokens issued
 *       409:
 *         description: Email already registered
 */
router.post(
  '/register',
  rateLimit({ windowMs: 60 * 60_000, max: 20, keyBy: 'ip' }),
  validateBody(registerSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, password, name } = req.body;
      const result = await authService.register(
        email.trim().toLowerCase(),
        password,
        name,
        getDeviceInfo(req),
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * @swagger
 * tags:
 *   name: Auth
 *   description: Authentication and 2FA
 */

// ---------------------------------------------------------------------------
// Zod schemas for request validation
// ---------------------------------------------------------------------------
const forgotPasswordSchema = z.object({
  email: z.string().email('Invalid email address').min(5).max(254),
});

const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  newPassword: passwordSchema,
});

const otpSchema = z.object({
  otp: z.string().min(1),
});

const verifySchema = z.object({
  tempToken: z.string().min(1),
  otp: z.string().min(1),
});

const verifySchema = z.object({
  tempToken: z.string().min(1),
  otp: z.string().min(1),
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
  loginRateLimit,
  validateBody(emailLoginBody),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, password } = req.body;
      const normalizedEmail = String(email).trim().toLowerCase();
      const result = await authService.login(normalizedEmail, password, getDeviceInfo(req));
      res.json(result);
    } catch (err) {
      // Surface lockout / brute-force detection as a distinct response
      if (err instanceof AppError && err.code === ERROR_CODES.ACCOUNT_LOCKED) {
        res.status(423).json({
          error: {
            code: ERROR_CODES.ACCOUNT_LOCKED,
            message: err.message,
          },
        });
        return;
      }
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
router.post(
  '/refresh',
  validateBody(refreshBody),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Refresh-token rotation: old token is revoked and a new pair is issued
      const result = await authService.refreshAccessToken(req.body.refreshToken, getDeviceInfo(req));
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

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
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// POST /auth/logout-all
// Revoke every active session for the authenticated user
// ---------------------------------------------------------------------------
/**
 * @swagger
 * /auth/logout-all:
 *   post:
 *     summary: Revoke all sessions for the current user
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: All sessions revoked
 *       401:
 *         description: Unauthorized
 */
router.post('/logout-all', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await authService.logoutAll(getUserId(req));
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Session management
// ---------------------------------------------------------------------------
/**
 * @swagger
 * /auth/sessions:
 *   get:
 *     summary: List active sessions (devices) for the current user
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of active sessions
 *       401:
 *         description: Unauthorized
 */
router.get('/sessions', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const sessions = await authService.listSessions(getUserId(req));
    res.json({ sessions });
  } catch (err) {
    next(err);
  }
});

/**
 * @swagger
 * /auth/sessions/{sessionId}:
 *   delete:
 *     summary: Revoke a specific session
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: sessionId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Session revoked
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Session not found
 */
router.delete(
  '/sessions/:sessionId',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = sessionIdSchema.safeParse({ sessionId: req.params.sessionId });
      if (!parsed.success) {
        throw new AppError('Invalid session id', 400, ERROR_CODES.VALIDATION_ERROR);
      }
      await authService.revokeSession(getUserId(req), parsed.data.sessionId);
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// Magic links
// ---------------------------------------------------------------------------
/**
 * @swagger
 * /auth/magic-link/request:
 *   post:
 *     summary: Request a passwordless magic-link login email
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
 *         description: Magic link sent (always, to avoid email enumeration)
 */
router.post(
  '/magic-link/request',
  rateLimit({ windowMs: 15 * 60_000, max: 5, keyBy: 'ip' }),
  validateBody(magicLinkRequestSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await authService.requestMagicLink(req.body.email.trim().toLowerCase());
      res.json({ message: 'If that email exists, a magic link has been sent.' });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * @swagger
 * /auth/magic-link/verify:
 *   post:
 *     summary: Verify a magic-link token and issue tokens
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [token]
 *             properties:
 *               token:
 *                 type: string
 *     responses:
 *       200:
 *         description: Tokens issued
 *       401:
 *         description: Invalid or expired magic link
 */
router.post(
  '/magic-link/verify',
  rateLimit({ windowMs: 15 * 60_000, max: 10, keyBy: 'ip' }),
  validateBody(magicLinkVerifySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.verifyMagicLink(req.body.token, getDeviceInfo(req));
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// OAuth2
// ---------------------------------------------------------------------------
/**
 * @swagger
 * /auth/oauth/start:
 *   post:
 *     summary: Begin an OAuth2 authorization flow
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [provider]
 *             properties:
 *               provider:
 *                 type: string
 *                 enum: [google, github, microsoft, apple]
 *               redirectUri:
 *                 type: string
 *                 format: uri
 *     responses:
 *       200:
 *         description: Authorization URL and state
 */
router.post(
  '/oauth/start',
  rateLimit({ windowMs: 15 * 60_000, max: 30, keyBy: 'ip' }),
  validateBody(oauthStartSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.startOAuth(
        req.body.provider,
        req.body.redirectUri,
        getDeviceInfo(req),
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * @swagger
 * /auth/oauth/callback:
 *   post:
 *     summary: Complete an OAuth2 authorization flow
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [provider, code, state]
 *             properties:
 *               provider:
 *                 type: string
 *                 enum: [google, github, microsoft, apple]
 *               code:
 *                 type: string
 *               state:
 *                 type: string
 *               redirectUri:
 *                 type: string
 *                 format: uri
 *     responses:
 *       200:
 *         description: Tokens issued
 *       401:
 *         description: Invalid state or code
 */
router.post(
  '/oauth/callback',
  rateLimit({ windowMs: 15 * 60_000, max: 30, keyBy: 'ip' }),
  validateBody(oauthCallbackSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.completeOAuth(
        req.body.provider,
        req.body.code,
        req.body.state,
        req.body.redirectUri,
        getDeviceInfo(req),
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// WebAuthn / FIDO2
// ---------------------------------------------------------------------------
/**
 * @swagger
 * /auth/webauthn/register/options:
 *   post:
 *     summary: Generate WebAuthn registration options
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: WebAuthn creation options and challenge id
 *       401:
 *         description: Unauthorized
 */
router.post(
  '/webauthn/register/options',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.getWebAuthnRegistrationOptions(getUserId(req));
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * @swagger
 * /auth/webauthn/register/verify:
 *   post:
 *     summary: Verify a WebAuthn registration response
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [credential, challengeId]
 *             properties:
 *               credential:
 *                 type: object
 *               challengeId:
 *                 type: string
 *               deviceName:
 *                 type: string
 *     responses:
 *       200:
 *         description: Authenticator registered
 *       400:
 *         description: Invalid registration response
 */
router.post(
  '/webauthn/register/verify',
  requireAuth,
  validateBody(webauthnRegisterVerifySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.verifyWebAuthnRegistration(
        getUserId(req),
        req.body.credential,
        req.body.challengeId,
        req.body.deviceName,
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * @swagger
 * /auth/webauthn/assertion/options:
 *   post:
 *     summary: Generate WebAuthn assertion options for login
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
 *         description: WebAuthn request options and challenge id
 */
router.post(
  '/webauthn/assertion/options',
  loginRateLimit,
  validateBody(magicLinkRequestSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.getWebAuthnAssertionOptions(
        req.body.email.trim().toLowerCase(),
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * @swagger
 * /auth/webauthn/assertion/verify:
 *   post:
 *     summary: Verify a WebAuthn assertion and issue tokens
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [credential, challengeId]
 *             properties:
 *               credential:
 *                 type: object
 *               challengeId:
 *                 type: string
 *     responses:
 *       200:
 *         description: Tokens issued
 *       401:
 *         description: Invalid assertion
 */
router.post(
  '/webauthn/assertion/verify',
  loginRateLimit,
  validateBody(webauthnAssertionVerifySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await authService.verifyWebAuthnAssertion(
        req.body.credential,
        req.body.challengeId,
        getDeviceInfo(req),
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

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
  validateBody(forgotPasswordSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Always fire-and-forget — never reveal whether the email exists
      await authService.forgotPassword(req.body.email.trim().toLowerCase());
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
  validateBody(resetPasswordSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { token, newPassword } = req.body;
      await authService.resetPassword(token, newPassword);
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
    const result = await authService.setup2FA((req as unknown as Record<string, unknown>).userId as string);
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
    await authService.enable2FA((req as unknown as Record<string, unknown>).userId as string, req.body.otp);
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
    await authService.disable2FA((req as unknown as Record<string, unknown>).userId as string, req.body.otp);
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
      const result = await authService.verify2FA(
        req.body.tempToken,
        req.body.otp,
        getDeviceInfo(req),
      );
      res.json(result);
    } catch (err) {
      if (err instanceof AppError && err.code === ERROR_CODES.ACCOUNT_LOCKED) {
        res.status(423).json({
          error: {
            code: ERROR_CODES.ACCOUNT_LOCKED,
            message: err.message,
          },
        });
        return;
      }
      next(err);
    }
  },
);

export default router;
