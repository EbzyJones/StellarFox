import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import chalk from 'chalk';

interface TestRun {
  testName: string;
  passed: boolean;
  duration: number;
  error?: string;
  timestamp: number;
}

interface FlakyTestData {
  testName: string;
  failureCount: number;
  successCount: number;
  failureRate: number;
  lastFailureTime?: number;
  failures: Array<{
    timestamp: number;
    error: string;
    duration: number;
  }>;
  pattern?: string;
  rootCause?: string;
}

interface DetectionConfig {
  reruns: number;
  pattern?: string;
  timeout?: number;
  isolateOnly?: boolean;
  verbose?: boolean;
}

const DEFAULT_CONFIG: DetectionConfig = {
  reruns: 10,
  timeout: 300000,
  verbose: false,
};

class FlakyTestDetector {
  private dataDir: string;
  private resultsFile: string;
  private quarantineFile: string;
  private config: DetectionConfig;

  constructor(config: Partial<DetectionConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.dataDir = path.join(process.cwd(), '.flaky-tests');
    this.resultsFile = path.join(this.dataDir, 'results.json');
    this.quarantineFile = path.join(this.dataDir, 'quarantine.json');

    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
  }

  /**
   * Run tests multiple times to detect flaky behavior
   */
  async detectFlakyTests(): Promise<FlakyTestData[]> {
    console.log(chalk.blue('🔍 Starting flaky test detection...'));
    console.log(chalk.gray(`Running each test ${this.config.reruns} times\n`));

    const testRuns: TestRun[] = [];
    const testPattern = this.config.pattern || '';

    for (let i = 0; i < this.config.reruns; i++) {
      console.log(chalk.yellow(`\nRun ${i + 1}/${this.config.reruns}`));
      const runs = await this.runTestSuite(testPattern);
      testRuns.push(...runs);
    }

    const flakyTests = this.analyzeResults(testRuns);
    this.saveResults(testRuns, flakyTests);

    return flakyTests;
  }

  /**
   * Execute Jest test suite and capture results
   */
  private async runTestSuite(pattern: string): Promise<TestRun[]> {
    try {
      const jestArgs = [
        'jest',
        '--json',
        '--no-coverage',
        pattern && `--testNamePattern="${pattern}"`,
      ]
        .filter(Boolean)
        .join(' ');

      const output = execSync(jestArgs, {
        encoding: 'utf-8',
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: this.config.timeout,
      });

      const results = JSON.parse(output);
      return this.parseJestResults(results);
    } catch (error: any) {
      // Jest exits with non-zero when tests fail, but we still get output
      try {
        const output = error.stdout || error.stderr;
        if (output) {
          const results = JSON.parse(output);
          return this.parseJestResults(results);
        }
      } catch (parseError) {
        console.error(chalk.red(`Failed to parse test results: ${error.message}`));
      }
      return [];
    }
  }

  /**
   * Parse Jest JSON output into TestRun format
   */
  private parseJestResults(jestOutput: any): TestRun[] {
    const runs: TestRun[] = [];

    if (!jestOutput.testResults) return runs;

    for (const fileResult of jestOutput.testResults) {
      for (const assertionResult of fileResult.assertionResults) {
        runs.push({
          testName: `${fileResult.name}::${assertionResult.title}`,
          passed: assertionResult.status === 'passed',
          duration: assertionResult.duration || 0,
          error: assertionResult.failureMessages?.[0],
          timestamp: Date.now(),
        });
      }
    }

    return runs;
  }

  /**
   * Analyze test runs to identify flaky tests
   */
  private analyzeResults(testRuns: TestRun[]): FlakyTestData[] {
    const testMap = new Map<string, TestRun[]>();

    // Group runs by test name
    for (const run of testRuns) {
      if (!testMap.has(run.testName)) {
        testMap.set(run.testName, []);
      }
      testMap.get(run.testName)!.push(run);
    }

    const flakyTests: FlakyTestData[] = [];

    for (const [testName, runs] of testMap) {
      const passCount = runs.filter((r) => r.passed).length;
      const failCount = runs.filter((r) => !r.passed).length;

      // A test is flaky if it passes sometimes and fails sometimes
      if (passCount > 0 && failCount > 0) {
        const failureRate = failCount / runs.length;
        const flakyData: FlakyTestData = {
          testName,
          failureCount: failCount,
          successCount: passCount,
          failureRate,
          failures: runs
            .filter((r) => !r.passed)
            .map((r) => ({
              timestamp: r.timestamp,
              error: r.error || 'Unknown error',
              duration: r.duration,
            })),
          lastFailureTime: runs
            .filter((r) => !r.passed)
            .sort((a, b) => b.timestamp - a.timestamp)[0]?.timestamp,
        };

        // Analyze pattern
        flakyData.pattern = this.analyzePattern(runs);
        flakyData.rootCause = this.identifyRootCause(flakyData);

        flakyTests.push(flakyData);
      }
    }

    return flakyTests.sort((a, b) => b.failureRate - a.failureRate);
  }

  /**
   * Identify temporal patterns in test failures
   */
  private analyzePattern(runs: TestRun[]): string {
    const failures = runs
      .map((r, i) => (r.passed ? 0 : 1))
      .join('');

    // Check for specific patterns
    if (/1{2,}/.test(failures)) return 'consecutive_failures';
    if (/^0+1|1+0+1/.test(failures)) return 'intermittent';
    if (/1.*1.*1/.test(failures)) return 'recurring';
    if (/1$/.test(failures)) return 'recent_failure';

    return 'intermittent';
  }

  /**
   * Identify likely root cause of flakiness
   */
  private identifyRootCause(flakyData: FlakyTestData): string {
    const errorTexts = flakyData.failures.map((f) => f.error).join(' ');

    // Common flaky test patterns
    if (errorTexts.includes('timeout') || errorTexts.includes('Timeout')) {
      return 'timing_sensitivity';
    }
    if (
      errorTexts.includes('connection') ||
      errorTexts.includes('Connection')
    ) {
      return 'external_dependency';
    }
    if (
      errorTexts.includes('random') ||
      errorTexts.includes('Random') ||
      errorTexts.includes('Math.random')
    ) {
      return 'non_deterministic';
    }
    if (
      errorTexts.includes('order') ||
      errorTexts.includes('order-dependent')
    ) {
      return 'test_order_dependency';
    }
    if (
      errorTexts.includes('async') ||
      errorTexts.includes('await') ||
      errorTexts.includes('Promise')
    ) {
      return 'async_timing';
    }
    if (errorTexts.includes('state') || errorTexts.includes('State')) {
      return 'shared_state';
    }

    return 'unknown';
  }

  /**
   * Save detection results
   */
  private saveResults(
    runs: TestRun[],
    flakyTests: FlakyTestData[]
  ): void {
    fs.writeFileSync(
      this.resultsFile,
      JSON.stringify(
        {
          timestamp: Date.now(),
          totalRuns: runs.length,
          flakyTestCount: flakyTests.length,
          details: flakyTests,
        },
        null,
        2
      )
    );

    console.log(
      chalk.green(`\n✓ Results saved to ${path.relative(process.cwd(), this.resultsFile)}`)
    );
  }

  /**
   * Report findings
   */
  reportFindings(flakyTests: FlakyTestData[]): void {
    if (flakyTests.length === 0) {
      console.log(chalk.green('\n✓ No flaky tests detected!'));
      return;
    }

    console.log(chalk.red(`\n⚠️  Found ${flakyTests.length} flaky tests:\n`));

    for (const test of flakyTests) {
      const failRate = `${(test.failureRate * 100).toFixed(1)}%`;
      console.log(
        chalk.red(`  ✗ ${test.testName}`),
        chalk.gray(`(${failRate} failure rate)`)
      );
      console.log(chalk.gray(`    Pattern: ${test.pattern}`));
      console.log(chalk.gray(`    Root Cause: ${test.rootCause}`));
      console.log(
        chalk.gray(`    Failures: ${test.failureCount}/${test.successCount + test.failureCount}`)
      );
      console.log('');
    }

    this.generateReport(flakyTests);
  }

  /**
   * Generate detailed HTML report
   */
  private generateReport(flakyTests: FlakyTestData[]): void {
    const reportPath = path.join(this.dataDir, 'report.html');
    const html = this.generateHtmlReport(flakyTests);

    fs.writeFileSync(reportPath, html);
    console.log(
      chalk.cyan(`📊 Detailed report: ${path.relative(process.cwd(), reportPath)}\n`)
    );
  }

  /**
   * Generate HTML content for report
   */
  private generateHtmlReport(flakyTests: FlakyTestData[]): string {
    return `
<!DOCTYPE html>
<html>
<head>
  <title>Flaky Test Detection Report</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; margin: 20px; background: #f5f5f5; }
    .header { background: #fff; padding: 20px; border-radius: 8px; margin-bottom: 20px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
    .test-item { background: #fff; padding: 15px; margin-bottom: 10px; border-left: 4px solid #e53935; border-radius: 4px; }
    .test-name { font-weight: bold; color: #333; margin-bottom: 8px; }
    .metric { display: inline-block; margin-right: 20px; padding: 8px 12px; background: #f0f0f0; border-radius: 4px; }
    .metric-label { color: #666; font-size: 0.9em; }
    .metric-value { font-weight: bold; color: #333; }
    .pattern { color: #ff9800; }
    .root-cause { color: #f44336; }
    .summary { font-size: 1.2em; margin-bottom: 10px; }
    .success { color: #4caf50; }
    .error { color: #f44336; }
    .warning { color: #ff9800; }
  </style>
</head>
<body>
  <div class="header">
    <h1>🔍 Flaky Test Detection Report</h1>
    <p>Generated: ${new Date().toISOString()}</p>
    <div class="summary">
      <span class="metric">
        <div class="metric-label">Total Flaky Tests</div>
        <div class="metric-value error">${flakyTests.length}</div>
      </span>
      <span class="metric">
        <div class="metric-label">Avg Failure Rate</div>
        <div class="metric-value error">
          ${(flakyTests.reduce((sum, t) => sum + t.failureRate, 0) / flakyTests.length * 100).toFixed(1)}%
        </div>
      </span>
    </div>
  </div>

  ${flakyTests
    .map(
      (test) => `
  <div class="test-item">
    <div class="test-name">${test.testName}</div>
    <div>
      <span class="metric">
        <div class="metric-label">Failure Rate</div>
        <div class="metric-value error">${(test.failureRate * 100).toFixed(1)}%</div>
      </span>
      <span class="metric">
        <div class="metric-label">Failures</div>
        <div class="metric-value">${test.failureCount}/${test.successCount + test.failureCount}</div>
      </span>
      <span class="metric">
        <div class="metric-label">Pattern</div>
        <div class="metric-value pattern">${test.pattern}</div>
      </span>
      <span class="metric">
        <div class="metric-label">Root Cause</div>
        <div class="metric-value root-cause">${test.rootCause}</div>
      </span>
    </div>
  </div>
  `
    )
    .join('')}
</body>
</html>
    `;
  }

  /**
   * Quarantine flaky tests
   */
  async quarantineTests(flakyTests: FlakyTestData[]): Promise<void> {
    console.log(chalk.yellow('\n🔒 Quarantining flaky tests...\n'));

    const quarantine = {
      timestamp: Date.now(),
      tests: flakyTests.map((t) => ({
        name: t.testName,
        failureRate: t.failureRate,
        pattern: t.pattern,
        rootCause: t.rootCause,
        status: 'quarantined',
        createdAt: new Date().toISOString(),
      })),
    };

    fs.writeFileSync(this.quarantineFile, JSON.stringify(quarantine, null, 2));

    console.log(
      chalk.green(`✓ ${flakyTests.length} tests quarantined`),
      chalk.gray(`→ ${path.relative(process.cwd(), this.quarantineFile)}`)
    );
  }

  /**
   * Get quarantined tests
   */
  getQuarantinedTests(): any {
    if (!fs.existsSync(this.quarantineFile)) {
      return { tests: [] };
    }
    return JSON.parse(fs.readFileSync(this.quarantineFile, 'utf-8'));
  }

  /**
   * Calculate test suite reliability
   */
  calculateReliability(flakyTests: FlakyTestData[], totalTests: number): number {
    if (totalTests === 0) return 100;

    const flakyCount = flakyTests.length;
    const reliabilityRate = ((totalTests - flakyCount) / totalTests) * 100;

    return Math.max(0, Math.min(100, reliabilityRate));
  }
}

/**
 * CLI Entry Point
 */
async function main() {
  const args = process.argv.slice(2);
  const config: Partial<DetectionConfig> = {
    reruns: 10,
    verbose: args.includes('--verbose'),
  };

  const patternIndex = args.indexOf('--pattern');
  if (patternIndex !== -1) {
    config.pattern = args[patternIndex + 1];
  }

  const rerunsIndex = args.indexOf('--reruns');
  if (rerunsIndex !== -1) {
    config.reruns = parseInt(args[rerunsIndex + 1], 10);
  }

  const detector = new FlakyTestDetector(config);

  try {
    const flakyTests = await detector.detectFlakyTests();
    detector.reportFindings(flakyTests);

    if (flakyTests.length > 0) {
      await detector.quarantineTests(flakyTests);

      // Calculate reliability
      const totalTests = 100; // This should be fetched from Jest
      const reliability = detector.calculateReliability(flakyTests, totalTests);
      console.log(
        chalk.blue(`\n📈 Test Suite Reliability: ${reliability.toFixed(2)}%`)
      );

      if (reliability < 98) {
        console.log(
          chalk.red(`\n⚠️  Test suite reliability is below 98% threshold!`)
        );
        process.exit(1);
      }
    }
  } catch (error) {
    console.error(chalk.red(`Error during detection: ${error}`));
    process.exit(1);
  }
}

main();

export { FlakyTestDetector, FlakyTestData, TestRun, DetectionConfig };
