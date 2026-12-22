import chalk from 'chalk';

/**
 * Configuration for retry behavior
 */
export interface RetryConfig {
  maxAttempts: number;
  initialDelayMs: number;
  maxDelayMs: number;
  backoffMultiplier: number;
  jitterFactor: number; // 0-1, adds randomness to prevent thundering herd
}

/**
 * Result of a test execution attempt
 */
export interface RetryResult {
  success: boolean;
  attempts: number;
  lastError?: Error;
  totalDuration: number;
  attemptTimings: number[];
}

/**
 * Handles test retries with intelligent backoff strategies
 */
export class TestRetryHandler {
  private config: RetryConfig;

  constructor(config: Partial<RetryConfig> = {}) {
    this.config = {
      maxAttempts: config.maxAttempts || 3,
      initialDelayMs: config.initialDelayMs || 100,
      maxDelayMs: config.maxDelayMs || 10000,
      backoffMultiplier: config.backoffMultiplier || 2,
      jitterFactor: config.jitterFactor || 0.1,
    };
  }

  /**
   * Execute a test function with automatic retries
   */
  async retryTest<T>(
    testFn: () => Promise<T>,
    testName: string
  ): Promise<RetryResult> {
    const startTime = Date.now();
    const attemptTimings: number[] = [];
    let lastError: Error | undefined;

    for (let attempt = 1; attempt <= this.config.maxAttempts; attempt++) {
      const attemptStart = Date.now();

      try {
        await testFn();

        const duration = Date.now() - attemptStart;
        attemptTimings.push(duration);

        this.logSuccess(testName, attempt, this.config.maxAttempts);

        return {
          success: true,
          attempts: attempt,
          totalDuration: Date.now() - startTime,
          attemptTimings,
        };
      } catch (error) {
        const duration = Date.now() - attemptStart;
        attemptTimings.push(duration);
        lastError = error as Error;

        if (attempt < this.config.maxAttempts) {
          const delayMs = this.calculateDelay(attempt);
          this.logRetry(testName, attempt, this.config.maxAttempts, delayMs, lastError);
          await this.delay(delayMs);
        } else {
          this.logFailed(testName, this.config.maxAttempts, lastError);
        }
      }
    }

    return {
      success: false,
      attempts: this.config.maxAttempts,
      lastError,
      totalDuration: Date.now() - startTime,
      attemptTimings,
    };
  }

  /**
   * Execute synchronous test with retries
   */
  retrySyncTest<T>(
    testFn: () => T,
    testName: string
  ): RetryResult {
    const startTime = Date.now();
    const attemptTimings: number[] = [];
    let lastError: Error | undefined;

    for (let attempt = 1; attempt <= this.config.maxAttempts; attempt++) {
      const attemptStart = Date.now();

      try {
        testFn();

        const duration = Date.now() - attemptStart;
        attemptTimings.push(duration);

        this.logSuccess(testName, attempt, this.config.maxAttempts);

        return {
          success: true,
          attempts: attempt,
          totalDuration: Date.now() - startTime,
          attemptTimings,
        };
      } catch (error) {
        const duration = Date.now() - attemptStart;
        attemptTimings.push(duration);
        lastError = error as Error;

        if (attempt < this.config.maxAttempts) {
          const delayMs = this.calculateDelay(attempt);
          this.logRetry(testName, attempt, this.config.maxAttempts, delayMs, lastError);
          this.delaySyncMs(delayMs);
        } else {
          this.logFailed(testName, this.config.maxAttempts, lastError);
        }
      }
    }

    return {
      success: false,
      attempts: this.config.maxAttempts,
      lastError,
      totalDuration: Date.now() - startTime,
      attemptTimings,
    };
  }

  /**
   * Calculate exponential backoff delay with jitter
   */
  private calculateDelay(attempt: number): number {
    const exponentialDelay = Math.min(
      this.config.initialDelayMs *
        Math.pow(this.config.backoffMultiplier, attempt - 1),
      this.config.maxDelayMs
    );

    // Add jitter to prevent thundering herd problem
    const jitter =
      exponentialDelay * this.config.jitterFactor * Math.random();

    return exponentialDelay + jitter;
  }

  /**
   * Async delay
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Sync delay (spins CPU but doesn't block event loop for IO)
   */
  private delaySyncMs(ms: number): void {
    const start = Date.now();
    while (Date.now() - start < ms) {
      // Spin
    }
  }

  private logSuccess(
    testName: string,
    attempt: number,
    maxAttempts: number
  ): void {
    if (attempt === 1) {
      console.log(chalk.green(`✓ ${testName}`));
    } else {
      console.log(
        chalk.green(`✓ ${testName}`),
        chalk.gray(`(passed on attempt ${attempt}/${maxAttempts})`)
      );
    }
  }

  private logRetry(
    testName: string,
    attempt: number,
    maxAttempts: number,
    delayMs: number,
    error: Error
  ): void {
    console.log(
      chalk.yellow(
        `⟳ Retry ${testName} (${attempt}/${maxAttempts}) in ${delayMs}ms`
      )
    );
    if (error.message) {
      console.log(chalk.gray(`  Error: ${error.message.split('\n')[0]}`));
    }
  }

  private logFailed(
    testName: string,
    maxAttempts: number,
    error: Error | undefined
  ): void {
    console.log(
      chalk.red(`✗ ${testName}`),
      chalk.gray(`(failed after ${maxAttempts} attempts)`)
    );
    if (error?.message) {
      console.log(chalk.gray(`  Error: ${error.message.split('\n')[0]}`));
    }
  }
}

/**
 * Jest integration for automatic retries
 */
export const retryTest = async <T>(
  testFn: () => Promise<T>,
  options: Partial<RetryConfig> = {}
): Promise<void> => {
  const handler = new TestRetryHandler(options);
  const result = await handler.retryTest(testFn, 'test');

  if (!result.success) {
    throw new Error(
      `Test failed after ${result.attempts} attempts. Last error: ${result.lastError?.message}`
    );
  }
};

/**
 * Global retry decorator for Jest tests
 */
export function retry(config: Partial<RetryConfig> = {}) {
  return (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) => {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const handler = new TestRetryHandler(config);
      const result = await handler.retryTest(
        () => originalMethod.apply(this, args),
        propertyKey
      );

      if (!result.success) {
        throw result.lastError;
      }

      return result;
    };

    return descriptor;
  };
}

export default TestRetryHandler;
