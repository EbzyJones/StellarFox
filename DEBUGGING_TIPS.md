# Advanced Debugging Tips & Techniques

Professional debugging workflows for StellarFox development.

## Table of Contents

1. [Breakpoint Techniques](#breakpoint-techniques)
2. [Console Tricks](#console-tricks)
3. [Network Debugging](#network-debugging)
4. [Memory Leaks & Performance](#memory-leaks--performance)
5. [Async/Await Debugging](#asyncawait-debugging)
6. [React Component Debugging](#react-component-debugging)
7. [Database Debugging](#database-debugging)
8. [Production Debugging](#production-debugging)

---

## Breakpoint Techniques

### Standard Breakpoint

Click line number to set. Pauses execution when reached.

```typescript
// backend/src/index.ts
function processPayment(amount: number) {
  console.log('Processing:', amount); // Click here to breakpoint
  // Execution pauses here
  const result = charge(amount);
  return result;
}
```

### Conditional Breakpoint

Breaks only when condition is true - useful for debugging loops or repeated calls.

**VS Code:**
1. Right-click line number
2. "Add Conditional Breakpoint"
3. Enter: `amount > 100` or `userId === targetUser`

**WebStorm:**
1. Right-click breakpoint
2. Click edit icon
3. Enter condition

```typescript
// Will only pause if amount exceeds 100
for (const transaction of transactions) {
  processPayment(transaction.amount); // Breakpoint: amount > 100
}
```

### Logpoint

Log without pausing execution - best for high-frequency code.

**VS Code only:**
1. Right-click line number
2. "Add Logpoint"
3. Enter message: `'User: ' + userId + ', Amount: ' + amount`

```typescript
// Logs every time without pausing
transactions.forEach(tx => {
  applyTransaction(tx); // Logpoint: 'Processing ' + tx.id
});
```

### Hit Count Breakpoint

Pause after Nth hit - useful for finding issues in loops.

**VS Code:**
1. Right-click breakpoint
2. "Edit Breakpoint"
3. Set hit count: `% 10 == 0` (every 10th hit)

**WebStorm:**
1. Right-click breakpoint
2. Set hit count in dialog

```typescript
// Will pause every 100 iterations
while (processing) {
  updateStatus(); // Breakpoint: hits % 100 == 0
}
```

---

## Console Tricks

Use Debug Console while paused for inspection and testing.

### Variable Inspection

```javascript
// When debugger is paused, type in console:

// View variable
user
// { id: 123, name: 'John', email: 'john@example.com' }

// Check type
typeof user
// "object"

// Inspect specific property
user.email
// "john@example.com"

// Modify value (temporarily, doesn't save to source)
user.email = 'newemail@example.com'
// Make request with new value to test
```

### Object Exploration

```javascript
// Deep inspect nested objects
user.profile.preferences.notifications
// true

// Get all keys
Object.keys(user)
// [ 'id', 'name', 'email', 'profile' ]

// Get all entries
Object.entries(user)
// [ [ 'id', 123 ], [ 'name', 'John' ], ... ]

// Count items
Object.keys(transactions).length
// 42

// Filter for debugging
transactions.filter(t => t.amount > 1000)
// Shows only large transactions
```

### Array Operations

```javascript
// Find item in array
users.find(u => u.id === targetId)
// { id: 123, ... }

// Get items matching condition
payments.filter(p => p.status === 'pending')
// [ {...}, {...} ]

// Get first N items
users.slice(0, 5)
// First 5 users

// Sum values
transactions.reduce((sum, t) => sum + t.amount, 0)
// 50000
```

### Function Calls

Execute functions while paused:

```javascript
// Call function with test data
calculateTotal([100, 200, 300])
// 600

// Test API method
await api.getUser(123)
// { id: 123, ... }

// Check condition
isValidEmail('test@example.com')
// true
```

---

## Network Debugging

### Inspect API Calls

**Backend:**

Breakpoint in route handler:

```typescript
app.post('/api/payments', (req, res) => {
  console.log('Request body:', req.body); // Breakpoint here
  // Inspect request
  console.log('Headers:', req.headers);
  console.log('Query:', req.query);
  
  const result = processPayment(req.body);
  res.json(result);
});
```

In console while paused:
```javascript
// Check request data
req.body
// { userId: 123, amount: 50 }

// Check headers
req.headers['content-type']
// "application/json"

// Check query parameters
req.query
// { timestamp: '123456' }
```

### Frontend Network Inspector

**Browser DevTools (Chrome/Firefox):**
1. Open DevTools: `F12`
2. Go to Network tab
3. Make request (while debugging)
4. Click request to see:
   - Headers
   - Request body
   - Response
   - Timing

**VS Code:**
- Integrated terminal shows network logs if configured
- Or use dedicated network logging middleware

### Database Query Debugging

Breakpoint in database layer:

```typescript
async function getUser(id: number) {
  const query = db.select().from(users).where(eq(users.id, id)); // Breakpoint
  console.log('Query:', query.toSQL());
  const result = await query;
  return result;
}
```

In console:
```javascript
// See generated SQL
query.toSQL()
// "SELECT * FROM users WHERE id = $1"

// Check parameters
query.getParameters()
// [123]
```

---

## Memory Leaks & Performance

### Heap Snapshot

**VS Code:**
1. Debug > Run Profile
2. Select memory/CPU
3. Record for 10 seconds
4. Stop recording
5. IDE shows memory usage

**WebStorm:**
1. Run > Profile
2. Select memory profiler
3. Record heap snapshot
4. Analyze objects

### Monitor Variable Memory

Add watch expression to monitor growth:

```javascript
// In watch panel, add:
users.length
// Watch grows as list expands
// If it grows endlessly, potential leak

// Monitor object count
Object.keys(cache).length
// Should stabilize, not grow forever
```

### Detect Event Listener Leaks

```typescript
// In debug console, check listeners
EventEmitter.listenerCount('save')
// Should return reasonable number

// Check all listeners
EventEmitter.eventNames()
// Should not contain duplicates or grow

// Remove listener if leaking
EventEmitter.removeAllListeners('save')
```

---

## Async/Await Debugging

### Step Through Async Code

**VS Code/WebStorm both support async stepping:**

```typescript
async function fetchData() {
  const response = await api.get('/users'); // F11 steps into promise
  const data = await response.json(); // Waits for resolution
  return data; // F11 steps over return
}
```

Keyboard:
- `F11` - Steps into promise, waits for await
- `F10` - Steps over without waiting
- `F8` - Resume to next breakpoint

### Inspect Promise State

While paused on await:

```javascript
// Check if promise resolved/rejected
response
// Promise { <pending> } or value

// Wait for promise to resolve
await response
// { data: [...] }

// Get rejection reason
try {
  await failingPromise
} catch (e) {
  e.message // "Network error"
}
```

### Debug Promise Chains

```typescript
async function processUsers() {
  return api.getUsers()
    .then(users => filterActive(users)) // Breakpoint here
    .then(active => mapToDTO(active)) // And here
    .catch(error => console.error(error)); // And error handling
}
```

Each `.then()` can be stepped through individually.

---

## React Component Debugging

### Component Re-render Debugging

Install React DevTools (browser extension):
1. Chrome Web Store > "React Developer Tools"
2. Open DevTools (`F12`)
3. Components tab shows React tree

**Highlight re-renders:**
1. Settings (gear icon)
2. Enable "Highlight updates when components render"
3. See components flash when re-rendering

### State Inspection

In React DevTools > Components tab:

```javascript
// Click component in tree
// Right side shows:
// - props
// - state
// - hooks

// Edit state/props in DevTools (can't save but test UI changes)
// Click state value > edit > Enter
```

### Hook Debugging

**Use debugger in hook:**

```typescript
function useUser(id: number) {
  const [user, setUser] = React.useState(null);
  
  React.useEffect(() => {
    debugger; // Pauses when effect runs
    fetchUser(id).then(setUser);
  }, [id]);
  
  return user;
}
```

**In debug console while paused:**
```javascript
// Check effect dependencies
// Check which prop changed last
id
// 123
```

### Component Props Debugging

```typescript
interface UserProps {
  id: number;
  onUpdate: (user: User) => void;
}

export function UserComponent({ id, onUpdate }: UserProps) {
  debugger; // Breakpoint on render
  
  // In console while paused:
  // Check props
  id
  // 123
  
  onUpdate
  // ƒ onUpdate(user)
}
```

---

## Database Debugging

### Drizzle ORM Debugging

Enable debug logging:

```typescript
// Set environment variable
// NODE_ENV=development with debug flag

// In code
import { logger } from 'drizzle-orm';
logger.setLevel('debug');

// All queries logged
// SET query debug=true;
```

### SQL Query Inspection

Breakpoint before query:

```typescript
const query = db
  .select()
  .from(users)
  .where(eq(users.email, email)); // Breakpoint

console.log('SQL:', query.toSQL());
```

In console:
```javascript
query.toSQL()
// { sql: "SELECT * FROM users WHERE email = $1", params: ['john@example.com'] }
```

### Database Connection Debugging

```typescript
// Check connection
db.connection
// Connected, idle, etc.

// Check pool status
db.pool?.totalCount
// Number of connections in pool

// Check for hanging queries
db.query.cache?.size
// Should be 0 or small number
```

---

## Production Debugging

### Sourcemaps for Minified Code

Enable sourcemaps in production build:

```bash
# Build with sourcemaps
NODE_ENV=production npm run build
```

Backend:
```typescript
// In dist/, sourcemap files included
// dist/index.js.map

// Stack traces point to original .ts files
```

### Error Logging & Stack Traces

Backend logging setup:

```typescript
import { logger } from 'pino';

try {
  await risky_operation();
} catch (error) {
  logger.error({
    message: error.message,
    stack: error.stack,
    context: { userId, operation }
  });
}
```

In logs, see full stack trace pointing to source files.

### Performance Monitoring

Add timing breakpoints:

```typescript
console.time('database-query');
const result = await db.query();
console.timeEnd('database-query');
// database-query: 125ms
```

Watch for queries exceeding threshold:

```javascript
// In console
// Search for slow queries
logs.filter(l => l.duration > 1000)
```

---

## Debugging Best Practices

### 1. Reproduce First

Before debugging:
1. Understand what should happen
2. Reproduce the bug consistently
3. Note exact steps

```typescript
// Bad: Debug random crashes
// Good: Debug specific API call with specific data
```

### 2. Use Logging Strategically

```typescript
// Bad: Many console.logs
console.log('Start');
console.log('After step 1');
console.log('After step 2');

// Good: Conditional logging
if (DEBUG_MODE) {
  console.log('Processing:', item);
}

// Better: Use debugger breakpoints
debugger; // Inspect directly
```

### 3. Test Hypotheses

```typescript
// When paused, test your theory:
// Theory: "The issue is when user.email is undefined"
user.email === undefined
// true or false - confirms hypothesis
```

### 4. Check Assumptions

```typescript
// Don't assume database returned data
result
// undefined? Then query failed

// Don't assume API endpoint exists
await fetch('/api/unknown')
// 404? Then endpoint doesn't exist
```

### 5. Narrow Down Scope

```typescript
// Find exact line causing crash
// Breakpoint before crash
// Step through line by line
// Find exact problem line
```

---

## Quick Reference

| Task | Method |
|------|--------|
| Find why loop is slow | Breakpoint: `hits % 100 == 0` |
| Monitor variable | Add to Watch panel |
| Check API request | Console: `req.body` |
| Test function logic | Console: `function(testData)` |
| Find memory leak | Heap snapshot |
| Check React re-renders | React DevTools |
| Find database issue | Query logging |
| Test state change | React DevTools state edit |

---

For more information, see [Full Debug Guide](./IDE_DEBUG_SETUP.md)
