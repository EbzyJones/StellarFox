/**
 * TransactionStore — Transaction history and status
 * Manages user's transaction history, pending transactions, and status tracking.
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { TxStatus } from '../types';

export interface Transaction {
  hash: string;
  type: 'send' | 'receive' | 'trade' | 'contract' | 'other';
  amount: number;
  asset: string;
  fromAddress: string;
  toAddress: string;
  status: TxStatus['status'];
  error?: string;
  timestamp: number;
  blockHeight?: number;
  createdAt: string;
  confirmedAt?: string;
}

export interface TransactionState {
  // History
  transactions: Transaction[];
  pendingTransactions: Transaction[];
  
  // Current transaction status
  currentTxStatus: TxStatus;
  
  // Loading and pagination
  isLoadingHistory: boolean;
  hasMoreHistory: boolean;
  currentPage: number;
  
  // Filtering
  txTypeFilter: Transaction['type'] | 'all';
  statusFilter: TxStatus['status'] | 'all';

  // Error
  error: string | null;

  // Actions
  addTransaction: (tx: Transaction) => void;
  updateTransaction: (hash: string, updates: Partial<Transaction>) => void;
  removePendingTransaction: (hash: string) => void;
  setTransactionHistory: (transactions: Transaction[]) => void;
  setCurrentTxStatus: (status: TxStatus) => void;
  
  setIsLoadingHistory: (loading: boolean) => void;
  setHasMoreHistory: (hasMore: boolean) => void;
  setCurrentPage: (page: number) => void;
  
  setTxTypeFilter: (filter: Transaction['type'] | 'all') => void;
  setStatusFilter: (filter: TxStatus['status'] | 'all') => void;
  
  setError: (error: string | null) => void;
  clearTransactionHistory: () => void;
}

export const useTransactionStore = create<TransactionState>()(
  devtools(
    (set, get) => ({
      // Initial state
      transactions: [],
      pendingTransactions: [],
      currentTxStatus: { hash: null, status: 'idle', error: null },
      isLoadingHistory: false,
      hasMoreHistory: false,
      currentPage: 0,
      txTypeFilter: 'all',
      statusFilter: 'all',
      error: null,

      // Add or update pending transaction
      addTransaction: (tx) =>
        set((state) => ({
          ...state,
          pendingTransactions: [tx, ...state.pendingTransactions],
          currentTxStatus: {
            hash: tx.hash,
            status: tx.status,
            error: tx.error || null,
          },
        })),

      // Update transaction (move from pending to confirmed, update status, etc.)
      updateTransaction: (hash, updates) =>
        set((state) => ({
          ...state,
          pendingTransactions: state.pendingTransactions.map((tx) =>
            tx.hash === hash ? { ...tx, ...updates } : tx
          ),
          transactions: state.transactions.map((tx) =>
            tx.hash === hash ? { ...tx, ...updates } : tx
          ),
        })),

      // Remove from pending (transaction confirmed/failed)
      removePendingTransaction: (hash) =>
        set((state) => ({
          ...state,
          pendingTransactions: state.pendingTransactions.filter((tx) => tx.hash !== hash),
        })),

      // Set full transaction history (from API)
      setTransactionHistory: (transactions) => set({ transactions }),

      // Update current tx status (for TxStatusToast component)
      setCurrentTxStatus: (status) => set({ currentTxStatus: status }),

      // Loading state
      setIsLoadingHistory: (loading) => set({ isLoadingHistory: loading }),
      setHasMoreHistory: (hasMore) => set({ hasMoreHistory: hasMore }),
      setCurrentPage: (page) => set({ currentPage: page }),

      // Filtering
      setTxTypeFilter: (filter) => set({ txTypeFilter: filter }),
      setStatusFilter: (filter) => set({ statusFilter: filter }),

      // Error handling
      setError: (error) => set({ error }),

      // Clear all transaction data on logout
      clearTransactionHistory: () =>
        set({
          transactions: [],
          pendingTransactions: [],
          currentTxStatus: { hash: null, status: 'idle', error: null },
          error: null,
        }),
    }),
    { name: 'TransactionStore' }
  )
);

/**
 * Memoized selector: Get pending transactions
 */
export const selectPendingTransactions = (state: TransactionState): Transaction[] => {
  return state.pendingTransactions;
};

/**
 * Memoized selector: Get filtered transaction history
 */
export const selectFilteredTransactions = (state: TransactionState): Transaction[] => {
  let filtered = state.transactions;

  // Apply type filter
  if (state.txTypeFilter !== 'all') {
    filtered = filtered.filter((tx) => tx.type === state.txTypeFilter);
  }

  // Apply status filter
  if (state.statusFilter !== 'all') {
    filtered = filtered.filter((tx) => tx.status === state.statusFilter);
  }

  return filtered;
};

/**
 * Memoized selector: Get transaction stats
 */
export const selectTransactionStats = (state: TransactionState) => {
  return {
    totalCount: state.transactions.length,
    pendingCount: state.pendingTransactions.length,
    successCount: state.transactions.filter((tx) => tx.status === 'success').length,
    failedCount: state.transactions.filter((tx) => tx.status === 'error').length,
    totalSent: state.transactions
      .filter((tx) => tx.type === 'send' && tx.status === 'success')
      .reduce((sum, tx) => sum + tx.amount, 0),
  };
};
