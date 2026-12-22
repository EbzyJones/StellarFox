# Accessibility Testing - Quick Start Guide

Get started with automated accessibility testing in 5 minutes.

## Installation

Accessibility testing dependencies are already included:

```json
{
  "@axe-core/playwright": "^4.13.0",
  "@playwright/test": "^1.65.1"
}
```

## Running Tests

### Quick verification (all accessibility tests)

```bash
npm run test:a11y
```

### Test specific areas

```bash
# WCAG 2.1 AA compliance
npm run test:a11y:core

# Keyboard navigation
npm run test:a11y:keyboard

# Screen reader compatibility
npm run test:a11y:screen-reader

# Focus management
npm run test:a11y:focus

# Full audit with detailed reports
npm run test:a11y:audit
```

## What Gets Tested

✅ **WCAG 2.1 AA Compliance**
- No critical accessibility violations
- Color contrast (4.5:1 minimum)
- Proper heading structure
- Image alt text
- Form labels
- ARIA attributes

✅ **Keyboard Navigation**
- Tab order and focus visible
- Arrow keys in menus/tabs
- Enter/Space key activation
- Escape key functionality
- No keyboard traps

✅ **Screen Reader Support**
- Semantic HTML
- Accessible names for buttons/links
- Proper form associations
- Live regions for dynamic content
- Modal dialog semantics

✅ **Focus Management**
- Focus indicators visible
- Focus order logical
- Focus trapped in modals
- Focus restored after close
- No unexpected focus movement

## Example Test Output

```
WCAG 2.1 AA Compliance ✅ PASS
├─ home page - no critical violations ✓
├─ color contrast meets AA standards ✓
├─ heading hierarchy properly structured ✓
├─ all images have alt text ✓
└─ form labels properly associated ✓

Keyboard Navigation ✅ PASS
├─ tab order is logical ✓
├─ arrow keys navigate menus ✓
├─ enter key activates buttons ✓
└─ no keyboard traps ✓
```

## Common Issues and Fixes

### ❌ Button missing accessible name

```html
<!-- Bad -->
<button><i class="icon-delete"></i></button>

<!-- Good -->
<button aria-label="Delete item">
  <i class="icon-delete" aria-hidden="true"></i>
</button>
```

### ❌ Form input without label

```html
<!-- Bad -->
<input type="email" placeholder="Email" />

<!-- Good -->
<label htmlFor="email">Email:</label>
<input id="email" type="email" />
```

### ❌ Poor color contrast

```css
/* Bad - 3:1 ratio */
color: #aaa;

/* Good - 4.5:1 ratio */
color: #666;
```

### ❌ Image without alt text

```html
<!-- Bad -->
<img src="chart.png" />

<!-- Good (informative) -->
<img src="chart.png" alt="Sales by region: North 40%, South 35%, East 25%" />

<!-- Good (decorative) -->
<img src="divider.png" alt="" role="presentation" />
```

## Running Before Deployment

```bash
# Start dev server
npm run dev

# In another terminal, run full accessibility audit
npm run test:a11y:audit

# Check reports in a11y-reports/ directory
# - JSON reports for CI/CD integration
# - HTML reports for visual inspection
```

## Continuous Integration

Add to your GitHub Actions workflow:

```yaml
- name: Accessibility Tests
  run: npm run test:a11y
  
- name: Upload Reports
  if: always()
  uses: actions/upload-artifact@v3
  with:
    name: a11y-reports
    path: frontend/a11y-reports/
```

## Accessibility Score

Reports include an accessibility score (0-100):

- **90-100**: Excellent
- **70-89**: Good
- **50-69**: Needs improvement
- **0-49**: Major issues

Target: **90+** for public applications

## Keyboard Shortcuts Tested

| Key | Action |
|-----|--------|
| Tab | Focus next |
| Shift+Tab | Focus previous |
| Enter | Activate button/link |
| Space | Activate button |
| Escape | Close menu/modal |
| Arrow Keys | Navigate in lists |
| Home | First item |
| End | Last item |

## Browser Support

Currently tested on:
- ✅ Chrome/Chromium
- 🔄 Firefox (easy to add)
- 🔄 Safari (easy to add)

## Need Help?

1. **Documentation**: Read [ACCESSIBILITY_TESTING.md](./ACCESSIBILITY_TESTING.md)
2. **WCAG 2.1**: https://www.w3.org/WAI/WCAG21/quickref/
3. **ARIA Patterns**: https://www.w3.org/WAI/ARIA/apg/
4. **axe DevTools**: https://www.deque.com/axe/devtools/

## Check Your Progress

After running tests, check:

```bash
# View latest report
cat a11y-reports/compliance-*.json | jq '.metrics'
```

Expected output:
```json
{
  "totalViolations": 0,
  "criticalIssues": 0,
  "seriousIssues": 0,
  "checksPassed": 150
}
```

## Next Steps

1. ✅ Run `npm run test:a11y` to verify setup
2. ✅ Check reports in `a11y-reports/`
3. ✅ Fix any critical violations
4. ✅ Add tests to CI/CD pipeline
5. ✅ Monitor accessibility score over time

---

**Goal**: Achieve and maintain WCAG 2.1 AA compliance with zero critical violations.
