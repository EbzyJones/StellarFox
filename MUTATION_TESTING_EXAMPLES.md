# Mutation Testing - Examples of Weak vs Strong Tests

This guide shows real examples of weak tests that allow mutations to survive and how to improve them.

## Example 1: String Validation

### Weak Test (Low Mutation Score)
```typescript
// src/validators/string.ts
export function isValidEmail(email: string): boolean {
  if (!email) return false;
  return email.includes('@');
}

// src/validators/__tests__/string.weak.test.ts
describe('isValidEmail', () => {
  test('validates email', () => {
    expect(isValidEmail('user@example.com')).toBe(true);
  });
});
```

**Mutation test results:** 2 mutations survived ❌
1. `!email` → removed → survives (no test for empty string)
2. `includes('@')` → `includes('x')` → survives (only tests one valid email)

### Strong Test (High Mutation Score)
```typescript
describe('isValidEmail', () => {
  describe('valid emails', () => {
    test.each([
      'user@example.com',
      'test.user@domain.co.uk',
      'name+tag@site.org',
    ])('accepts valid email: %s', (email) => {
      expect(isValidEmail(email)).toBe(true);
    });
  });

  describe('invalid emails', () => {
    test.each([
      '',           // empty
      'user',       // no @
      '@example',   // no user
      'user@',      // no domain
      'user@@ex',   // double @
    ])('rejects invalid email: %s', (email) => {
      expect(isValidEmail(email)).toBe(false);
    });
  });

  describe('edge cases', () => {
    test('rejects null/undefined', () => {
      expect(isValidEmail(null as any)).toBe(false);
      expect(isValidEmail(undefined as any)).toBe(false);
    });
  });
});
```

**Mutation test results:** All mutations killed ✅

---

## Example 2: Array Filtering

### Weak Test (Low Mutation Score)
```typescript
// src/array/filter.ts
export function filterActiveUsers(users: Array<{ id: number; active: boolean }>) {
  const result = [];
  for (let i = 0; i < users.length; i++) {
    if (users[i].active === true) {
      result.push(users[i]);
    }
  }
  return result;
}

// weak test
describe('filterActiveUsers', () => {
  test('filters active users', () => {
    const users = [
      { id: 1, active: true },
      { id: 2, active: false },
    ];
    expect(filterActiveUsers(users)).toEqual([{ id: 1, active: true }]);
  });
});
```

**Mutation test results:** 3 mutations survived ❌
1. `i < users.length` → `i <= users.length` → survives (array size is 2)
2. `active === true` → `active == true` → survives (no falsy value tests)
3. `result.push()` → `result.pop()` → survives (only 1 result)

### Strong Test (High Mutation Score)
```typescript
describe('filterActiveUsers', () => {
  describe('filtering', () => {
    test('filters multiple active users', () => {
      const users = [
        { id: 1, active: true },
        { id: 2, active: false },
        { id: 3, active: true },
        { id: 4, active: false },
        { id: 5, active: true },
      ];
      const result = filterActiveUsers(users);
      expect(result).toHaveLength(3);
      expect(result).toEqual([
        { id: 1, active: true },
        { id: 3, active: true },
        { id: 5, active: true },
      ]);
    });

    test('preserves order', () => {
      const users = [
        { id: 5, active: true },
        { id: 2, active: true },
        { id: 8, active: true },
      ];
      const result = filterActiveUsers(users);
      expect(result.map((u) => u.id)).toEqual([5, 2, 8]);
    });
  });

  describe('edge cases', () => {
    test('returns empty array when no users are active', () => {
      const users = [
        { id: 1, active: false },
        { id: 2, active: false },
      ];
      expect(filterActiveUsers(users)).toEqual([]);
    });

    test('returns all when all users are active', () => {
      const users = [
        { id: 1, active: true },
        { id: 2, active: true },
      ];
      expect(filterActiveUsers(users)).toEqual(users);
    });

    test('handles empty input', () => {
      expect(filterActiveUsers([])).toEqual([]);
    });

    test('distinguishes between true and falsy values', () => {
      const users = [
        { id: 1, active: true },
        { id: 2, active: false },
        { id: 3, active: 1 as any }, // truthy but not true
        { id: 4, active: 0 as any }, // falsy
      ];
      const result = filterActiveUsers(users);
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(1);
    });
  });
});
```

**Mutation test results:** All mutations killed ✅

---

## Example 3: Error Handling

### Weak Test (Low Mutation Score)
```typescript
// src/api/client.ts
export async function fetchUser(id: number): Promise<User> {
  if (id <= 0) {
    throw new Error('Invalid ID');
  }
  const response = await fetch(`/api/users/${id}`);
  if (!response.ok) {
    throw new Error('Failed to fetch user');
  }
  return response.json();
}

// weak test
describe('fetchUser', () => {
  test('fetches user', async () => {
    const user = await fetchUser(1);
    expect(user).toBeDefined();
  });
});
```

**Issues:**
1. Missing validation test
2. No error path testing
3. No OK response code testing
4. Mock not shown

### Strong Test (High Mutation Score)
```typescript
describe('fetchUser', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('successful fetch', () => {
    test('returns user data on success', async () => {
      const mockUser = { id: 1, name: 'John' };
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => mockUser,
      });

      const result = await fetchUser(1);
      expect(result).toEqual(mockUser);
      expect(global.fetch).toHaveBeenCalledWith('/api/users/1');
    });
  });

  describe('validation', () => {
    test.each([0, -1, -100])(
      'throws on invalid ID: %i',
      async (id) => {
        await expect(fetchUser(id)).rejects.toThrow('Invalid ID');
      }
    );

    test.each([1, 100, 999])(
      'accepts valid ID: %i',
      async (id) => {
        (global.fetch as jest.Mock).mockResolvedValueOnce({
          ok: true,
          json: async () => ({}),
        });

        await fetchUser(id);
        expect(global.fetch).toHaveBeenCalled();
      }
    );
  });

  describe('error handling', () => {
    test('throws on HTTP error response', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 404,
      });

      await expect(fetchUser(1)).rejects.toThrow('Failed to fetch user');
    });

    test.each([400, 401, 403, 404, 500])(
      'throws on HTTP %i error',
      async (status) => {
        (global.fetch as jest.Mock).mockResolvedValueOnce({
          ok: false,
          status,
        });

        await expect(fetchUser(1)).rejects.toThrow('Failed to fetch user');
      }
    );

    test('throws on network error', async () => {
      (global.fetch as jest.Mock).mockRejectedValueOnce(
        new Error('Network error')
      );

      await expect(fetchUser(1)).rejects.toThrow('Network error');
    });

    test('throws on JSON parse error', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => {
          throw new Error('Invalid JSON');
        },
      });

      await expect(fetchUser(1)).rejects.toThrow('Invalid JSON');
    });
  });
});
```

**Mutation test results:** All mutations killed ✅

---

## Example 4: Business Logic with Conditions

### Weak Test (Low Mutation Score)
```typescript
// src/billing/calculator.ts
export interface User {
  age: number;
  isPremium: boolean;
  monthsActive: number;
}

export function calculateDiscount(user: User): number {
  if (user.age >= 65) {
    return 20; // Senior discount
  }
  if (user.isPremium) {
    return 15; // Premium discount
  }
  if (user.monthsActive > 12) {
    return 10; // Loyalty discount
  }
  return 0;
}

// weak test
describe('calculateDiscount', () => {
  test('calculates discount', () => {
    expect(calculateDiscount({ age: 70, isPremium: false, monthsActive: 6 })).toBe(20);
  });
});
```

**Mutation test results:** Multiple mutations survived ❌
- Operator mutations: `>=` to `>`, condition logic
- Logic mutations: return values
- Order mutations: branch precedence

### Strong Test (High Mutation Score)
```typescript
describe('calculateDiscount', () => {
  describe('senior discount', () => {
    test('applies 20% discount for seniors', () => {
      expect(
        calculateDiscount({ age: 65, isPremium: false, monthsActive: 0 })
      ).toBe(20);
    });

    test('applies 20% discount for older seniors', () => {
      expect(
        calculateDiscount({ age: 100, isPremium: false, monthsActive: 0 })
      ).toBe(20);
    });

    test('does not apply senior discount below 65', () => {
      expect(
        calculateDiscount({ age: 64, isPremium: false, monthsActive: 0 })
      ).toBe(0);
    });

    test('senior discount takes precedence', () => {
      // Senior should get 20%, not 15% (premium)
      expect(
        calculateDiscount({ age: 65, isPremium: true, monthsActive: 100 })
      ).toBe(20);
    });
  });

  describe('premium discount', () => {
    test('applies 15% discount for premium users', () => {
      expect(
        calculateDiscount({ age: 30, isPremium: true, monthsActive: 0 })
      ).toBe(15);
    });

    test('premium discount takes precedence over loyalty', () => {
      // Premium should get 15%, not 10% (loyalty)
      expect(
        calculateDiscount({ age: 30, isPremium: true, monthsActive: 100 })
      ).toBe(15);
    });
  });

  describe('loyalty discount', () => {
    test('applies 10% discount after 12 months', () => {
      expect(
        calculateDiscount({ age: 30, isPremium: false, monthsActive: 13 })
      ).toBe(10);
    });

    test('applies 10% discount after many months', () => {
      expect(
        calculateDiscount({ age: 30, isPremium: false, monthsActive: 100 })
      ).toBe(10);
    });

    test('no discount at exactly 12 months', () => {
      expect(
        calculateDiscount({ age: 30, isPremium: false, monthsActive: 12 })
      ).toBe(0);
    });

    test('no discount below 12 months', () => {
      expect(
        calculateDiscount({ age: 30, isPremium: false, monthsActive: 11 })
      ).toBe(0);
    });
  });

  describe('no discount', () => {
    test('no discount for new non-premium users', () => {
      expect(
        calculateDiscount({ age: 30, isPremium: false, monthsActive: 0 })
      ).toBe(0);
    });
  });

  describe('boundary conditions', () => {
    test('boundary: age 65 vs 64', () => {
      expect(
        calculateDiscount({ age: 64, isPremium: false, monthsActive: 0 })
      ).toBe(0);
      expect(
        calculateDiscount({ age: 65, isPremium: false, monthsActive: 0 })
      ).toBe(20);
    });

    test('boundary: months 12 vs 13', () => {
      expect(
        calculateDiscount({ age: 30, isPremium: false, monthsActive: 12 })
      ).toBe(0);
      expect(
        calculateDiscount({ age: 30, isPremium: false, monthsActive: 13 })
      ).toBe(10);
    });
  });
});
```

**Mutation test results:** All mutations killed ✅

---

## Key Takeaways

| Issue | Weak Test | Strong Test |
|-------|-----------|------------|
| **Coverage** | Tests happy path | Tests all branches |
| **Edge cases** | None | Boundaries, min/max, null |
| **Error paths** | Missing | Comprehensive |
| **Mutations** | High survival | Low survival |
| **Confidence** | Low | High |
| **Maintenance** | Hard to debug | Easy to understand |

## Quick Checklist

When writing tests to pass mutation testing:

- [ ] **Test boundaries** - Use values just below, at, and above boundaries
- [ ] **Test all conditions** - If/else branches, loops, conditions
- [ ] **Test error cases** - Exceptions, null values, invalid inputs
- [ ] **Test operators** - Different comparison operators (`>`, `>=`, `<`, `<=`, `==`, `!=`)
- [ ] **Test return values** - Verify exact values, not just truthy/falsy
- [ ] **Test precedence** - If multiple conditions, verify priority
- [ ] **Use parameterized tests** - `test.each()` for multiple similar tests
- [ ] **Test side effects** - Verify mocks, spies, and state changes

## Running Mutation Tests

```bash
# Run tests
npm run test:mutation

# View results
open backend/reports/mutation-testing/index.html

# Focus on survived mutations
# Fix the weak tests
# Run again to verify improvement
```

---

Good luck improving your mutation scores! 🧬✅
