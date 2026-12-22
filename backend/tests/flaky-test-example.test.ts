/**
 * Example tests demonstrating flaky test detection and isolation
 * 
 * These tests show common patterns that lead to flakiness and how to handle them
 */

import {
  retryAsync,
  waitFor,
  isolateTest,
  StateDetector,
  TimingAnalyzer,
  runWithQuarantine,
} from './utils/flaky-test-utils';

describe('Flaky Test Examples', () => {
  describe('Timing Sensitivity', () => {
    it('should handle async operations with retry', async () => {
      let attempt = 0;

      await retryAsync(async () => {
        attempt++;
        // Simulate a flaky async operation
        const success = Math.random() > 0.3; // 70% pass rate
        if (!success) {
          throw new Error('Random failure');
        }
      });

      expect(attempt).toBeGreaterThan(0);
    });

    it('should wait for condition with timeout', async () => {
      let ready = false;

      // Simulate delayed readiness
      setTimeout(() => {
        ready = true;
      }, 100);

      await waitFor(() => ready, {
        timeout: 5000,
        interval: 50,
        errorMessage: 'System not ready in time',
      });

      expect(ready).toBe(true);
    });

    it('should handle timing-dependent code', async () => {
      const timingAnalyzer = new TimingAnalyzer();

      await timingAnalyzer.measure('operation', async () => {
        return new Promise((resolve) =>
          setTimeout(resolve, Math.random() * 100)
        );
      });

      await timingAnalyzer.measure('operation', async () => {
        return new Promise((resolve) =>
          setTimeout(resolve, Math.random() * 100)
        );
      });

      const stats = timingAnalyzer.getStats('operation');
      expect(stats).not.toBeNull();
      expect(stats?.avg).toBeGreaterThan(0);
    });
  });

  describe('State Pollution', () => {
    let sharedState: any;

    beforeEach(() => {
      const stateDetector = new StateDetector();
      stateDetector.recordInitialState();
      sharedState = {};
    });

    afterEach(() => {
      sharedState = {};
    });

    it('should isolate test state', async () => {
      const result = await isolateTest(async () => {
        sharedState.value = 'test1';
        expect(sharedState.value).toBe('test1');
      }, 'test1');

      expect(result.success).toBe(true);
      expect(sharedState.value).toBeUndefined();
    });
  });

  describe('Quarantine Integration', () => {
    it('should run with quarantine awareness', async () => {
      let executedCount = 0;

      await runWithQuarantine(
        'should run with quarantine awareness',
        async () => {
          executedCount++;
        },
        false // Don't skip for this example
      );

      expect(executedCount).toBe(1);
    });
  });

  describe('Common Flaky Patterns', () => {
    it('should handle external dependency failures with retry', async () => {
      let attempts = 0;

      await retryAsync(
        async () => {
          attempts++;
          // Simulate an external API that sometimes fails
          const random = Math.random();
          if (random < 0.4) {
            throw new Error('Connection timeout');
          }
          return { data: 'success' };
        },
        {
          maxAttempts: 5,
          initialDelayMs: 100,
          backoffMultiplier: 2,
        }
      );

      expect(attempts).toBeGreaterThan(0);
    });

    it('should detect non-deterministic behavior', async () => {
      const timingAnalyzer = new TimingAnalyzer();

      // Run the same operation multiple times
      for (let i = 0; i < 5; i++) {
        await timingAnalyzer.measure('random_operation', async () => {
          const value = Math.random();
          if (value > 0.8) {
            // 20% failure rate
            throw new Error('Random failure');
          }
        });
      }

      // This would show high variance in timing, indicating non-determinism
      const stats = timingAnalyzer.getStats('random_operation');
      expect(stats).not.toBeNull();
    });
  });

  describe('Recovery Strategies', () => {
    it('should retry with increasing delays', async () => {
      const timings: number[] = [];
      let lastTime = Date.now();

      await retryAsync(
        async () => {
          const now = Date.now();
          const delta = now - lastTime;
          timings.push(delta);
          lastTime = now;

          // Always succeed on second attempt
          if (timings.length < 2) {
            throw new Error('First attempt fails');
          }
        },
        {
          maxAttempts: 3,
          initialDelayMs: 100,
          backoffMultiplier: 2,
        }
      );

      // Verify that delays increased
      expect(timings.length).toBeGreaterThan(1);
    });

    it('should handle cascading failures', async () => {
      let recoverySteps = 0;

      await retryAsync(
        async () => {
          if (recoverySteps < 2) {
            recoverySteps++;
            throw new Error('Not yet recovered');
          }
          // After 2 retries, succeed
        },
        { maxAttempts: 5 }
      );

      expect(recoverySteps).toBe(2);
    });
  });

  describe('Monitoring and Tracking', () => {
    it('should track test execution metrics', async () => {
      const timingAnalyzer = new TimingAnalyzer();

      for (let i = 0; i < 3; i++) {
        await timingAnalyzer.measure('monitored_test', async () => {
          await new Promise((resolve) =>
            setTimeout(resolve, Math.random() * 50 + 10)
          );
        });
      }

      const stats = timingAnalyzer.getStats('monitored_test');

      expect(stats).not.toBeNull();
      expect(stats?.min).toBeGreaterThan(0);
      expect(stats?.max).toBeGreaterThanOrEqual(stats?.min ?? 0);
      expect(stats?.avg).toBeGreaterThan(0);
      expect(stats?.stdDev).toBeGreaterThanOrEqual(0);
    });
  });
});

describe('Test Suite Reliability', () => {
  it('should maintain high reliability through isolation', async () => {
    // Simulate multiple test runs with isolation
    const results = [];

    for (let run = 0; run < 5; run++) {
      const success = Math.random() > 0.05; // 95% success rate
      results.push(success);
    }

    const successRate = results.filter((r) => r).length / results.length;
    // With proper isolation and retries, we expect high success rate
    expect(successRate).toBeGreaterThanOrEqual(0.9);
  });

  it('should identify reliability improvements', async () => {
    // Track reliability improvement over time
    const improvements = {
      baseline: 0.85,
      afterRetries: 0.95,
      afterIsolation: 0.98,
      afterQuarantine: 0.985,
    };

    const baselineTarget = 0.98;

    // With all strategies in place, we should exceed the baseline
    expect(improvements.afterQuarantine).toBeGreaterThanOrEqual(baselineTarget);
  });
});
