/**
 * WalletStore — Wallet connection and balance state
 * Manages wallet address, balance, network selection, and connection state.
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

export type Network = 'testnet' | 'mainnet';

export interface WalletState {
  // Connection
  walletAddress: string | null;
  isConnecting: boolean;
  isDisconnecting: boolean;

  // Balance
  balance: number | null; // In stroops (1 XLM = 10,000,000 stroops)
  nativeBalance: number | null; // In XLM (for display)

  // Network
  network: Network;

  // Wallet info
  walletName?: string; // 'Stellar Expert Wallet', 'Lobstr', etc.
  publicKey?: string;
  isReadOnly: boolean;

  // Error state
  error: string | null;

  // Actions
  setWalletAddress: (address: string | null) => void;
  setIsConnecting: (connecting: boolean) => void;
  setIsDisconnecting: (disconnecting: boolean) => void;
  setBalance: (balanceStroops: number) => void;
  setNativeBalance: (balanceXLM: number) => void;
  setNetwork: (network: Network) => void;
  setWalletInfo: (name?: string, publicKey?: string, isReadOnly?: boolean) => void;
  setError: (error: string | null) => void;
  disconnect: () => void;
}

export const useWalletStore = create<WalletState>()(
  devtools(
    (set) => ({
      // Initial state
      walletAddress: null,
      isConnecting: false,
      isDisconnecting: false,
      balance: null,
      nativeBalance: null,
      network: (process.env.NEXT_PUBLIC_STELLAR_NETWORK as Network) ?? 'testnet',
      walletName: undefined,
      publicKey: undefined,
      isReadOnly: false,
      error: null,

      // Connection
      setWalletAddress: (address) => set({ walletAddress: address }),
      setIsConnecting: (connecting) => set({ isConnecting: connecting }),
      setIsDisconnecting: (disconnecting) => set({ isDisconnecting: disconnecting }),

      // Balance
      setBalance: (balanceStroops) =>
        set({
          balance: balanceStroops,
          nativeBalance: balanceStroops / 10_000_000,
        }),

      setNativeBalance: (balanceXLM) =>
        set({
          nativeBalance: balanceXLM,
          balance: balanceXLM * 10_000_000,
        }),

      // Network
      setNetwork: (network) => set({ network }),

      // Wallet info
      setWalletInfo: (name, publicKey, isReadOnly) =>
        set({
          walletName: name,
          publicKey,
          isReadOnly: isReadOnly ?? false,
        }),

      // Error handling
      setError: (error) => set({ error }),

      // Disconnect
      disconnect: () =>
        set({
          walletAddress: null,
          balance: null,
          nativeBalance: null,
          walletName: undefined,
          publicKey: undefined,
          isReadOnly: false,
          error: null,
        }),
    }),
    { name: 'WalletStore' }
  )
);

/**
 * Memoized selector: Get formatted balance for display
 */
export const selectFormattedBalance = (state: WalletState): string => {
  if (state.balance === null) return '0 XLM';
  const xlm = state.balance / 10_000_000;
  return `${xlm.toFixed(2)} XLM`;
};

/**
 * Memoized selector: Get wallet connection status
 */
export const selectWalletStatus = (state: WalletState) => ({
  isConnected: !!state.walletAddress,
  isConnecting: state.isConnecting,
  isDisconnecting: state.isDisconnecting,
  hasError: !!state.error,
});

/**
 * Memoized selector: Get wallet display name
 */
export const selectWalletDisplayName = (state: WalletState): string => {
  if (!state.walletAddress) return 'No wallet';
  if (state.walletName) return state.walletName;
  // Truncate address
  return `${state.walletAddress.slice(0, 6)}...${state.walletAddress.slice(-6)}`;
};
