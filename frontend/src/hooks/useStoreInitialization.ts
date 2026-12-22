/**
 * useStoreInitialization — Initialize all stores on app load
 * - Restore user session from auth tokens
 * - Connect to WebSocket
 * - Load cached data
 * - Setup store lifecycle
 */

import { useEffect } from 'react';
import { useAuthStore, useAuthLifecycle } from '@/store/authStore';
import { useWalletStore } from '@/store/walletStore';
import { useWebSocketStore } from '@/store/websocketStore';
import { useAccountStore } from '@/store/accountStore';
import { useTransactionStore } from '@/store/transactionStore';

/**
 * Hook to initialize stores on app mount
 * Call this once in your root layout or App component
 */
export function useStoreInitialization() {
  const restoreSession = useAuthStore((s) => s.restoreSession);
  const checkAndRefreshToken = useAuthLifecycle().checkAndRefreshToken;
  const checkSessionTimeout = useAuthLifecycle().checkSessionTimeout;

  // Initialize on mount
  useEffect(() => {
    const initialize = async () => {
      // Restore auth session from stored tokens
      await restoreSession();
    };

    initialize();
  }, [restoreSession]);

  // Setup token refresh interval (every 1 minute)
  useEffect(() => {
    const interval = setInterval(checkAndRefreshToken, 60 * 1000);
    return () => clearInterval(interval);
  }, [checkAndRefreshToken]);

  // Setup session timeout check (every 30 seconds)
  useEffect(() => {
    const interval = setInterval(checkSessionTimeout, 30 * 1000);
    return () => clearInterval(interval);
  }, [checkSessionTimeout]);
}

/**
 * Hook to initialize WebSocket connection
 * Call this after user is authenticated
 */
export function useWebSocketInitialization(enabled: boolean = true) {
  const { setIsConnecting, setIsConnected, setError, setConnectionAttempts, subscribe } =
    useWebSocketStore();

  useEffect(() => {
    if (!enabled) return;

    let ws: WebSocket | null = null;
    let reconnectAttempts = 0;
    const maxReconnectAttempts = 5;
    const reconnectDelay = 3000; // 3 seconds

    const connect = () => {
      setIsConnecting(true);
      const wsUrl = process.env.NEXT_PUBLIC_WS_URL;

      if (!wsUrl) {
        setError('WebSocket URL not configured');
        setIsConnecting(false);
        return;
      }

      try {
        ws = new WebSocket(wsUrl);

        ws.onopen = () => {
          setIsConnected(true);
          setIsConnecting(false);
          setError(null);
          reconnectAttempts = 0;
          setConnectionAttempts(0);

          // Subscribe to default channels
          subscribe('prices');
          subscribe('markets');
          subscribe('transactions');
        };

        ws.onerror = (event) => {
          console.error('WebSocket error:', event);
          setError('WebSocket connection error');
          setIsConnecting(false);
        };

        ws.onclose = () => {
          setIsConnected(false);
          setIsConnecting(false);

          // Auto-reconnect with backoff
          if (reconnectAttempts < maxReconnectAttempts) {
            reconnectAttempts++;
            setConnectionAttempts(reconnectAttempts);

            const delay = reconnectDelay * Math.pow(2, reconnectAttempts - 1);
            console.log(`Reconnecting in ${delay}ms... (attempt ${reconnectAttempts})`);

            setTimeout(connect, delay);
          } else {
            setError('WebSocket connection failed. Max reconnection attempts reached.');
          }
        };

        ws.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            handleWebSocketMessage(message);
          } catch (err) {
            console.error('Failed to parse WebSocket message:', err);
          }
        };
      } catch (err) {
        console.error('Failed to create WebSocket:', err);
        setError(err instanceof Error ? err.message : 'Unknown error');
        setIsConnecting(false);
      }
    };

    connect();

    return () => {
      if (ws) {
        ws.close();
      }
    };
  }, [enabled, setIsConnecting, setIsConnected, setError, setConnectionAttempts, subscribe]);
}

/**
 * Handle incoming WebSocket messages
 */
function handleWebSocketMessage(message: any) {
  const { type, data } = message;

  switch (type) {
    case 'price_update':
      handlePriceUpdate(data);
      break;
    case 'market_update':
      handleMarketUpdate(data);
      break;
    case 'transaction_update':
      handleTransactionUpdate(data);
      break;
    case 'notification':
      handleNotification(data);
      break;
    default:
      console.warn('Unknown WebSocket message type:', type);
  }
}

/**
 * Handle price update from WebSocket
 */
function handlePriceUpdate(data: any) {
  const { asset, price } = data;
  const store = useWebSocketStore.getState();
  store.updatePrice(asset, price);
}

/**
 * Handle market update from WebSocket
 */
function handleMarketUpdate(data: any) {
  const { marketId, ...marketData } = data;
  const store = useWebSocketStore.getState();
  store.updateMarket(marketId, marketData);
}

/**
 * Handle transaction update from WebSocket
 */
function handleTransactionUpdate(data: any) {
  const { hash, status, error } = data;
  const txStore = useTransactionStore.getState();
  
  if (hash) {
    txStore.updateTransaction(hash, { status, error });

    // Remove from pending if confirmed or failed
    if (status === 'success' || status === 'error') {
      txStore.removePendingTransaction(hash);
    }
  }
}

/**
 * Handle notification from WebSocket
 */
function handleNotification(data: any) {
  const { type, message, severity } = data;
  // This would typically trigger a toast notification
  console.log(`[${severity}] ${type}: ${message}`);
}

/**
 * Hook to cleanup stores on unmount
 * Optional: use in root layout if you want to clear all stores on app close
 */
export function useStoreCleanup() {
  useEffect(() => {
    return () => {
      // Optionally clear stores on app unmount
      // useAuthStore.getState().logout();
      // useAccountStore.getState().clearAccountData();
    };
  }, []);
}

/**
 * Hook to load user data after authentication
 */
export function useLoadUserData(enabled: boolean = true) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const setIsLoadingProfile = useAccountStore((s) => s.setIsLoadingProfile);
  const setProfile = useAccountStore((s) => s.setProfile);
  const setAchievements = useAccountStore((s) => s.setAchievements);

  useEffect(() => {
    if (!enabled || !isAuthenticated) return;

    const loadData = async () => {
      setIsLoadingProfile(true);

      try {
        // Fetch user profile
        const profileRes = await fetch('/api/profile', {
          headers: { 'Content-Type': 'application/json' },
        });

        if (profileRes.ok) {
          const profile = await profileRes.json();
          setProfile(profile);
        }

        // Fetch achievements
        const achievementsRes = await fetch('/api/achievements', {
          headers: { 'Content-Type': 'application/json' },
        });

        if (achievementsRes.ok) {
          const achievements = await achievementsRes.json();
          setAchievements(achievements);
        }
      } catch (err) {
        console.error('Failed to load user data:', err);
      } finally {
        setIsLoadingProfile(false);
      }
    };

    loadData();
  }, [enabled, isAuthenticated, setIsLoadingProfile, setProfile, setAchievements]);
}

/**
 * Hook to sync activity time (for session timeout tracking)
 */
export function useActivityTracking(enabled: boolean = true) {
  const setLastActivity = useAuthStore((s) => s.setLastActivity);

  useEffect(() => {
    if (!enabled) return;

    const handleActivity = () => {
      setLastActivity();
    };

    // Track mouse, keyboard, and touch events
    const events = ['mousedown', 'keydown', 'touchstart'];

    events.forEach((event) => {
      document.addEventListener(event, handleActivity);
    });

    return () => {
      events.forEach((event) => {
        document.removeEventListener(event, handleActivity);
      });
    };
  }, [enabled, setLastActivity]);
}

/**
 * Complete app initialization hook
 * Use this single hook in your root layout
 */
export function useAppInitialization() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  // Initialize stores
  useStoreInitialization();

  // Initialize WebSocket (only if authenticated)
  useWebSocketInitialization(isAuthenticated);

  // Load user data
  useLoadUserData(isAuthenticated);

  // Track user activity
  useActivityTracking(isAuthenticated);

  // Optional cleanup on unmount
  useStoreCleanup();
}
