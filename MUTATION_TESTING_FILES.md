# Mutation Testing - File Structure

## 📁 Project Layout

```
/workspaces/StellarFox/
├── 📄 MUTATION_TESTING_README.md           ← START HERE (Overview)
├── 📄 MUTATION_TESTING.md                  ← Complete Guide
├── 📄 MUTATION_TESTING_QUICK_START.md      ← Quick Reference (5 min)
├── 📄 MUTATION_TESTING_EXAMPLES.md         ← Code Examples (weak vs strong)
├── 📄 MUTATION_TESTING_SETUP.md            ← Setup Details
├── 📄 IMPLEMENTATION_SUMMARY.md            ← What Was Implemented
├── 📄 MUTATION_TESTING_FILES.md            ← This file
│
├── 📂 backend/
│   ├── 📄 stryker.conf.json               ← Stryker config for backend
│   ├── 📄 package.json                    ← npm scripts added
│   ├── 📂 node_modules/
│   │   ├── @stryker-mutator/core/         ← Installed
│   │   └── @stryker-mutator/typescript-checker/  ← Installed
│   └── 📂 reports/
│       └── 📂 mutation-testing/
│           ├── 📄 index.html              ← Open in browser
│           ├── 📄 mutation.json           ← Detailed results
│           └── ...
│
├── 📂 frontend/
│   ├── 📄 stryker.conf.json               ← Stryker config for frontend
│   ├── 📄 package.json                    ← npm scripts added
│   ├── 📂 node_modules/
│   │   ├── @stryker-mutator/core/         ← Installed
│   │   └── @stryker-mutator/typescript-checker/  ← Installed
│   └── 📂 reports/
│       └── 📂 mutation-testing/
│           ├── 📄 index.html              ← Open in browser
│           ├── 📄 mutation.json           ← Detailed results
│           └── ...
│
├── 📂 indexer/
│   ├── 📄 stryker.conf.json               ← Stryker config for indexer
│   ├── 📄 package.json                    ← npm scripts added
│   ├── 📂 node_modules/
│   │   ├── @stryker-mutator/core/         ← Installed
│   │   └── @stryker-mutator/typescript-checker/  ← Installed
│   └── 📂 reports/
│       └── 📂 mutation-testing/
│           ├── 📄 index.html              ← Open in browser
│           ├── 📄 mutation.json           ← Detailed results
│           └── ...
│
├── 📂 scripts/
│   └── 📄 generate-mutation-report.js     ← Aggregates all reports
│
├── 📄 package.json                        ← Root npm scripts added
│
└── 📂 reports/
    └── 📂 mutation-testing/
        ├── 📄 index.html                 ← Aggregated report
        ├── 📄 aggregated-results.json    ← Combined results
        └── ...
```

## 📄 Documentation Files (What to Read)

### 1. **MUTATION_TESTING_README.md** (2 pages)
**Start here!** Overview of everything that's been set up.
- What's included
- Getting started (30 seconds)
- Understanding results
- Quick troubleshooting
- Next steps

### 2. **MUTATION_TESTING_QUICK_START.md** (5 pages)
Quick reference guide for first time users.
- Run your first test
- View results
- Identify weak tests
- Fix a weak test (with example)
- Common patterns to fix
- Checklist
- Performance tips

### 3. **MUTATION_TESTING_EXAMPLES.md** (8+ pages)
Real-world code examples showing weak vs strong tests.
- String validation example
- Array filtering example
- Error handling example
- Business logic example
- Each shows before/after mutations survival
- Key takeaways

### 4. **MUTATION_TESTING.md** (10+ pages)
Comprehensive guide with best practices.
- Overview and key metrics
- Installation (already done)
- Running tests (all methods)
- Configuration for each package
- Understanding reports
- Interpreting results
- Improving mutation scores (step-by-step)
- Best practices
- CI/CD integration
- Performance optimization
- Troubleshooting
- Resources

### 5. **MUTATION_TESTING_SETUP.md** (15+ pages)
Technical implementation details.
- What's been installed
- Configuration files (detailed)
- How mutation testing works
- Target scores by component
- Expected results (first run)
- Customization options
- Troubleshooting
- Learning resources
- CI/CD examples
- Workflow recommendations

### 6. **IMPLEMENTATION_SUMMARY.md** (2 pages)
What was implemented and how to use it.
- Installation details
- Configuration summary
- NPM scripts added
- Expected results
- Key concepts
- Customization
- Team training guide
- Checklist
- Next steps

### 7. **MUTATION_TESTING_FILES.md** (This file)
File structure and documentation map.

## 🔧 Configuration Files

### Backend: `backend/stryker.conf.json`
```json
{
  "files": ["src/**/*.ts", "!src/**/*.d.ts", "!src/**/index.ts", "tests/**/*.test.ts"],
  "mutate": ["src/**/*.ts", "!src/**/*.d.ts", "!src/**/index.ts"],
  "testRunner": "jest",
  "jest": {"configFile": "jest.config.json"},
  "thresholds": {"high": 85, "medium": 75, "low": 60}
}
```

### Frontend: `frontend/stryker.conf.json`
```json
{
  "files": ["src/**/*.{ts,tsx}", "!src/**/*.d.ts", "!src/__tests__/**"],
  "mutate": ["src/**/*.{ts,tsx}", "!src/**/*.d.ts", "!src/__tests__/**", "!src/**/index.ts", "!src/pages/**"],
  "testRunner": "jest",
  "jest": {"configFile": "jest.config.js"},
  "thresholds": {"high": 85, "medium": 75, "low": 60}
}
```

### Indexer: `indexer/stryker.conf.json`
```json
{
  "files": ["src/**/*.ts", "!src/**/*.d.ts", "__tests__/**/*.test.ts"],
  "mutate": ["src/**/*.ts", "!src/**/*.d.ts"],
  "testRunner": "jest",
  "jest": {"configFile": "jest.config.js"},
  "thresholds": {"high": 85, "medium": 75, "low": 60}
}
```

## 📝 Script Files

### Root: `package.json` (Added Scripts)
```json
{
  "scripts": {
    "test:mutation": "npm run test:mutation:backend && npm run test:mutation:frontend && npm run test:mutation:indexer",
    "test:mutation:backend": "npm --prefix backend run test:mutation",
    "test:mutation:frontend": "npm --prefix frontend run test:mutation",
    "test:mutation:indexer": "npm --prefix indexer run test:mutation",
    "test:mutation:report": "node scripts/generate-mutation-report.js"
  }
}
```

### Each Package: `package.json` (Added Scripts)
```json
{
  "scripts": {
    "test:mutation": "stryker run",
    "test:mutation:report": "stryker run && open reports/mutation-testing/index.html"
  }
}
```

### Report Generator: `scripts/generate-mutation-report.js`
Aggregates mutation reports from all packages:
- Reads individual mutation.json files
- Calculates combined statistics
- Generates HTML summary
- Saves aggregated results

## 📊 Report Files (Generated After Running)

After running `npm run test:mutation`, you'll get:

### Backend Reports: `backend/reports/mutation-testing/`
- `index.html` - Visual report
- `mutation.json` - Detailed data

### Frontend Reports: `frontend/reports/mutation-testing/`
- `index.html` - Visual report
- `mutation.json` - Detailed data

### Indexer Reports: `indexer/reports/mutation-testing/`
- `index.html` - Visual report
- `mutation.json` - Detailed data

### Aggregated Reports: `reports/mutation-testing/`
- `index.html` - Combined visual report
- `aggregated-results.json` - Combined data

## 🚀 Quick Commands

### Run Tests
```bash
# All packages
npm run test:mutation

# Individual packages
npm --prefix backend run test:mutation
npm --prefix frontend run test:mutation
npm --prefix indexer run test:mutation
```

### View Reports
```bash
# Individual
open backend/reports/mutation-testing/index.html
open frontend/reports/mutation-testing/index.html
open indexer/reports/mutation-testing/index.html

# Aggregated
npm run test:mutation:report
open reports/mutation-testing/index.html
```

### Verification
```bash
# Check installation
npx stryker --version

# Dry run (no mutations)
npx stryker run --dryRunOnly

# Debug with verbose logging
npx stryker run --logLevel debug
```

## 📚 Reading Guide by Role

### 👨‍💻 Developers
1. **MUTATION_TESTING_README.md** - Overview (5 min)
2. **MUTATION_TESTING_QUICK_START.md** - Getting started (10 min)
3. **MUTATION_TESTING_EXAMPLES.md** - Learn patterns (15 min)
4. **Run** `npm run test:mutation` and strengthen tests

### 🧪 QA/Testers
1. **MUTATION_TESTING_README.md** - Overview
2. **MUTATION_TESTING.md** sections 1-3 - Understanding
3. Review HTML reports for quality insights

### 👔 Leads/Architects
1. **IMPLEMENTATION_SUMMARY.md** - What was done
2. **MUTATION_TESTING_SETUP.md** - Configuration details
3. **MUTATION_TESTING.md** - CI/CD section for integration

### 🆕 New Team Members
1. **MUTATION_TESTING_QUICK_START.md** - Start here
2. **MUTATION_TESTING_EXAMPLES.md** - See examples
3. **MUTATION_TESTING.md** - Full understanding

## ✅ Checklist: Everything Installed

- ✅ Stryker 10.2.0 installed in backend
- ✅ Stryker 10.2.0 installed in frontend
- ✅ Stryker 10.2.0 installed in indexer
- ✅ stryker.conf.json created for backend
- ✅ stryker.conf.json created for frontend
- ✅ stryker.conf.json created for indexer
- ✅ NPM scripts added to root package.json
- ✅ NPM scripts added to each package
- ✅ Report generation script created
- ✅ 7 documentation files created
- ✅ Configuration verified with Stryker v10.2.0

## 🎯 Next: Run Your First Test

```bash
npm run test:mutation
```

Then:
```bash
npm run test:mutation:report
open reports/mutation-testing/index.html
```

---

**All documentation is ready. Start mutation testing now!** 🚀
