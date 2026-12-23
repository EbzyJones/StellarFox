#!/bin/bash
# Accessibility Testing - Quick Command Reference
# Run these commands from the frontend directory: cd frontend

# ============================================================
# BASIC COMMANDS
# ============================================================

# Run all accessibility tests
npm run test:a11y

# Run all tests with HTML report
npm run test:a11y:report

# ============================================================
# TEST BY SUITE
# ============================================================

# WCAG 2.1 AA compliance tests (15 tests)
npm run test:a11y:core

# Keyboard navigation tests (12 tests)
npm run test:a11y:keyboard

# Screen reader compatibility tests (15 tests)
npm run test:a11y:screen-reader

# Focus management tests (15 tests)
npm run test:a11y:focus

# Full accessibility audit with reporting (10 tests)
npm run test:a11y:audit

# ============================================================
# ADVANCED OPTIONS
# ============================================================

# Run with debugging enabled
npx playwright test e2e/a11y-core.spec.ts --debug

# Run specific test file
npx playwright test e2e/a11y-keyboard-navigation.spec.ts

# Run tests matching pattern
npx playwright test --grep "button"

# Run with specific browser
npx playwright test e2e/a11y-*.spec.ts --project=chromium

# Run with verbose output
npx playwright test e2e/a11y-*.spec.ts --reporter=list

# View previous test results
npx playwright show-report

# Generate verbose output
npx playwright test e2e/a11y-core.spec.ts --reporter=verbose

# Update test snapshots (if applicable)
npx playwright test --update-snapshots

# ============================================================
# CI/CD COMMANDS
# ============================================================

# Run all e2e tests (includes a11y)
npm run test:e2e

# Run all tests with coverage
npm run test:coverage

# Run linting
npm run lint

# ============================================================
# SETUP & INSTALLATION
# ============================================================

# Install dependencies
npm install

# Install Playwright browsers
npx playwright install --with-deps chromium

# Update dependencies
npm update

# Check for vulnerabilities
npm audit

# ============================================================
# DEV SERVER
# ============================================================

# Start development server (required for tests)
npm run dev

# Start production build
npm run build
npm start

# Build analyzer
npm run analyze

# ============================================================
# REPORT MANAGEMENT
# ============================================================

# View latest reports
ls -la a11y-reports/

# View specific report (JSON)
cat a11y-reports/compliance-*.json | jq .

# View specific report (formatted)
npx playwright show-report

# Remove old reports
rm -rf a11y-reports/*

# Export reports
cp a11y-reports/* ../reports/

# ============================================================
# TROUBLESHOOTING
# ============================================================

# Run tests with extended timeout
npx playwright test --timeout=60000

# Run with debug logs
DEBUG=pw:api npx playwright test

# Run with page screenshots on failure
npx playwright test --screenshot=only-on-failure

# Clean cache and reinstall
rm -rf node_modules package-lock.json
npm install

# Verify dependencies installed correctly
npm ls @axe-core/playwright @playwright/test

# ============================================================
# UNIT TESTING (Accessibility utilities)
# ============================================================

# Run accessibility unit tests
npm run test -- accessibility.test.ts

# Run with coverage
npm run test:coverage -- accessibility.test.ts

# ============================================================
# FORMATTING & LINTING
# ============================================================

# Format code
npm run format

# Check formatting
npm run format:check

# Fix linting issues
npm run lint:fix

# ============================================================
# HELPER COMMANDS
# ============================================================

# Count total tests
grep -r "test(" e2e/a11y-*.spec.ts | wc -l

# List all test names
grep -r "test(" e2e/a11y-*.spec.ts | grep -o "'[^']*'" | head -20

# Show configuration
cat e2e/a11y-config.ts

# View utilities
cat e2e/a11y-utils.ts | head -50

# ============================================================
# WORKFLOW EXAMPLES
# ============================================================

# Full workflow: Setup → Test → Report
# Step 1: Start dev server
npm run dev &

# Step 2: Wait for server to start
sleep 5

# Step 3: Run tests
npm run test:a11y

# Step 4: View reports
npx playwright show-report

# ============================================================
# CONTINUOUS MONITORING
# ============================================================

# Watch for changes and re-run tests
npx playwright test --watch

# Run tests on file changes (requires entr: brew install entr)
ls e2e/a11y-*.spec.ts | entr npx playwright test

# ============================================================
# PERFORMANCE ANALYSIS
# ============================================================

# Run tests with timing
time npm run test:a11y

# Profile a specific test
time npx playwright test e2e/a11y-core.spec.ts

# ============================================================
# CI/CD EXAMPLES
# ============================================================

# GitHub Actions simulation
npm ci
npx playwright install --with-deps
npm run build
npm run test:a11y

# ============================================================
# TIPS
# ============================================================

# Pro tip: Run specific test by line number
npx playwright test e2e/a11y-core.spec.ts:15

# Pro tip: Run only failing tests from last run
npx playwright test --last-failed

# Pro tip: See test names before running
npx playwright test e2e/a11y-core.spec.ts --list

# Pro tip: Combine multiple options
npx playwright test e2e/a11y-*.spec.ts --debug --reporter=verbose --screenshot=on

# ============================================================
# DOCUMENTATION
# ============================================================

# View quick start guide
cat docs/A11Y_QUICK_START.md

# View complete testing guide
cat docs/ACCESSIBILITY_TESTING.md

# View implementation details
cat docs/ACCESSIBILITY_IMPLEMENTATION.md

# ============================================================
# SUCCESS INDICATORS
# ============================================================

# Expected on success:
# ✅ 67 tests passed
# ✅ 0 critical violations
# ✅ 0 serious violations
# ✅ Accessibility Score: 100/100
# ✅ WCAG 2.1 AA: PASS

# ============================================================
