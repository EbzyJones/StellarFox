# Zustand State Management — Quick Start Guide

## 30-Second Overview

BankerChanger uses **Zustand** for global state with **7 specialized stores**. Each store handles one domain (auth, wallet, transactions, etc.). Components access stores directly via hooks—no prop-drilling.

```tsx
// ✅ Direct store access in any component
const user = useAuthStore((s) => s.user);
const { addToast } = useUIActions();
```

---

## The 7 Stores

| Store | Purpose | Key State |
|-------|---------|-----------|
| **authStore** | Login, logout, 2FA | `user`, `isAuthenticated`, `error` |
| **accountStore** | Profile, achievements, stats | `profile`, `achievements`, `streak` |
| **walletStore** | Wallet address, balance, network | `walletAddress`, `balance`, `network` |
| **transactionStore** | TX history, pending TXs | `transactions`, `pendingTransactions` |
| **uiStore** | Modals, toasts, theme | `toasts`, `modals`, `isDarkMode` |
| **websocketStore** | Real-time connection, prices | `isConnected`, `priceUpdates` |
| **apiStore** | API loading states, cache | `loadingEndpoints`, `cache` |

---

## 5-Minute Setup

### 1. Create a Component That Reads Auth State
```tsx
// src/components/UserGreeting.tsx
import { useAuthStore } from '@/store';

export function UserGreeting() {
  const user = useAuthStore((s) => s.user);
  
  return <div>Welcome, {user?.email}!</div>;
}
```

### 2. Create a Component That Dispatches Actions
```tsx
// src/components/LogoutButton.tsx
import { useLogout } from '@/hooks/useStoreActions';

export function LogoutButton() {
  const logout = useLogout();
  
  return <button onClick={logout}>Logout</button>;
}
```

### 3. Show Toast Notifications
```tsx
// src/components/SendButton.tsx
import { useToast } from '@/hooks/useStoreActions';

export function SendButton() {
  const toast = useToast();
  
  const handleSend = async () => {
    try {
      // ... send logic
      toast.success('Transaction sent!');
    } catch (error) {
      toast.error('Failed to send');
    }
  };
  
  return <button onClick={handleSend}>Send</button>;
}
```

### 4. Manage Modals
```tsx
// src/components/SendModal.tsx
import { useUIStore } from '@/store';

export function SendButton() {
  const openModal = useUIStore((s) => s.openModal);
  
  return (
    <button onClick={() => openModal('send', { recipient: 'user@example.com' })}>
      Open Send Modal
    </button>
  );
}

export function SendModal() {
  const modal = useUIStore((s) => s.modals.send);
  const closeModal = useUIStore((s) => s.closeModal);
  
  if (!modal.isOpen) return null;
  
  return (
    <div>
      <input defaultValue={modal.data?.recipient} />
      <button onClick={() => closeModal('send')}>Cancel</button>
    </div>
  );
}
```

### 5. Track Transactions
```tsx
// src/components/TransactionHistory.tsx
import { useTransactionStore, selectFilteredTransactions } from '@/store';

export function TransactionHistory() {
  // Memoized selector—only re-renders when data changes
  const txs = useTransactionStore(selectFilteredTransactions);
  
  return (
    <ul>
      {txs.map((tx) => (
        <li key={tx.hash}>{tx.amount} {tx.asset}</li>
      ))}
    </ul>
  );
}
```

---

## Common Patterns

### Reading State (No Re-renders on Other Changes)
```tsx
// Only re-renders when user changes
const user = useAuthStore((s) => s.user);
```

### Dispatching Actions
```tsx
// Get action from store
const login = useAuthStore((s) => s.login);

// Use it
await login('user@example.com', 'password');
```

### Using Memoized Selectors
```tsx
// Define selector
export const selectUserScore = (state: AccountState): number => {
  return state.leaderboard?.entries.find(...)?.score ?? 0;
};

// Use in component
const score = useAccountStore(selectUserScore);
```

### Combining Multiple Stores
```tsx
function Dashboard() {
  const user = useAuthStore((s) => s.user);
  const balance = useWalletStore((s) => s.balance);
  const toasts = useUIStore((s) => s.toasts);
  
  return (
    <>
      <UserInfo name={user?.email} />
      <BalanceDisplay amount={balance} />
      <ToastContainer toasts={toasts} />
    </>
  );
}
```

### Using Action Hooks to Avoid Props
```tsx
// Instead of: <Button onClick={() => addToast(...)} />
// Do: Use the hook inside the component

function ConfirmButton() {
  const toast = useToast();
  
  const handleConfirm = () => {
    toast.success('Confirmed!');
  };
  
  return <button onClick={handleConfirm}>Confirm</button>;
}
```

---

## Rules of Thumb

| ✅ DO | ❌ DON'T |
|------|---------|
| Use specific stores for each domain | Create one mega-store |
| Access state directly in components | Pass store data via props (>2 levels) |
| Use memoized selectors for derived state | Recompute selectors in render |
| Clear data on logout from all stores | Leave stale auth data after logout |
| Type everything with TypeScript | Use `any` for store state |
| Use action hooks like `useToast()` | Pass callbacks through 3+ levels of props |

---

## File Organization

```
src/store/
├── authStore.ts           # Login, logout, 2FA
├── accountStore.ts        # Profile, achievements
├── walletStore.ts         # Wallet, balance, network
├── transactionStore.ts    # TX history, pending
├── uiStore.ts             # Modals, toasts, theme
├── websocketStore.ts      # Real-time connection
├── apiStore.ts            # API caching & loading
├── middleware/            # Custom middleware
├── index.ts               # Exports all stores
├── ARCHITECTURE.md        # Full design docs
├── QUICK_START.md         # This file
└── EXAMPLES.md            # Detailed examples

src/hooks/
└── useStoreActions.ts     # Action hooks (login, logout, toast, etc.)
```

---

## Debugging with DevTools

1. Install **Redux DevTools** browser extension
2. Stores appear automatically (all have DevTools enabled)
3. Click store name to see current state
4. Click action to see what changed
5. Use time-travel to go back/forward in state history

---

## Next Steps

1. **Read** `ARCHITECTURE.md` for detailed design decisions
2. **Copy** patterns from `EXAMPLES.md` for your components
3. **Use** action hooks instead of passing props
4. **Test** with Redux DevTools browser extension
5. **Ask** if you're unsure whether to prop-drill or use stores

---

## Troubleshooting

### Component Not Re-rendering on State Change
```tsx
// ❌ Bad: Creates new object every render
const walletInfo = useWalletStore((s) => ({
  address: s.walletAddress,
  balance: s.balance,
})); // Always new object → always re-renders

// ✅ Good: Returns primitive or cached selector
const address = useWalletStore((s) => s.walletAddress);
const balance = useWalletStore((s) => s.balance);
```

### Too Many Re-renders
```tsx
// ❌ Bad: Component re-renders on ANY store change
const store = useWalletStore();

// ✅ Good: Component only re-renders on specific changes
const address = useWalletStore((s) => s.walletAddress);
const balance = useWalletStore((s) => s.balance);
```

### Can't Access Store in Service
```ts
// ✅ Use getState() in services
import { useWalletStore } from '@/store';

export function sendTransaction() {
  const store = useWalletStore.getState();
  const address = store.walletAddress;
  // ...
}
```

### DevTools Not Showing
```tsx
// ✅ Make sure all stores use devtools middleware
export const useMyStore = create<MyState>()(
  devtools((set) => ({...}), { name: 'MyStore' })
);
```

---

## Store Reference

### useAuthStore
- `user`, `isAuthenticated`, `isLoading`, `error`
- `login(email, password)`, `logout()`, `verify2FA(code, tempToken)`

### useAccountStore
- `profile`, `achievements`, `streak`, `leaderboard`
- `setProfile()`, `setAchievements()`, `clearAccountData()`

### useWalletStore
- `walletAddress`, `balance`, `nativeBalance`, `network`
- `setWalletAddress()`, `setBalance()`, `setNetwork()`, `disconnect()`

### useTransactionStore
- `transactions`, `pendingTransactions`, `currentTxStatus`
- `addTransaction()`, `updateTransaction()`, `setCurrentTxStatus()`

### useUIStore
- `toasts`, `modals`, `isSidebarOpen`, `isDarkMode`
- `addToast()`, `removeToast()`, `openModal()`, `closeModal()`

### useWebSocketStore
- `isConnected`, `isConnecting`, `subscriptions`, `priceUpdates`
- `setIsConnected()`, `subscribe()`, `updatePrice()`, `addEvent()`

### useAPIStore
- `loadingEndpoints`, `errors`, `cache`
- `setIsLoading()`, `setError()`, `cacheData()`, `invalidateCache()`

---

## Need Help?

- **Architecture questions?** → Read `ARCHITECTURE.md`
- **Code examples?** → Check `EXAMPLES.md`
- **Specific store?** → Look at `src/store/[storeName].ts`
- **Action hooks?** → See `src/hooks/useStoreActions.ts`
