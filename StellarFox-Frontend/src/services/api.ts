// ============================================================
// BANKERCHANGER — API Service
// Typed wrappers around the backend REST endpoints.
// Base URL is set from NEXT_PUBLIC_API_URL env variable.
// Contributors: implement every function marked TODO.
// ============================================================

import type {
  Bet,
  Market,
  MarketStats,
  Portfolio,
  UserStreak,
  Achievement,
  UserAchievement,
  Leaderboard,
  ReferralSummary,
  ReferralPayoutResult,
  UserNotification,
  WatchlistMarket,
} from '../types';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export class NotFoundError extends Error {
  constructor(message = 'Not found') { super(message); this.name = 'NotFoundError'; }
}

export class NetworkError extends Error {
  constructor(message = 'Network error') { super(message); this.name = 'NetworkError'; }
}

export class TimeoutError extends Error {
  constructor(message = 'Request timeout (10s)') { super(message); this.name = 'TimeoutError'; }
}

/** 401 — access token missing, expired or revoked. */
export class UnauthorizedError extends Error {
  constructor(message = 'Unauthorized') { super(message); this.name = 'UnauthorizedError'; }
}

/** 403 — authenticated but not permitted (e.g. MFA required / account locked). */
export class ForbiddenError extends Error {
  constructor(message = 'Forbidden') { super(message); this.name = 'ForbiddenError'; }
}

/** 423 — account is temporarily locked after repeated failed attempts. */
export class AccountLockedError extends Error {
  /** Seconds until the lockout expires, when provided by the server. */
  readonly retryAfterSeconds?: number;
  constructor(message = 'Account locked', retryAfterSeconds?: number) {
    super(message);
    this.name = 'AccountLockedError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** 429 — rate limit exceeded. */
export class RateLimitError extends Error {
  readonly retryAfterSeconds?: number;
  constructor(message = 'Too many requests', retryAfterSeconds?: number) {
    super(message);
    this.name = 'RateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** 409 — MFA challenge required to complete authentication. */
export class MfaRequiredError extends Error {
  readonly challengeId?: string;
  readonly methods?: MfaMethod[];
  constructor(message = 'MFA required', challengeId?: string, methods?: MfaMethod[]) {
    super(message);
    this.name = 'MfaRequiredError';
    this.challengeId = challengeId;
    this.methods = methods;
  }
}

const TIMEOUT_MS = 10000; // 10 seconds

type ApiOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Bearer token — adds Authorization header when provided */
  token?: string;
  /** Skip the automatic refresh-and-retry on 401 (used by auth endpoints themselves). */
  skipAuthRefresh?: boolean;
  /** Extra headers (e.g. Idempotency-Key, X-Device-Id). */
  headers?: Record<string, string>;
};

// ---------------------------------------------------------------------------
// Token store — access/refresh tokens are kept in memory only and are never
// persisted to localStorage. Consumers may register a listener to react to
// token rotation or session termination.
// ---------------------------------------------------------------------------

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  /** Access token lifetime in seconds. */
  expiresIn?: number;
}

type TokenListener = (tokens: TokenPair | null) => void;

let tokenPair: TokenPair | null = null;
const tokenListeners = new Set<TokenListener>();
let refreshInFlight: Promise<TokenPair | null> | null = null;

export function setTokens(tokens: TokenPair | null): void {
  tokenPair = tokens;
  tokenListeners.forEach((l) => l(tokens));
}

export function getTokens(): TokenPair | null {
  return tokenPair;
}

export function onTokenChange(listener: TokenListener): () => void {
  tokenListeners.add(listener);
  return () => tokenListeners.delete(listener);
}

function parseRetryAfter(res: Response): number | undefined {
  const raw = res.headers.get('Retry-After');
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

async function readErrorPayload(res: Response): Promise<Record<string, unknown>> {
  try {
    const text = await res.text();
    if (!text) return {};
    const parsed = JSON.parse(text) as unknown;
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function errorMessage(payload: Record<string, unknown>, fallback: string): string {
  const msg = payload.message ?? payload.error ?? payload.detail;
  return typeof msg === 'string' && msg.length > 0 ? msg : fallback;
}

/**
 * Maps non-2xx responses to typed errors so callers can handle auth failures
 * (expired/revoked tokens, MFA challenges, lockouts, rate limits) uniformly.
 */
async function throwForResponse(res: Response): Promise<never> {
  const payload = await readErrorPayload(res);
  const message = errorMessage(payload, `Unexpected response: ${res.status}`);
  const retryAfter = parseRetryAfter(res);

  if (res.status === 404) throw new NotFoundError();
  if (res.status === 401) throw new UnauthorizedError(message);
  if (res.status === 403) throw new ForbiddenError(message);
  if (res.status === 409 && payload.mfaRequired === true) {
    const challengeId =
      typeof payload.challengeId === 'string' ? payload.challengeId : undefined;
    const methods = Array.isArray(payload.methods)
      ? (payload.methods as MfaMethod[])
      : undefined;
    throw new MfaRequiredError(message, challengeId, methods);
  }
  if (res.status === 423) {
    const seconds =
      typeof payload.retryAfterSeconds === 'number'
        ? payload.retryAfterSeconds
        : retryAfter;
    throw new AccountLockedError(message, seconds);
  }
  if (res.status === 429) {
    const seconds =
      typeof payload.retryAfterSeconds === 'number'
        ? payload.retryAfterSeconds
        : retryAfter;
    throw new RateLimitError(message, seconds);
  }
  throw new NetworkError(`${message} (${res.status})`);
}

/**
 * Exchanges the current refresh token for a new token pair. Concurrent callers
 * share a single in-flight request so a rotating refresh token is never reused.
 */
async function refreshTokens(): Promise<TokenPair | null> {
  if (!tokenPair?.refreshToken) return null;
  if (refreshInFlight) return refreshInFlight;

  const currentRefresh = tokenPair.refreshToken;
  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: currentRefresh }),
      });
      if (!res.ok) {
        setTokens(null);
        return null;
      }
      const data = (await res.json()) as {
        accessToken?: string;
        refreshToken?: string;
        expiresIn?: number;
        data?: { accessToken?: string; refreshToken?: string; expiresIn?: number };
      };
      const src = data.data ?? data;
      if (!src.accessToken || !src.refreshToken) {
        setTokens(null);
        return null;
      }
      const next: TokenPair = {
        accessToken: src.accessToken,
        refreshToken: src.refreshToken,
        expiresIn: src.expiresIn,
      };
      setTokens(next);
      return next;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

async function apiFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';

  const buildInit = (token?: string): RequestInit => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);
    // Attach the timeout id so the caller can clear it after fetch settles.
    (controller as AbortController & { __timeoutId?: ReturnType<typeof setTimeout> }).__timeoutId =
      timeoutId;

    const init: RequestInit = { method, signal: controller.signal };
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (Object.keys(headers).length > 0) {
      init.headers = headers;
    }
    return init;
  };

  const doFetch = async (token?: string): Promise<Response> => {
    const init = buildInit(token);
    const controller = init.signal as AbortSignal;
    const timeoutId = (controller as unknown as { __timeoutId?: ReturnType<typeof setTimeout> })
      .__timeoutId;
    try {
      return await fetch(`${API_BASE}${path}`, init);
    } catch (e) {
      if ((e as Error).name === 'AbortError') {
        throw new TimeoutError();
      }
      throw new NetworkError((e as Error).message);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  };

  const explicitToken = options.token;
  const effectiveToken = explicitToken ?? tokenPair?.accessToken;

  let res = await doFetch(effectiveToken);

  // Transparent refresh-and-retry once on 401 when using the managed session.
  if (res.status === 401 && !options.skipAuthRefresh && !explicitToken) {
    const refreshed = await refreshTokens();
    if (refreshed) {
      res = await doFetch(refreshed.accessToken);
    }
  }

  if (res.status === 404) throw new NotFoundError();
  if (!res.ok) {
    await throwForResponse(res);
  }
  return res.json() as Promise<T>;
}

export const MARKET_CATEGORY_FILTERS = [
  'BOXING',
  'MMA',
  'KICKBOXING',
  'OTHER',
  'COMBAT_SPORTS',
] as const;

export type MarketCategoryFilter = (typeof MARKET_CATEGORY_FILTERS)[number];

export interface MarketFilters {
  status?: string;
  category?: MarketCategoryFilter;
  weight_class?: string;
  search?: string;
  sort?: 'date_asc' | 'date_desc' | 'pool_desc';
}

export interface PaginationParams {
  page?: number;
  limit?: number;
}

export interface MarketListResponse {
  markets: Market[];
  total: number;
  page: number;
  limit: number;
}

/**
 * Calls GET /api/markets with optional filters and pagination.
 * Returns typed MarketListResponse.
 * Throws NetworkError if the request fails.
 */
export async function fetchMarkets(
  filters?: MarketFilters,
  pagination?: PaginationParams,
): Promise<MarketListResponse> {
  const params = new URLSearchParams();
  if (filters?.status) params.set('status', filters.status);
  if (filters?.category) params.set('category', filters.category);
  if (filters?.weight_class) params.set('weight_class', filters.weight_class);
  if (filters?.search) params.set('search', filters.search);
  if (filters?.sort) params.set('sort', filters.sort);
  if (pagination?.page) params.set('page', pagination.page.toString());
  if (pagination?.limit) params.set('limit', pagination.limit.toString());
  const qs = params.toString();
  return apiFetch<MarketListResponse>(`/api/markets${qs ? `?${qs}` : ''}`);
}

/**
 * Calls GET /api/markets/:market_id.
 * Returns the Market including live odds.
 * Throws NotFoundError on 404.
 */
export async function fetchMarketById(market_id: string): Promise<Market> {
  return apiFetch<Market>(`/api/markets/${market_id}`);
}

/**
 * Calls GET /api/markets/:market_id/bets.
 * Returns all bets for the market.
 */
export async function fetchBetsByMarket(market_id: string): Promise<Bet[]> {
  return apiFetch<Bet[]>(`/api/markets/${market_id}/bets`);
}

/**
 * Calls GET /api/portfolio/:address.
 * Returns the full Portfolio object.
 */
export async function fetchPortfolio(address: string): Promise<Portfolio> {
  return apiFetch<Portfolio>(`/api/portfolio/${address}`);
}

/**
 * Calls GET /api/markets/:market_id/stats.
 * Returns aggregate MarketStats.
 */
export async function fetchMarketStats(market_id: string): Promise<MarketStats> {
  return apiFetch<MarketStats>(`/api/markets/${market_id}/stats`);
}

// ---------------------------------------------------------------------------
// Engagement — User Experience & Social
// ---------------------------------------------------------------------------

/**
 * Calls GET /api/engagement/streak/:address.
 * Returns a user's prediction streak.
 */
export async function fetchUserStreak(address: string): Promise<UserStreak> {
  return apiFetch<UserStreak>(`/api/engagement/streak/${address}`);
}

/**
 * Calls POST /api/engagement/predictions.
 * Records a prediction and returns the updated streak + earned achievements.
 */
export async function recordPrediction(address: string): Promise<{
  streak: UserStreak;
  earnedAchievements: string[];
}> {
  return apiFetch<{ streak: UserStreak; earnedAchievements: string[] }>(
    '/api/engagement/predictions',
    { method: 'POST', body: { address } },
  );
}

/**
 * Calls GET /api/engagement/achievements.
 * Returns the achievement badge catalogue.
 */
export async function fetchAchievements(): Promise<Achievement[]> {
  return apiFetch<Achievement[]>('/api/engagement/achievements');
}

/**
 * Calls GET /api/engagement/achievements/:address.
 * Returns the badges a user has earned.
 */
export async function fetchUserAchievements(address: string): Promise<UserAchievement[]> {
  return apiFetch<UserAchievement[]>(`/api/engagement/achievements/${address}`);
}

/**
 * Calls GET /api/engagement/leaderboard.
 * Returns the global engagement leaderboard.
 */
export async function fetchLeaderboard(limit = 50): Promise<Leaderboard> {
  return apiFetch<Leaderboard>(`/api/engagement/leaderboard?limit=${limit}`);
}

/**
 * Calls GET /api/engagement/referrals/:address.
 * Returns a referral summary for the address.
 */
export async function fetchReferralSummary(address: string): Promise<ReferralSummary> {
  return apiFetch<ReferralSummary>(`/api/engagement/referrals/${address}`);
}

/**
 * Calls POST /api/engagement/referrals/payout.
 * Calculates expected referral payouts for an amount.
 */
export async function calculateReferralPayout(
  address: string,
  amount: number,
): Promise<ReferralPayoutResult> {
  return apiFetch<ReferralPayoutResult>('/api/engagement/referrals/payout', {
    method: 'POST',
    body: { address, amount },
  });
}

/**
 * Calls GET /api/engagement/notifications/:address.
 * Returns the user's notifications.
 */
export async function fetchNotifications(address: string, limit = 50): Promise<UserNotification[]> {
  return apiFetch<UserNotification[]>(
    `/api/engagement/notifications/${address}?limit=${limit}`,
  );
}

// ---------------------------------------------------------------------------
// Watchlist
// ---------------------------------------------------------------------------

/**
 * Calls GET /api/watchlist.
 * Returns the authenticated user's watchlisted markets.
 */
export async function fetchWatchlist(token: string): Promise<WatchlistMarket[]> {
  return apiFetch<{ success: boolean; data: WatchlistMarket[] }>('/api/watchlist', {
    method: 'GET',
    token,
  }).then((r) => r.data);
}

/**
 * Calls POST /api/watchlist/:marketId.
 * Adds a market to the user's watchlist.
 */
export async function addToWatchlist(marketId: string, token: string): Promise<void> {
  await apiFetch(`/api/watchlist/${marketId}`, { method: 'POST', token });
}

/**
 * Calls DELETE /api/watchlist/:marketId.
 * Removes a market from the user's watchlist.
 */
export async function removeFromWatchlist(marketId: string, token: string): Promise<void> {
  await apiFetch(`/api/watchlist/${marketId}`, { method: 'DELETE', token });
}

/**
 * Calls GET /api/watchlist/:marketId/status.
 * Returns whether the given market is on the user's watchlist.
 */
export async function checkWatchlistStatus(
  marketId: string,
  token: string,
): Promise<boolean> {
  const res = await apiFetch<{ success: boolean; data: { watchlisted: boolean } }>(
    `/api/watchlist/${marketId}/status`,
    { method: 'GET', token },
  );
  return res.data.watchlisted;
}

// ---------------------------------------------------------------------------
// Feedback
// ---------------------------------------------------------------------------

/**
 * Calls POST /api/feedback.
 * Submits user feedback. Auth is optional — anonymous submissions are accepted.
 */
export async function submitFeedback(
  input: {
    category: string;
    rating?: number;
    message: string;
    pageUrl?: string;
  },
  token?: string,
): Promise<{ id: number }> {
  const init: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  };
  if (token) (init.headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);
  init.signal = controller.signal;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/feedback`, init);
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new TimeoutError();
    throw new NetworkError((e as Error).message);
  } finally {
    clearTimeout(timeoutId);
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new NetworkError(`Unexpected response: ${res.status} ${detail}`);
  }
  const data = await res.json() as { success: boolean; data: { id: number } };
  return data.data;
}

// ---------------------------------------------------------------------------
// Bug Reports
// ---------------------------------------------------------------------------

/**
 * Calls POST /api/bug-reports.
 * Submits a bug report. Auth is optional — anonymous submissions are accepted.
 */
export async function submitBugReport(
  input: {
    title: string;
    description: string;
    severity?: string;
    category?: string;
    stepsToReproduce?: string;
    expectedBehavior?: string;
    actualBehavior?: string;
    pageUrl?: string;
    browserInfo?: Record<string, unknown>;
  },
  token?: string,
): Promise<{ id: number }> {
  const init: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  };
  if (token) (init.headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);
  init.signal = controller.signal;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/bug-reports`, init);
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new TimeoutError();
    throw new NetworkError((e as Error).message);
  } finally {
    clearTimeout(timeoutId);
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new NetworkError(`Unexpected response: ${res.status} ${detail}`);
  }
  const data = await res.json() as { success: boolean; data: { id: number } };
  return data.data;
}

import type {
  WatchlistMarket,
  RetentionConfig,
} from '../types';

// ---------------------------------------------------------------------------
// Feedback
// ---------------------------------------------------------------------------

/**
 * Calls POST /api/feedback.
 * Auth is optional — pass a token for logged-in users.
 */
export async function submitFeedback(
  input: {
    category: string;
    rating?: number;
    message: string;
    pageUrl?: string;
  },
  token?: string,
): Promise<{ id: number }> {
  const res = await apiFetch<{ success: boolean; data: { id: number } }>(
    '/api/feedback',
    { method: 'POST', body: input, token },
  );
  return res.data;
}

// ---------------------------------------------------------------------------
// Bug Reports
// ---------------------------------------------------------------------------

/**
 * Calls POST /api/bug-reports.
 * Auth is optional — pass a token for logged-in users.
 */
export async function submitBugReport(
  input: {
    title: string;
    description: string;
    severity?: string;
    category?: string;
    stepsToReproduce?: string;
    expectedBehavior?: string;
    actualBehavior?: string;
    pageUrl?: string;
    browserInfo?: Record<string, unknown>;
  },
  token?: string,
): Promise<{ id: number }> {
  const res = await apiFetch<{ success: boolean; data: { id: number } }>(
    '/api/bug-reports',
    { method: 'POST', body: input, token },
  );
  return res.data;
}

// ---------------------------------------------------------------------------
// Market Watchlist
// ---------------------------------------------------------------------------

/**
 * Calls GET /api/watchlist.
 * Returns the authenticated user's watchlisted markets.
 */
export async function fetchWatchlist(token: string): Promise<WatchlistMarket[]> {
  const res = await apiFetch<{ success: boolean; data: WatchlistMarket[] }>(
    '/api/watchlist',
    { token },
  );
  return res.data;
}

/**
 * Calls POST /api/watchlist/:marketId.
 * Adds a market to the authenticated user's watchlist.
 */
export async function addToWatchlist(
  marketId: string,
  token: string,
): Promise<void> {
  await apiFetch(`/api/watchlist/${encodeURIComponent(marketId)}`, {
    method: 'POST',
    token,
  });
}

/**
 * Calls DELETE /api/watchlist/:marketId.
 * Removes a market from the authenticated user's watchlist.
 */
export async function removeFromWatchlist(
  marketId: string,
  token: string,
): Promise<void> {
  await apiFetch(`/api/watchlist/${encodeURIComponent(marketId)}`, {
    method: 'DELETE',
    token,
  });
}

/**
 * Calls GET /api/watchlist/:marketId/status.
 * Returns whether a specific market is in the user's watchlist.
 */
export async function checkWatchlistStatus(
  marketId: string,
  token: string,
): Promise<boolean> {
  const res = await apiFetch<{
    success: boolean;
    data: { watchlisted: boolean };
  }>(`/api/watchlist/${encodeURIComponent(marketId)}/status`, { token });
  return res.data.watchlisted;
}

// ---------------------------------------------------------------------------
// Authentication — email/password, MFA, magic links, OAuth2, WebAuthn
// ---------------------------------------------------------------------------

export type MfaMethod = 'totp' | 'sms' | 'email';

export interface AuthUser {
  id: string;
  email?: string;
  displayName?: string;
  mfaEnabled?: boolean;
  emailVerified?: boolean;
}

export interface AuthSession {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  expiresIn?: number;
}

export interface SessionInfo {
  id: string;
  device?: string;
  ipAddress?: string;
  userAgent?: string;
  createdAt: string;
  lastUsedAt?: string;
  current?: boolean;
}

export interface LoginResult {
  session?: AuthSession;
  mfaRequired?: boolean;
  challengeId?: string;
  methods?: MfaMethod[];
}

export interface WebAuthnRegistrationOptions {
  challenge: string;
  rp: { id?: string; name: string };
  user: { id: string; name: string; displayName?: string };
  pubKeyCredParams: Array<{ type: 'public-key'; alg: number }>;
  timeout?: number;
  attestation?: 'none' | 'indirect' | 'direct';
}

export interface WebAuthnAuthenticationOptions {
  challenge: string;
  rpId?: string;
  timeout?: number;
  userVerification?: 'required' | 'preferred' | 'discouraged';
  allowCredentials?: Array<{ type: 'public-key'; id: string }>;
}

function adoptSession(session: AuthSession): AuthSession {
  setTokens({
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    expiresIn: session.expiresIn,
  });
  return session;
}

/**
 * Calls POST /api/auth/register.
 * Creates an email/password account. Passwords are hashed server-side (bcrypt).
 */
export async function register(input: {
  email: string;
  password: string;
  displayName?: string;
}): Promise<AuthSession> {
  const res = await apiFetch<{ success?: boolean; data?: AuthSession } & AuthSession>(
    '/api/auth/register',
    { method: 'POST', body: input, skipAuthRefresh: true },
  );
  return adoptSession((res.data ?? res) as AuthSession);
}

/**
 * Calls POST /api/auth/login.
 * Returns a session, or an MFA challenge when the account has MFA enabled.
 * Throws AccountLockedError / RateLimitError on lockout or throttling.
 */
export async function login(input: {
  email: string;
  password: string;
  deviceId?: string;
}): Promise<LoginResult> {
  try {
    const res = await apiFetch<
      { success?: boolean; data?: LoginResult } & LoginResult
    >('/api/auth/login', { method: 'POST', body: input, skipAuthRefresh: true });
    const result = (res.data ?? res) as LoginResult;
    if (result.session) adoptSession(result.session);
    return result;
  } catch (e) {
    if (e instanceof MfaRequiredError) {
      return {
        mfaRequired: true,
        challengeId: e.challengeId,
        methods: e.methods,
      };
    }
    throw e;
  }
}

/**
 * Calls POST /api/auth/mfa/verify.
 * Completes an MFA challenge and returns the authenticated session.
 */
export async function verifyMfa(input: {
  challengeId: string;
  method: MfaMethod;
  code: string;
}): Promise<AuthSession> {
  const res = await apiFetch<{ success?: boolean; data?: AuthSession } & AuthSession>(
    '/api/auth/mfa/verify',
    { method: 'POST', body: input, skipAuthRefresh: true },
  );
  return adoptSession((res.data ?? res) as AuthSession);
}

/**
 * Calls POST /api/auth/mfa/enroll.
 * Starts enrollment of an additional MFA factor (TOTP/SMS/email).
 */
export async function enrollMfa(
  method: MfaMethod,
  token?: string,
): Promise<{ secret?: string; otpauthUrl?: string; phone?: string; email?: string }> {
  const res = await apiFetch<{ success?: boolean; data?: Record<string, string> }>(
    '/api/auth/mfa/enroll',
    { method: 'POST', body: { method }, token },
  );
  return (res.data ?? {}) as { secret?: string; otpauthUrl?: string; phone?: string; email?: string };
}

/**
 * Calls POST /api/auth/mfa/confirm.
 * Confirms an MFA enrollment with a verification code.
 */
export async function confirmMfa(
  input: { method: MfaMethod; code: string },
  token?: string,
): Promise<void> {
  await apiFetch('/api/auth/mfa/confirm', { method: 'POST', body: input, token });
}

/**
 * Calls POST /api/auth/mfa/disable.
 * Disables MFA for the authenticated account.
 */
export async function disableMfa(
  input: { method: MfaMethod; code: string },
  token?: string,
): Promise<void> {
  await apiFetch('/api/auth/mfa/disable', { method: 'POST', body: input, token });
}

/**
 * Calls POST /api/auth/magic-link/request.
 * Sends a single-use magic link to the given email address.
 */
export async function requestMagicLink(email: string): Promise<void> {
  await apiFetch('/api/auth/magic-link/request', {
    method: 'POST',
    body: { email },
    skipAuthRefresh: true,
  });
}

/**
 * Calls POST /api/auth/magic-link/verify.
 * Exchanges a magic-link token for an authenticated session.
 */
export async function verifyMagicLink(token: string): Promise<AuthSession> {
  const res = await apiFetch<{ success?: boolean; data?: AuthSession } & AuthSession>(
    '/api/auth/magic-link/verify',
    { method: 'POST', body: { token }, skipAuthRefresh: true },
  );
  return adoptSession((res.data ?? res) as AuthSession);
}

/**
 * Calls POST /api/auth/oauth/:provider/callback.
 * Exchanges an OAuth2 authorization code for an authenticated session.
 */
export async function completeOAuthLogin(
  provider: string,
  input: { code: string; redirectUri?: string; state?: string },
): Promise<AuthSession> {
  const res = await apiFetch<{ success?: boolean; data?: AuthSession } & AuthSession>(
    `/api/auth/oauth/${encodeURIComponent(provider)}/callback`,
    { method: 'POST', body: input, skipAuthRefresh: true },
  );
  return adoptSession((res.data ?? res) as AuthSession);
}

/**
 * Calls POST /api/auth/webauthn/register/options.
 * Returns WebAuthn creation options for enrolling a FIDO2 credential.
 */
export async function getWebAuthnRegistrationOptions(
  token?: string,
): Promise<WebAuthnRegistrationOptions> {
  const res = await apiFetch<{ success?: boolean; data?: WebAuthnRegistrationOptions }>(
    '/api/auth/webauthn/register/options',
    { method: 'POST', token },
  );
  return (res.data ?? res) as WebAuthnRegistrationOptions;
}

/**
 * Calls POST /api/auth/webauthn/register/verify.
 * Verifies and stores a newly created WebAuthn credential.
 */
export async function verifyWebAuthnRegistration(
  attestation: Record<string, unknown>,
  token?: string,
): Promise<void> {
  await apiFetch('/api/auth/webauthn/register/verify', {
    method: 'POST',
    body: attestation,
    token,
  });
}

/**
 * Calls POST /api/auth/webauthn/login/options.
 * Returns WebAuthn request options for passwordless sign-in.
 */
export async function getWebAuthnLoginOptions(
  email?: string,
): Promise<WebAuthnAuthenticationOptions> {
  const res = await apiFetch<{ success?: boolean; data?: WebAuthnAuthenticationOptions }>(
    '/api/auth/webauthn/login/options',
    { method: 'POST', body: email ? { email } : {}, skipAuthRefresh: true },
  );
  return (res.data ?? res) as WebAuthnAuthenticationOptions;
}

/**
 * Calls POST /api/auth/webauthn/login/verify.
 * Verifies a WebAuthn assertion and returns an authenticated session.
 */
export async function verifyWebAuthnLogin(
  assertion: Record<string, unknown>,
): Promise<AuthSession> {
  const res = await apiFetch<{ success?: boolean; data?: AuthSession } & AuthSession>(
    '/api/auth/webauthn/login/verify',
    { method: 'POST', body: assertion, skipAuthRefresh: true },
  );
  return adoptSession((res.data ?? res) as AuthSession);
}

/**
 * Calls POST /api/auth/logout.
 * Revokes the current session and clears locally stored tokens.
 */
export async function logout(token?: string): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', {
      method: 'POST',
      token: token ?? tokenPair?.accessToken,
      skipAuthRefresh: true,
    });
  } finally {
    setTokens(null);
  }
}

/**
 * Calls POST /api/auth/logout-all.
 * Revokes every active session for the authenticated user.
 */
export async function logoutAll(token?: string): Promise<void> {
  try {
    await apiFetch('/api/auth/logout-all', {
      method: 'POST',
      token: token ?? tokenPair?.accessToken,
      skipAuthRefresh: true,
    });
  } finally {
    setTokens(null);
  }
}

/**
 * Calls GET /api/auth/sessions.
 * Lists active sessions with device metadata for the authenticated user.
 */
export async function fetchSessions(token?: string): Promise<SessionInfo[]> {
  const res = await apiFetch<{ success?: boolean; data?: SessionInfo[] }>(
    '/api/auth/sessions',
    { token },
  );
  return res.data ?? [];
}

/**
 * Calls DELETE /api/auth/sessions/:sessionId.
 * Revokes a specific session (e.g. a lost device).
 */
export async function revokeSession(sessionId: string, token?: string): Promise<void> {
  await apiFetch(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    token,
  });
}

/**
 * Calls POST /api/auth/refresh.
 * Manually rotates the refresh token and returns the new token pair.
 */
export async function refreshSession(): Promise<TokenPair | null> {
  return refreshTokens();
}

/**
 * Calls GET /api/auth/me.
 * Returns the profile of the currently authenticated user.
 */
export async function fetchCurrentUser(token?: string): Promise<AuthUser> {
  const res = await apiFetch<{ success?: boolean; data?: AuthUser } & AuthUser>(
    '/api/auth/me',
    { token },
  );
  return (res.data ?? res) as AuthUser;
}

// ---------------------------------------------------------------------------
// Retention Configuration (admin)
// ---------------------------------------------------------------------------

/**
 * Calls GET /api/admin/retention.
 * Returns all retention configuration entries. Admin only.
 */
export async function fetchRetentionConfigs(
  token: string,
): Promise<RetentionConfig[]> {
  const res = await apiFetch<{ success: boolean; data: RetentionConfig[] }>(
    '/api/admin/retention',
    { token },
  );
  return res.data;
}

/**
 * Calls PUT /api/admin/retention/:dataType.
 * Creates or updates a retention configuration. Admin only.
 */
export async function upsertRetentionConfig(
  dataType: string,
  updates: { retentionDays?: number; enabled?: boolean; description?: string },
  token: string,
): Promise<RetentionConfig> {
  const res = await apiFetch<{ success: boolean; data: RetentionConfig }>(
    `/api/admin/retention/${encodeURIComponent(dataType)}`,
    { method: 'PUT', body: updates, token },
  );
  return res.data;
}
