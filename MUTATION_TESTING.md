# Mutation Testing Guide

This document describes the mutation testing setup for the StellarFox project using **Stryker**, a powerful mutation testing framework for JavaScript and TypeScript.

## Overview

Mutation testing is a code quality technique that evaluates the effectiveness of your test suite by introducing small changes (mutations) to the code and verifying whether tests catch these changes. A test suite with high mutation scores indicates better code quality and more robust testing.

### Key Metrics

- **Mutation Score**: Percentage of mutations killed by tests
  - **High**: ≥ 85% (excellent test coverage)
  - **Medium**: 75-84% (good test coverage)
  - **Low**: < 75% (needs improvement)

## Installation

Stryker has been installed in all packages (backend, frontend, indexer) as a dev dependency:

```bash
# Already installed, but to reinstall:
npm install --save-dev @stryker-mutator/core @stryker-mutator/typescript-checker
```

## Running Mutation Tests

### Run All Packages
```bash
npm run test:mutation
```

This runs mutation tests for backend, frontend, and indexer sequentially.

### Run Individual Packages
```bash
# Backend only
npm run test:mutation:backend
# or
npm --prefix backend run test:mutation

# Frontend only
npm run test:mutation:frontend
# or
npm --prefix frontend run test:mutation

# Indexer only
npm run test:mutation:indexer
# or
npm --prefix indexer run test:mutation
```

### Generate Combined Report
```bash
npm run test:mutation:report
```

This generates an HTML report aggregating results from all packages.

## Configuration

Each package has a `stryker.conf.json` configuration file:

### Backend Configuration (`backend/stryker.conf.json`)
- **Files**: All TypeScript files in `src/**/*.ts`
- **Test Runner**: Jest (using `jest.config.json`)
- **Checkers**: TypeScript type checker
- **Thresholds**: High=85%, Medium=75%, Low=60%

### Frontend Configuration (`frontend/stryker.conf.json`)
- **Files**: All TypeScript/TSX files in `src/**/*.{ts,tsx}`
- **Test Runner**: Jest (using `jest.config.js`)
- **Excludes**: Test files and page components
- **Checkers**: TypeScript type checker

### Indexer Configuration (`indexer/stryker.conf.json`)
- **Files**: All TypeScript files in `src/**/*.ts`
- **Test Runner**: Jest (using `jest.config.js`)
- **Checkers**: TypeScript type checker

## Understanding Reports

### HTML Report
After running mutation tests, open the generated HTML report:

```bash
# Backend
open backend/reports/mutation-testing/index.html

# Frontend
open frontend/reports/mutation-testing/index.html

# Indexer
open indexer/reports/mutation-testing/index.html
```

The report shows:
- **Mutation Score**: Overall percentage of mutations killed
- **Killed Mutations**: Tests successfully detected the mutation
- **Survived Mutations**: Tests failed to detect the mutation (weak test)
- **Timeout Mutations**: Caused infinite loops or long hangs
- **Compile Error Mutations**: Caused compilation errors

### JSON Report
Detailed JSON output is available at:
- `backend/reports/mutation-testing/mutation.json`
- `frontend/reports/mutation-testing/mutation.json`
- `indexer/reports/mutation-testing/mutation.json`

### Console Output
Stryker provides real-time progress in the terminal with mutation statistics.

## Interpreting Results

### Good Signs (High Mutation Score)
- Most mutations are killed (detected by tests)
- Low survival rate indicates comprehensive test coverage
- Tests catch edge cases and boundary conditions

### Warning Signs (Low Mutation Score)
- High survival rate indicates weak tests
- Tests may only cover happy path scenarios
- Missing edge case and error handling tests

### Common Weak Test Patterns
1. **Missing boundary condition tests**
2. **Insufficient error handling tests**
3. **Missing logic branch coverage**
4. **Incomplete mock/spy verification**
5. **Missing null/undefined checks**

## Improving Mutation Scores

### Step 1: Identify Survived Mutations
1. Run mutation tests: `npm run test:mutation`
2. Open the HTML report
3. Look for sections marked "Survived Mutations"

### Step 2: Understand the Mutation
- Read the mutation description
- Understand what code change was made
- Identify why tests didn't catch it

### Step 3: Strengthen Tests

#### Example: Arithmetic Operator
```typescript
// Source code
export function add(a: number, b: number): number {
  return a + b;  // Mutation: change to a - b
}

// Weak test (survives mutation)
test('adds numbers', () => {
  expect(add(2, 3)).toBe(5);
});

// Better test (catches mutation)
test('adds positive numbers', () => {
  expect(add(2, 3)).toBe(5);
  expect(add(10, 5)).toBe(15);
  expect(add(0, 5)).toBe(5);
});

test('adds negative numbers', () => {
  expect(add(-2, 3)).toBe(1);
  expect(add(-5, -5)).toBe(-10);
});
```

#### Example: Conditional Logic
```typescript
// Source code
export function isAdult(age: number): boolean {
  if (age >= 18) {
    return true;
  }
  return false;
}

// Weak test (survives mutation of >= to >)
test('identifies adults', () => {
  expect(isAdult(25)).toBe(true);
});

// Better test (catches boundary mutations)
test('identifies adults at 18', () => {
  expect(isAdult(18)).toBe(true);
  expect(isAdult(17)).toBe(false);
  expect(isAdult(100)).toBe(true);
});
```

#### Example: Error Handling
```typescript
// Source code
export function divideNumbers(a: number, b: number): number {
  if (b === 0) {
    throw new Error('Division by zero');
  }
  return a / b;
}

// Weak test (survives error condition mutations)
test('divides numbers', () => {
  expect(divideNumbers(10, 2)).toBe(5);
});

// Better test (tests error path)
test('divides numbers', () => {
  expect(divideNumbers(10, 2)).toBe(5);
  expect(divideNumbers(15, 3)).toBe(5);
});

test('throws on division by zero', () => {
  expect(() => divideNumbers(10, 0)).toThrow('Division by zero');
});
```

## Best Practices

### 1. Aim for >85% Mutation Score
- High mutation scores (85%+) indicate strong test suites
- Ensure tests cover edge cases and error paths
- Don't just chase coverage numbers

### 2. Test Behavior, Not Implementation
```typescript
// Good: Tests behavior
test('user can login with valid credentials', () => {
  const result = login('user@example.com', 'password');
  expect(result.success).toBe(true);
  expect(result.token).toBeDefined();
});

// Bad: Tests implementation details
test('login calls database query', () => {
  const dbSpy = jest.spyOn(db, 'query');
  login('user@example.com', 'password');
  expect(dbSpy).toHaveBeenCalled();
});
```

### 3. Test Error Conditions
```typescript
// Always test both success and failure paths
test('handles errors gracefully', () => {
  expect(() => riskyOperation()).toThrow();
});
```

### 4. Use Parameterized Tests
```typescript
// Reduces mutation survival by testing multiple cases
test.each([
  [1, 2, 3],
  [5, 10, 15],
  [-1, 1, 0],
])('adds %i + %i = %i', (a, b, expected) => {
  expect(add(a, b)).toBe(expected);
});
```

### 5. Regular Mutation Testing
- Run mutation tests as part of CI/CD pipeline
- Monitor mutation scores over time
- Treat low mutation scores as a signal to improve tests
- Review survived mutations in code reviews

## CI/CD Integration

### GitHub Actions Example
```yaml
name: Mutation Testing
on: [push, pull_request]

jobs:
  mutation-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
      - run: npm ci
      - run: npm run test:mutation
      - name: Upload mutation report
        uses: actions/upload-artifact@v3
        with:
          name: mutation-reports
          path: |
            backend/reports/mutation-testing
            frontend/reports/mutation-testing
            indexer/reports/mutation-testing
```

## Performance Optimization

### Mutation Testing Timeout
- Current timeout: 5 seconds per test
- Factor: 1.2x (increases timeout for slower machines)
- Adjust in `stryker.conf.json`:
  ```json
  {
    "timeoutMS": 5000,
    "timeoutFactor": 1.2
  }
  ```

### Concurrent Test Runners
- Current: 2 concurrent runners
- Adjust based on machine capabilities:
  ```json
  {
    "maxConcurrentTestRunners": 2
  }
  ```

### Dry Run Timeout
- Initial test run: 60 seconds
- Increase if tests are slow:
  ```json
  {
    "dryRunTimeoutSeconds": 60
  }
  ```

## Troubleshooting

### "Mutation testing is taking too long"
1. Increase `timeoutMS` in configuration
2. Reduce `maxConcurrentTestRunners`
3. Ensure tests are optimized (no unnecessary waits)
4. Consider excluding slow or flaky tests

### "Tests are timing out during mutation testing"
1. Check if tests have external dependencies (network, databases)
2. Use mocks/stubs for external services
3. Increase `timeoutMS` and `timeoutFactor`
4. Review for infinite loops in source code

### "Stryker not generating reports"
1. Run dry run first: `npx stryker run --dryRunOnly`
2. Check test configuration is correct
3. Ensure tests pass: `npm run test`
4. Check file patterns in `stryker.conf.json`

### "High mutation score but low code coverage"
- Mutation score and code coverage measure different things
- Coverage: Did tests execute this code?
- Mutation Score: Did tests verify correct behavior?
- Aim for both high coverage AND high mutation score

### "Mutation tests pass but unit tests fail"
- Ensure unit tests are passing first: `npm run test:unit`
- Run dry run to validate test setup: `stryker run --dryRun`
- Check Jest configuration compatibility

## Resources

- [Stryker Documentation](https://stryker-mutator.io/)
- [Mutation Testing Introduction](https://stryker-mutator.io/docs/mutation-testing/)
- [TypeScript Checker Plugin](https://stryker-mutator.io/docs/stryker-js/plugins/stryker-typescript-checker/)
- [Jest Test Runner](https://stryker-mutator.io/docs/stryker-js/test-runners/jest/)

## Support

For issues or questions about mutation testing:
1. Check Stryker documentation
2. Review this guide's troubleshooting section
3. Run with verbose logging: `stryker run --logLevel debug`
4. Check test reliability before mutation testing
