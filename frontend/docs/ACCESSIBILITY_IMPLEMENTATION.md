# Accessibility Testing Implementation

Comprehensive accessibility testing automation for WCAG 2.1 AA compliance with automated scanning, keyboard navigation testing, screen reader support verification, and detailed reporting.

## Implementation Summary

This implementation provides:

### ✅ Automated Accessibility Scanning
- **axe-core integration** via Playwright for automated WCAG 2.1 AA compliance verification
- **Zero tolerance** for critical violations
- **Detailed violation reports** with affected elements

### ✅ Keyboard Navigation Testing
- Tab order verification (logical, sequential flow)
- Arrow key navigation in menus and tabs
- Enter/Space key activation for buttons and links
- Escape key functionality for modals and menus
- Home/End key navigation for lists
- No keyboard traps detection
- Focus indicator visibility verification

### ✅ Screen Reader Compatibility
- Semantic HTML validation
- Accessible names for all interactive elements
- Form label association verification
- Image alt text validation
- ARIA attribute validation
- Modal and dialog semantics
- Tab panel patterns
- Heading hierarchy verification
- List structure validation

### ✅ Focus Management
- Focus indicator visibility on keyboard focus
- Logical focus order (matches visual order)
- Focus restoration after modal close
- Focus trap in modals
- No unexpected focus loss on content updates
- Focus-visible styles for keyboard users
- Autofocus usage validation

### ✅ Detailed Reporting
- JSON export for CI/CD integration
- HTML visual reports
- Accessibility score calculation (0-100)
- Violation categorization and severity levels
- Actionable recommendations

## Project Structure

```
frontend/
├── e2e/
│   ├── a11y-core.spec.ts              # WCAG 2.1 AA compliance tests
│   ├── a11y-keyboard-navigation.spec.ts # Keyboard interaction tests
│   ├── a11y-screen-reader.spec.ts     # Screen reader compatibility tests
│   ├── a11y-focus-management.spec.ts  # Focus handling tests
│   ├── a11y-full-audit.spec.ts        # Full audit with reporting
│   ├── a11y-utils.ts                  # Shared utilities and helpers
│   ├── a11y-config.ts                 # Configuration constants
│   └── market-filters-a11y.spec.ts    # Existing a11y tests (kept)
│
├── src/__tests__/
│   └── accessibility.test.ts           # Unit-level a11y testing
│
├── docs/
│   ├── ACCESSIBILITY_TESTING.md        # Complete testing guide
│   ├── A11Y_QUICK_START.md             # 5-minute quick start
│   └── ACCESSIBILITY_IMPLEMENTATION.md # This file
│
├── playwright.config.ts                # Updated with a11y project
├── package.json                        # Added a11y test scripts
└── a11y-reports/                       # Generated reports (created on first run)
```

## Test Suites

### 1. Core Compliance (a11y-core.spec.ts) - 15 tests
Tests fundamental WCAG 2.1 AA compliance:
- No critical/serious violations
- Color contrast (4.5:1 minimum)
- Heading hierarchy
- Image alt text
- Form labels
- ARIA attributes
- Button/link names
- List semantics
- Keyboard accessibility
- Skip links
- Focus outline
- Meta viewport
- Language attribute

### 2. Keyboard Navigation (a11y-keyboard-navigation.spec.ts) - 12 tests
Verifies keyboard-only interaction:
- Logical tab order
- Hidden element focus prevention
- Enter key activation
- Space key activation
- Escape key functionality
- Arrow key navigation
- Home/End key navigation
- No negative tabindex
- IFrame focus handling
- Autofocus usage
- Focus restoration
- Form submission via keyboard

### 3. Screen Reader Compatibility (a11y-screen-reader.spec.ts) - 15 tests
Tests semantic HTML and screen reader support:
- Semantic structure
- Image alt text
- Form labels
- Button/link names
- Heading structure
- Navigation landmarks
- List markup
- Live regions
- Disabled controls
- Error messages
- Modal dialogs
- Tabs
- Combobox
- Skip links and landmarks

### 4. Focus Management (a11y-focus-management.spec.ts) - 15 tests
Tests focus handling and interactions:
- Focus indicator visibility
- No outline removal
- Progressive focus
- No keyboard trap
- Combobox focus handling
- Dynamic content focus
- Focus restoration
- Modal focus trap
- Tab focus management
- Autofocus validation
- Programmatic focus
- Focus visible styles
- Focus contrast
- Focus order

### 5. Full Audit with Reporting (a11y-full-audit.spec.ts) - 10 tests
Comprehensive audit with reporting:
- Full page audit
- Multi-page testing
- Violation analysis
- Accessibility score calculation
- Focused elements verification
- Dynamic content accessibility
- Report export (JSON, HTML)
- Contrast verification
- Activation method testing
- Compliance reporting

## Running Tests

### Quick start
```bash
# Install dependencies (already done)
cd frontend
npm install

# Start dev server
npm run dev

# In another terminal, run all accessibility tests
npm run test:a11y
```

### Run specific test suites
```bash
npm run test:a11y:core           # WCAG 2.1 AA compliance
npm run test:a11y:keyboard       # Keyboard navigation
npm run test:a11y:screen-reader  # Screen reader compatibility
npm run test:a11y:focus          # Focus management
npm run test:a11y:audit          # Full audit with detailed reports
```

### Run with reporting
```bash
npm run test:a11y:report         # Generates HTML report (opens automatically)
```

### Advanced options
```bash
# Run with debugging
npx playwright test e2e/a11y-core.spec.ts --debug

# Run with specific browser
npx playwright test e2e/a11y-*.spec.ts --project=chromium

# Run with verbose output
npx playwright test e2e/a11y-*.spec.ts --reporter=list

# View previous test results
npx playwright show-report
```

## Expected Results

When all tests pass:
```
Accessibility - Core Compliance (WCAG 2.1 AA)
  ✓ home page - no critical violations
  ✓ home page - color contrast meets AA standards
  ✓ heading hierarchy is properly structured
  ✓ all images have alt text
  ✓ form labels are properly associated
  ✓ ARIA attributes are valid and properly used
  ✓ interactive elements are keyboard accessible
  ✓ list markup is semantically correct
  ✓ no keyboard traps exist
  ✓ skip navigation links are present and functional
  ✓ focus outline is visible for keyboard navigation
  ✓ meta viewport tag is present for mobile accessibility
  ✓ lang attribute is set on html element

Accessibility - Keyboard Navigation
  ✓ tab order is logical and sequential
  ✓ focus does not move to hidden elements
  ✓ Enter key activates buttons and links
  ... (12 tests total)

Accessibility - Screen Reader Compatibility
  ✓ page has proper semantic structure
  ✓ all images have meaningful alt text
  ✓ form inputs have associated labels
  ... (15 tests total)

Accessibility - Focus Management
  ✓ focus indicator is visible on interactive elements
  ✓ focus outline is not removed with outline: none
  ... (15 tests total)

Accessibility - Full Audit with Reporting
  ✓ home page full accessibility audit
  ✓ verify WCAG 2.1 AA compliance on key pages
  ... (10 tests total)
```

## Generated Reports

After running tests, reports are created in `frontend/a11y-reports/`:

### JSON Report
```json
{
  "timestamp": "2024-01-15T10:30:00Z",
  "url": "http://localhost:3000",
  "wcagLevel": "AA",
  "complianceStatus": "PASS",
  "metrics": {
    "totalViolations": 0,
    "criticalIssues": 0,
    "seriousIssues": 0,
    "checksRun": 150,
    "checksPassed": 150,
    "accessibilityScore": 100
  },
  "violations": []
}
```

### HTML Report
Visual accessibility audit report with:
- Summary statistics
- Violation details
- Affected elements
- Recommended fixes

## Continuous Integration

### GitHub Actions Workflow
A complete CI workflow is configured in `.github/workflows/accessibility-tests.yml`:

```yaml
- Runs on every push to main/develop
- Installs dependencies
- Builds Next.js
- Runs all accessibility test suites
- Uploads reports as artifacts
- Comments on PRs with results
- Fails if critical violations found
```

Add to your workflow:
```bash
git add .github/workflows/accessibility-tests.yml
git commit -m "Add accessibility testing to CI/CD"
git push
```

## Key Features

### 🎯 Automated Scanning
- Axe-core powered automated scanning
- 150+ automated checks
- Real-time violation detection

### ⌨️ Keyboard Testing
- Complete keyboard navigation verification
- 12+ keyboard interaction patterns
- Trap detection

### 🔊 Screen Reader Testing
- Semantic HTML validation
- ARIA compliance verification
- Label association checking

### 🎨 Focus Management
- Focus order validation
- Focus indicator verification
- Modal focus trapping

### 📊 Detailed Reporting
- JSON for CI/CD
- HTML for visual inspection
- Accessibility score (0-100)
- Actionable recommendations

## Configuration

Edit `e2e/a11y-config.ts` to customize:
- Base URL for testing
- Pages to test
- WCAG compliance level
- Contrast ratio thresholds
- Keyboard shortcuts to test
- Violation severity limits

## Accessibility Standards Covered

✅ **WCAG 2.1 Level AA**
- Perceivable: Content is perceivable by all users
- Operable: Users can navigate and interact
- Understandable: Content is understandable
- Robust: Works with assistive technologies

✅ **ARIA Authoring Practices**
- Proper semantic HTML
- Correct ARIA usage
- Landmark navigation
- Dialog patterns

✅ **Keyboard Accessibility**
- Full keyboard navigation
- No keyboard traps
- Proper focus management
- Visible focus indicators

✅ **Screen Reader Support**
- Semantic markup
- Proper labels and names
- Live regions for updates
- Landmark navigation

## Common Issues and Fixes

### ❌ Button missing name
```html
<!-- Bad -->
<button><i class="icon"></i></button>

<!-- Good -->
<button aria-label="Delete">
  <i class="icon" aria-hidden="true"></i>
</button>
```

### ❌ Poor color contrast
```css
/* Bad - 3:1 */
color: #aaa;

/* Good - 4.5:1 */
color: #666;
```

### ❌ Form input without label
```html
<!-- Bad -->
<input type="email" placeholder="Email" />

<!-- Good -->
<label htmlFor="email">Email:</label>
<input id="email" type="email" />
```

See [ACCESSIBILITY_TESTING.md](./ACCESSIBILITY_TESTING.md) for more patterns.

## Performance Impact

- Tests add ~3-5 minutes to CI pipeline
- Each page scan: 10-30 seconds
- Keyboard tests: <1 second each
- Full suite: ~5-10 minutes

## Browser Compatibility

Currently testing:
- ✅ Chrome/Chromium
- 🔄 Firefox (easy to add)
- 🔄 Safari (easy to add)

To add more browsers, edit `playwright.config.ts`:
```typescript
projects: [
  { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  { name: 'webkit', use: { ...devices['Desktop Safari'] } },
]
```

## Accessibility Score Calculation

Score = 100 - (critical_issues × 10 + serious_issues × 5 + moderate_issues × 2 + minor_issues × 1)

Target: **90+** for public applications

## Compliance Checklist

Before deployment, verify:
- [ ] No critical violations in axe scan
- [ ] All serious violations documented/fixed
- [ ] All images have alt text
- [ ] All form inputs have labels
- [ ] Color contrast is 4.5:1 minimum
- [ ] All buttons/links have accessible names
- [ ] Keyboard navigation works (Tab, Enter, Escape, Arrows)
- [ ] Focus indicator is visible
- [ ] Tab order is logical
- [ ] No keyboard traps exist
- [ ] Screen reader announces content properly
- [ ] Skip links are present and functional
- [ ] Mobile viewport meta tag present
- [ ] Language attribute set on HTML

## Support & Resources

- [WCAG 2.1 Guidelines](https://www.w3.org/WAI/WCAG21/quickref/)
- [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/)
- [axe DevTools Docs](https://www.deque.com/axe/devtools/)
- [Playwright Documentation](https://playwright.dev/)
- [WebAIM Resources](https://webaim.org/)

## Troubleshooting

### Tests timeout
```bash
npx playwright test --timeout=30000
```

### Browser crashes
```bash
npx playwright install --with-deps chromium
```

### Focus test fails
Check element is not hidden:
```typescript
const isVisible = await element.isVisible();
expect(isVisible).toBe(true);
```

## Next Steps

1. ✅ Run `npm run test:a11y` to verify setup
2. ✅ Check `a11y-reports/` for detailed results
3. ✅ Fix any critical/serious violations
4. ✅ Add to CI/CD pipeline
5. ✅ Monitor accessibility score over time
6. ✅ Set up alerts for violations

## Success Criteria

✅ **Zero critical violations**
✅ **Zero serious violations** (or documented exceptions)
✅ **Accessibility score ≥ 90**
✅ **All pages tested**
✅ **CI/CD integration active**
✅ **Team trained on accessibility patterns**

---

**Goal**: Achieve and maintain WCAG 2.1 AA compliance with automated verification.
