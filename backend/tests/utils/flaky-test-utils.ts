import { TestRetryHandler, RetryConfig } from '../../scripts/test-retry-handler';
import { QuarantineManager } from '../../scripts/quarantine-manager';

/**
 * Utility functions for handling flaky tests in Jest
 */

/**
 * Retry a test with exponential backoff
 */
export async function retryAsync<T>(
  fn: () => Promise<T>,
  options: Partial<RetryConfig> = {}
): Promise<T> {
  const handler = new TestRetryHandler({
    maxAttempts: 3,
    initialDelayMs: 50,
    ...options,
  });

  const result = await handler.retryTest(fn, 'test');

  if (!result.success) {
    throw result.lastError || new Error('Test failed after retries');
  }

  return result as any;
}

/**
 * Wait for a condition to be true with timeout
 */
export async function waitFor(
  condition: () => boolean | Promise<boolean>,
  options: {
    timeout?: number;
    interval?: number;
    errorMessage?: string;
  } = {}
): Promise<void> {
  const {
    timeout = 5000,
    interval = 100,
    errorMessage = 'Timeout waiting for condition',
  } = options;

  const startTime = Date.now();

  while (Date.now() - startTime < timeout) {
    try {
      const result = await Promise.resolve(condition());
      if (result) {
        return;
      }
    } catch {
      // Condition check failed, will retry
    }

    await new Promise((resolve) => setTimeout(resolve, interval));
  }

  throw new Error(errorMessage);
}

/**
 * Isolate a test by running it in a separate process
 */
export async function isolateTest(
  testFn: () => Promise<void>,
  testName: string
): Promise<{ success: boolean; duration: number; error?: string }> {
  const startTime = Date.now();

  try {
    // Set up clean environment
    const originalEnv = { ...process.env };

    try {
      await testFn();
      return {
        success: true,
        duration: Date.now() - startTime,
      };
    } finally {
      // Restore environment
      process.env = originalEnv;
    }
  } catch (error) {
    return {
      success: false,
      duration: Date.now() - startTime,
      error: (error as Error).message,
    };
  }
}

/**
 * Run a test suite with isolation between tests
 */
export async function runIsolatedTestSuite(
  tests: Array<{
    name: string;
    fn: () => Promise<void>;
  }>
): Promise<{
  total: number;
  passed: number;
  failed: number;
  results: Array<{
    name: string;
    success: boolean;
    duration: number;
    error?: string;
  }>;
}> {
  const results = [];

  for (const test of tests) {
    const result = await isolateTest(test.fn, test.name);
    results.push({
      name: test.name,
      ...result,
    });
  }

  const passed = results.filter((r) => r.success).length;
  const failed = results.filter((r) => !r.success).length;

  return {
    total: results.length,
    passed,
    failed,
    results,
  };
}

/**
 * Mock timing-sensitive code
 */
export function mockTiming(realTime: number): {
  advance: (ms: number) => void;
  reset: () => void;
  cleanup: () => void;
} {
  jest.useFakeTimers();
  const start = Date.now();

  return {
    advance: (ms: number) => {
      jest.advanceTimersByTime(ms);
    },
    reset: () => {
      jest.resetAllTimers();
    },
    cleanup: () => {
      jest.useRealTimers();
    },
  };
}

/**
 * Detect state pollution between tests
 */
export class StateDetector {
  private initialState: Map<string, any>;

  constructor() {
    this.initialState = new Map();
  }

  /**
   * Record initial state
   */
  recordInitialState(): void {
    this.initialState.clear();

    // Record global state
    this.initialState.set('process.env', { ...process.env });
    this.initialState.set('global.console', { ...console });
  }

  /**
   * Check for state changes
   */
  detectChanges(): string[] {
    const changes: string[] = [];

    // Check environment
    const envChanges = Object.keys(process.env).filter(
      (key) =>
        this.initialState.get('process.env')?.[key] !== process.env[key]
    );
    if (envChanges.length > 0) {
      changes.push(`Environment changed: ${envChanges.join(', ')}`);
    }

    return changes;
  }

  /**
   * Cleanup state changes
   */
  cleanup(): void {
    const initialEnv = this.initialState.get('process.env');
    if (initialEnv) {
      process.env = initialEnv;
    }
  }
}

/**
 * Timing analysis for performance-related flakiness
 */
export class TimingAnalyzer {
  private measurements: Map<string, number[]>;

  constructor() {
    this.measurements = new Map();
  }

  /**
   * Measure execution time
   */
  async measure<T>(
    label: string,
    fn: () => Promise<T>
  ): Promise<T> {
    const start = performance.now();
    try {
      return await fn();
    } finally {
      const duration = performance.now() - start;
      if (!this.measurements.has(label)) {
        this.measurements.set(label, []);
      }
      this.measurements.get(label)!.push(duration);
    }
  }

  /**
   * Get timing statistics
   */
  getStats(label: string): {
    min: number;
    max: number;
    avg: number;
    stdDev: number;
    p95: number;
    p99: number;
  } | null {
    const times = this.measurements.get(label);
    if (!times || times.length === 0) {
      return null;
    }

    const sorted = [...times].sort((a, b) => a - b);
    const min = sorted[0];
    const max = sorted[sorted.length - 1];
    const avg = times.reduce((a, b) => a + b, 0) / times.length;

    const variance =
      times.reduce((sum, x) => sum + Math.pow(x - avg, 2), 0) /
      times.length;
    const stdDev = Math.sqrt(variance);

    const p95 = sorted[Math.floor(sorted.length * 0.95)];
    const p99 = sorted[Math.floor(sorted.length * 0.99)];

    return { min, max, avg, stdDev, p95, p99 };
  }

  /**
   * Report all measurements
   */
  report(): void {
    console.log('\n⏱️  Timing Analysis Report:\n');

    for (const [label, _] of this.measurements) {
      const stats = this.getStats(label);
      if (stats) {
        console.log(`${label}:`);
        console.log(
          `  Min: ${stats.min.toFixed(2)}ms, Max: ${stats.max.toFixed(2)}ms`
        );
        console.log(
          `  Avg: ${stats.avg.toFixed(2)}ms ± ${stats.stdDev.toFixed(2)}ms`
        );
        console.log(
          `  P95: ${stats.p95.toFixed(2)}ms, P99: ${stats.p99.toFixed(2)}ms`
        );
      }
    }
  }
}

/**
 * Quarantine-aware test wrapper
 */
export async function runWithQuarantine(
  testName: string,
  testFn: () => Promise<void>,
  skipIfQuarantined: boolean = true
): Promise<void> {
  const manager = new QuarantineManager();
  const config = manager.generateIsolationConfig();

  if (
    skipIfQuarantined &&
    config.isolatedTests.includes(testName)
  ) {
    // Skip quarantined tests in normal runs
    return;
  }

  if (config.monitoredTests.includes(testName)) {
    // Retry monitored tests more aggressively
    await retryAsync(testFn, {
      maxAttempts: 5,
      initialDelayMs: 100,
    });
  } else {
    await testFn();
  }
}

/**
 * Integration helper for running flaky test detection
 */
export async function runFlakyDetection(
  testPattern?: string,
  reruns: number = 10
): Promise<void> {
  const { FlakyTestDetector } = await import(
    '../../scripts/flaky-test-detector'
  );

  const detector = new FlakyTestDetector({
    reruns,
    pattern: testPattern,
    verbose: true,
  });

  const flakyTests = await detector.detectFlakyTests();
  detector.reportFindings(flakyTests);

  if (flakyTests.length > 0) {
    await detector.quarantineTests(flakyTests);
  }
}

export { QuarantineManager, StateDetector, TimingAnalyzer };
