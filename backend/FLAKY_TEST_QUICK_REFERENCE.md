# Flaky Test Detection - Quick Reference

## Commands

### Detection
```bash
npm run test:flaky:detect:quick      # 5 runs
npm run test:flaky:detect:thorough   # 20 runs
npm run test:flaky:detect            # 10 runs (default)
```

### Quarantine Management
```bash
npm run test:quarantine:list         # List all quarantined tests
npm run test:quarantine:report       # Show status report
npm run test:quarantine:export       # Export for CI/CD
npm run test:quarantine:add <test>   # Add to quarantine
npm run test:quarantine:resolve <test> # Mark as fixed
```

### Test Reliability
```bash
npm run test:reliability             # Run tests + show reliability metrics
npm run test -- --verbose            # Verbose test output
npm run test:coverage                # Coverage report
```

## Common Flaky Patterns

### Timing-Sensitive Tests
```typescript
import { retryAsync } from './tests/utils/flaky-test-utils';

await retryAsync(async () => {
  const result = await fetchWithTimeout();
  expect(result).toBeDefined();
}, { maxAttempts: 5 });
```

### Waiting for Conditions
```typescript
import { waitFor } from './tests/utils/flaky-test-utils';

await waitFor(() => isReady(), { timeout: 5000 });
```

### State Isolation
```typescript
import { isolateTest } from './tests/utils/flaky-test-utils';

const result = await isolateTest(async () => {
  // Test runs with clean state
}, 'test-name');
```

### Track Timing Consistency
```typescript
import { TimingAnalyzer } from './tests/utils/flaky-test-utils';

const analyzer = new TimingAnalyzer();
await analyzer.measure('operation', async () => {
  // measure your code
});
const stats = analyzer.getStats('operation');
```

## Root Cause → Solution

| Root Cause | Indicator | Fix |
|-----------|-----------|-----|
| Timing Sensitivity | "timeout", slow | Use `retryAsync`, increase timeout |
| External Dependency | "connection" | Add retry, use mocks |
| Non-Deterministic | "random" | Use seeded random, mock |
| Test Order | "order-dependent" | Isolate tests, clean state |
| Async Issues | "async", "await" | Add retry, use `waitFor` |
| Shared State | "state" | Reset before/after tests |

## Results Files

Located in `.flaky-tests/`:
- `report.html` - Open in browser for visual report
- `results.json` - Machine-readable results
- `quarantine-registry.json` - Current quarantine status
- `history.json` - Last 100 runs for trends

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Detection too slow | Use `--reruns 5` or `--pattern <test>` |
| False positive | Run test individually 10 times |
| Test fails sometimes | Likely flaky, use `retryAsync` |
| All tests pass in isolation | Probably test order dependency |
| High timing variance | Timing-sensitive, avoid exact assertions |

## Best Practices

✅ DO
- Use `retryAsync` for unreliable operations
- Use `waitFor` for async conditions
- Reset state in `beforeEach`/`afterEach`
- Run detection quarterly
- Review quarantine monthly
- Isolate external dependencies

❌ DON'T
- Assert exact timings (`expect(x).toBe(100)`)
- Use `Math.random()` without seeding
- Share state between tests
- Ignore flaky test reports
- Disable flaky tests permanently
- Skip quarantine reviews

## Reliability Target

**Goal: >98% test suite reliability**

```
# Out of 1000 runs:
Passes: 980+
Failures: 20 or fewer (from actual bugs, not flakiness)
```

## Quick Status Check

```bash
# See current quarantine status
cat .flaky-tests/quarantine-registry.json | jq '.tests[] | {name, status, failureRate}'

# Count by status
cat .flaky-tests/quarantine-registry.json | jq '.tests | group_by(.status) | map({status: .[0].status, count: length})'
```

## Integration with CI

Export for CI/CD:
```bash
npm run test:quarantine:export
```

This creates `ci-export.json` with:
- Tests to skip
- Skip patterns
- Monitored tests

## Learning Path

1. **5 min**: Read this quick reference
2. **10 min**: Run `npm run test:flaky:detect:quick`
3. **15 min**: Review `report.html` and `FLAKY_TEST_GUIDE.md`
4. **20 min**: Try using `retryAsync` in a test
5. **30 min**: Review `flaky-test-example.test.ts`

## Need Help?

1. Check `.flaky-tests/report.html` for details
2. See `FLAKY_TEST_GUIDE.md` section matching your issue
3. Review example in `tests/flaky-test-example.test.ts`
4. Check root cause table above

---

For comprehensive guide, see: `FLAKY_TEST_GUIDE.md`
For implementation details, see: `FLAKY_TEST_IMPLEMENTATION.md`
