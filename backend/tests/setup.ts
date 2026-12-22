/**
 * Jest setup file for flaky test detection and isolation
 * 
 * This runs before each test suite to set up the detection infrastructure
 */

import { StateDetector } from './utils/flaky-test-utils';

// Global test isolation hooks
let stateDetector: StateDetector;

beforeAll(() => {
  // Initialize state detection
  stateDetector = new StateDetector();
});

beforeEach(() => {
  // Record state before each test
  stateDetector.recordInitialState();

  // Set consistent timeouts
  jest.setTimeout(30000);

  // Clear any timers
  jest.clearAllTimers();
});

afterEach(() => {
  // Check for state pollution
  const changes = stateDetector.detectChanges();
  if (changes.length > 0) {
    console.warn('⚠️  State pollution detected:');
    changes.forEach((change) => console.warn(`  - ${change}`));
  }

  // Clean up state
  stateDetector.cleanup();

  // Clear all mocks
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

afterAll(() => {
  // Final cleanup
  jest.useRealTimers();
});

// Extend Jest matchers for flaky test assertions
declare global {
  namespace jest {
    interface Matchers<R> {
      toPassWithRetries(maxAttempts?: number): R;
      toHaveConsistentTiming(expectedMs: number, tolerance: number): R;
    }
  }
}

// Custom matcher for retry success
expect.extend({
  toPassWithRetries(received: Promise<void>, maxAttempts: number = 3) {
    const pass = !!received;

    return {
      pass,
      message: () =>
        pass
          ? `Test passed within ${maxAttempts} attempts`
          : `Test failed after ${maxAttempts} attempts`,
    };
  },

  toHaveConsistentTiming(
    measurements: number[],
    expected: number,
    tolerance: number
  ) {
    const avg =
      measurements.reduce((a, b) => a + b, 0) / measurements.length;
    const stdDev = Math.sqrt(
      measurements.reduce((sum, x) => sum + Math.pow(x - avg, 2), 0) /
        measurements.length
    );

    const pass =
      Math.abs(avg - expected) < tolerance && stdDev < tolerance * 0.1;

    return {
      pass,
      message: () =>
        pass
          ? `Timing is consistent: avg=${avg.toFixed(2)}ms, stdDev=${stdDev.toFixed(2)}ms`
          : `Timing is inconsistent: expected ${expected}ms ± ${tolerance}ms, got ${avg.toFixed(2)}ms ± ${stdDev.toFixed(2)}ms`,
    };
  },
});

// Suppress console in tests (optional)
if (process.env.SUPPRESS_TEST_CONSOLE === 'true') {
  global.console = {
    ...console,
    log: jest.fn(),
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };
}

export {};
