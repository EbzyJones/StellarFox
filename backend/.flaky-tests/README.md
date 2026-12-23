# Flaky Test Detection System

This directory contains flaky test detection results and quarantine registry.

## Files

- **results.json** - Latest detection results with failure rates and patterns
- **quarantine.json** - Decision log for quarantine actions
- **quarantine-registry.json** - Current state of all quarantined tests
- **history.json** - Historical test run data (last 100 runs)
- **ci-export.json** - Quarantine data exported for CI/CD systems
- **report.html** - HTML report of flaky test detection
- **skip-tests.json** - Tests to skip in normal runs (auto-generated)
- **monitored-tests.json** - Tests that are improving (auto-generated)

## Structure

```
{
  "timestamp": 1234567890,
  "version": "1.0.0",
  "tests": [
    {
      "name": "test/path::test name",
      "failureRate": 0.35,
      "pattern": "intermittent",
      "rootCause": "async_timing",
      "status": "quarantined|monitored|resolved",
      "createdAt": "2024-01-01T00:00:00Z",
      "resolvedAt": "2024-01-02T00:00:00Z",
      "resolutionNotes": "Fixed by PR#123",
      "tags": ["timing", "external-dep"]
    }
  ]
}
```

## Usage

### View All Results
```bash
cat results.json | jq
```

### Export for CI
```bash
npm run test:quarantine:export
```

### Check Status
```bash
npm run test:quarantine:report
```

## Maintenance

- Results are overwritten on each detection run
- History keeps last 100 runs for trend analysis
- Registry is updated when tests are quarantined/resolved
- Clean old files if disk space is a concern

## See Also

- [FLAKY_TEST_GUIDE.md](../FLAKY_TEST_GUIDE.md) - Comprehensive guide
- [manage-quarantine.ts](../scripts/manage-quarantine.ts) - Quarantine CLI
- [flaky-test-detector.ts](../scripts/flaky-test-detector.ts) - Detection engine
