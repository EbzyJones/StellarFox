# Mutation Testing Implementation - Complete Setup Guide

## 📋 Overview

This document details the complete mutation testing implementation for the StellarFox project using **Stryker 10.2.0**. The setup validates test suite quality across all three packages (backend, frontend, indexer) with a target mutation score of **>85%**.

## ✅ What's Been Installed

### Dependencies
- `@stryker-mutator/core@^10.2.0` - Core mutation testing engine
- `@stryker-mutator/typescript-checker@^10.2.0` - TypeScript type safety validation

Installed in:
- `/workspaces/StellarFox/backend/node_modules`
- `/workspaces/StellarFox/frontend/node_modules`
- `/workspaces/StellarFox/indexer/node_modules`

### Configuration Files
1. **Backend**: `/workspaces/StellarFox/backend/stryker.conf.json`
2. **Frontend**: `/workspaces/StellarFox/frontend/stryker.conf.json`
3. **Indexer**: `/workspaces/StellarFox/indexer/stryker.conf.json`

Each configured with:
- Jest test runner
- TypeScript checker
- HTML, JSON, and text reporters
- Thresholds: High=85%, Medium=75%, Low=60%
- 5-second timeout with 1.2x factor
- 2 concurrent test runners

### Documentation
- `MUTATION_TESTING.md` - Complete guide with best practices
- `MUTATION_TESTING_QUICK_START.md` - 5-minute getting started guide
- `MUTATION_TESTING_EXAMPLES.md` - Real examples of weak vs strong tests
- `MUTATION_TESTING_SETUP.md` - This file (setup details)

### Scripts
- `scripts/generate-mutation-report.js` - Aggregates reports from all packages

### NPM Scripts
Root level (`package.json`):
```json
"test:mutation": "npm run test:mutation:backend && npm run test:mutation:frontend && npm run test:mutation:indexer",
"test:mutation:backend": "npm --prefix backend run test:mutation",
"test:mutation:frontend": "npm --prefix frontend run test:mutation",
"test:mutation:indexer": "npm --prefix indexer run test:mutation",
"test:mutation:report": "node scripts/generate-mutation-report.js"
```

Package level:
```json
"test:mutation": "stryker run",
"test:mutation:report": "stryker run && open reports/mutation-testing/index.html"
```

## 🚀 Quick Start

### 1. Run Your First Mutation Test
```bash
# All packages
npm run test:mutation

# Individual package
npm --prefix backend run test:mutation
npm --prefix frontend run test:mutation
npm --prefix indexer run test:mutation
```

### 2. View Results
```bash
# Individual reports
open backend/reports/mutation-testing/index.html
open frontend/reports/mutation-testing/index.html
open indexer/reports/mutation-testing/index.html

# Generate aggregated report
npm run test:mutation:report
open reports/mutation-testing/index.html
```

### 3. Identify Weak Tests
1. Look for red/orange scores in reports
2. Review "Survived Mutations" sections
3. Add tests for edge cases, errors, boundaries
4. Re-run mutation tests
5. Verify improvement

## 📊 Configuration Details

### Backend Configuration
```json
{
  "files": ["src/**/*.ts", "!src/**/*.d.ts", "!src/**/index.ts", "tests/**/*.test.ts"],
  "mutate": ["src/**/*.ts", "!src/**/*.d.ts", "!src/**/index.ts"],
  "testRunner": "jest",
  "jest": {"configFile": "jest.config.json"},
  "thresholds": {"high": 85, "medium": 75, "low": 60}
}
```

**Includes:**
- Express API routes
- Database/ORM logic (Drizzle)
- Authentication handlers
- Business logic services

**Excludes:**
- Type definitions (.d.ts)
- Index/export files
- Tests themselves

### Frontend Configuration
```json
{
  "files": ["src/**/*.{ts,tsx}", "!src/**/*.d.ts", "!src/__tests__/**"],
  "mutate": ["src/**/*.{ts,tsx}", "!src/**/*.d.ts", "!src/__tests__/**", "!src/**/index.ts", "!src/pages/**"],
  "testRunner": "jest"
}
```

**Includes:**
- React components
- Hooks
- Services
- Utilities

**Excludes:**
- Type definitions
- Test files
- Next.js pages (router logic)
- Index/export files

### Indexer Configuration
```json
{
  "files": ["src/**/*.ts", "!src/**/*.d.ts", "__tests__/**/*.test.ts"],
  "mutate": ["src/**/*.ts", "!src/**/*.d.ts"],
  "testRunner": "jest"
}
```

## 🔍 How Mutation Testing Works

### Process
1. **Baseline Run**: Execute all tests normally (dry run)
2. **Mutation Generation**: Stryker creates small code mutations
3. **Mutation Execution**: Runs tests with each mutation
4. **Score Calculation**: Counts how many mutations tests caught

### Mutation Examples
```typescript
// Original
return a + b;
// Mutations:
// - return a - b;
// - return a * b;
// - return a / b;
// - return a;
// - return b;

// Original
if (age >= 18) {
// Mutations:
// - if (age > 18) {
// - if (age <= 18) {
// - if (age < 18) {
// - if (age == 18) {
// - if (true) {
// - if (false) {

// Original
array.push(item);
// Mutations:
// - array.pop();
// - array.shift();
// - array.unshift(item);
// - // removed
```

### Score Interpretation
- **Killed**: Test caught the mutation ✅
- **Survived**: Test missed the mutation ❌ (need to fix test)
- **Timeout**: Mutation caused infinite loop ⏱️
- **Compile Error**: Mutation broke TypeScript 🔴

## 🎯 Target Scores by Component

| Component | Target | Why |
|-----------|--------|-----|
| Utilities | 90%+ | Pure functions, easy to test |
| Services | 85%+ | Business logic, core functionality |
| Hooks/Helpers | 85%+ | Reusable code |
| Components | 75%+ | UI testing is complex |
| Integration | 70%+ | External dependencies |

**Overall Target: >85%**

## 📈 Expected Results (First Run)

Your first mutation test run will likely show:
- Backend: 70-80% (backend has good test coverage)
- Frontend: 60-75% (component testing is harder)
- Indexer: 65-80% (depends on test depth)

This is normal! Use these insights to:
1. Identify weak test areas
2. Add boundary condition tests
3. Add error handling tests
4. Improve test assertions

## 🔧 Customization

### Increase Timeout for Slow Tests
Edit `backend/stryker.conf.json`:
```json
{
  "timeoutMS": 10000,
  "timeoutFactor": 1.5,
  "dryRunTimeoutSeconds": 120
}
```

### Exclude Specific Files
```json
{
  "mutate": [
    "src/**/*.ts",
    "!src/**/*.d.ts",
    "!src/generated/**",
    "!src/constants/**"
  ]
}
```

### Add More Reporters
```json
{
  "reporters": [
    "html",
    "json",
    "text",
    "progress",
    "dashboard",
    "clear-text"
  ]
}
```

### Use Dashboard Reporter (Optional)
For CI/CD integration:
```json
{
  "dashboard": {
    "project": "github.com/YourOrg/YourRepo",
    "version": "main",
    "module": "backend"
  }
}
```

## 🐛 Troubleshooting

### "npm ERR! No test file found"
Ensure Jest is configured and tests exist:
```bash
npm --prefix backend run test  # Verify tests run
npm --prefix backend run test:unit  # Run unit tests
```

### "ENOENT: no such file or directory jest.config.json"
Check Jest config exists:
```bash
ls backend/jest.config.json
ls frontend/jest.config.js
ls indexer/jest.config.js
```

### "Tests timeout during mutation testing"
1. Increase `timeoutMS` in stryker.conf.json
2. Ensure tests don't depend on external services
3. Use mocks for database/API calls
4. Check for infinite loops in source code

### "High mutation score but low code coverage"
These measure different things:
- **Coverage**: Did you execute the code?
- **Mutation**: Did you verify correct behavior?

Both are needed. Aim for 70%+ coverage AND 85%+ mutation score.

### "Some mutations aren't being tested"
Common causes:
- Missing boundary tests
- No error path testing
- Insufficient edge case coverage
- Test assertions too weak

Review the HTML report and use the Examples guide.

## 📚 Learning Resources

### In This Repository
- `MUTATION_TESTING.md` - Full comprehensive guide
- `MUTATION_TESTING_QUICK_START.md` - Quick reference
- `MUTATION_TESTING_EXAMPLES.md` - Real code examples

### External Resources
- [Stryker Official Docs](https://stryker-mutator.io/)
- [Mutation Testing Principles](https://stryker-mutator.io/docs/mutation-testing/)
- [Jest Test Runner Plugin](https://stryker-mutator.io/docs/stryker-js/test-runners/jest/)
- [TypeScript Checker](https://stryker-mutator.io/docs/stryker-js/plugins/stryker-typescript-checker/)

## 🔄 CI/CD Integration

### GitHub Actions Example
```yaml
name: Mutation Testing
on: [pull_request]

jobs:
  mutation:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
      
      - run: npm ci
      
      - name: Run mutation tests
        run: npm run test:mutation
      
      - name: Generate report
        if: always()
        run: npm run test:mutation:report
      
      - name: Upload reports
        if: always()
        uses: actions/upload-artifact@v3
        with:
          name: mutation-reports
          path: |
            backend/reports/mutation-testing
            frontend/reports/mutation-testing
            indexer/reports/mutation-testing
      
      - name: Comment on PR
        if: always()
        uses: actions/github-script@v6
        with:
          script: |
            const fs = require('fs');
            const result = JSON.parse(fs.readFileSync('reports/mutation-testing/aggregated-results.json', 'utf8'));
            const score = result.overall.score;
            github.rest.issues.createComment({
              issue_number: context.issue.number,
              owner: context.repo.owner,
              repo: context.repo.repo,
              body: `🧬 Mutation Score: **${score}%** ${score >= 85 ? '✅' : '⚠️'}`
            });
```

## 📝 Workflow

### For Developers

1. **Write code normally**
2. **Write tests**
3. **Ensure tests pass**: `npm test`
4. **Run mutation tests**: `npm run test:mutation`
5. **Review report**:
   - If mutation score >= 85%, continue
   - If lower, strengthen weak tests
6. **Re-run mutation tests**
7. **Commit when satisfied**

### For Code Reviews

1. **Verify mutation score > 85%**
2. **Check no large test gaps**
3. **Review survived mutations** (if any)
4. **Request test improvements** if needed

### For Maintenance

1. **Run monthly**: `npm run test:mutation`
2. **Track scores over time**
3. **Celebrate improvements** 🎉
4. **Address regressions** 🔧

## 🎓 Key Concepts

### Strong vs Weak Tests

**Weak Test:**
```typescript
test('adds numbers', () => {
  expect(add(2, 3)).toBe(5);
});
// Mutation survives: add(2, 2) → result 4 (not caught)
```

**Strong Test:**
```typescript
test.each([
  [2, 3, 5],
  [1, 1, 2],
  [0, 5, 5],
  [-1, 1, 0],
])('adds %i + %i = %i', (a, b, expected) => {
  expect(add(a, b)).toBe(expected);
});
// All mutations caught ✅
```

### Boundary Testing
```typescript
// Without boundary tests - mutations survive
test('validates adult', () => {
  expect(isAdult(25)).toBe(true);
});

// With boundary tests - mutations caught
test('validates adult', () => {
  expect(isAdult(17)).toBe(false);  // Just below boundary
  expect(isAdult(18)).toBe(true);   // At boundary
  expect(isAdult(19)).toBe(true);   // Just above boundary
});
```

### Error Path Testing
```typescript
// Good: Tests both success and failure
test('divides numbers', () => {
  expect(divide(10, 2)).toBe(5);
});

test('throws on division by zero', () => {
  expect(() => divide(10, 0)).toThrow();
});
```

## 📊 Metrics to Track

Create a tracking file `MUTATION_TESTING_METRICS.md`:

```
# Mutation Testing Metrics

## Baseline (Day 1)
- Backend: XX%
- Frontend: XX%
- Indexer: XX%
- Overall: XX%

## Month 1
- Backend: XX%
- Frontend: XX%
- Indexer: XX%
- Overall: XX%

## Improvements Made
- Added X boundary tests
- Added X error handling tests
- Improved Y component tests
```

## ✨ Next Steps

1. ✅ **Installation complete**
2. 🚀 **Run first mutation test**: `npm run test:mutation`
3. 📊 **Review reports** in HTML
4. 🔧 **Fix weak tests** using Examples guide
5. 📈 **Re-run to verify** improvements
6. 🎯 **Aim for >85%** overall
7. 🔄 **Integrate into CI/CD** (see workflow examples)
8. 📚 **Share knowledge** with team

## 📞 Support

For questions about mutation testing:
1. See `MUTATION_TESTING_QUICK_START.md` for quick answers
2. See `MUTATION_TESTING_EXAMPLES.md` for code examples
3. Check `MUTATION_TESTING.md` for comprehensive guide
4. Visit [Stryker docs](https://stryker-mutator.io/)

---

**Mutation testing is now configured and ready to use!** 🧬✨

Start with: `npm run test:mutation`
