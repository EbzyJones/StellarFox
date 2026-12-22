# Zustand State Management System

## Overview

BankerChanger implements a comprehensive, production-ready state management architecture using **Zustand**. This system provides:

- ✅ **Clear separation of concerns** — 7 specialized stores for different domains
- ✅ **Zero prop-drilling** — Direct store access via hooks (max 2 levels)
- ✅ **Type-safe** — Full TypeScript support throughout
- ✅ **Performance optimized** — Memoized selectors prevent unnecessary re-renders
- ✅ **Developer experience** — Redux DevTools integration for debugging
- ✅ **Scalable** — Easy to add new stores following established patterns

---

## Quick Navigation

| File | Purpose |
|------|---------|
| **QUICK_START.md** | 5-minute getting started guide |
| **ARCHITECTURE.md** | Detailed design decisions and patterns |
| **EXAMPLES.md** | Real-world component examples |
| **authStore.ts** | Authentication & session management |
| **accountStore.ts** | User profile & achievements |
| **walletStore.ts** | Wallet connection & balance |
| **transactionStore.ts** | Transaction history & status |
| **uiStore.ts** | Modals, toasts, theme |
| **websocketStore.ts** | Real-time data & subscriptions |
| **apiStore.ts** | API caching & loading states |

---

## Store Structure

```
├── authStore.ts              # 🔐 Authentication
│   ├── user                  # Current user object
│   ├── isAuthenticated       # Boolean flag
│   ├── login()               # Login action
│   ├── logout()              # Logout action
│   └── verify2FA()           # 2FA verification
│
├── accountStore.ts           # 👤 User Account
│   ├── profile               # User profile data
│   ├── achievements          # Earned achievements
│   ├── streak                # Current prediction streak
│   ├── leaderboard           # Leaderboard rankings
│   └── selectUserScore()     # Memoized selector
│
├── walletStore.ts            # 💰 Wallet
│   ├── walletAddress         # Connected address (G...)
│   ├── balance               # Balance in stroops
│   ├── nativeBalance         # Balance in XLM
│   ├── network               # testnet/mainnet
│   ├── setWalletAddress()    # Set address
│   └── selectFormattedBalance() # Display selector
│
├── transactionStore.ts       # 📝 Transactions
│   ├── transactions          # Historical transactions
│   ├── pendingTransactions   # In-flight transactions
│   ├── currentTxStatus       # Last TX result
│   ├── addTransaction()      # Add TX
│   └── selectFilteredTransactions() # Filter selector
│
├── uiStore.ts                # 🎨 UI State
│   ├── toasts                # Toast notifications
│   ├── modals                # Modal states
│   ├── isSidebarOpen         # Sidebar visibility
│   ├── isDarkMode            # Theme preference
│   ├── addToast()            # Show notification
│   └── openModal()           # Open modal
│
├── websocketStore.ts         # 🔌 Real-Time
│   ├── isConnected           # WS connection status
│   ├── subscriptions         # Active channels
│   ├── priceUpdates          # Latest prices
│   ├── marketUpdates         # Real-time market data
│   └── subscribe()           # Subscribe to channel
│
└── apiStore.ts               # 📡 API State
    ├── loadingEndpoints      # Loading per endpoint
    ├── errors                # Errors per endpoint
    ├── cache                 # Response cache with TTL
    ├── setIsLoading()        # Mark loading
    └── cacheData()           # Cache response
```

---

## Core Concepts

### 1. Separation of Concerns

Each store handles **one domain**. This makes stores:
- **Testable** — Mock a single store for tests
- **Maintainable** — Changes in one domain don't affect others
- **Reusable** — Easier to extract and share logic

```ts
// ✅ Good: Use specific stores
const user = useAuthStore((s) => s.user);
const txs = useTransactionStore((s) => s.transactions);

// ❌ Bad: Mixing concerns
const app = useAppStore(); // Everything in one place
```

### 2. Memoized Selectors

Selectors compute derived state and cache the result. Components only re-render if the selector returns a new value.

```ts
// Define selector (reusable)
export const selectUserScore = (state: AccountState): number => {
  return state.leaderboard?.entries.find(...)?.score ?? 0;
};

// Use in component (only re-renders if score changes)
const score = useAccountStore(selectUserScore);
```

### 3. No Prop-Drilling Beyond 2 Levels

Access state directly in components instead of passing through props.

```tsx
// ✅ Good: Direct access in both components
function Parent() {
  const user = useAuthStore((s) => s.user);
  return <Child user={user} />;
}

function Child({ user }) {
  return <div>{user.email}</div>;
}

// ❌ Bad: Prop-drilling through 3+ levels
// Parent → Child1 → Child2 → Child3
```

### 4. Action Hooks for Common Operations

Instead of passing callbacks via props, use hooks to dispatch actions.

```ts
// Define hook for common operation
export const useToast = () => ({
  success: (msg) => addToast({ type: 'success', message: msg }),
  error: (msg) => addToast({ type: 'error', message: msg }),
});

// Use in any component
function SendButton() {
  const toast = useToast();
  
  const handleSend = async () => {
    await send();
    toast.success('Sent!');
  };
}
```

### 5. Clear Data on Logout

When a user logs out, clear data from **all stores**. Use the `useLogout()` hook.

```ts
export const useLogout = () => {
  const authLogout = useAuthStore((s) => s.logout);
  const clearAccountData = useAccountStore((s) => s.clearAccountData);
  const clearTransactionHistory = useTransactionStore((s) => s.clearTransactionHistory);
  // ... etc
};
```

---

## Usage Patterns

### Reading State (Without Triggering Re-renders on Other Changes)
```tsx
function WalletBalance() {
  // ✅ Component only re-renders when nativeBalance changes
  const balance = useWalletStore((s) => s.nativeBalance);
  return <div>${balance?.toFixed(2)}</div>;
}
```

### Using Memoized Selectors
```tsx
function UserScore() {
  // ✅ Selector computes once and caches result
  const score = useAccountStore(selectUserScore);
  return <div>Score: {score}</div>;
}
```

### Dispatching Actions
```tsx
function LoginForm() {
  const login = useAuthStore((s) => s.login);
  const error = useAuthStore((s) => s.error);
  
  const handleSubmit = async (email, password) => {
    await login(email, password); // Internally updates store
  };
}
```

### Combining Multiple Stores
```tsx
function Dashboard() {
  // Multiple store reads without prop-drilling
  const user = useAuthStore((s) => s.user);
  const balance = useWalletStore((s) => s.nativeBalance);
  const txs = useTransactionStore((s) => s.transactions);
  
  return <>{/* ... */}</>;
}
```

### Modal Management
```tsx
function SendButton() {
  const openModal = useUIStore((s) => s.openModal);
  
  return (
    <button onClick={() => openModal('send', { recipient: 'user@example.com' })}>
      Send
    </button>
  );
}

function SendModal() {
  const modal = useUIStore((s) => s.modals.send);
  const closeModal = useUIStore((s) => s.closeModal);
  
  if (!modal.isOpen) return null;
  
  return <Modal data={modal.data} onClose={() => closeModal('send')} />;
}
```

### Toast Notifications
```tsx
function SendButton() {
  const toast = useToast();
  
  const handleSend = async () => {
    try {
      await send();
      toast.success('Transaction sent!');
    } catch (error) {
      toast.error('Failed to send');
    }
  };
}
```

---

## Initialization

### In Your Root Layout/App Component
```tsx
// src/app/layout.tsx (Next.js)
import { useAppInitialization } from '@/hooks/useStoreInitialization';

export default function RootLayout({ children }) {
  // Initialize all stores
  useAppInitialization();
  
  return (
    <html>
      <body>{children}</body>
    </html>
  );
}
```

This hook:
1. Restores auth session from stored tokens
2. Connects to WebSocket
3. Loads user profile data
4. Tracks user activity for session timeout

---

## DevTools Debugging

1. **Install** Redux DevTools browser extension
2. **Open** DevTools panel → Redux tab
3. **Click** store name to see current state
4. **Click** action to see what changed
5. **Use** time-travel to go back/forward in history

All stores automatically integrate with DevTools.

---

## TypeScript Integration

All stores are fully typed with TypeScript.

```ts
// Define store state interface
interface WalletState {
  walletAddress: string | null;
  balance: number | null;
  setWalletAddress: (address: string) => void;
}

// Create store with proper types
export const useWalletStore = create<WalletState>()(
  devtools(
    (set) => ({
      walletAddress: null,
      balance: null,
      setWalletAddress: (address) => set({ walletAddress: address }),
    }),
    { name: 'WalletStore' }
  )
);

// Type-safe usage in components
const address = useWalletStore((s) => s.walletAddress); // ✅ string | null
const setAddress = useWalletStore((s) => s.setWalletAddress); // ✅ type checked
```

---

## Performance Optimization

### Selector Memoization
Zustand automatically memoizes selectors using `Object.is()` comparison. Same selector return value = no re-render.

```ts
// ✅ Optimal: Multiple specific selectors
const count = useStore((s) => s.count);
const name = useStore((s) => s.name);

// ❌ Bad: Object creation in selector
const data = useStore((s) => ({ count: s.count, name: s.name })); // Always new object
```

### Avoid Unnecessary Subscriptions
```ts
// ✅ Good: Only subscribe to what you need
const user = useAuthStore((s) => s.user);

// ❌ Bad: Subscribe to entire store
const store = useAuthStore(); // All changes trigger re-render
```

---

## Testing

### Test Store Actions
```ts
import { renderHook, act } from '@testing-library/react';
import { useAuthStore } from '@/store';

test('login updates user state', async () => {
  const { result } = renderHook(() => useAuthStore());
  
  act(() => {
    result.current.login('user@example.com', 'password');
  });
  
  expect(result.current.user).toBeDefined();
  expect(result.current.isAuthenticated).toBe(true);
});
```

### Mock Store in Tests
```ts
jest.mock('@/store', () => ({
  useAuthStore: () => ({
    user: { email: 'test@example.com' },
    isAuthenticated: true,
  }),
}));
```

---

## Best Practices

### ✅ DO

- Use specific stores for each domain
- Create memoized selectors for derived state
- Access store directly in components
- Use action hooks like `useToast()` for common operations
- Clear data on logout from all stores
- Type your state strictly with TypeScript
- Document complex selector logic
- Use DevTools for debugging

### ❌ DON'T

- Create a single mega-store
- Recompute selectors in render
- Pass store data via props (unless 1-2 levels)
- Mix concerns in one store
- Forget to clear auth data on logout
- Mutate state directly
- Create circular dependencies between stores
- Use `any` types for store state

---

## File Structure

```
src/
├── store/                          # State management
│   ├── authStore.ts                # Auth & session
│   ├── accountStore.ts             # User profile
│   ├── walletStore.ts              # Wallet
│   ├── transactionStore.ts         # Transactions
│   ├── uiStore.ts                  # UI state
│   ├── websocketStore.ts           # Real-time
│   ├── apiStore.ts                 # API cache
│   ├── middleware/
│   │   ├── createLogger.ts         # Logging
│   │   └── index.ts                # Exports
│   ├── index.ts                    # Main exports
│   ├── README.md                   # This file
│   ├── QUICK_START.md              # Quick start
│   ├── ARCHITECTURE.md             # Design docs
│   └── EXAMPLES.md                 # Examples
│
├── hooks/
│   ├── useStoreActions.ts          # Action hooks
│   └── useStoreInitialization.ts   # Init hooks
│
└── types/
    └── index.ts                    # Shared types
```

---

## Troubleshooting

### Component Not Re-rendering on State Change
See **Performance Optimization** section above. Use specific selectors, not object creators.

### Too Many Re-renders
Selector is creating new objects every render. Extract to primitive selectors.

### Can't Access Store in Service
Use `store.getState()` instead of calling hooks inside services:
```ts
import { useWalletStore } from '@/store';

export function sendTransaction() {
  const store = useWalletStore.getState();
  const address = store.walletAddress; // ✅
}
```

### DevTools Not Showing
Ensure all stores use `devtools()` middleware with a name:
```ts
export const useMyStore = create<MyState>()(
  devtools((set) => ({...}), { name: 'MyStore' })
);
```

---

## Resources

- [Zustand GitHub](https://github.com/pmndrs/zustand)
- [Zustand Documentation](https://github.com/pmndrs/zustand/tree/main/docs)
- [Redux DevTools Extension](https://github.com/reduxjs/redux-devtools-extension)

---

## Contributing

When adding new features:

1. **Identify the domain** — Does it belong to auth, wallet, UI, etc.?
2. **Use an existing store** or create a new one following the pattern
3. **Add memoized selectors** for any derived state
4. **Document actions** with JSDoc comments
5. **Update EXAMPLES.md** with usage pattern
6. **Test with DevTools** to verify state changes

---

## Questions?

- **Quick start?** → See `QUICK_START.md`
- **Need an example?** → Check `EXAMPLES.md`
- **Architecture questions?** → Read `ARCHITECTURE.md`
- **Specific store?** → Look at the store file directly
