// ============================================================
// BANKERCHANGER — Zustand Store Architecture
// ============================================================
// Comprehensive state management with clear separation of concerns.
// 
// Store Organization:
//   - authStore.ts       → Authentication & session management
//   - accountStore.ts    → User profile, achievements, stats
//   - transactionStore.ts → Transaction history and status
//   - walletStore.ts     → Wallet (address, balance, network)
//   - uiStore.ts         → Modals, toasts, theme, navigation
//   - websocketStore.ts  → Real-time data and subscriptions
//   - apiStore.ts        → API cache and request states
//
// Design Principles:
//   1. No prop-drilling deeper than 2 levels (via context or hooks)
//   2. Memoized selectors prevent unnecessary re-renders
//   3. Clear action naming and documentation
//   4. DevTools enabled for all stores
//   5. Type-safe throughout
//   6. Concerns separated by domain
//
// Usage Pattern:
//   const { data, action } = useStore();
//   const derivedData = useStore(selectSelector);
//
// ============================================================

export * from './authStore';
export * from './accountStore';
export * from './transactionStore';
export * from './walletStore';
export * from './uiStore';
export * from './websocketStore';
export * from './apiStore';
export * from './middleware';
