/**
 * UIStore — Application UI state
 * Manages modals, toast notifications, sidebar state, theme, and global UI flags.
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

export type ToastType = 'success' | 'error' | 'warning' | 'info';
export type ModalType = 'send' | 'receive' | 'trade' | 'settings' | 'confirmation' | 'wallet' | null;

export interface Toast {
  id: string;
  type: ToastType;
  title?: string;
  message: string;
  duration?: number; // ms, 0 = persistent
  action?: {
    label: string;
    onClick: () => void;
  };
}

export interface Modal {
  type: ModalType;
  isOpen: boolean;
  data?: Record<string, unknown>;
}

export interface UIState {
  // Toasts
  toasts: Toast[];
  
  // Modals
  modals: Record<string, Modal>;
  
  // Navigation
  isSidebarOpen: boolean;
  currentPath: string;
  
  // Global UI state
  isLoading: boolean;
  isDarkMode: boolean;
  
  // Keyboard/accessibility
  isFocusMode: boolean;

  // Actions
  addToast: (toast: Omit<Toast, 'id'>) => string;
  removeToast: (id: string) => void;
  clearToasts: () => void;
  
  openModal: (type: ModalType, data?: Record<string, unknown>) => void;
  closeModal: (type: ModalType) => void;
  closeAllModals: () => void;
  
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setCurrentPath: (path: string) => void;
  
  setIsLoading: (loading: boolean) => void;
  setIsDarkMode: (darkMode: boolean) => void;
  setIsFocusMode: (focusMode: boolean) => void;
}

let toastIdCounter = 0;

export const useUIStore = create<UIState>()(
  devtools(
    (set, get) => ({
      // Initial state
      toasts: [],
      modals: {
        send: { type: 'send', isOpen: false },
        receive: { type: 'receive', isOpen: false },
        trade: { type: 'trade', isOpen: false },
        settings: { type: 'settings', isOpen: false },
        confirmation: { type: 'confirmation', isOpen: false },
        wallet: { type: 'wallet', isOpen: false },
      },
      isSidebarOpen: true,
      currentPath: '/',
      isLoading: false,
      isDarkMode: true, // Default to dark mode
      isFocusMode: false,

      // Toast actions
      addToast: (toast) => {
        const id = `toast-${++toastIdCounter}`;
        const newToast = { ...toast, id };
        set((state) => ({
          toasts: [...state.toasts, newToast],
        }));

        // Auto-remove after duration
        if (toast.duration !== 0) {
          setTimeout(() => {
            get().removeToast(id);
          }, toast.duration ?? 5000);
        }

        return id;
      },

      removeToast: (id) =>
        set((state) => ({
          toasts: state.toasts.filter((t) => t.id !== id),
        })),

      clearToasts: () => set({ toasts: [] }),

      // Modal actions
      openModal: (type, data) =>
        set((state) => ({
          modals: {
            ...state.modals,
            [type!]: { type, isOpen: true, data },
          },
        })),

      closeModal: (type) =>
        set((state) => ({
          modals: {
            ...state.modals,
            [type]: { type, isOpen: false },
          },
        })),

      closeAllModals: () =>
        set((state) => ({
          modals: Object.entries(state.modals).reduce(
            (acc, [key, modal]) => ({
              ...acc,
              [key]: { ...modal, isOpen: false },
            }),
            {}
          ),
        })),

      // Sidebar and navigation
      setSidebarOpen: (open) => set({ isSidebarOpen: open }),
      toggleSidebar: () => set((state) => ({ isSidebarOpen: !state.isSidebarOpen })),
      setCurrentPath: (path) => set({ currentPath: path }),

      // Global UI state
      setIsLoading: (loading) => set({ isLoading: loading }),
      setIsDarkMode: (darkMode) => set({ isDarkMode: darkMode }),
      setIsFocusMode: (focusMode) => set({ isFocusMode: focusMode }),
    }),
    { name: 'UIStore' }
  )
);

/**
 * Memoized selector: Get specific modal state
 */
export const selectModal = (type: ModalType) => (state: UIState): Modal | undefined => {
  return type ? state.modals[type] : undefined;
};

/**
 * Memoized selector: Check if any modal is open
 */
export const selectAnyModalOpen = (state: UIState): boolean => {
  return Object.values(state.modals).some((m) => m.isOpen);
};

/**
 * Memoized selector: Get active toasts (not stale)
 */
export const selectActiveToasts = (state: UIState): Toast[] => {
  return state.toasts;
};
