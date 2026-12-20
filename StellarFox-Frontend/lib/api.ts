// ============================================================
// BANKERCHANGER — API Client (lib)
// Typed fetch wrappers for all backend REST endpoints.
// Base URL from process.env.NEXT_PUBLIC_API_URL
// ============================================================

import type { Bet, Market, MarketStats, Portfolio } from '../src/types';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// ─── Typed error ─────────────────────────────────────────────────────────────

export class APIError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'APIError';
  }
}

export class TimeoutError extends Error {
  constructor(message = 'Request timeout (10s)') {
    super(message);
    this.name = 'TimeoutError';
  }
}

/** Raised when the backend requires a second factor (TOTP/SMS/email/WebAuthn). */
export class MFARequiredError extends APIError {
  constructor(
    message: string,
    public readonly mfaToken?: string,
    public readonly methods?: string[],
  ) {
    super(401, message);
    this.name = 'MFARequiredError';
  }
}

/** Raised when an account is locked out after repeated failed attempts. */
export class AccountLockedError extends APIError {
  constructor(
    message: string,
    public readonly retryAfterSeconds?: number,
  ) {
    super(423, message);
    this.name = 'AccountLockedError';
  }
}

/** Raised when rate limiting rejects a request. */
export class RateLimitError extends APIError {
  constructor(
    message: string,
    public readonly retryAfterSeconds?: number,
  ) {
    super(429, message);
    this.name = 'RateLimitError';
  }
}

/** Raised when the session/refresh token is no longer valid (revoked or expired). */
export class SessionRevokedError extends APIError {
  constructor(message = 'Session expired or revoked') {
    super(401, message);
    this.name = 'SessionRevokedError';
  }
}

const TIMEOUT_MS = 10000; // 10 seconds

// ─── Session / token storage ──────────────────────────────────────────────────
// Access tokens are kept in memory only; the refresh token is persisted so a
// page reload can silently rotate it. Never log these values.

const ACCESS_TOKEN_KEY = 'bc_access_token';
const REFRESH_TOKEN_KEY = 'bc_refresh_token';

let accessToken: string | null = null;
let refreshToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

function readStoredRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeStoredRefreshToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) window.localStorage.setItem(REFRESH_TOKEN_KEY, token);
    else window.localStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    /* storage unavailable — ignore */
  }
}

/** Store a freshly issued token pair (called after login / MFA / OAuth callback). */
export function setAuthTokens(tokens: { accessToken: string; refreshToken?: string }): void {
  accessToken = tokens.accessToken;
  if (tokens.refreshToken !== undefined) {
    refreshToken = tokens.refreshToken;
    writeStoredRefreshToken(tokens.refreshToken);
  }
}

/** Clear all local auth state (logout / revocation). */
export function clearAuthTokens(): void {
  accessToken = null;
  refreshToken = null;
  writeStoredRefreshToken(null);
}

function getRefreshToken(): string | null {
  if (refreshToken) return refreshToken;
  refreshToken = readStoredRefreshToken();
  return refreshToken;
}

// ─── Error parsing ────────────────────────────────────────────────────────────

interface AuthErrorBody {
  error?: string;
  message?: string;
  code?: string;
  mfa_token?: string;
  methods?: string[];
  retry_after?: number;
}

async function parseErrorBody(res: Response): Promise<AuthErrorBody> {
  try {
    const text = await res.text();
    if (!text) return {};
    return JSON.parse(text) as AuthErrorBody;
  } catch {
    return {};
  }
}

async function toAPIError(res: Response): Promise<APIError> {
  const body = await parseErrorBody(res);
  const message = body.message ?? body.error ?? `API error ${res.status}: ${res.statusText}`;
  const retryAfter =
    body.retry_after ?? (res.headers.get('Retry-After') ? Number(res.headers.get('Retry-After')) : undefined);

  if (res.status === 423 || body.code === 'ACCOUNT_LOCKED') {
    return new AccountLockedError(message, retryAfter);
  }
  if (res.status === 429 || body.code === 'RATE_LIMITED') {
    return new RateLimitError(message, retryAfter);
  }
  if (body.code === 'MFA_REQUIRED' || body.mfa_token) {
    return new MFARequiredError(message, body.mfa_token, body.methods);
  }
  return new APIError(res.status, message);
}

// ─── Token refresh (single-flight, rotation-aware) ────────────────────────────

async function performRefresh(): Promise<string | null> {
  const currentRefresh = getRefreshToken();
  if (!currentRefresh) return null;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE}/api/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: currentRefresh }),
      signal: controller.signal,
    });
    if (!res.ok) {
      // Refresh token rejected → session revoked/expired; drop local state.
      clearAuthTokens();
      return null;
    }
    const data = (await res.json()) as { access_token?: string; refresh_token?: string };
    if (!data.access_token) {
      clearAuthTokens();
      return null;
    }
    setAuthTokens({
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? currentRefresh,
    });
    return data.access_token;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = performRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

// ─── Core fetch helper ────────────────────────────────────────────────────────

interface ApiFetchOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  /** Set to false to skip the Authorization header (e.g. login endpoints). */
  auth?: boolean;
  /** Internal: prevents infinite refresh loops. */
  _retried?: boolean;
}

async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { method = 'GET', body, headers = {}, auth = true, _retried = false } = options;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  const requestHeaders: Record<string, string> = { ...headers };
  if (body !== undefined && !('Content-Type' in requestHeaders)) {
    requestHeaders['Content-Type'] = 'application/json';
  }
  if (auth && accessToken) {
    requestHeaders.Authorization = `Bearer ${accessToken}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers: requestHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') {
      throw new TimeoutError();
    }
    throw new APIError(0, (e as Error).message);
  } finally {
    clearTimeout(timeoutId);
  }

  // 401 → attempt a single refresh-token rotation, then replay the request.
  if (res.status === 401 && auth && !_retried) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      return apiFetch<T>(path, { ...options, _retried: true });
    }
    throw new SessionRevokedError();
  }

  if (!res.ok) {
    throw await toAPIError(res);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface MarketFilters {
  status?: string;
  weight_class?: string;
  search?: string;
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

export interface OutcomeOdds {
  outcome: string;
  multiplier: number;
  implied_probability: number;
  pool: string;
  total_pool: string;
}

export interface MarketOdds {
  market_id: string;
  fighter_a: OutcomeOdds;
  fighter_b: OutcomeOdds;
  draw: OutcomeOdds;
  total_pool: string;
}

export interface PlatformStats {
  total_markets: number;
  open_markets: number;
  total_volume_xlm: number;
  total_bettors: number;
}

// ─── API functions ────────────────────────────────────────────────────────────

/** GET /api/markets — list with optional filters and pagination */
export async function fetchMarkets(
  filters?: MarketFilters,
  pagination?: PaginationParams,
): Promise<MarketListResponse> {
  const params = new URLSearchParams();
  if (filters?.status) params.set('status', filters.status);
  if (filters?.weight_class) params.set('weight_class', filters.weight_class);
  if (filters?.search) params.set('search', filters.search);
  if (pagination?.page) params.set('page', pagination.page.toString());
  if (pagination?.limit) params.set('limit', pagination.limit.toString());
  const qs = params.toString();
  return apiFetch<MarketListResponse>(`/api/markets${qs ? `?${qs}` : ''}`);
}

/** GET /api/markets/:market_id — single market with live odds */
export async function fetchMarketById(market_id: string): Promise<Market> {
  return apiFetch<Market>(`/api/markets/${market_id}`);
}

/** GET /api/markets/:market_id/bets — all bets for a market */
export async function fetchBetsByMarket(market_id: string): Promise<Bet[]> {
  return apiFetch<Bet[]>(`/api/markets/${market_id}/bets`);
}

/** GET /api/portfolio/:address — full portfolio for a wallet address */
export async function fetchPortfolio(address: string): Promise<Portfolio> {
  return apiFetch<Portfolio>(`/api/portfolio/${address}`);
}

/** GET /api/markets/:market_id/stats — aggregate market statistics */
export async function fetchMarketStats(market_id: string): Promise<MarketStats> {
  return apiFetch<MarketStats>(`/api/markets/${market_id}/stats`);
}

/** GET /api/markets/:market_id/odds — live parimutuel odds for a market */
export async function fetchOdds(
  market_id: string,
  outcome?: 'fighter_a' | 'fighter_b' | 'draw',
): Promise<MarketOdds | OutcomeOdds> {
  const qs = outcome ? `?outcome=${outcome}` : '';
  return apiFetch<MarketOdds | OutcomeOdds>(`/api/markets/${market_id}/odds${qs}`);
}

/** GET /api/stats — platform-wide statistics */
export async function fetchPlatformStats(): Promise<PlatformStats> {
  return apiFetch<PlatformStats>(`/api/stats`);
}

// ─── Authentication endpoints ─────────────────────────────────────────────────

export interface LoginResponse {
  access_token: string;
  refresh_token?: string;
  mfa_required?: boolean;
  mfa_token?: string;
  methods?: string[];
}

export interface SessionInfo {
  id: string;
  device?: string;
  ip?: string;
  created_at: string;
  last_seen_at?: string;
  current?: boolean;
}

/** POST /api/auth/login — email/password login (may return MFA challenge). */
export async function login(email: string, password: string): Promise<LoginResponse> {
  const data = await apiFetch<LoginResponse>('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    auth: false,
  });
  if (data.access_token) {
    setAuthTokens({ accessToken: data.access_token, refreshToken: data.refresh_token });
  }
  return data;
}

/** POST /api/auth/mfa/verify — complete an MFA challenge (TOTP/SMS/email/WebAuthn). */
export async function verifyMFA(
  mfaToken: string,
  code: string,
  method?: 'totp' | 'sms' | 'email' | 'webauthn',
): Promise<LoginResponse> {
  const data = await apiFetch<LoginResponse>('/api/auth/mfa/verify', {
    method: 'POST',
    body: { mfa_token: mfaToken, code, method },
    auth: false,
  });
  if (data.access_token) {
    setAuthTokens({ accessToken: data.access_token, refreshToken: data.refresh_token });
  }
  return data;
}

/** POST /api/auth/magic-link — request a passwordless magic link. */
export async function requestMagicLink(email: string): Promise<void> {
  await apiFetch<void>('/api/auth/magic-link', {
    method: 'POST',
    body: { email },
    auth: false,
  });
}

/** POST /api/auth/magic-link/verify — exchange a magic-link token for a session. */
export async function verifyMagicLink(token: string): Promise<LoginResponse> {
  const data = await apiFetch<LoginResponse>('/api/auth/magic-link/verify', {
    method: 'POST',
    body: { token },
    auth: false,
  });
  if (data.access_token) {
    setAuthTokens({ accessToken: data.access_token, refreshToken: data.refresh_token });
  }
  return data;
}

/** POST /api/auth/logout — revoke the current session server-side. */
export async function logout(): Promise<void> {
  try {
    await apiFetch<void>('/api/auth/logout', {
      method: 'POST',
      body: { refresh_token: getRefreshToken() },
    });
  } finally {
    clearAuthTokens();
  }
}

/** GET /api/auth/sessions — list active sessions/devices for the current user. */
export async function fetchSessions(): Promise<SessionInfo[]> {
  return apiFetch<SessionInfo[]>('/api/auth/sessions');
}

/** DELETE /api/auth/sessions/:id — revoke a specific session/device. */
export async function revokeSession(sessionId: string): Promise<void> {
  await apiFetch<void>(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
}
