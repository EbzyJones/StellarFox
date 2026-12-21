# Zustand Stores — Cheat Sheet

## Store Reference

### 🔐 authStore
```ts
const user = useAuthStore((s) => s.user);              // AuthUser | null
const isAuth = useAuthStore((s) => s.isAuthenticated); // boolean
const error = useAuthStore((s) => s.error);            // string | null

await useAuthStore((s) => s.login)(email, password);
await useAuthStore((s) => s.logout)();
await useAuthStore((s) => s.verify2FA)(code, tempToken);
```

### 👤 accountStore
```ts
const profile = useAccountStore((s) => s.profile);           // AccountProfile | null
const achievements = useAccountStore((s) => s.achievements); // UserAchievement[]
const streak = useAccountStore((s) => s.streak);             // UserStreak | null

const displayName = useAccountStore(selectUserDisplayName);
const hasKing = useAccountStore(selectHasAchievement('king_of_markets'));
```

### 💰 walletStore
```ts
const address = useWalletStore((s) => s.walletAddress);      // string | null
const balance = useWalletStore((s) => s.balance);            // stroops
const nativeBalance = useWalletStore((s) => s.nativeBalance); // XLM
const network = useWalletStore((s) => s.network);            // 'testnet' | 'mainnet'

const formatted = useWalletStore(selectFormattedBalance);     // "1.50 XLM"
const displayName = useWalletStore(selectWalletDisplayName);  // "G...xyz"
```

### 📝 transactionStore
```ts
const txs = useTransactionStore((s) => s.transactions);           // Transaction[]
const pending = useTransactionStore((s) => s.pendingTransactions); // Transaction[]
const status = useTransactionStore((s) => s.currentTxStatus);     // TxStatus

const filtered = useTransactionStore(selectFilteredTransactions); // Filtered by type/status
const stats = useTransactionStore(selectTransactionStats);         // { totalCount, pendingCount, ... }
```

### 🎨 uiStore
```ts
const toasts = useUIStore((s) => s.toasts);            // Toast[]
const modal = useUIStore((s) => s.modals.send);        // Modal
const isDark = useUIStore((s) => s.isDarkMode);        // boolean
const sidebarOpen = useUIStore((s) => s.isSidebarOpen); // boolean

useUIStore((s) => s.addToast)({ type: 'success', message: 'Done' });
useUIStore((s) => s.openModal)('send', { recipient: 'user@example.com' });
useUIStore((s) => s.closeModal)('send');
useUIStore((s) => s.setIsDarkMode)(true);
useUIStore((s) => s.toggleSidebar)();
```

### 🔌 websocketStore
```ts
const isConnected = useWebSocketStore((s) => s.isConnected);     // boolean
const subs = useWebSocketStore((s) => s.subscriptions);         // Set<string>
const prices = useWebSocketStore((s) => s.priceUpdates);        // Record<string, number>
const markets = useWebSocketStore((s) => s.marketUpdates);      // Record<string, unknown>

const xlmPrice = useWebSocketStore(selectAssetPrice('XLM'));     // number | undefined
const status = useWebSocketStore(selectConnectionStatus);        // Connection metadata
```

### 📡 apiStore
```ts
const loading = useAPIStore((s) => s.loadingEndpoints);  // Set<APIEndpoint>
const errors = useAPIStore((s) => s.errors);             // Record<APIEndpoint, string | null>
const cache = useAPIStore((s) => s.cache);               // Cached responses

const isLoadingMarkets = useAPIStore(selectIsLoading('markets'));
const marketError = useAPIStore(selectError('markets'));
const cachedMarkets = useAPIStore(selectCachedData('markets'));
```

---

## Action Hooks

### Common Operations
```ts
// Authentication
const { login, logout, verify2FA } = useAuthActions();

// Account
const { setProfile, updateProfile } = useAccountActions();

// Wallet
const { setWalletAddress, setBalance, disconnect } = useWalletActions();

// Transactions
const { addTransaction, updateTransaction } = useTransactionActions();

// UI
const { addToast, openModal, closeModal } = useUIActions();

// WebSocket
const { subscribe, unsubscribe, updatePrice } = useWebSocketActions();

// API
const { setIsLoading, cacheData, invalidateCache } = useAPIActions();
```

### Composite Hooks
```ts
// Logout (clears all stores)
const logout = useLogout();
await logout();

// Toast messages
const toast = useToast();
toast.success('Done!');
toast.error('Failed');
toast.warning('Warning');
toast.info('Info');
```

---

## Reading State

### Primitive Values (Best Practice)
```tsx
function Component() {
  // ✅ Component only re-renders when value changes
  const user = useAuthStore((s) => s.user);
  const balance = useWalletStore((s) => s.balance);
  const isDark = useUIStore((s) => s.isDarkMode);
  
  return <div>{user?.email} - ${balance}</div>;
}
```

### Arrays/Collections
```tsx
function Component() {
  // ✅ Component only re-renders when array changes
  const toasts = useUIStore((s) => s.toasts);
  
  return (
    <ul>
      {toasts.map((t) => <li key={t.id}>{t.message}</li>)}
    </ul>
  );
}
```

### Memoized Selectors
```tsx
function Component() {
  // ✅ Selector computes once and caches
  const score = useAccountStore(selectUserScore);
  const hasKing = useAccountStore(selectHasAchievement('king'));
  
  return <div>Score: {score}</div>;
}
```

---

## Dispatching Actions

### Synchronous Updates
```tsx
function Component() {
  const setWallet = useWalletStore((s) => s.setWalletAddress);
  
  const handleConnect = (address: string) => {
    setWallet(address); // Immediate update
  };
}
```

### Asynchronous Actions
```tsx
function Component() {
  const login = useAuthStore((s) => s.login);
  const toast = useToast();
  
  const handleLogin = async (email: string, password: string) => {
    try {
      await login(email, password);
      toast.success('Logged in!');
    } catch (error) {
      toast.error('Login failed');
    }
  };
}
```

---

## Common Patterns

### Modal Management
```tsx
// Open
const openModal = useUIStore((s) => s.openModal);
openModal('send', { recipient: 'user@example.com' });

// Check if open
const isOpen = useUIStore((s) => s.modals.send.isOpen);
const modalData = useUIStore((s) => s.modals.send.data);

// Close
const closeModal = useUIStore((s) => s.closeModal);
closeModal('send');
```

### Toast Notifications
```tsx
const toast = useToast();

// Show notification
toast.success('Success message');
toast.error('Error message');
toast.warning('Warning message');
toast.info('Info message');

// With title
toast.success('Success!', 'Profile updated');
```

### Transaction Tracking
```tsx
// Add pending transaction
const addTx = useTransactionStore((s) => s.addTransaction);
addTx({
  hash: 'tx123',
  type: 'send',
  amount: 100,
  status: 'broadcasting',
  timestamp: Date.now(),
  createdAt: new Date().toISOString(),
  asset: 'XLM',
  fromAddress: 'G...',
  toAddress: 'G...',
});

// Update transaction
const updateTx = useTransactionStore((s) => s.updateTransaction);
updateTx('tx123', { status: 'success' });

// Get filtered transactions
const filtered = useTransactionStore(selectFilteredTransactions);
```

### API Caching
```tsx
const store = useAPIStore.getState();

// Cache response
store.cacheData('markets', data);

// Check cache
const cached = store.cache.markets;
if (!cached.isStale) {
  return cached.data; // Return cached
}

// Invalidate cache
store.invalidateCache('markets');
```

---

## Initialization

### In Root Layout
```tsx
import { useAppInitialization } from '@/hooks/useStoreInitialization';

export default function RootLayout({ children }) {
  // Initialize all stores
  useAppInitialization();
  
  return <html><body>{children}</body></html>;
}
```

### What It Does
- ✅ Restores auth session from tokens
- ✅ Connects to WebSocket
- ✅ Loads user profile
- ✅ Tracks user activity
- ✅ Setup token refresh

---

## Debugging

### DevTools
1. Install Redux DevTools browser extension
2. Open DevTools panel → Redux tab
3. See current state of all stores
4. Click action to see changes
5. Time-travel to previous states

### Logging
```ts
// Subscribe to all changes
useAuthStore.subscribe(console.log);

// Subscribe to specific value
useAuthStore.subscribe(
  (s) => s.user,
  (user) => console.log('User changed:', user)
);
```

### Getting State Outside Components
```ts
// In services or utils
const user = useAuthStore.getState().user;
const address = useWalletStore.getState().walletAddress;
```

---

## Selector Patterns

### ✅ Good Selectors
```ts
// Primitive selector
const user = useAuthStore((s) => s.user);

// Memoized selector function
export const selectUserScore = (state: AccountState): number => {
  return state.leaderboard?.entries.find(...)?.score ?? 0;
};
const score = useAccountStore(selectUserScore);
```

### ❌ Bad Selectors
```ts
// Creates new object every render → always re-renders
const data = useAuthStore((s) => ({
  user: s.user,
  email: s.user?.email,
}));
```

---

## Type Safety

### Store Interface
```ts
interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
}

export const useAuthStore = create<AuthState>()(...);
```

### Selector Return Type
```ts
export const selectUserEmail = (state: AuthState): string => {
  return state.user?.email ?? '';
};

// Type-safe usage
const email = useAuthStore(selectUserEmail); // string
```

---

## Logout Cleanup

### Manual Cleanup
```ts
const logout = async () => {
  await useAuthStore.getState().logout();
  useAccountStore.getState().clearAccountData();
  useTransactionStore.getState().clearTransactionHistory();
  useWalletStore.getState().disconnect();
  useUIStore.getState().closeAllModals();
};
```

### Using Provided Hook (Recommended)
```ts
const logout = useLogout();
await logout(); // Clears all stores
```

---

## Quick Reference Table

| Need | Function | Store |
|------|----------|-------|
| Check if logged in | `useAuthStore((s) => s.isAuthenticated)` | authStore |
| Get current user | `useAuthStore((s) => s.user)` | authStore |
| Get wallet address | `useWalletStore((s) => s.walletAddress)` | walletStore |
| Get balance | `useWalletStore((s) => s.nativeBalance)` | walletStore |
| Show toast | `useToast().success('msg')` | uiStore |
| Open modal | `useUIStore((s) => s.openModal)('send')` | uiStore |
| Get transactions | `useTransactionStore((s) => s.transactions)` | transactionStore |
| Check WS connected | `useWebSocketStore((s) => s.isConnected)` | websocketStore |
| Cache API response | `useAPIStore((s) => s.cacheData)('endpoint', data)` | apiStore |

---

## Common Mistakes

### ❌ Creating Objects in Selectors
```ts
// Always creates new object → always re-renders
const data = useStore((s) => ({ ...s }));
```

### ❌ Accessing Store Outside Component Without getState()
```ts
// In a service - WRONG
const user = useAuthStore((s) => s.user); // Breaks!

// In a service - CORRECT
const user = useAuthStore.getState().user; // OK
```

### ❌ Forgetting to Clear Data on Logout
```ts
// Only clears auth
await useAuthStore.getState().logout();

// WRONG - other stores have stale data!
// CORRECT - use composite hook
const logout = useLogout();
await logout(); // Clears everything
```

### ❌ Storing Derivable Data
```ts
// Store only raw data
balance: 1000, // stroops

// Derive formatted display
export const selectFormattedBalance = (s): string => {
  return (s.balance / 10_000_000).toFixed(2) + ' XLM';
};
```

---

## Resources

- Full docs: `README.md`
- Quick start: `QUICK_START.md`
- Architecture: `ARCHITECTURE.md`
- Examples: `EXAMPLES.md`
- Migration: `MIGRATION_GUIDE.md`
