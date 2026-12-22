/**
 * APIStore — API request state and caching
 * Manages loading states, errors, and cached data for API calls.
 * Works alongside React Query but provides global state for specific needs.
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

export type APIEndpoint = 'markets' | 'portfolio' | 'leaderboard' | 'achievements' | 'profile';

export interface APICache<T = unknown> {
  data: T | null;
  timestamp: number;
  isStale: boolean;
}

export interface APIState {
  // Loading state per endpoint
  loadingEndpoints: Set<APIEndpoint>;

  // Error state per endpoint
  errors: Record<APIEndpoint, string | null>;

  // Cache
  cache: Record<APIEndpoint, APICache>;

  // Last successful fetch timestamp
  lastFetchTime: Record<APIEndpoint, number | null>;

  // Actions
  setIsLoading: (endpoint: APIEndpoint, loading: boolean) => void;
  setError: (endpoint: APIEndpoint, error: string | null) => void;
  cacheData: <T>(endpoint: APIEndpoint, data: T) => void;
  invalidateCache: (endpoint: APIEndpoint) => void;
  invalidateAllCache: () => void;
  clearErrors: () => void;
  reset: () => void;
}

const CACHE_DURATION_MS = 5 * 60 * 1000; // 5 minutes

export const useAPIStore = create<APIState>()(
  devtools(
    (set) => ({
      // Initial state
      loadingEndpoints: new Set(),
      errors: {
        markets: null,
        portfolio: null,
        leaderboard: null,
        achievements: null,
        profile: null,
      },
      cache: {
        markets: { data: null, timestamp: 0, isStale: true },
        portfolio: { data: null, timestamp: 0, isStale: true },
        leaderboard: { data: null, timestamp: 0, isStale: true },
        achievements: { data: null, timestamp: 0, isStale: true },
        profile: { data: null, timestamp: 0, isStale: true },
      },
      lastFetchTime: {
        markets: null,
        portfolio: null,
        leaderboard: null,
        achievements: null,
        profile: null,
      },

      // Loading management
      setIsLoading: (endpoint, loading) =>
        set((state) => {
          const newLoading = new Set(state.loadingEndpoints);
          if (loading) {
            newLoading.add(endpoint);
          } else {
            newLoading.delete(endpoint);
          }
          return { loadingEndpoints: newLoading };
        }),

      // Error management
      setError: (endpoint, error) =>
        set((state) => ({
          errors: {
            ...state.errors,
            [endpoint]: error,
          },
        })),

      // Cache management
      cacheData: (endpoint, data) =>
        set((state) => ({
          cache: {
            ...state.cache,
            [endpoint]: {
              data,
              timestamp: Date.now(),
              isStale: false,
            },
          },
          lastFetchTime: {
            ...state.lastFetchTime,
            [endpoint]: Date.now(),
          },
        })),

      // Invalidate single endpoint cache
      invalidateCache: (endpoint) =>
        set((state) => ({
          cache: {
            ...state.cache,
            [endpoint]: {
              ...state.cache[endpoint],
              isStale: true,
            },
          },
        })),

      // Invalidate all cache
      invalidateAllCache: () =>
        set((state) => ({
          cache: Object.entries(state.cache).reduce(
            (acc, [key, value]) => ({
              ...acc,
              [key]: { ...value, isStale: true },
            }),
            {} as Record<APIEndpoint, APICache>
          ),
        })),

      // Clear all errors
      clearErrors: () =>
        set({
          errors: {
            markets: null,
            portfolio: null,
            leaderboard: null,
            achievements: null,
            profile: null,
          },
        }),

      // Reset to initial state
      reset: () =>
        set({
          loadingEndpoints: new Set(),
          errors: {
            markets: null,
            portfolio: null,
            leaderboard: null,
            achievements: null,
            profile: null,
          },
          cache: {
            markets: { data: null, timestamp: 0, isStale: true },
            portfolio: { data: null, timestamp: 0, isStale: true },
            leaderboard: { data: null, timestamp: 0, isStale: true },
            achievements: { data: null, timestamp: 0, isStale: true },
            profile: { data: null, timestamp: 0, isStale: true },
          },
          lastFetchTime: {
            markets: null,
            portfolio: null,
            leaderboard: null,
            achievements: null,
            profile: null,
          },
        }),
    }),
    { name: 'APIStore' }
  )
);

/**
 * Memoized selector: Check if endpoint is loading
 */
export const selectIsLoading =
  (endpoint: APIEndpoint) =>
  (state: APIState): boolean => {
    return state.loadingEndpoints.has(endpoint);
  };

/**
 * Memoized selector: Get error for endpoint
 */
export const selectError =
  (endpoint: APIEndpoint) =>
  (state: APIState): string | null => {
    return state.errors[endpoint];
  };

/**
 * Memoized selector: Get cached data
 */
export const selectCachedData =
  (endpoint: APIEndpoint) =>
  (state: APIState): unknown | null => {
    const cached = state.cache[endpoint];
    // Return null if cache is stale
    if (cached.isStale) return null;
    // Return null if cache expired
    if (Date.now() - cached.timestamp > CACHE_DURATION_MS) return null;
    return cached.data;
  };

/**
 * Memoized selector: Get cache validity info
 */
export const selectCacheValidity =
  (endpoint: APIEndpoint) =>
  (state: APIState) => {
    const cached = state.cache[endpoint];
    return {
      isValid: !cached.isStale && Date.now() - cached.timestamp <= CACHE_DURATION_MS,
      ageMs: Date.now() - cached.timestamp,
      isStale: cached.isStale,
    };
  };
