const fs = require('fs');
const path = require('path');

/**
 * Jest custom reporter for tracking test stability across runs
 * Maintains a history of test results to identify flaky tests
 */
class FlakyTestReporter {
  constructor(globalConfig, options) {
    this.globalConfig = globalConfig;
    this.options = options;
    this.dataDir = path.join(process.cwd(), '.flaky-tests');
    this.historyFile = path.join(this.dataDir, 'history.json');

    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
  }

  onTestResult(test, testResult) {
    const history = this.loadHistory();
    const runId = Date.now().toString();

    if (!history[runId]) {
      history[runId] = {
        timestamp: new Date().toISOString(),
        results: [],
      };
    }

    // Record each test result
    for (const result of testResult.testResults) {
      const testName = `${testResult.testFilePath}::${result.fullName}`;
      history[runId].results.push({
        testName,
        passed: result.status === 'passed',
        duration: result.duration,
        error: result.failureMessages?.[0],
      });
    }

    this.saveHistory(history);
  }

  onRunComplete() {
    const history = this.loadHistory();
    const flakyTests = this.identifyFlaky(history);

    if (flakyTests.length > 0) {
      console.log(`\n⚠️  ${flakyTests.length} potentially flaky tests detected`);
      flakyTests.forEach((test) => {
        console.log(`  - ${test.testName} (failure rate: ${(test.rate * 100).toFixed(1)}%)`);
      });
    }
  }

  loadHistory() {
    if (!fs.existsSync(this.historyFile)) {
      return {};
    }
    try {
      return JSON.parse(fs.readFileSync(this.historyFile, 'utf-8'));
    } catch {
      return {};
    }
  }

  saveHistory(history) {
    // Keep only last 100 runs
    const runs = Object.entries(history)
      .sort(([a], [b]) => parseInt(b, 10) - parseInt(a, 10))
      .slice(0, 100);

    fs.writeFileSync(
      this.historyFile,
      JSON.stringify(Object.fromEntries(runs), null, 2)
    );
  }

  identifyFlaky(history) {
    const testMap = new Map();
    const minRuns = Math.min(5, Object.keys(history).length);

    if (minRuns < 2) return []; // Need at least 2 runs

    // Aggregate test results
    for (const run of Object.values(history)) {
      for (const result of run.results) {
        if (!testMap.has(result.testName)) {
          testMap.set(result.testName, { pass: 0, fail: 0 });
        }
        const stats = testMap.get(result.testName);
        if (result.passed) {
          stats.pass++;
        } else {
          stats.fail++;
        }
      }
    }

    // Find tests that have both passes and failures
    const flaky = [];
    for (const [testName, stats] of testMap) {
      const total = stats.pass + stats.fail;
      if (total >= minRuns && stats.pass > 0 && stats.fail > 0) {
        flaky.push({
          testName,
          rate: stats.fail / total,
          stats,
        });
      }
    }

    return flaky.sort((a, b) => b.rate - a.rate);
  }
}

module.exports = FlakyTestReporter;
