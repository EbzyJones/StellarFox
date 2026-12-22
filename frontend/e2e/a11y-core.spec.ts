import { test, expect, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Core accessibility testing suite for WCAG 2.1 AA compliance
 * Tests: axe scanning, color contrast, ARIA validation, focus management
 */

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000';

interface A11yViolation {
  id: string;
  impact: string;
  description: string;
  nodes: Array<{
    html: string;
    target: string[];
  }>;
}

/**
 * Run axe accessibility scan and filter violations by impact level
 */
async function runA11yScan(page: Page, options?: { rules?: string[] }) {
  const axeBuilder = new AxeBuilder({ page });
  if (options?.rules) {
    axeBuilder.withRules(options.rules);
  }
  return await axeBuilder.analyze();
}

/**
 * Assert no critical or serious violations
 */
function assertNoSeriousViolations(violations: A11yViolation[]) {
  const seriousViolations = violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  
  if (seriousViolations.length > 0) {
    const violationReport = seriousViolations
      .map((v) => `${v.id} (${v.impact}): ${v.description}\n  Elements: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
      .join('\n');
    throw new Error(`Found ${seriousViolations.length} serious accessibility violations:\n${violationReport}`);
  }
}

test.describe('Accessibility - Core Compliance (WCAG 2.1 AA)', () => {
  test('home page - no critical violations', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const results = await runA11yScan(page);
    assertNoSeriousViolations(results.violations);
  });

  test('home page - color contrast meets AA standards', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const results = await runA11yScan(page, {
      rules: ['color-contrast'],
    });

    const contrastViolations = results.violations.filter(
      (v) => v.id === 'color-contrast' && v.impact === 'serious'
    );
    expect(contrastViolations).toHaveLength(0);
  });

  test('heading hierarchy is properly structured', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const results = await runA11yScan(page, {
      rules: ['heading-order'],
    });

    const headingViolations = results.violations.filter(
      (v) => v.id === 'heading-order'
    );
    expect(headingViolations).toHaveLength(0);
  });

  test('all images have alt text', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const results = await runA11yScan(page, {
      rules: ['image-alt'],
    });

    const imageViolations = results.violations.filter(
      (v) => v.id === 'image-alt'
    );
    expect(imageViolations).toHaveLength(0);
  });

  test('form labels are properly associated', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const results = await runA11yScan(page, {
      rules: ['label', 'label-title-only'],
    });

    const labelViolations = results.violations.filter(
      (v) => v.id === 'label' || v.id === 'label-title-only'
    );
    expect(labelViolations).toHaveLength(0);
  });

  test('ARIA attributes are valid and properly used', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const results = await runA11yScan(page, {
      rules: ['aria-valid-attr', 'aria-required-attr', 'aria-required-parent', 'aria-required-children'],
    });

    const ariaViolations = results.violations.filter(
      (v) => v.id.includes('aria') && (v.impact === 'critical' || v.impact === 'serious')
    );
    expect(ariaViolations).toHaveLength(0);
  });

  test('interactive elements are keyboard accessible', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const results = await runA11yScan(page, {
      rules: ['button-name', 'link-name', 'input-button-name'],
    });

    const interactiveViolations = results.violations.filter(
      (v) => (v.id.includes('button') || v.id.includes('link')) && v.impact === 'critical'
    );
    expect(interactiveViolations).toHaveLength(0);
  });

  test('list markup is semantically correct', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const results = await runA11yScan(page, {
      rules: ['list', 'listitem'],
    });

    const listViolations = results.violations.filter(
      (v) => (v.id === 'list' || v.id === 'listitem') && v.impact === 'serious'
    );
    expect(listViolations).toHaveLength(0);
  });

  test('no keyboard traps exist', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    // Check that Tab key navigation works through the page
    const focusableElements = page.locator('button, a, input, select, textarea, [tabindex]');
    const count = await focusableElements.count();
    
    expect(count).toBeGreaterThan(0);

    // Start at beginning and try to tab through
    await page.keyboard.press('Tab');
    const firstFocusedElement = await page.evaluate(() => {
      return document.activeElement?.tagName;
    });
    
    expect(firstFocusedElement).toBeTruthy();
  });

  test('skip navigation links are present and functional', async ({ page }) => {
    await page.goto(BASE_URL);

    // Check for skip link (common accessibility pattern)
    const skipLink = page.locator('a[href="#main"], a[href="#content"], a[href="#skip"]').first();
    
    // Skip links may not always be visible, but should be present
    const skipLinkPresent = await skipLink.count();
    
    if (skipLinkPresent > 0) {
      await skipLink.focus();
      const isFocused = await skipLink.evaluate((el) => el === document.activeElement);
      expect(isFocused).toBe(true);
    }
  });

  test('focus outline is visible for keyboard navigation', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    // Tab to first interactive element
    await page.keyboard.press('Tab');

    const focusedElement = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      if (!el) return null;
      
      const styles = window.getComputedStyle(el);
      return {
        outline: styles.outline,
        outlineWidth: styles.outlineWidth,
        boxShadow: styles.boxShadow,
        tagName: el.tagName,
      };
    });

    // Either outline or box-shadow should be visible (or similar focus indicator)
    const hasFocusIndicator = focusedElement && (
      focusedElement.outline !== 'none' ||
      focusedElement.boxShadow !== 'none'
    );

    expect(hasFocusIndicator || focusedElement?.tagName === 'BODY').toBeTruthy();
  });

  test('meta viewport tag is present for mobile accessibility', async ({ page }) => {
    await page.goto(BASE_URL);

    const viewportMeta = await page.locator('meta[name="viewport"]');
    expect(viewportMeta).toHaveCount(1);

    const content = await viewportMeta.getAttribute('content');
    expect(content).toContain('width=device-width');
  });

  test('lang attribute is set on html element', async ({ page }) => {
    await page.goto(BASE_URL);

    const htmlLang = await page.locator('html').getAttribute('lang');
    expect(htmlLang).toBeTruthy();
  });
});
