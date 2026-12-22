import * as fs from 'fs';
import * as path from 'path';
import chalk from 'chalk';

interface QuarantinedTest {
  name: string;
  failureRate: number;
  pattern: string;
  rootCause: string;
  status: 'quarantined' | 'monitored' | 'resolved';
  createdAt: string;
  resolvedAt?: string;
  resolutionNotes?: string;
  tags: string[];
}

interface QuarantineRegistry {
  timestamp: number;
  version: string;
  tests: QuarantinedTest[];
}

/**
 * Manages quarantined and flaky tests
 */
export class QuarantineManager {
  private registryFile: string;
  private skipFile: string;
  private monitorFile: string;
  private registry: QuarantineRegistry;

  constructor(dataDir: string = '.flaky-tests') {
    this.registryFile = path.join(dataDir, 'quarantine-registry.json');
    this.skipFile = path.join(dataDir, 'skip-tests.json');
    this.monitorFile = path.join(dataDir, 'monitored-tests.json');

    this.registry = this.loadRegistry();
  }

  /**
   * Add a test to quarantine
   */
  addToQuarantine(
    testName: string,
    failureRate: number,
    pattern: string,
    rootCause: string,
    tags: string[] = []
  ): void {
    const existing = this.registry.tests.find((t) => t.name === testName);

    if (existing) {
      existing.failureRate = failureRate;
      existing.pattern = pattern;
      existing.rootCause = rootCause;
      existing.status = 'quarantined';
    } else {
      this.registry.tests.push({
        name: testName,
        failureRate,
        pattern,
        rootCause,
        status: 'quarantined',
        createdAt: new Date().toISOString(),
        tags,
      });
    }

    this.saveRegistry();
  }

  /**
   * Move a test from quarantine to monitoring (improvement detected)
   */
  moveToMonitored(testName: string): void {
    const test = this.registry.tests.find((t) => t.name === testName);
    if (test) {
      test.status = 'monitored';
      this.saveRegistry();
    }
  }

  /**
   * Resolve a quarantined test (fix confirmed)
   */
  resolveTest(testName: string, notes: string): void {
    const test = this.registry.tests.find((t) => t.name === testName);
    if (test) {
      test.status = 'resolved';
      test.resolvedAt = new Date().toISOString();
      test.resolutionNotes = notes;
      this.saveRegistry();
    }
  }

  /**
   * Generate Jest skip list from quarantine
   */
  generateSkipList(): string {
    const quarantined = this.registry.tests.filter(
      (t) => t.status === 'quarantined'
    );

    if (quarantined.length === 0) {
      return '';
    }

    // Create regex patterns that Jest can use
    const patterns = quarantined
      .map((t) => t.name.replace(/\s+/g, '\\s+'))
      .join('|');

    return `describe.skip|it.skip|test.skip/m: (${patterns})`;
  }

  /**
   * Generate test isolation configuration
   */
  generateIsolationConfig(): {
    skipPattern?: string;
    isolatedTests: string[];
    monitoredTests: string[];
  } {
    const quarantined = this.registry.tests.filter(
      (t) => t.status === 'quarantined'
    );
    const monitored = this.registry.tests.filter(
      (t) => t.status === 'monitored'
    );

    return {
      skipPattern: quarantined.length > 0 ? this.generateSkipList() : undefined,
      isolatedTests: quarantined.map((t) => t.name),
      monitoredTests: monitored.map((t) => t.name),
    };
  }

  /**
   * Create a focused test suite for quarantined tests
   */
  generateFocusedSuite(): string {
    const quarantined = this.registry.tests.filter(
      (t) => t.status === 'quarantined'
    );

    return `
/**
 * Focused test suite for flaky test investigation
 * Generated automatically by QuarantineManager
 * 
 * Root causes to investigate:
${[...new Set(quarantined.map((t) => t.rootCause))]
  .map((cause) => `${' '.repeat(1)}* ${cause}`)
  .join('\n')}
 */

describe('Flaky Tests - Focus Suite', () => {
  ${quarantined
    .map(
      (test) => `
  describe('${test.name}', () => {
    it.only('should be investigated', () => {
      // Test: ${test.name}
      // Failure Rate: ${(test.failureRate * 100).toFixed(1)}%
      // Pattern: ${test.pattern}
      // Root Cause: ${test.rootCause}
      // 
      // Run this test multiple times to verify the flaky behavior
      // then apply fixes based on the root cause
      
      expect(true).toBe(true);
    });
  });
  `
    )
    .join('')}
});
    `;
  }

  /**
   * Generate Jest configuration update
   */
  generateJestConfigUpdate(): object {
    const quarantined = this.registry.tests.filter(
      (t) => t.status === 'quarantined'
    );

    return {
      testPathIgnorePatterns: quarantined.map((t) => `/${t.name.replace(/\//g, '\\/')}/`),
      // Increase timeout for monitored tests
      testTimeout: 30000,
      // Add retry support for monitored tests
      bail: 0,
    };
  }

  /**
   * Get statistics about quarantine status
   */
  getStats(): {
    total: number;
    quarantined: number;
    monitored: number;
    resolved: number;
    avgFailureRate: number;
    byCause: Record<string, number>;
  } {
    return {
      total: this.registry.tests.length,
      quarantined: this.registry.tests.filter((t) => t.status === 'quarantined')
        .length,
      monitored: this.registry.tests.filter((t) => t.status === 'monitored')
        .length,
      resolved: this.registry.tests.filter((t) => t.status === 'resolved')
        .length,
      avgFailureRate:
        this.registry.tests.reduce((sum, t) => sum + t.failureRate, 0) /
        Math.max(1, this.registry.tests.length),
      byCause: this.registry.tests.reduce(
        (acc, t) => {
          acc[t.rootCause] = (acc[t.rootCause] || 0) + 1;
          return acc;
        },
        {} as Record<string, number>
      ),
    };
  }

  /**
   * Report quarantine status
   */
  report(): void {
    const stats = this.getStats();

    console.log(chalk.blue('\n📋 Quarantine Status Report\n'));

    if (stats.total === 0) {
      console.log(chalk.green('✓ No quarantined tests\n'));
      return;
    }

    console.log(
      chalk.yellow(`Total: ${stats.total} | Quarantined: ${stats.quarantined} | Monitored: ${stats.monitored} | Resolved: ${stats.resolved}\n`)
    );

    console.log(chalk.gray('Root Causes:'));
    for (const [cause, count] of Object.entries(stats.byCause)) {
      console.log(chalk.gray(`  • ${cause}: ${count}`));
    }

    console.log(chalk.gray(`\nAverage Failure Rate: ${(stats.avgFailureRate * 100).toFixed(1)}%\n`));

    console.log(chalk.gray('Quarantined Tests:'));
    const quarantined = this.registry.tests.filter(
      (t) => t.status === 'quarantined'
    );
    for (const test of quarantined) {
      console.log(
        chalk.red(`  ✗ ${test.name}`),
        chalk.gray(`(${(test.failureRate * 100).toFixed(1)}%)`)
      );
    }
  }

  /**
   * Export quarantine data for CI/CD
   */
  exportForCI(): {
    version: string;
    quarantined: string[];
    skipPatterns: string[];
  } {
    const quarantined = this.registry.tests.filter(
      (t) => t.status === 'quarantined'
    );

    return {
      version: this.registry.version,
      quarantined: quarantined.map((t) => t.name),
      skipPatterns: [
        ...new Set(
          quarantined.map((t) =>
            // Convert test name to Jest skip pattern
            t.name
              .split('::')
              .map((p) => p.replace(/\s+/g, '\\s+'))
              .join('.*')
          )
        ),
      ],
    };
  }

  private loadRegistry(): QuarantineRegistry {
    if (!fs.existsSync(this.registryFile)) {
      return {
        timestamp: Date.now(),
        version: '1.0.0',
        tests: [],
      };
    }

    try {
      return JSON.parse(fs.readFileSync(this.registryFile, 'utf-8'));
    } catch {
      return {
        timestamp: Date.now(),
        version: '1.0.0',
        tests: [],
      };
    }
  }

  private saveRegistry(): void {
    this.registry.timestamp = Date.now();
    fs.writeFileSync(
      this.registryFile,
      JSON.stringify(this.registry, null, 2)
    );
  }
}

export default QuarantineManager;
