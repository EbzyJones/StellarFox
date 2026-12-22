# Flaky Test Detection and Isolation Guide

## Overview

This guide explains the flaky test detection and isolation system built into the StellarFox backend. The system helps identify, categorize, and resolve unreliable tests that pass sometimes and fail other times.

## Why Flaky Tests Matter

Flaky tests:
- **Reduce confidence** in test results
- **Waste developer time** debugging non-deterministic failures
- **Block CI/CD pipelines** unpredictably
- **Mask real issues** by appearing alongside actual bugs
- **Cost money** through wasted CI/CD resources

Our system aims for **>98% test suite reliability**.

## Architecture

### Components

1. **FlakyTestDetector** (`scripts/flaky-test-detector.ts`)
   - Runs tests multiple times to detect flaky behavior
   - Analyzes patterns and identifies root causes
   - Generates HTML reports

2. **QuarantineManager** (`scripts/quarantine-manager.ts`)
   - Tracks quarantined tests
   - Manages test isolation
   - Generates Jest configuration updates

3. **TestRetryHandler** (`scripts/test-retry-handler.ts`)
   - Implements exponential backoff retry logic
   - Adds jitter to prevent thundering herd
   - Provides timing analysis

4. **FlakyTestUtils** (`tests/utils/flaky-test-utils.ts`)
   - Helper functions for test isolation
   - State pollution detection
   - Timing analysis utilities

5. **Jest Integration**
   - Custom reporter for tracking test history
   - Setup hooks for automatic isolation
   - Custom matchers for reliability assertions

## Quick Start

### 1. Run Flaky Test Detection

Detect flaky tests by running them multiple times:

```bash
# Basic detection (10 runs of all tests)
./scripts/run-flaky-detection.sh

# 20 runs with specific pattern
./scripts/run-flaky-detection.sh --reruns 20 --pattern "auth"

# Verbose output
./scripts/run-flaky-detection.sh --verbose
```

### 2. Review Results

Results are saved to `.flaky-tests/`:

```
.flaky-tests/
├── results.json          # Detailed test results
├── quarantine.json       # Quarantine decision log
├── report.html           # HTML report (open in browser)
├── history.json          # Historical test runs
└── quarantine-registry.json  # Flaky test registry
```

### 3. Manage Quarantine

```bash
# List all quarantined tests
npx ts-node scripts/manage-quarantine.ts list

# Add a test to quarantine
npx ts-node scripts/manage-quarantine.ts add "tests/auth.test.ts::login" 0.35 "intermittent" "async_timing"

# Move to monitoring (improvement detected)
npx ts-node scripts/manage-quarantine.ts monitor "tests/auth.test.ts::login"

# Mark as resolved
npx ts-node scripts/manage-quarantine.ts resolve "tests/auth.test.ts::login" "Fixed race condition in JWT validation"

# View quarantine status
npx ts-node scripts/manage-quarantine.ts report

# Generate Jest configuration
npx ts-node scripts/manage-quarantine.ts config
```

## Common Flaky Test Patterns

### 1. Timing Sensitivity

Tests fail when operations take longer than expected.

**Symptoms:**
- Failures are more common under load
- Different machines have different pass rates
- Errors mention "timeout" or "exceeded"

**Solutions:**

```typescript
import { retryAsync, waitFor, TimingAnalyzer } from './tests/utils/flaky-test-utils';

it('should handle async operations', async () => {
  // Use retry with exponential backoff
  await retryAsync(async () => {
    const result = await fetchData();
    expect(result).toBeDefined();
  }, {
    maxAttempts: 5,
    initialDelayMs: 100,
    backoffMultiplier: 2,
  });
});

it('should wait for readiness', async () => {
  // Wait for specific condition
  await waitFor(() => isReady(), {
    timeout: 5000,
    interval: 50,
  });
});

it('should track timing consistency', async () => {
  const analyzer = new TimingAnalyzer();
  
  for (let i = 0; i < 10; i++) {
    await analyzer.measure('operation', async () => {
      await performWork();
    });
  }
  
  const stats = analyzer.getStats('operation');
  // Check that stdDev is acceptable
  expect(stats?.stdDev).toBeLessThan(100);
});
```

### 2. External Dependencies

Tests fail when external services are unavailable or slow.

**Symptoms:**
- Connection timeouts
- Random failures with "connection refused"
- Failures correlate with network issues

**Solutions:**

```typescript
it('should retry on connection failure', async () => {
  await retryAsync(async () => {
    const response = await fetch('/api/endpoint');
    expect(response.ok).toBe(true);
  }, {
    maxAttempts: 5,
    initialDelayMs: 200,  // Longer initial delay for I/O
  });
});

// Mock with fallback
it('should use mock when API unavailable', async () => {
  jest.mock('./api', () => ({
    fetchData: jest.fn().mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({ data: 'fallback' }),
  }));
});
```

### 3. Test Order Dependency

Tests fail when run in a specific order.

**Symptoms:**
- Same test passes alone but fails in suite
- Failures depend on which tests ran before
- Random failures when test order changes

**Solutions:**

```typescript
import { isolateTest, StateDetector } from './tests/utils/flaky-test-utils';

describe('Order-Independent Tests', () => {
  let stateDetector: StateDetector;

  beforeEach(() => {
    // Use isolation to detect state pollution
    stateDetector = new StateDetector();
    stateDetector.recordInitialState();
    
    // Reset shared state
    GlobalState.clear();
  });

  it('should be order-independent', async () => {
    const result = await isolateTest(async () => {
      // Test runs with clean state
      const state = GlobalState.get();
      expect(state).toBeUndefined();
    }, 'my-test');

    expect(result.success).toBe(true);
  });

  afterEach(() => {
    stateDetector.cleanup();
  });
});
```

### 4. Non-Deterministic Code

Tests fail because the code has random behavior.

**Symptoms:**
- Random assertion failures
- Tests use `Math.random()` or similar
- Failures are unpredictable

**Solutions:**

```typescript
it('should use seeded randomness', () => {
  // Mock Math.random for determinism
  let randomIndex = 0;
  const values = [0.1, 0.5, 0.9];
  
  jest.spyOn(Math, 'random').mockImplementation(
    () => values[randomIndex++ % values.length]
  );

  const result = calculateRandom();
  expect(result).toBe(expectedValue);

  jest.restoreAllMocks();
});
```

### 5. Shared State

Tests fail because they modify shared state.

**Symptoms:**
- Different results when tests run separately vs. together
- Failures occur only in specific test order
- Global variables are mutated

**Solutions:**

```typescript
// Use isolation
describe('Isolated Tests', () => {
  let backup: any;

  beforeEach(() => {
    // Backup global state
    backup = { ...GlobalState };
  });

  afterEach(() => {
    // Restore global state
    Object.assign(GlobalState, backup);
  });

  it('should not pollute state', () => {
    GlobalState.value = 'modified';
    // ... test code
  });
});
```

## Root Cause Categories

The system identifies these common root causes:

| Root Cause | Indicator | Priority |
|-----------|-----------|----------|
| `timing_sensitivity` | "timeout", "Timeout" | HIGH |
| `external_dependency` | "connection", "Connection" | HIGH |
| `non_deterministic` | "random", "Random" | MEDIUM |
| `test_order_dependency` | "order", "order-dependent" | MEDIUM |
| `async_timing` | "async", "await", "Promise" | HIGH |
| `shared_state` | "state", "State" | MEDIUM |
| `unknown` | No match | LOW |

## Writing Tests with Flaky-Awareness

### Use RetryAsync for Flaky Operations

```typescript
import { retryAsync } from './tests/utils/flaky-test-utils';

it('should retry flaky API call', async () => {
  await retryAsync(
    async () => {
      const data = await unstableAPI.fetchData();
      expect(data).toBeDefined();
    },
    { maxAttempts: 5 }
  );
});
```

### Use WaitFor for Eventual Conditions

```typescript
import { waitFor } from './tests/utils/flaky-test-utils';

it('should wait for state change', async () => {
  triggerStateChange();
  
  await waitFor(
    () => state.isReady,
    { timeout: 5000 }
  );
  
  expect(state.isReady).toBe(true);
});
```

### Use Quarantine Awareness

```typescript
import { runWithQuarantine } from './tests/utils/flaky-test-utils';

it('should run with quarantine awareness', async () => {
  await runWithQuarantine(
    'my test name',
    async () => {
      // Test code
    },
    true  // Skip if in quarantine in normal runs
  );
});
```

## CI/CD Integration

### Export Quarantine for CI

```bash
npx ts-node scripts/manage-quarantine.ts export
```

This creates `.flaky-tests/ci-export.json` with:
- List of quarantined tests to skip
- Skip patterns for CI pipelines
- Monitored tests for extra retry handling

### Skip Quarantined Tests in CI

In your CI configuration:

```yaml
# GitHub Actions
- name: Run Tests (excluding quarantined)
  run: |
    export SKIP_FLAKY=true
    npm run test:unit

# GitLab CI
test:
  script:
    - export SKIP_FLAKY=true
    - npm run test:unit
```

## Monitoring and Metrics

### Track Test Reliability Over Time

```bash
# Generate trend report
node scripts/analyze-trends.js

# Output shows:
# Week 1: 92.3% reliability
# Week 2: 94.1% reliability  ↑
# Week 3: 96.8% reliability  ↑
# Target: 98%
```

### Export Metrics

```bash
npx ts-node scripts/manage-quarantine.ts report > metrics.txt
```

## Troubleshooting

### Detection Run Too Slow

Reduce reruns or use test pattern:

```bash
./scripts/run-flaky-detection.sh --reruns 5 --pattern "auth"
```

### False Positives in Detection

If a test appears flaky but isn't:

1. Run it individually 10 times:
   ```bash
   npm run test -- --testNamePattern="exact test name" --verbose
   ```

2. If it passes consistently, remove from quarantine:
   ```bash
   npx ts-node scripts/manage-quarantine.ts remove "test-name"
   ```

### High Variance in Timing Tests

This indicates legitimate non-determinism in timing:

```typescript
// Don't assert exact timings
expect(duration).toBe(100); // ❌ Flaky

// Instead, assert reasonable ranges
expect(duration).toBeGreaterThan(50);
expect(duration).toBeLessThan(200);  // ✓ Better
```

## Advanced Usage

### Custom Retry Strategy

```typescript
import { TestRetryHandler } from './scripts/test-retry-handler';

const handler = new TestRetryHandler({
  maxAttempts: 5,
  initialDelayMs: 500,
  maxDelayMs: 30000,
  backoffMultiplier: 3,  // More aggressive backoff
  jitterFactor: 0.2,      // More jitter
});

await handler.retryTest(async () => {
  // Your test code
}, 'my-test');
```

### Analyze Specific Test

```bash
./scripts/run-flaky-detection.sh --pattern "tests/auth.test.ts" --reruns 20
```

### Generate Focus Suite for Investigation

```bash
npx ts-node scripts/manage-quarantine.ts focus > tests/focus.test.ts
npm run test -- tests/focus.test.ts
```

## Best Practices

1. **Avoid Timing Assertions**
   ```typescript
   // ❌ Bad
   expect(duration).toBe(100);
   
   // ✓ Good
   expect(duration).toBeLessThan(500);
   ```

2. **Isolate External Dependencies**
   ```typescript
   // ❌ Bad
   await realAPI.call();
   
   // ✓ Good
   jest.mock('./api', () => mockAPI);
   ```

3. **Clean Up After Tests**
   ```typescript
   afterEach(() => {
     // Clear timers, mocks, state
     jest.clearAllTimers();
     jest.clearAllMocks();
   });
   ```

4. **Use Meaningful Test Names**
   ```typescript
   // ✓ Good
   it('should retry login after network timeout', async () => {});
   
   // ❌ Bad
   it('test login', async () => {});
   ```

5. **Document Flaky Behavior**
   ```typescript
   it('should handle slow API response', async () => {
     // This test is timing-sensitive because of:
     // - External API call that varies by 100-500ms
     // - Network latency on CI environment
     // Uses retryAsync for reliability
   });
   ```

## Reliability Target

Target: **>98% test suite reliability**

This means:
- Out of 1000 test runs, at most 20 should fail unpredictably
- All failures should be traceable to the code, not test infrastructure
- Zero tests should fail randomly due to timing or state pollution

## Maintenance

### Monthly Review

1. Check quarantine status:
   ```bash
   npx ts-node scripts/manage-quarantine.ts report
   ```

2. Move improving tests from quarantine to monitoring:
   ```bash
   npx ts-node scripts/manage-quarantine.ts monitor "test-name"
   ```

3. Resolve fixed tests:
   ```bash
   npx ts-node scripts/manage-quarantine.ts resolve "test-name" "PR#123 fixed X"
   ```

### Quarterly Audit

1. Run comprehensive detection:
   ```bash
   ./scripts/run-flaky-detection.sh --reruns 50
   ```

2. Review all root causes:
   ```bash
   jq '.details[] | .rootCause' .flaky-tests/results.json | sort | uniq -c
   ```

3. Plan fixes for top causes

## Support

For issues or questions:
1. Check `.flaky-tests/report.html` for details
2. Review this guide's troubleshooting section
3. Run detection again with `--verbose` flag

## See Also

- [Jest Documentation](https://jestjs.io/)
- [Test Reliability Patterns](https://martinfowler.com/articles/nonDeterminism.html)
- [Flaky Test Detection Best Practices](https://google.github.io/androidstudio/tips/instant-run.html)
