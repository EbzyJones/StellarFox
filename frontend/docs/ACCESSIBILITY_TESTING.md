# Accessibility Testing Automation Guide

Comprehensive accessibility testing automation for WCAG 2.1 AA compliance verification.

## Overview

This guide covers automated accessibility testing for StellarFox, including:

- **Axe scanning** for automated accessibility issue detection
- **Keyboard navigation** testing
- **Screen reader compatibility** verification
- **Color contrast** WCAG AA compliance checking
- **ARIA validation** for proper semantic markup
- **Focus management** and keyboard interaction patterns
- **Full accessibility audits** with detailed reporting

## WCAG 2.1 AA Compliance

The testing suite verifies compliance with:

- **Perceivable**: Content is perceivable by all users
  - Text alternatives for images
  - Color contrast ratios (4.5:1 minimum for normal text)
  - Proper text sizing

- **Operable**: Users can navigate and interact with the site
  - Keyboard accessible (Tab, Enter, Escape, Arrow keys)
  - No keyboard traps
  - Focus indicators visible
  - Enough time for interactions

- **Understandable**: Content and operations are understandable
  - Clear and simple language
  - Consistent navigation
  - Error prevention and recovery
  - Properly labeled form inputs

- **Robust**: Works with assistive technologies
  - Valid semantic HTML
  - Proper ARIA attributes
  - Screen reader compatibility

## Running Tests

### Run all accessibility tests

```bash
npm run test:e2e
```

### Run only accessibility tests

```bash
# Run all a11y tests
npx playwright test --grep "@a11y"

# Or specifically:
npx playwright test e2e/a11y-*.spec.ts
```

### Run specific test suite

```bash
# WCAG 2.1 AA compliance
npx playwright test e2e/a11y-core.spec.ts

# Keyboard navigation
npx playwright test e2e/a11y-keyboard-navigation.spec.ts

# Screen reader compatibility
npx playwright test e2e/a11y-screen-reader.spec.ts

# Focus management
npx playwright test e2e/a11y-focus-management.spec.ts

# Full audit with reporting
npx playwright test e2e/a11y-full-audit.spec.ts
```

### Run with specific browser

```bash
npx playwright test e2e/a11y-core.spec.ts --project=chromium
```

### Run with debugging

```bash
npx playwright test e2e/a11y-core.spec.ts --debug
```

### Generate HTML report

```bash
npx playwright test e2e/a11y-*.spec.ts --reporter=html
```

## Test Suites

### 1. Core Compliance (a11y-core.spec.ts)

Tests fundamental WCAG 2.1 AA compliance:

- **No critical/serious violations** - Automated axe scanning
- **Color contrast** - Minimum 4.5:1 for normal text, 3:1 for large text
- **Heading hierarchy** - Proper heading structure (H1 → H2 → H3)
- **Image alt text** - All images have meaningful alternatives
- **Form labels** - Inputs properly associated with labels
- **ARIA attributes** - Valid and correctly used
- **Button/link names** - Interactive elements have accessible names
- **List semantics** - Proper ul/ol/li or list role usage
- **Keyboard accessibility** - Tab through interactive elements
- **Skip links** - Navigation shortcuts present and functional
- **Focus outline** - Visible focus indicator on keyboard focus
- **Meta viewport** - Responsive design meta tag present
- **Language attribute** - HTML lang attribute set

### 2. Keyboard Navigation (a11y-keyboard-navigation.spec.ts)

Verifies keyboard-only navigation:

- **Logical tab order** - Focus moves in expected sequence
- **Hidden elements** - Focus doesn't move to invisible elements
- **Enter key** - Activates buttons and links
- **Space key** - Activates buttons
- **Escape key** - Closes modals/menus
- **Arrow keys** - Navigate menus and tabs
- **Home/End keys** - Jump to first/last items
- **No negative tabindex** - Interactive elements remain focusable
- **IFrame focus** - Focus can escape from iframes
- **Autofocus usage** - Minimal and appropriate use
- **Focus restoration** - Focus returns after closing overlays
- **Form submission** - Forms submittable via keyboard

### 3. Screen Reader Compatibility (a11y-screen-reader.spec.ts)

Tests semantic HTML and screen reader support:

- **Semantic structure** - Header, main, footer landmarks
- **Image alt text** - Meaningful descriptions or decorative marking
- **Form labels** - Inputs associated with labels
- **Button names** - All buttons have accessible names
- **Link names** - All links have accessible names
- **Heading structure** - Proper heading hierarchy
- **Navigation landmarks** - Navigation properly marked
- **List markup** - Semantic list elements
- **Live regions** - Dynamic content announcements
- **Disabled controls** - Properly marked disabled state
- **Error messages** - Associated with form fields
- **Modal dialogs** - Proper dialog semantics
- **Tabs** - Correct ARIA tab attributes
- **Combobox** - Autocomplete ARIA implementation
- **Landmarks** - Main, navigation, complementary regions

### 4. Focus Management (a11y-focus-management.spec.ts)

Tests focus handling and interactions:

- **Focus indicator** - Visible on interactive elements
- **No outline removal** - Focus indicator not hidden
- **Progressive focus** - Tab moves through elements
- **No keyboard trap** - Can Tab/Escape anywhere
- **Combobox focus** - Focus handling in autocomplete
- **Dynamic focus** - Focus preserved on content updates
- **Focus restoration** - Focus returns after modal close
- **Modal focus trap** - Tab cycles within modal
- **Tab focus management** - Correct tab navigation
- **Autofocus** - Used minimally and appropriately
- **Programmatic focus** - `.focus()` works correctly
- **Focus visible styles** - Applied to keyboard users
- **Focus contrast** - Focus indicator has contrast
- **Focus order** - Matches visual order

### 5. Full Audit with Reporting (a11y-full-audit.spec.ts)

Comprehensive audit with detailed reporting:

- **Full page audit** - Complete axe scan
- **Multi-page testing** - Tests key pages
- **Violation analysis** - Categories and severity
- **Accessibility score** - Calculated score out of 100
- **Focused elements** - Announcement verification
- **Dynamic content** - Accessibility on content changes
- **Report export** - JSON, HTML, and text formats
- **Contrast verification** - Critical UI elements
- **Activation methods** - Multiple keyboard/click patterns
- **Compliance reporting** - Structured compliance reports

## Violation Severity Levels

- **Critical**: Complete blocker for accessibility (must fix)
- **Serious**: Major issue affecting usability (fix urgently)
- **Moderate**: Noticeable impact on experience (fix)
- **Minor**: Low impact, nice to fix

## Common Violations and Fixes

### No accessible name for interactive elements

**Fix**: Add text, `aria-label`, or associated `<label>`

```html
<!-- ❌ Bad -->
<button><i class="icon-trash"></i></button>

<!-- ✅ Good -->
<button aria-label="Delete item">
  <i class="icon-trash" aria-hidden="true"></i>
</button>
```

### Form input without label

**Fix**: Associate input with label via `htmlFor` or `aria-labelledby`

```html
<!-- ❌ Bad -->
<input type="email" placeholder="Email" />

<!-- ✅ Good -->
<label htmlFor="email-input">Email:</label>
<input id="email-input" type="email" />
```

### Poor color contrast

**Fix**: Increase contrast ratio to 4.5:1 (normal) or 3:1 (large text)

```css
/* ❌ Bad */
color: #aaa; /* ~3.1:1 on white */

/* ✅ Good */
color: #666; /* ~4.5:1 on white */
```

### Missing alt text on images

**Fix**: Add meaningful alt text or mark as decorative

```html
<!-- ❌ Bad -->
<img src="chart.png" />

<!-- ✅ Good (informative) -->
<img src="chart.png" alt="Sales by region: North 40%, South 35%, East 25%" />

<!-- ✅ Good (decorative) -->
<img src="divider.png" alt="" role="presentation" />
```

### Keyboard trap in modal

**Fix**: Manage focus with focus-trap library or manual management

```typescript
// Use focus-trap or similar
const focusTrap = createFocusTrap(modalElement);
focusTrap.activate();
// On close:
focusTrap.deactivate();
```

### Invalid ARIA usage

**Fix**: Only use ARIA for accessibility enhancements

```html
<!-- ❌ Bad -->
<div role="button">Click me</div>

<!-- ✅ Good (use semantic HTML) -->
<button>Click me</button>

<!-- ✅ Good (if div necessary) -->
<div role="button" onclick="...">Click me</div>
```

## Accessibility Reports

Accessibility reports are generated in `/a11y-reports/`:

- **JSON format**: Machine-readable compliance data
- **HTML format**: Visual audit report
- **Console output**: Quick overview

### Report Contents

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
    "checksPassed": 150
  }
}
```

## Keyboard Shortcuts Tested

- **Tab** - Focus next element
- **Shift+Tab** - Focus previous element
- **Enter** - Activate button/link
- **Space** - Activate button
- **Escape** - Close modal/menu
- **Arrow Right/Down** - Next item in list/menu
- **Arrow Left/Up** - Previous item in list/menu
- **Home** - First item in list
- **End** - Last item in list

## Testing Checklist

Before deploying, verify:

- [ ] No critical violations in axe scan
- [ ] No serious violations (unless documented exceptions)
- [ ] All images have alt text
- [ ] All form inputs have labels
- [ ] Color contrast is 4.5:1 minimum
- [ ] All buttons/links have accessible names
- [ ] Keyboard navigation works (Tab, Enter, Escape, Arrows)
- [ ] Focus indicator is visible
- [ ] Tab order is logical
- [ ] No keyboard traps
- [ ] Screen reader announces content properly
- [ ] Skip links present and functional
- [ ] Mobile viewport meta tag present
- [ ] Language attribute set on HTML

## Continuous Integration

Add to your CI/CD pipeline:

```yaml
# .github/workflows/accessibility.yml
name: Accessibility Tests
on: [pull_request]
jobs:
  a11y:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
      - run: npm install
      - run: npm run build
      - run: npm run test:e2e -- --grep "a11y"
```

## Tools and Dependencies

- **@axe-core/playwright** - Automated accessibility scanning
- **@playwright/test** - E2E testing framework
- **jest-axe** - Jest integration (for unit tests)

## Browser Testing Matrix

Currently testing on:
- Chrome/Chromium (most accessibility tools)
- Can expand to Firefox, Safari as needed

## Performance Considerations

- Accessibility tests add ~2-3 minutes to CI pipeline
- Axe scans typically take 10-30 seconds per page
- Keyboard/focus tests are fast (<1 second each)

## Resources

- [WCAG 2.1 Guidelines](https://www.w3.org/WAI/WCAG21/quickref/)
- [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/)
- [axe DevTools Documentation](https://www.deque.com/axe/devtools/)
- [Playwright Testing](https://playwright.dev/docs/intro)

## Troubleshooting

### Test times out

**Solution**: Increase timeout or check network:

```bash
npx playwright test --timeout=30000
```

### Focus test fails

**Solution**: Verify element is focusable and not hidden:

```typescript
await element.focus();
const focused = await element.evaluate((el) => el === document.activeElement);
```

### Contrast detection fails

**Solution**: Check computed style (CSS may override):

```typescript
const color = await element.evaluate((el) => 
  window.getComputedStyle(el).color
);
```

### Modal focus trap not working

**Solution**: Ensure modal is visible and trap is activated:

```typescript
const isVisible = await modal.isVisible();
expect(isVisible).toBe(true);
```

## Contributing

When adding new features:

1. Write accessibility tests first (TDD)
2. Test with keyboard navigation
3. Test with screen reader
4. Verify color contrast
5. Run full audit suite
6. Document any accessibility patterns used

## Support

For accessibility questions or issues:

1. Check [WCAG 2.1 Guidelines](https://www.w3.org/WAI/WCAG21/quickref/)
2. Review [axe DevTools documentation](https://www.deque.com/axe/devtools/)
3. Test with real screen readers (NVDA, JAWS, VoiceOver)
4. Consult accessibility team
