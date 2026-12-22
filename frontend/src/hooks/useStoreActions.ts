/**
 * useStoreActions — Composable hooks for common store operations
 * Prevents prop-drilling by providing easy access to store actions.
 * Usage: Use these hooks instead of passing callbacks via props.
 *
 * Rules:
 *   - Max 2 levels of prop-drilling allowed
 *   - Use these hooks to avoid passing callbacks through multiple levels
 *   - Each hook focuses on a specific domain
 */

import { useCallback } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAccountStore } from '../store/accountStore';
import { useTransactionStore } from '../store/transactionStore';
import { useWalletStore } from '../store/walletStore';
import { useUIStore } from '../store/uiStore';
import { useWebSocketStore } from '../store/websocketStore';
import { useAPIStore } from '../store/apiStore';

// ============================================================
// Auth Hooks
// ============================================================

export const useAuthActions = () => {
  const store = useAuthStore();
  return useCallback(() => ({
    login: store.login,
    logout: store.logout,
    verify2FA: store.verify2FA,
    clearError: store.clearError,
  }), [store.login, store.logout, store.verify2FA, store.clearError]);
};

export const useAuthState = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const error = useAuthStore((s) => s.error);
  const isLoading = useAuthStore((s) => s.isLoading);

  return useCallback(() => ({
    isAuthenticated,
    user,
    error,
    isLoading,
  }), [isAuthenticated, user, error, isLoading]);
};

// ============================================================
// Account Hooks
// ============================================================

export const useAccountActions = () => {
  const store = useAccountStore();
  return useCallback(() => ({
    setProfile: store.setProfile,
    updateProfile: store.updateProfile,
    setAchievements: store.setAchievements,
    clearAccountData: store.clearAccountData,
  }), [
    store.setProfile,
    store.updateProfile,
    store.setAchievements,
    store.clearAccountData,
  ]);
};

export const useAccountState = () => {
  const profile = useAccountStore((s) => s.profile);
  const achievements = useAccountStore((s) => s.achievements);
  const isLoadingProfile = useAccountStore((s) => s.isLoadingProfile);

  return useCallback(() => ({
    profile,
    achievements,
    isLoadingProfile,
  }), [profile, achievements, isLoadingProfile]);
};

// ============================================================
// Transaction Hooks
// ============================================================

export const useTransactionActions = () => {
  const store = useTransactionStore();
  return useCallback(() => ({
    addTransaction: store.addTransaction,
    updateTransaction: store.updateTransaction,
    setTransactionHistory: store.setTransactionHistory,
    setCurrentTxStatus: store.setCurrentTxStatus,
  }), [
    store.addTransaction,
    store.updateTransaction,
    store.setTransactionHistory,
    store.setCurrentTxStatus,
  ]);
};

export const useTransactionState = () => {
  const transactions = useTransactionStore((s) => s.transactions);
  const pendingTransactions = useTransactionStore((s) => s.pendingTransactions);
  const currentTxStatus = useTransactionStore((s) => s.currentTxStatus);
  const isLoading = useTransactionStore((s) => s.isLoadingHistory);

  return useCallback(() => ({
    transactions,
    pendingTransactions,
    currentTxStatus,
    isLoading,
  }), [transactions, pendingTransactions, currentTxStatus, isLoading]);
};

// ============================================================
// Wallet Hooks
// ============================================================

export const useWalletActions = () => {
  const store = useWalletStore();
  return useCallback(() => ({
    setWalletAddress: store.setWalletAddress,
    setBalance: store.setBalance,
    setNetwork: store.setNetwork,
    disconnect: store.disconnect,
  }), [
    store.setWalletAddress,
    store.setBalance,
    store.setNetwork,
    store.disconnect,
  ]);
};

export const useWalletState = () => {
  const walletAddress = useWalletStore((s) => s.walletAddress);
  const balance = useWalletStore((s) => s.balance);
  const nativeBalance = useWalletStore((s) => s.nativeBalance);
  const network = useWalletStore((s) => s.network);
  const isConnecting = useWalletStore((s) => s.isConnecting);

  return useCallback(() => ({
    walletAddress,
    balance,
    nativeBalance,
    network,
    isConnecting,
  }), [walletAddress, balance, nativeBalance, network, isConnecting]);
};

// ============================================================
// UI Hooks
// ============================================================

export const useUIActions = () => {
  const store = useUIStore();
  return useCallback(() => ({
    addToast: store.addToast,
    removeToast: store.removeToast,
    openModal: store.openModal,
    closeModal: store.closeModal,
    closeAllModals: store.closeAllModals,
    setIsDarkMode: store.setIsDarkMode,
    toggleSidebar: store.toggleSidebar,
  }), [
    store.addToast,
    store.removeToast,
    store.openModal,
    store.closeModal,
    store.closeAllModals,
    store.setIsDarkMode,
    store.toggleSidebar,
  ]);
};

export const useUIState = () => {
  const toasts = useUIStore((s) => s.toasts);
  const isDarkMode = useUIStore((s) => s.isDarkMode);
  const isSidebarOpen = useUIStore((s) => s.isSidebarOpen);
  const isLoading = useUIStore((s) => s.isLoading);

  return useCallback(() => ({
    toasts,
    isDarkMode,
    isSidebarOpen,
    isLoading,
  }), [toasts, isDarkMode, isSidebarOpen, isLoading]);
};

// ============================================================
// WebSocket Hooks
// ============================================================

export const useWebSocketActions = () => {
  const store = useWebSocketStore();
  return useCallback(() => ({
    setIsConnected: store.setIsConnected,
    subscribe: store.subscribe,
    unsubscribe: store.unsubscribe,
    updatePrice: store.updatePrice,
    addEvent: store.addEvent,
  }), [
    store.setIsConnected,
    store.subscribe,
    store.unsubscribe,
    store.updatePrice,
    store.addEvent,
  ]);
};

export const useWebSocketState = () => {
  const isConnected = useWebSocketStore((s) => s.isConnected);
  const isConnecting = useWebSocketStore((s) => s.isConnecting);
  const subscriptions = useWebSocketStore((s) => s.subscriptions);
  const priceUpdates = useWebSocketStore((s) => s.priceUpdates);

  return useCallback(() => ({
    isConnected,
    isConnecting,
    subscriptions: Array.from(subscriptions),
    priceUpdates,
  }), [isConnected, isConnecting, subscriptions, priceUpdates]);
};

// ============================================================
// API Hooks
// ============================================================

export const useAPIActions = () => {
  const store = useAPIStore();
  return useCallback(() => ({
    setIsLoading: store.setIsLoading,
    setError: store.setError,
    cacheData: store.cacheData,
    invalidateCache: store.invalidateCache,
    invalidateAllCache: store.invalidateAllCache,
  }), [
    store.setIsLoading,
    store.setError,
    store.cacheData,
    store.invalidateCache,
    store.invalidateAllCache,
  ]);
};

export const useAPIState = () => {
  const loadingEndpoints = useAPIStore((s) => s.loadingEndpoints);
  const errors = useAPIStore((s) => s.errors);
  const cache = useAPIStore((s) => s.cache);

  return useCallback(() => ({
    loadingEndpoints: Array.from(loadingEndpoints),
    errors,
    cache,
  }), [loadingEndpoints, errors, cache]);
};

// ============================================================
// Combined Hooks for Multi-Store Operations
// ============================================================

/**
 * Hook for handling logout (clears multiple stores)
 */
export const useLogout = () => {
  const authLogout = useAuthStore((s) => s.logout);
  const clearAccountData = useAccountStore((s) => s.clearAccountData);
  const clearTransactionHistory = useTransactionStore((s) => s.clearTransactionHistory);
  const walletDisconnect = useWalletStore((s) => s.disconnect);
  const uiCloseAllModals = useUIStore((s) => s.closeAllModals);

  return useCallback(async () => {
    // Close all modals first
    uiCloseAllModals();

    // Clear all data
    clearAccountData();
    clearTransactionHistory();
    walletDisconnect();

    // Logout from auth (hits API)
    await authLogout();
  }, [
    authLogout,
    clearAccountData,
    clearTransactionHistory,
    walletDisconnect,
    uiCloseAllModals,
  ]);
};

/**
 * Hook for showing success/error toasts
 */
export const useToast = () => {
  const addToast = useUIStore((s) => s.addToast);

  return {
    success: useCallback(
      (message: string, title?: string) =>
        addToast({ type: 'success', title, message }),
      [addToast]
    ),
    error: useCallback(
      (message: string, title?: string) =>
        addToast({ type: 'error', title, message }),
      [addToast]
    ),
    warning: useCallback(
      (message: string, title?: string) =>
        addToast({ type: 'warning', title, message }),
      [addToast]
    ),
    info: useCallback(
      (message: string, title?: string) =>
        addToast({ type: 'info', title, message }),
      [addToast]
    ),
  };
};
