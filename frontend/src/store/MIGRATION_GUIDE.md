# Migration Guide: Moving to Zustand Store Architecture

This guide helps you migrate existing code to the new Zustand state management system.

---

## Table of Contents

1. [From React Context](#from-react-context)
2. [From Redux](#from-redux)
3. [From useState/Props](#from-usestate--props)
4. [Common Patterns](#common-patterns)
5. [Before/After Examples](#beforeafter-examples)

---

## From React Context

### Before: React Context
```tsx
// UserContext.tsx
const UserContext = React.createContext<UserContextType>({});

export function UserProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  
  const login = async (email, password) => {
    setIsLoading(true);
    try {
      const user = await authService.login(email, password);
      setUser(user);
    } finally {
      setIsLoading(false);
    }
  };
  
  return (
    <UserContext.Provider value={{ user, isLoading, login }}>
      {children}
    </UserContext.Provider>
  );
}

// Usage
const { user, login } = useContext(UserContext);
```

### After: Zustand Store
```tsx
// No need for provider wrapper!
import { useAuthStore } from '@/store';

// Usage (simpler!)
const user = useAuthStore((s) => s.user);
const login = useAuthStore((s) => s.login);

// Or use the action hook
const { login } = useAuthActions();
```

**Benefits:**
- ❌ No provider wrapper needed
- ❌ No context re-renders on any value change
- ✅ Automatic DevTools support
- ✅ Memoized selectors for performance

---

## From Redux

### Before: Redux
```tsx
// store/userSlice.ts
const userSlice = createSlice({
  name: 'user',
  initialState: { user: null, isLoading: false },
  reducers: {
    setUser: (state, action) => {
      state.user = action.payload;
    },
    setLoading: (state, action) => {
      state.isLoading = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(loginAsync.pending, (state) => {
      state.isLoading = true;
    });
  },
});

// Usage
const user = useSelector((state) => state.user.user);
const dispatch = useDispatch();
dispatch(loginAsync({ email, password }));
```

### After: Zustand
```tsx
// store/authStore.ts
export const useAuthStore = create<AuthState>()(
  devtools((set) => ({
    user: null,
    isLoading: false,
    
    login: async (email, password) => {
      set({ isLoading: true });
      try {
        const user = await authService.login(email, password);
        set({ user });
      } finally {
        set({ isLoading: false });
      }
    },
  }), { name: 'AuthStore' })
);

// Usage
const user = useAuthStore((s) => s.user);
const login = useAuthStore((s) => s.login);
await login(email, password);
```

**Key Differences:**
- ❌ No action creators needed
- ❌ No separate reducers
- ✅ Actions are functions, not types
- ✅ Cleaner async handling
- ✅ Automatic DevTools integration

---

## From useState + Props

### Before: Prop-Drilling
```tsx
// App.tsx
export function App() {
  const [user, setUser] = useState(null);
  const [toasts, setToasts] = useState([]);
  
  const addToast = (toast) => setToasts([...toasts, toast]);
  
  return (
    <Layout user={user} setUser={setUser} addToast={addToast}>
      <MainContent user={user} addToast={addToast} />
    </Layout>
  );
}

// Layout.tsx
function Layout({ user, addToast, children }) {
  return (
    <Sidebar user={user} />
    <Content addToast={addToast}>{children}</Content>
  );
}

// Sidebar.tsx
function Sidebar({ user }) {
  return <div>{user?.email}</div>;
}

// MainContent.tsx
function MainContent({ addToast }) {
  return <Button onClick={() => addToast({ message: 'Hello' })} />;
}
```

**Problem:** Props drilling through 3+ levels, repetitive code, hard to maintain.

### After: Zustand
```tsx
// App.tsx — No prop-drilling!
export function App() {
  useAppInitialization(); // Setup stores
  
  return (
    <Layout>
      <MainContent />
    </Layout>
  );
}

// Layout.tsx
function Layout({ children }) {
  return (
    <Sidebar />
    <Content>{children}</Content>
  );
}

// Sidebar.tsx
function Sidebar() {
  const user = useAuthStore((s) => s.user);
  return <div>{user?.email}</div>;
}

// MainContent.tsx
function MainContent() {
  const toast = useToast();
  return <Button onClick={() => toast.info('Hello')} />;
}
```

**Benefits:**
- ✅ Direct access in components
- ✅ No prop-drilling
- ✅ Cleaner component hierarchy
- ✅ Easier to test

---

## Common Patterns

### Pattern 1: Global State
```tsx
// Before: useState + Provider
function GlobalState() {
  const [state, setState] = useState({});
  return <Provider value={{ state, setState }}>{children}</Provider>;
}

// After: Zustand
const useGlobalStore = create((set) => ({
  ...initialState,
  updateState: (key, value) => set((state) => ({
    ...state,
    [key]: value,
  })),
}));
```

### Pattern 2: Async Operations
```tsx
// Before: Redux thunk
const loginAsync = createAsyncThunk('auth/login', async (credentials) => {
  return await authService.login(credentials);
});

// After: Zustand
const login = async (email, password) => {
  set({ isLoading: true });
  try {
    const result = await authService.login(email, password);
    set({ user: result.user, error: null });
  } catch (error) {
    set({ error: error.message });
  } finally {
    set({ isLoading: false });
  }
};
```

### Pattern 3: Derived State
```tsx
// Before: Selector function
const selectUserEmail = (state) => state.auth.user?.email;
const userEmail = useSelector(selectUserEmail);

// After: Memoized selector
export const selectUserEmail = (state: AuthState): string => {
  return state.user?.email ?? '';
};
const userEmail = useAuthStore(selectUserEmail);
```

### Pattern 4: Combining Stores
```tsx
// Before: Multiple selectors
const user = useSelector(selectUser);
const wallet = useSelector(selectWallet);

// After: Multiple store hooks
const user = useAuthStore((s) => s.user);
const wallet = useWalletStore((s) => s.walletAddress);
```

---

## Before/After Examples

### Example 1: User Profile

#### Before
```tsx
// UserProfile.tsx
function UserProfile() {
  const { user, isLoading, updateProfile } = useContext(UserContext);
  const { addToast } = useContext(UIContext);
  
  const handleUpdate = async (data) => {
    try {
      const updated = await api.updateProfile(data);
      setUser(updated);
      addToast({ type: 'success', message: 'Profile updated' });
    } catch (err) {
      addToast({ type: 'error', message: err.message });
    }
  };
  
  if (isLoading) return <Loading />;
  if (!user) return <div>Not logged in</div>;
  
  return <ProfileForm user={user} onUpdate={handleUpdate} />;
}
```

#### After
```tsx
// UserProfile.tsx
function UserProfile() {
  const user = useAuthStore((s) => s.user);
  const isLoading = useAuthStore((s) => s.isLoading);
  const toast = useToast();
  
  const handleUpdate = async (data) => {
    try {
      const updated = await api.updateProfile(data);
      useAccountStore.getState().setProfile(updated);
      toast.success('Profile updated');
    } catch (err) {
      toast.error(err.message);
    }
  };
  
  if (isLoading) return <Loading />;
  if (!user) return <div>Not logged in</div>;
  
  return <ProfileForm user={user} onUpdate={handleUpdate} />;
}
```

### Example 2: Shopping Cart

#### Before
```tsx
// CartContext.tsx
export function CartProvider({ children }) {
  const [items, setItems] = useState([]);
  
  const addItem = (item) => setItems([...items, item]);
  const removeItem = (id) => setItems(items.filter(i => i.id !== id));
  const getTotal = () => items.reduce((sum, i) => sum + i.price, 0);
  
  return (
    <CartContext.Provider value={{ items, addItem, removeItem, getTotal }}>
      {children}
    </CartContext.Provider>
  );
}

// App.tsx
<CartProvider>
  <App />
</CartProvider>

// CartButton.tsx
function CartButton() {
  const { items, removeItem } = useContext(CartContext);
  return <div>{items.map(i => <Item key={i.id} item={i} onRemove={() => removeItem(i.id)} />)}</div>;
}

// CartTotal.tsx
function CartTotal() {
  const { getTotal } = useContext(CartContext);
  return <div>Total: ${getTotal()}</div>;
}
```

#### After
```tsx
// store/cartStore.ts
export const useCartStore = create<CartState>((set) => ({
  items: [],
  
  addItem: (item) => set((state) => ({
    items: [...state.items, item],
  })),
  
  removeItem: (id) => set((state) => ({
    items: state.items.filter(i => i.id !== id),
  })),
}));

// Memoized selector for total
export const selectCartTotal = (state: CartState): number => {
  return state.items.reduce((sum, i) => sum + i.price, 0);
};

// App.tsx — No provider needed!
<App />

// CartButton.tsx
function CartButton() {
  const items = useCartStore((s) => s.items);
  const removeItem = useCartStore((s) => s.removeItem);
  
  return (
    <div>
      {items.map(i => (
        <Item key={i.id} item={i} onRemove={() => removeItem(i.id)} />
      ))}
    </div>
  );
}

// CartTotal.tsx
function CartTotal() {
  const total = useCartStore(selectCartTotal);
  return <div>Total: ${total}</div>;
}
```

### Example 3: Modal Management

#### Before
```tsx
// ModalContext.tsx
const ModalContext = createContext<ModalContextType>({});

export function ModalProvider({ children }) {
  const [openModals, setOpenModals] = useState({});
  
  const openModal = (type, data) => {
    setOpenModals(prev => ({ ...prev, [type]: { isOpen: true, data } }));
  };
  
  const closeModal = (type) => {
    setOpenModals(prev => ({ ...prev, [type]: { isOpen: false } }));
  };
  
  return (
    <ModalContext.Provider value={{ openModals, openModal, closeModal }}>
      {children}
    </ModalContext.Provider>
  );
}

// App.tsx
<ModalProvider>
  <App />
</ModalProvider>

// SendModal.tsx — Must receive via props
function SendButton({ onOpen }) {
  return <button onClick={() => onOpen('send')}>Send</button>;
}
```

#### After
```tsx
// store/uiStore.ts
export const useUIStore = create<UIState>((set) => ({
  modals: { send: { isOpen: false }, receive: { isOpen: false } },
  
  openModal: (type, data) => set((state) => ({
    modals: { ...state.modals, [type]: { isOpen: true, data } },
  })),
  
  closeModal: (type) => set((state) => ({
    modals: { ...state.modals, [type]: { isOpen: false } },
  })),
}));

// App.tsx — No provider needed!
<App />

// SendModal.tsx — Direct store access!
function SendButton() {
  const openModal = useUIStore((s) => s.openModal);
  return <button onClick={() => openModal('send')}>Send</button>;
}
```

---

## Migration Steps

### Step 1: Identify Existing State
```tsx
// Before: Multiple providers
<UserProvider>
  <CartProvider>
    <UIProvider>
      <App />
    </UIProvider>
  </CartProvider>
</UserProvider>
```

Map to new stores:
- UserProvider → useAuthStore + useAccountStore
- CartProvider → useTransactionStore (or new useCartStore)
- UIProvider → useUIStore

### Step 2: Create Stores
Follow the pattern in existing stores. Each store should:
- Have clear initial state
- Document state shape
- Include memoized selectors
- Use `devtools` middleware

### Step 3: Create Action Hooks
Create helper hooks in `useStoreActions.ts`:
```ts
export const useCartActions = () => ({
  addItem: useCartStore((s) => s.addItem),
  removeItem: useCartStore((s) => s.removeItem),
});
```

### Step 4: Migrate Components Gradually
- Start with leaf components (no children)
- Move up the component tree
- Replace Context usage with store access
- Remove provider wrappers

### Step 5: Test
- Verify state changes in DevTools
- Check component re-renders
- Run existing tests

---

## Common Gotchas

### Gotcha 1: Forgetting to Access State in Service
```ts
// ❌ Wrong: Can't use hook outside component
export function sendMessage(message) {
  const userId = useAuthStore((s) => s.user?.id); // Error!
}

// ✅ Correct: Use getState()
export function sendMessage(message) {
  const userId = useAuthStore.getState().user?.id;
}
```

### Gotcha 2: Creating Objects in Selectors
```ts
// ❌ Bad: Creates new object every render
const userData = useAuthStore((s) => ({
  id: s.user?.id,
  email: s.user?.email,
})); // Different object every time → always re-renders

// ✅ Good: Use multiple selectors or memoized selector
const id = useAuthStore((s) => s.user?.id);
const email = useAuthStore((s) => s.user?.email);
```

### Gotcha 3: Forgetting to Clear Data on Logout
```ts
// ❌ Wrong: Only clearing one store
const logout = () => {
  useAuthStore.getState().logout();
  // Other stores still have stale data!
};

// ✅ Correct: Clear all stores
export const useLogout = () => {
  const authLogout = useAuthStore((s) => s.logout);
  const clearAccountData = useAccountStore((s) => s.clearAccountData);
  const clearTransactionHistory = useTransactionStore((s) => s.clearTransactionHistory);
  
  return async () => {
    await authLogout();
    clearAccountData();
    clearTransactionHistory();
  };
};
```

---

## Checklist

- [ ] Identify all existing providers
- [ ] Map to new stores
- [ ] Create new stores following pattern
- [ ] Create action hooks
- [ ] Migrate components (leaf to root)
- [ ] Remove old context/provider code
- [ ] Test state changes in DevTools
- [ ] Run test suite
- [ ] Update documentation

---

## Resources

- **Quick Start:** See `QUICK_START.md`
- **Architecture:** See `ARCHITECTURE.md`
- **Examples:** See `EXAMPLES.md`
- **Store Files:** Look at existing stores for patterns
