# Zustand State Management Architecture

## Overview

BankerChanger uses Zustand for global state management with clear separation of concerns. This architecture prevents prop-drilling, enables memoized selectors for performance, and maintains type safety throughout.

## Store Organization

### 1. **authStore.ts** — Authentication & Session Management
- User login/logout/2FA flow
- Token refresh and session timeout
- Authentication state and user identity
- **Key State:**
  - `user`: Current authenticated user
  - `isAuthenticated`: Boolean flag
  - `twoFARequired`: 2FA state if needed
  - `sessionStartedAt`: Session timestamp for timeout

**Use When:**
- Checking if user is logged in
- Accessing current user info
- Handling login/logout flows
- Managing 2FA

---

### 2. **accountStore.ts** — User Profile & Account Data
- User profile information
- Achievements and streaks
- Leaderboard rankings
- Referral information
- **Key State:**
  - `profile`: User account profile
  - `achievements`: User's earned achievements
  - `streak`: Current prediction streak
  - `leaderboard`: Global leaderboard data

**Use When:**
- Displaying user profile
- Showing achievements/badges
- Fetching user stats
- Managing account preferences

---

### 3. **walletStore.ts** — Wallet Connection & Balance
- Wallet address and connection state
- XLM balance (native and stroops)
- Network selection (testnet/mainnet)
- **Key State:**
  - `walletAddress`: Connected public key (G...)
  - `balance`: Balance in stroops
  - `nativeBalance`: Balance in XLM
  - `network`: Current Stellar network

**Use When:**
- Displaying wallet info
- Checking wallet connection
- Showing balance
- Switching networks

---

### 4. **transactionStore.ts** — Transaction History & Status
- User's transaction history
- Pending transactions
- Transaction filtering and stats
- **Key State:**
  - `transactions`: Historical transactions
  - `pendingTransactions`: In-flight transactions
  - `currentTxStatus`: Last TX result (for toast notifications)

**Use When:**
- Displaying transaction history
- Showing pending transactions
- Tracking TX status
- Filtering transactions by type/status

---

### 5. **uiStore.ts** — Global UI State
- Modal management (send, receive, trade, etc.)
- Toast notifications
- Sidebar and navigation state
- Theme and focus mode
- **Key State:**
  - `toasts`: Array of notifications
  - `modals`: Modal visibility and data
  - `isSidebarOpen`: Sidebar state
  - `isDarkMode`: Theme preference

**Use When:**
- Opening/closing modals
- Showing toast notifications
- Toggling sidebar
- Managing theme

---

### 6. **websocketStore.ts** — Real-Time Data & Subscriptions
- WebSocket connection state
- Active subscriptions
- Real-time price and market updates
- **Key State:**
  - `isConnected`: WS connection status
  - `subscriptions`: Active channels
  - `priceUpdates`: Latest asset prices
  - `marketUpdates`: Real-time market data

**Use When:**
- Tracking WS connection
- Managing price subscriptions
- Receiving real-time updates
- Handling connection events

---

### 7. **apiStore.ts** — API Request State & Caching
- Loading states per endpoint
- Error tracking
- Response caching with TTL
- **Key State:**
  - `loadingEndpoints`: Currently loading endpoints
  - `errors`: Error per endpoint
  - `cache`: Cached responses with timestamps

**Use When:**
- Tracking API request status
- Caching responses
- Managing multiple API calls
- Invalidating cache

---

## Design Principles

### 1. Separation of Concerns
Each store handles one domain. Don't mix authentication with transactions or UI state.

```ts
// ✅ Good: Use specific stores
const user = useAuthStore((s) => s.user);
const txs = useTransactionStore((s) => s.transactions);

// ❌ Bad: Don't put everything in one store
const app = useAppStore(); // Contains auth + tx + ui + ws
```

### 2. Memoized Selectors
Selectors prevent unnecessary re-renders by computing derived state.

```ts
// ✅ Good: Returns same reference if input unchanged
const selectUserScore = (state: AccountState): number => {
  const userEntry = state.leaderboard?.entries.find(
    (entry) => entry.address === state.profile?.id
  );
  return userEntry?.score ?? 0;
};

// ✅ Usage in component
const score = useAccountStore(selectUserScore);

// ❌ Bad: Recomputes and re-renders every time
const score = useAccountStore((s) => {
  const userEntry = s.leaderboard?.entries.find(
    (entry) => entry.address === s.profile?.id
  );
  return userEntry?.score ?? 0;
});
```

### 3. No Prop-Drilling Beyond 2 Levels
Use hooks or context for data beyond 2 levels.

```ts
// ✅ Good: Direct store access via hook
// Component A
const { addToast } = useUIActions();
// Component B (child)
<ConfirmButton onConfirm={() => addToast({...})} />

// ❌ Bad: Prop-drilling through multiple levels
// Component A
<Component1 addToast={addToast} />
// Component 1
<Component2 addToast={addToast} />
// Component 2
<Component3 addToast={addToast} />
```

### 4. Clear Action Naming
Actions clearly indicate what they do.

```ts
// ✅ Good: Clear intent
set({ balance: 1000 });
set({ isConnecting: true });
addTransaction(tx);

// ❌ Bad: Vague names
set({ bal: 1000 });
set({ conn: true });
update(tx);
```

### 5. DevTools Integration
All stores include DevTools for debugging.

```ts
export const useAuthStore = create<AuthState>()(
  devtools((set) => ({...}), { name: 'AuthStore' })
);
```

Enable in browser: Install Redux DevTools browser extension, then view state changes in real-time.

---

## Usage Patterns

### Pattern 1: Reading State (Without Re-renders on Unrelated Changes)
```tsx
function WalletBalance() {
  // ✅ This component only re-renders when balance changes
  const balance = useWalletStore((s) => s.nativeBalance);
  
  return <div>${balance?.toFixed(2) ?? '0.00'}</div>;
}
```

### Pattern 2: Using Memoized Selectors
```tsx
function UserScore() {
  // ✅ Selector computes once and returns same reference if data unchanged
  const score = useAccountStore(selectUserScore);
  
  return <div>Score: {score}</div>;
}
```

### Pattern 3: Dispatching Actions
```tsx
function LoginForm() {
  const login = useAuthStore((s) => s.login);
  
  const handleSubmit = async (email, password) => {
    await login(email, password); // Internally updates store
  };
  
  return <form onSubmit={handleSubmit}>{...}</form>;
}
```

### Pattern 4: Combining Multiple Stores
```tsx
function Dashboard() {
  // Multiple store reads without prop-drilling
  const user = useAuthStore((s) => s.user);
  const balance = useWalletStore((s) => s.nativeBalance);
  const txs = useTransactionStore((s) => s.transactions);
  
  return (
    <>
      <UserCard name={user?.email} />
      <BalanceCard amount={balance} />
      <TransactionList txs={txs} />
    </>
  );
}
```

### Pattern 5: Composite Actions (useLogout)
```tsx
function LogoutButton() {
  const logout = useLogout(); // Clears multiple stores
  
  return <button onClick={logout}>Logout</button>;
}

// Hook implementation:
export const useLogout = () => {
  const authLogout = useAuthStore((s) => s.logout);
  const clearAccountData = useAccountStore((s) => s.clearAccountData);
  const walletDisconnect = useWalletStore((s) => s.disconnect);
  
  return useCallback(async () => {
    await authLogout(); // API call
    clearAccountData();
    walletDisconnect();
  }, [...]);
};
```

---

## Best Practices

### ✅ DO

- Use specific stores for each domain
- Create memoized selectors for derived state
- Access store directly in components (no prop-drilling)
- Use action hooks like `useToast()` for common operations
- Clear data on logout from all stores
- Type your state strictly with TypeScript
- Document complex selector logic

### ❌ DON'T

- Create a single mega-store
- Recompute selectors in render
- Pass store data via props (unless 1-2 levels max)
- Mix concerns in one store
- Forget to clear auth-related data on logout
- Mutate state directly
- Create circular dependencies between stores

---

## DevTools Debugging

### Enable DevTools
1. Install Redux DevTools browser extension
2. All Zustand stores appear in the extension
3. Time-travel debug by clicking previous actions
4. Export/import state snapshots

### View State Changes
```ts
// In component or service
useAuthStore.subscribe(console.log); // Log every state change
```

---

## Testing Stores

```ts
import { renderHook, act } from '@testing-library/react';
import { useAuthStore } from '../store/authStore';

test('login updates user state', async () => {
  const { result } = renderHook(() => useAuthStore());
  
  act(() => {
    result.current.login('user@example.com', 'password');
  });
  
  expect(result.current.user).toBeDefined();
  expect(result.current.isAuthenticated).toBe(true);
});
```

---

## Migration Guide (From Prop-Drilling)

### Before: Prop-Drilling
```tsx
function App() {
  const [user, setUser] = useState(null);
  return <Layout user={user} setUser={setUser}><Page /></Layout>;
}

function Layout({ user, setUser }) {
  return <Sidebar user={user} setUser={setUser} />;
}

function Sidebar({ user, setUser }) {
  return <UserProfile user={user} />;
}
```

### After: Store-Based
```tsx
function App() {
  return <Layout><Page /></Layout>;
}

function Layout() {
  return <Sidebar />;
}

function Sidebar() {
  const user = useAuthStore((s) => s.user); // Direct access
  return <UserProfile user={user} />;
}
```

---

## Performance Optimization

### Selector Memoization
Zustand automatically memoizes selectors using `Object.is()` comparison:

```ts
// Same selector returned = no re-render
const count = useStore((s) => s.count); // Returns 5
const count = useStore((s) => s.count); // Still 5, no re-render

// Different object = re-render
const obj = useStore((s) => ({ count: s.count })); // New object
const obj = useStore((s) => ({ count: s.count })); // Different new object
```

**Avoid creating new objects in selectors:**
```ts
// ❌ Bad: New object every render
const data = useStore((s) => ({ count: s.count, name: s.name }));

// ✅ Good: Use memoized selector
const selectCountAndName = (s) => ({ count: s.count, name: s.name });
// Or use multiple selectors
const count = useStore((s) => s.count);
const name = useStore((s) => s.name);
```

---

## Store Subscription (Advanced)

```ts
// Subscribe to all changes
const unsubscribe = useAuthStore.subscribe(
  (state) => state.user,
  (user) => console.log('User changed:', user)
);

// Cleanup
unsubscribe();
```

---

## Related Files

- `/src/store/` — All store implementations
- `/src/hooks/useStoreActions.ts` — Composite action hooks
- `/src/store/middleware/` — Custom middleware
- Redux DevTools browser extension for debugging
