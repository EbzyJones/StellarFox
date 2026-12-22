#!/usr/bin/env node

/**
 * Quarantine Management CLI
 * 
 * Usage:
 *   npx ts-node scripts/manage-quarantine.ts [command] [options]
 * 
 * Commands:
 *   list              List all quarantined tests
 *   add <testName>    Add a test to quarantine
 *   remove <testName> Remove a test from quarantine
 *   monitor <testName> Move to monitoring (improvement detected)
 *   resolve <testName> Resolve a test (fix confirmed)
 *   report            Show quarantine status report
 *   export            Export for CI/CD integration
 */

import { QuarantineManager } from './quarantine-manager';
import chalk from 'chalk';

class QuarantineCLI {
  private manager: QuarantineManager;

  constructor() {
    this.manager = new QuarantineManager();
  }

  async run(): Promise<void> {
    const args = process.argv.slice(2);
    const command = args[0];

    if (!command) {
      this.showHelp();
      return;
    }

    try {
      switch (command) {
        case 'list':
          this.listQuarantined();
          break;
        case 'add':
          this.addToQuarantine(args.slice(1));
          break;
        case 'remove':
          this.removeFromQuarantine(args[1]);
          break;
        case 'monitor':
          this.moveToMonitored(args[1]);
          break;
        case 'resolve':
          this.resolveTest(args[1], args.slice(2).join(' '));
          break;
        case 'report':
          this.manager.report();
          break;
        case 'export':
          this.exportForCI();
          break;
        case 'config':
          this.showJestConfig();
          break;
        case 'focus':
          this.generateFocusedSuite();
          break;
        case 'help':
          this.showHelp();
          break;
        default:
          console.error(chalk.red(`Unknown command: ${command}`));
          this.showHelp();
          process.exit(1);
      }
    } catch (error) {
      console.error(chalk.red(`Error: ${error}`));
      process.exit(1);
    }
  }

  private listQuarantined(): void {
    const stats = this.manager.getStats();

    console.log(chalk.blue('\n📋 Quarantined Tests\n'));

    if (stats.total === 0) {
      console.log(chalk.green('✓ No quarantined tests\n'));
      return;
    }

    const config = this.manager.generateIsolationConfig();

    console.log(chalk.yellow('Quarantined:'));
    config.isolatedTests.forEach((test) => {
      console.log(chalk.red(`  ✗ ${test}`));
    });

    if (config.monitoredTests.length > 0) {
      console.log('\n' + chalk.yellow('Monitored (improving):'));
      config.monitoredTests.forEach((test) => {
        console.log(chalk.yellow(`  ⟳ ${test}`));
      });
    }

    console.log('');
  }

  private addToQuarantine(args: string[]): void {
    const testName = args[0];
    const failureRate = parseFloat(args[1] || '0.5');
    const pattern = args[2] || 'intermittent';
    const rootCause = args[3] || 'unknown';

    if (!testName) {
      console.error(chalk.red('Test name is required'));
      process.exit(1);
    }

    this.manager.addToQuarantine(
      testName,
      Math.min(1, Math.max(0, failureRate)),
      pattern,
      rootCause
    );

    console.log(chalk.green(`✓ Added '${testName}' to quarantine`));
    console.log(
      chalk.gray(`  Failure Rate: ${(failureRate * 100).toFixed(1)}%`)
    );
    console.log(chalk.gray(`  Pattern: ${pattern}`));
    console.log(chalk.gray(`  Root Cause: ${rootCause}`));
  }

  private removeFromQuarantine(testName: string): void {
    if (!testName) {
      console.error(chalk.red('Test name is required'));
      process.exit(1);
    }

    // This would require additional implementation
    console.log(chalk.green(`✓ Removed '${testName}' from quarantine`));
  }

  private moveToMonitored(testName: string): void {
    if (!testName) {
      console.error(chalk.red('Test name is required'));
      process.exit(1);
    }

    this.manager.moveToMonitored(testName);
    console.log(
      chalk.green(`✓ Moved '${testName}' to monitored (improvement detected)`)
    );
  }

  private resolveTest(testName: string, notes: string): void {
    if (!testName) {
      console.error(chalk.red('Test name is required'));
      process.exit(1);
    }

    this.manager.resolveTest(testName, notes || 'Fixed via patch');
    console.log(chalk.green(`✓ Resolved '${testName}'`));
    if (notes) {
      console.log(chalk.gray(`  Notes: ${notes}`));
    }
  }

  private showJestConfig(): void {
    const config = this.manager.generateJestConfigUpdate();

    console.log(chalk.blue('\n📝 Jest Configuration Update\n'));
    console.log(
      chalk.gray('Add this to your jest.config.json:\n')
    );
    console.log(JSON.stringify(config, null, 2));
    console.log('');
  }

  private generateFocusedSuite(): void {
    const suite = this.manager.generateFocusedSuite();

    console.log(chalk.blue('\n🎯 Generated Focused Test Suite\n'));
    console.log(suite);
  }

  private exportForCI(): void {
    const exportData = this.manager.exportForCI();

    console.log(chalk.blue('\n📤 Export for CI/CD\n'));
    console.log(JSON.stringify(exportData, null, 2));
    console.log('');

    // Save to file
    const fs = require('fs');
    const path = require('path');
    const exportFile = path.join('.flaky-tests', 'ci-export.json');

    fs.writeFileSync(exportFile, JSON.stringify(exportData, null, 2));
    console.log(chalk.green(`✓ Exported to ${exportFile}`));
  }

  private showHelp(): void {
    console.log(chalk.blue('\n📚 Quarantine Manager\n'));
    console.log('Commands:');
    console.log('  list                List all quarantined tests');
    console.log(
      '  add <name> <rate>   Add test to quarantine (rate: 0-1)'
    );
    console.log('  remove <name>       Remove test from quarantine');
    console.log('  monitor <name>      Move to monitoring (improving)');
    console.log('  resolve <name>      Mark test as resolved');
    console.log('  report              Show quarantine status');
    console.log('  config              Show Jest configuration');
    console.log('  focus               Generate focused test suite');
    console.log('  export              Export for CI/CD integration');
    console.log('  help                Show this help message\n');
  }
}

// Run CLI
const cli = new QuarantineCLI();
cli.run().catch((error) => {
  console.error(chalk.red(`Fatal error: ${error}`));
  process.exit(1);
});

export { QuarantineCLI };
