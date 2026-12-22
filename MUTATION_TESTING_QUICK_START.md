# Mutation Testing - Quick Start Guide

Get up and running with mutation testing in 5 minutes.

## 1. Run Your First Mutation Test

```bash
# Test all packages
npm run test:mutation

# Or test a specific package
npm run test:mutation:backend
npm run test:mutation:frontend
npm run test:mutation:indexer
```

**Expected output:**
- Progress indicator showing mutation progress
- Real-time statistics of killed/survived mutations
- Summary report in the console
- HTML report generated in `reports/mutation-testing/index.html`

## 2. View the Report

```bash
# Backend report
open backend/reports/mutation-testing/index.html

# Frontend report
open frontend/reports/mutation-testing/index.html

# Indexer report
open indexer/reports/mutation-testing/index.html

# Aggregated report
npm run test:mutation:report
```

The HTML report shows:
- **Mutation Score**: Overall percentage
- **Survived Mutations**: Weak tests that need improvement
- **Killed Mutations**: Successfully caught by tests
- **File-by-file breakdown**: Identify problem areas

## 3. Identify Weak Tests

In the HTML report, look for:
1. **Red/Orange indicators** (score < 85%)
2. **"Survived Mutations" section** - these are the problem areas
3. **Specific line numbers** showing which code wasn't properly tested

## 4. Fix a Weak Test (Example)

### Before: Weak Test
```typescript
// src/utils/math.ts
export function calculateDiscount(price: number, discountPercent: number): number {
  if (discountPercent > 100) {
    discountPercent = 100;
  }
  if (discountPercent < 0) {
    discountPercent = 0;
  }
  return price * (1 - discountPercent / 100);
}

// src/utils/__tests__/math.test.ts
describe('calculateDiscount', () => {
  test('calculates discount', () => {
    expect(calculateDiscount(100, 10)).toBe(90); // Only tests happy path!
  });
});
```

**Mutation test results:** 3 mutations survived 😞
- `> 100` → `>= 100` - survived
- `< 0` → `<= 0` - survived
- `1 - discountPercent` → `1 + discountPercent` - survived

### After: Strong Test
```typescript
describe('calculateDiscount', () => {
  describe('normal cases', () => {
    test('applies discount correctly', () => {
      expect(calculateDiscount(100, 10)).toBe(90);
      expect(calculateDiscount(200, 50)).toBe(100);
      expect(calculateDiscount(50, 25)).toBe(37.5);
    });
  });

  describe('edge cases', () => {
    test('clamps discount to 100%', () => {
      expect(calculateDiscount(100, 101)).toBe(0);
      expect(calculateDiscount(100, 150)).toBe(0);
      expect(calculateDiscount(100, 100)).toBe(0);
    });

    test('clamps discount to 0%', () => {
      expect(calculateDiscount(100, -1)).toBe(100);
      expect(calculateDiscount(100, -50)).toBe(100);
      expect(calculateDiscount(100, 0)).toBe(100);
    });
  });

  describe('boundary conditions', () => {
    test('handles boundary values', () => {
      expect(calculateDiscount(0, 50)).toBe(0);
      expect(calculateDiscount(1, 100)).toBe(0);
      expect(calculateDiscount(1000, 0)).toBe(1000);
    });
  });
});
```

**Mutation test results:** All mutations killed ✅

## 5. Common Weak Test Patterns to Fix

### Pattern 1: Missing Boundary Tests
```typescript
// ❌ Weak
function validateAge(age: number): boolean {
  return age >= 18;
}

test('validates age', () => {
  expect(validateAge(25)).toBe(true);
});

// ✅ Strong - tests boundaries
test('validates age', () => {
  expect(validateAge(18)).toBe(true);    // Lower bound
  expect(validateAge(17)).toBe(false);   // Just below bound
  expect(validateAge(100)).toBe(true);   // Upper range
});
```

### Pattern 2: Missing Error Path Tests
```typescript
// ❌ Weak
function parseJSON(str: string): object {
  if (!str) {
    throw new Error('Empty string');
  }
  return JSON.parse(str);
}

test('parses JSON', () => {
  expect(parseJSON('{"key":"value"}')).toEqual({ key: 'value' });
});

// ✅ Strong - tests error path
test('parses JSON', () => {
  expect(parseJSON('{"key":"value"}')).toEqual({ key: 'value' });
});

test('throws on empty string', () => {
  expect(() => parseJSON('')).toThrow('Empty string');
});

test('throws on invalid JSON', () => {
  expect(() => parseJSON('invalid')).toThrow();
});
```

### Pattern 3: Missing Branch Tests
```typescript
// ❌ Weak
function getUserStatus(age: number, isPremium: boolean): string {
  if (age >= 18) {
    if (isPremium) {
      return 'premium-adult';
    }
    return 'standard-adult';
  }
  return 'minor';
}

test('returns correct status', () => {
  expect(getUserStatus(25, true)).toBe('premium-adult');
});

// ✅ Strong - tests all branches
test.each([
  [25, true, 'premium-adult'],
  [25, false, 'standard-adult'],
  [15, true, 'minor'],
  [15, false, 'minor'],
  [18, true, 'premium-adult'],
  [18, false, 'standard-adult'],
  [17, false, 'minor'],
])('getUserStatus(%i, %s) returns %s', (age, isPremium, expected) => {
  expect(getUserStatus(age, isPremium)).toBe(expected);
});
```

### Pattern 4: Missing Operator Tests
```typescript
// ❌ Weak - doesn't catch operator mutations
function isEligible(age: number): boolean {
  return age > 18; // Mutation: > to >=, >, <, <=, ==, !=
}

test('checks eligibility', () => {
  expect(isEligible(25)).toBe(true);
});

// ✅ Strong - catches all operator mutations
test('checks eligibility', () => {
  expect(isEligible(18)).toBe(false);   // Catches > vs >=
  expect(isEligible(19)).toBe(true);    // Confirms correct operator
  expect(isEligible(100)).toBe(true);
});
```

## 6. Checklist for Improving Test Quality

- [ ] Run mutation tests: `npm run test:mutation`
- [ ] Open HTML report
- [ ] Find survived mutations (weakest tests)
- [ ] Identify the pattern (boundary, error, branch, operator)
- [ ] Add tests for:
  - [ ] Happy path (already doing this)
  - [ ] Error conditions and exceptions
  - [ ] Boundary values (0, -1, null, empty)
  - [ ] Edge cases (min/max, special values)
  - [ ] All conditional branches
- [ ] Run mutation tests again: `npm run test:mutation`
- [ ] Verify mutation score improved
- [ ] Commit with message: "test: improve mutation score for [component]"

## 7. Performance Tips

If mutation testing is slow:

```bash
# Run dry run first (validates setup)
npx stryker run --dryRunOnly

# Run with specific reporter to skip HTML generation
npx stryker run --reporters text,json

# Increase timeout for slow machines
# Edit stryker.conf.json:
# "timeoutMS": 10000,
# "timeoutFactor": 1.5
```

## 8. CI/CD Integration

Add to your GitHub Actions workflow:

```yaml
- name: Run mutation tests
  run: npm run test:mutation

- name: Upload mutation report
  if: always()
  uses: actions/upload-artifact@v3
  with:
    name: mutation-reports
    path: |
      backend/reports/mutation-testing
      frontend/reports/mutation-testing
      indexer/reports/mutation-testing

- name: Check mutation score
  run: |
    if [ "$(grep -o '"score":[0-9]*' reports/aggregated-results.json | head -1 | grep -o '[0-9]*')" -lt 85 ]; then
      echo "❌ Mutation score below 85%"
      exit 1
    fi
```

## 9. Target Scores by Component Type

| Component Type | Target Score | Why |
|---|---|---|
| Utility functions | 90%+ | Pure functions, easy to test |
| Business logic | 85%+ | Core logic, needs good coverage |
| Services | 80%+ | May have external dependencies |
| Components | 75%+ | UI testing is complex |
| Integration tests | 70%+ | May be hard to inject mutations |

## 10. Resources

- [Full Guide](./MUTATION_TESTING.md)
- [Stryker Docs](https://stryker-mutator.io/)
- [Mutation Testing Tutorial](https://stryker-mutator.io/docs/mutation-testing/)

## Quick Reference Commands

```bash
# Run all mutation tests
npm run test:mutation

# Run one package
npm --prefix backend run test:mutation

# Generate aggregated report
npm run test:mutation:report

# Debug: dry run to check setup
npx stryker run --dryRun

# Debug: verbose logging
npx stryker run --logLevel debug
```

---

**Next Step:** Run your first mutation test and see which areas need improvement! 🚀
