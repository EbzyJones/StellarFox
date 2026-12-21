# Zustand Store Usage Examples

## Table of Contents
1. [Basic Component Usage](#basic-component-usage)
2. [Modal Management](#modal-management)
3. [Toast Notifications](#toast-notifications)
4. [Transaction Tracking](#transaction-tracking)
5. [Real-Time Data](#real-time-data)
6. [API State Management](#api-state-management)
7. [Complex Scenarios](#complex-scenarios)

---

## Basic Component Usage

### Reading Auth State
```tsx
// src/components/UserGreeting.tsx
import { useAuthStore } from '@/store';

export function UserGreeting() {
  // ✅ Component only re-renders when user changes
  const user = useAuthStore((s) => s.user);
  const isLoading = useAuthStore((s) => s.isLoading);

  if (isLoading) return <div>Loading...</div>;
  if (!user) return <div>Please log in</div>;

  return <div>Welcome, {user.email}!</div>;
}
```

### Dispatching Auth Actions
```tsx
// src/components/LoginForm.tsx
import { useAuthStore } from '@/store';
import { useToast } from '@/hooks/useStoreActions';

export function LoginForm() {
  const login = useAuthStore((s) => s.login);
  const error = useAuthStore((s) => s.error);
  const isLoading = useAuthStore((s) => s.isLoading);
  const toast = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const email = new FormData(form).get('email') as string;
    const password = new FormData(form).get('password') as string;

    try {
      const result = await login(email, password);
      
      // Check if 2FA required
      if (result && 'requires2FA' in result) {
        toast.info('2FA required. Check your authenticator app.');
        return;
      }
      
      toast.success('Logged in successfully!');
    } catch (err) {
      toast.error(error || 'Login failed');
    }
  };

  return <form onSubmit={handleSubmit}>{/* ... */}</form>;
}
```

---

## Modal Management

### Open/Close Modals
```tsx
// src/components/SendButton.tsx
import { useUIStore } from '@/store';

export function SendButton() {
  const openModal = useUIStore((s) => s.openModal);

  return (
    <button onClick={() => openModal('send', { recipient: 'user@example.com' })}>
      Send
    </button>
  );
}

// src/components/modals/SendModal.tsx
import { useUIStore } from '@/store';

export function SendModal() {
  const modal = useUIStore((s) => s.modals.send);
  const closeModal = useUIStore((s) => s.closeModal);

  if (!modal.isOpen) return null;

  const recipientHint = modal.data?.recipient as string | undefined;

  const handleClose = () => closeModal('send');
  const handleSend = () => {
    // ... send logic
    handleClose();
  };

  return (
    <div className="modal">
      <input defaultValue={recipientHint} placeholder="Recipient" />
      <button onClick={handleSend}>Send</button>
      <button onClick={handleClose}>Close</button>
    </div>
  );
}
```

### Track Any Modal Open
```tsx
// src/components/Layout.tsx
import { useUIStore, selectAnyModalOpen } from '@/store';

export function Layout() {
  // ✅ Re-renders only when modal visibility changes
  const anyModalOpen = useUIStore(selectAnyModalOpen);

  return (
    <div className={anyModalOpen ? 'blur' : ''}>
      {/* Layout content */}
    </div>
  );
}
```

---

## Toast Notifications

### Show Toasts with Helper Hook
```tsx
// src/components/TransactionButton.tsx
import { useTransactionStore } from '@/store';
import { useToast } from '@/hooks/useStoreActions';

export function TransactionButton() {
  const addTransaction = useTransactionStore((s) => s.addTransaction);
  const toast = useToast();

  const handleTransaction = async () => {
    try {
      const tx = { hash: 'abc123', type: 'send', status: 'broadcasting' };
      addTransaction(tx);
      
      toast.info('Transaction broadcasting...');
      
      // Simulate confirmation
      await new Promise((r) => setTimeout(r, 3000));
      toast.success('Transaction confirmed!', 'Success');
    } catch (error) {
      toast.error('Transaction failed', 'Error');
    }
  };

  return <button onClick={handleTransaction}>Send Payment</button>;
}
```

### Manual Toast Management
```tsx
export function ToastContainer() {
  const toasts = useUIStore((s) => s.toasts);
  const removeToast = useUIStore((s) => s.removeToast);

  return (
    <div className="toast-stack">
      {toasts.map((toast) => (
        <Toast
          key={toast.id}
          {...toast}
          onClose={() => removeToast(toast.id)}
        />
      ))}
    </div>
  );
}
```

---

## Transaction Tracking

### Display Transaction History with Filtering
```tsx
// src/components/TransactionHistory.tsx
import { useTransactionStore, selectFilteredTransactions } from '@/store';

export function TransactionHistory() {
  const txTypeFilter = useTransactionStore((s) => s.txTypeFilter);
  const setTxTypeFilter = useTransactionStore((s) => s.setTxTypeFilter);
  
  // ✅ Memoized selector: only recomputes when transactions or filters change
  const filteredTxs = useTransactionStore(selectFilteredTransactions);

  return (
    <div>
      <select value={txTypeFilter} onChange={(e) => setTxTypeFilter(e.target.value as any)}>
        <option value="all">All Types</option>
        <option value="send">Sent</option>
        <option value="receive">Received</option>
        <option value="trade">Trades</option>
      </select>

      <ul>
        {filteredTxs.map((tx) => (
          <li key={tx.hash}>
            {tx.type}: {tx.amount} {tx.asset} ({tx.status})
          </li>
        ))}
      </ul>
    </div>
  );
}
```

### Track Pending Transactions
```tsx
// src/components/PendingTransactions.tsx
import { useTransactionStore, selectPendingTransactions } from '@/store';

export function PendingTransactions() {
  // ✅ Only shows pending TXs
  const pending = useTransactionStore(selectPendingTransactions);

  if (pending.length === 0) return null;

  return (
    <div className="pending-banner">
      <span>{pending.length} transaction(s) in progress</span>
      {pending.map((tx) => (
        <ProgressBar key={tx.hash} status={tx.status} />
      ))}
    </div>
  );
}
```

---

## Real-Time Data

### Monitor WebSocket Connection
```tsx
// src/components/ConnectionStatus.tsx
import { useWebSocketStore, selectConnectionStatus } from '@/store';

export function ConnectionStatus() {
  // ✅ Memoized selector for connection metadata
  const status = useWebSocketStore(selectConnectionStatus);

  if (!status.isConnected) {
    return (
      <div className="offline-banner">
        {status.isConnecting ? 'Connecting...' : 'Offline'}
      </div>
    );
  }

  return <div className="online-indicator" />;
}
```

### Subscribe to Price Updates
```tsx
// src/components/PriceDisplay.tsx
import { useWebSocketStore, selectAssetPrice } from '@/store';

export function PriceDisplay({ asset }: { asset: string }) {
  // ✅ Only re-renders when this specific asset price changes
  const price = useWebSocketStore(selectAssetPrice(asset));

  return <div>${price ?? 'Loading...'}</div>;
}
```

### Initialize WebSocket Connection
```tsx
// src/hooks/useWebSocketInit.ts
import { useEffect } from 'react';
import { useWebSocketStore } from '@/store';

export function useWebSocketInit() {
  const { setIsConnecting, setIsConnected, setError, subscribe } = useWebSocketStore();

  useEffect(() => {
    setIsConnecting(true);

    const ws = new WebSocket(process.env.NEXT_PUBLIC_WS_URL!);

    ws.onopen = () => {
      setIsConnected(true);
      setIsConnecting(false);
      setError(null);
      
      // Subscribe to default channels
      subscribe('prices');
      subscribe('markets');
    };

    ws.onerror = (err) => {
      setError('WebSocket connection failed');
      setIsConnecting(false);
    };

    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      // Handle message based on type
      // Update store accordingly
    };

    return () => ws.close();
  }, [setIsConnecting, setIsConnected, setError, subscribe]);
}
```

---

## API State Management

### Track API Loading States
```tsx
// src/components/MarketList.tsx
import { useAPIStore, selectIsLoading } from '@/store';

export function MarketList() {
  const isLoading = useAPIStore(selectIsLoading('markets'));
  const error = useAPIStore((s) => s.errors.markets);

  if (isLoading) return <Skeleton />;
  if (error) return <ErrorMessage message={error} />;

  return <Markets />;
}
```

### Cache API Data
```tsx
// src/services/marketService.ts
import { useAPIStore } from '@/store';

export async function fetchMarkets() {
  const store = useAPIStore.getState();
  
  // Check cache first
  const cached = store.cache.markets;
  if (!cached.isStale && Date.now() - cached.timestamp < 5 * 60 * 1000) {
    return cached.data;
  }

  // Fetch from API
  store.setIsLoading('markets', true);
  try {
    const response = await fetch('/api/markets');
    const data = await response.json();
    
    store.cacheData('markets', data);
    store.setError('markets', null);
    
    return data;
  } catch (error) {
    store.setError('markets', error.message);
  } finally {
    store.setIsLoading('markets', false);
  }
}
```

### Invalidate Cache on Mutations
```tsx
// src/services/transactionService.ts
export async function sendTransaction(to: string, amount: number) {
  const apiStore = useAPIStore.getState();
  
  try {
    const response = await fetch('/api/transactions', {
      method: 'POST',
      body: JSON.stringify({ to, amount }),
    });
    
    if (!response.ok) throw new Error('Failed to send');
    
    // Invalidate cached transaction history
    apiStore.invalidateCache('markets');
    apiStore.invalidateCache('portfolio');
    
    return response.json();
  } catch (error) {
    // Handle error
  }
}
```

---

## Complex Scenarios

### Multi-Store Logout
```tsx
// src/components/LogoutButton.tsx
import { useLogout } from '@/hooks/useStoreActions';

export function LogoutButton() {
  const logout = useLogout(); // Clears multiple stores

  return (
    <button onClick={() => logout()}>
      Logout
    </button>
  );
}

// Hook implementation (useStoreActions.ts)
export const useLogout = () => {
  const authLogout = useAuthStore((s) => s.logout);
  const clearAccountData = useAccountStore((s) => s.clearAccountData);
  const clearTransactionHistory = useTransactionStore((s) => s.clearTransactionHistory);
  const walletDisconnect = useWalletStore((s) => s.disconnect);
  const uiCloseAllModals = useUIStore((s) => s.closeAllModals);

  return useCallback(async () => {
    uiCloseAllModals();
    clearAccountData();
    clearTransactionHistory();
    walletDisconnect();
    await authLogout();
  }, [/* deps */]);
};
```

### Wallet Connection Flow
```tsx
// src/components/WalletConnection.tsx
import { useWalletStore } from '@/store';
import { useToast } from '@/hooks/useStoreActions';

export function WalletConnector() {
  const { setWalletAddress, setBalance, setIsConnecting, setError } = useWalletStore();
  const toast = useToast();
  const isConnecting = useWalletStore((s) => s.isConnecting);

  const handleConnect = async () => {
    setIsConnecting(true);
    try {
      // Simulate wallet connection
      const account = await window.stellar?.signTransaction?.();
      
      setWalletAddress(account.publicKey);
      setBalance(account.balanceXLM * 10_000_000); // Convert to stroops
      setError(null);
      
      toast.success(`Connected: ${account.publicKey.slice(0, 6)}...`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Connection failed';
      setError(message);
      toast.error(message);
    } finally {
      setIsConnecting(false);
    }
  };

  return (
    <button onClick={handleConnect} disabled={isConnecting}>
      {isConnecting ? 'Connecting...' : 'Connect Wallet'}
    </button>
  );
}
```

### Profile with Achievements
```tsx
// src/components/UserProfile.tsx
import { useAuthStore } from '@/store';
import { useAccountStore, selectHasAchievement } from '@/store';

export function UserProfile() {
  const user = useAuthStore((s) => s.user);
  const achievements = useAccountStore((s) => s.achievements);
  const hasKing = useAccountStore(selectHasAchievement('king_of_markets'));

  return (
    <div>
      <h1>{user?.email}</h1>
      
      <div className="achievements">
        {achievements.map((ach) => (
          <AchievementBadge key={ach.code} achievement={ach} />
        ))}
      </div>
      
      {hasKing && <Crown />}
    </div>
  );
}
```

### Form with Store Submission
```tsx
// src/components/SendForm.tsx
import { useTransactionStore } from '@/store';
import { useWalletStore } from '@/store';
import { useToast } from '@/hooks/useStoreActions';

export function SendForm() {
  const walletAddress = useWalletStore((s) => s.walletAddress);
  const addTransaction = useTransactionStore((s) => s.addTransaction);
  const toast = useToast();

  if (!walletAddress) {
    return <div>Please connect a wallet</div>;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const to = new FormData(form).get('to') as string;
    const amount = parseFloat(new FormData(form).get('amount') as string);

    // Create pending transaction
    const tx = {
      hash: `pending-${Date.now()}`,
      type: 'send' as const,
      amount,
      asset: 'XLM',
      fromAddress: walletAddress,
      toAddress: to,
      status: 'broadcasting' as const,
      timestamp: Date.now(),
      createdAt: new Date().toISOString(),
    };

    addTransaction(tx);
    toast.info('Broadcasting transaction...');

    try {
      // Send to blockchain
      const response = await fetch('/api/send', {
        method: 'POST',
        body: JSON.stringify({ to, amount }),
      });

      if (!response.ok) throw new Error('Send failed');

      // Update transaction status
      toast.success('Transaction confirmed!');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return <form onSubmit={handleSubmit}>{/* ... */}</form>;
}
```

---

## Performance Tips

### ✅ Optimal Selector Pattern
```tsx
// Good: Specific selectors for each piece of data
const address = useWalletStore((s) => s.walletAddress);
const balance = useWalletStore((s) => s.balance);
const network = useWalletStore((s) => s.network);
```

### ❌ Avoid Object Creation in Selectors
```tsx
// Bad: Creates new object every render
const walletInfo = useWalletStore((s) => ({
  address: s.walletAddress,
  balance: s.balance,
  network: s.network,
}));
```

### ✅ Use Memoized Selectors for Complex Logic
```tsx
// Good: Computed once, cached
export const selectWalletSummary = (state: WalletState) => ({
  address: state.walletAddress,
  balance: state.balance,
  network: state.network,
});

// In component
const summary = useWalletStore(selectWalletSummary);
```

---

## Testing Examples

```ts
// src/__tests__/store.test.ts
import { renderHook, act } from '@testing-library/react';
import { useAuthStore } from '@/store';
import { useTransactionStore } from '@/store';

describe('AuthStore', () => {
  it('should update user on login', async () => {
    const { result } = renderHook(() => useAuthStore());

    act(() => {
      result.current.login('user@example.com', 'password');
    });

    expect(result.current.isLoading).toBe(true);
    // Wait for async operation
    await new Promise((r) => setTimeout(r, 100));
    
    expect(result.current.user).toBeDefined();
  });
});

describe('TransactionStore', () => {
  it('should add transaction to pending', () => {
    const { result } = renderHook(() => useTransactionStore());

    act(() => {
      result.current.addTransaction({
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
    });

    expect(result.current.pendingTransactions).toHaveLength(1);
  });
});
```
