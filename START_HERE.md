# 🧬 Mutation Testing - START HERE

## ✅ Implementation Complete!

Mutation testing using **Stryker 10.2.0** has been successfully implemented for the StellarFox project with a target mutation score of **>85%**.

---

## 🚀 Quick Start (30 seconds)

### 1. Run your first mutation test:
```bash
npm run test:mutation
```

### 2. View results:
```bash
npm run test:mutation:report
open reports/mutation-testing/index.html
```

That's it! 🎉

---

## 📚 Documentation Guide

| Document | Time | Purpose |
|----------|------|---------|
| **This file** | 2 min | Overview & quick start |
| `MUTATION_TESTING_README.md` | 5 min | Complete overview |
| `MUTATION_TESTING_QUICK_START.md` | 10 min | Getting started guide |
| `MUTATION_TESTING_EXAMPLES.md` | 15 min | Real code examples |
| `MUTATION_TESTING.md` | 1 hour | Comprehensive guide |
| `MUTATION_TESTING_SETUP.md` | 20 min | Technical details |

---

## 📋 What Was Installed

✅ **Stryker v10.2.0** in all packages:
- Backend
- Frontend
- Indexer

✅ **Configuration Files** (`stryker.conf.json`):
- One per package (backend, frontend, indexer)
- Configured for Jest + TypeScript
- Target: >85% mutation score

✅ **NPM Scripts**:
```bash
npm run test:mutation              # All packages
npm run test:mutation:backend      # Backend only
npm run test:mutation:frontend     # Frontend only
npm run test:mutation:indexer      # Indexer only
npm run test:mutation:report       # Generate report
```

✅ **Report Generator**:
- Aggregates results from all packages
- Generates HTML summary report

✅ **Documentation** (8 files, 50+ pages):
- 5 quick-start documents
- 3 reference guides
- Code examples
- Best practices
- Troubleshooting

---

## 🎯 Understanding Mutation Testing

### What It Does
1. **Modifies** your code with small changes (mutations)
2. **Runs** your tests against the mutated code
3. **Measures** how many mutations your tests catch (kill)
4. **Reports** which tests are weak (let mutations survive)

### Why It Matters
- **Code Coverage** = Did you run this code?
- **Mutation Score** = Does your test verify correct behavior?

**Example:**
```typescript
// Your test
test('adds numbers', () => {
  expect(add(2, 3)).toBe(5);  // Only tests happy path
});

// Stryker mutates your code
function add(a, b) {
  return a - b;  // Mutation: + to -
}

// Your test PASSES even with wrong code! ❌
// Mutation survives = weak test

// Better test
test.each([
  [2, 3, 5],
  [1, 1, 2],
  [0, 5, 5],
  [-1, 1, 0],
])('adds %i + %i = %i', (a, b, expected) => {
  expect(add(a, b)).toBe(expected);
});

// Now mutation is caught ✅
```

---

## 📊 Expected Results

### First Run Baseline
- Backend: 70-80% (depending on test depth)
- Frontend: 60-75% (UI testing is challenging)
- Indexer: 65-80% (depends on test coverage)
- **Overall: 65-80%**

### Target
- **>85%** across all packages

### This is Normal! 
First run scores are usually lower. The mutation report will show exactly which tests need strengthening.

---

## 🔧 Commands Cheat Sheet

```bash
# Run Tests
npm run test:mutation                    # All packages
npm --prefix backend run test:mutation   # Backend only
npm --prefix frontend run test:mutation  # Frontend only
npm --prefix indexer run test:mutation   # Indexer only

# View Reports
npm run test:mutation:report             # Generate aggregated
open backend/reports/mutation-testing/index.html
open frontend/reports/mutation-testing/index.html
open indexer/reports/mutation-testing/index.html

# Verify Installation
npx stryker --version

# Debug
npx stryker run --dryRunOnly             # Test without mutations
npx stryker run --logLevel debug         # Verbose output
```

---

## 🎓 Improving Mutation Scores

### Step 1: Identify Weak Tests
1. Run `npm run test:mutation`
2. Open `reports/mutation-testing/index.html`
3. Look for red/orange scores (< 85%)
4. Find "Survived Mutations" section

### Step 2: Understand the Pattern
Common weak test patterns:
- Missing **boundary** tests
- Missing **error path** tests
- Testing **happy path** only
- **Insufficient** edge cases

### Step 3: Strengthen Tests
See `MUTATION_TESTING_EXAMPLES.md` for real code examples of:
- ❌ Weak test → ✅ Strong test
- 4 real-world scenarios
- Each shows mutation survival rate

### Step 4: Re-run and Verify
```bash
npm run test:mutation
# Check improved scores
```

---

## 📁 Important Files

### Documentation
- `MUTATION_TESTING_README.md` - Overview
- `MUTATION_TESTING_QUICK_START.md` - Quick reference
- `MUTATION_TESTING_EXAMPLES.md` - Code examples ⭐ **Most Helpful**
- `MUTATION_TESTING.md` - Complete guide
- `MUTATION_TESTING_SETUP.md` - Technical details

### Configuration
- `backend/stryker.conf.json` - Backend config
- `frontend/stryker.conf.json` - Frontend config
- `indexer/stryker.conf.json` - Indexer config

### Scripts
- `scripts/generate-mutation-report.js` - Report aggregator

---

## ⏱️ Timeline

| When | What | Actions |
|------|------|---------|
| **Now** | Setup | ✅ Already done |
| **Today** | First run | `npm run test:mutation` |
| **This week** | Improve | Strengthen weak tests |
| **Next week** | >85% | Get all packages there |
| **Week 3** | CI/CD | Integrate into GitHub Actions |
| **Ongoing** | Maintain | Monthly runs |

---

## 🎯 Next Steps

### **Right Now** (5 min)
```bash
npm run test:mutation
npm run test:mutation:report
open reports/mutation-testing/index.html
```

### **Next** (20 min)
1. Read `MUTATION_TESTING_QUICK_START.md`
2. Review baseline scores
3. Identify weak areas

### **This Week** (1-2 hours)
1. Read `MUTATION_TESTING_EXAMPLES.md`
2. Find matching weak patterns
3. Strengthen 5-10 tests
4. Re-run to verify improvement

### **This Month**
1. Get all packages >85%
2. Set team standards
3. Integrate into CI/CD

---

## ❓ Common Questions

**Q: Why is my score lower than code coverage?**
A: Coverage measures if code ran. Mutation measures if behavior was verified. Both matter.

**Q: Should I aim for 100%?**
A: No. 85-90% is realistic. 100% is impractical.

**Q: Why are tests timing out?**
A: Check for infinite loops in source code. Increase timeout in `stryker.conf.json` if needed.

**Q: Can I run individual packages?**
A: Yes! `npm --prefix backend run test:mutation`

**Q: How often should I run mutation tests?**
A: Per commit ideally, but at least weekly.

---

## 📞 Help & Support

### Quick Questions
→ `MUTATION_TESTING_QUICK_START.md` section "Common Weak Test Patterns"

### Need Code Examples  
→ `MUTATION_TESTING_EXAMPLES.md` (4 real weak vs strong comparisons)

### Complete Understanding
→ `MUTATION_TESTING.md` (comprehensive guide)

### Technical Details
→ `MUTATION_TESTING_SETUP.md`

### External Help
→ [Stryker Docs](https://stryker-mutator.io/)

---

## 🎉 You're Ready!

**Everything is configured and ready to go.**

### Right now, do this:
```bash
npm run test:mutation
```

Then open the report and start improving! 🚀

---

**Questions?** Check the documentation files or run `npx stryker run --help`

Happy testing! 🧬✨
