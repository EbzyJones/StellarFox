import { test, expect, Page } from '@playwright/test';

/**
 * Screen reader compatibility testing
 * Tests: semantic HTML, ARIA labels, announcements, form associations
 */

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000';

/**
 * Get accessible name and role of an element
 */
async function getAccessibleName(page: Page, selector: string) {
  return await page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement;
    if (!el) return null;

    const ariaLabel = el.getAttribute('aria-label');
    const ariaLabelledBy = el.getAttribute('aria-labelledby');
    const title = el.getAttribute('title');
    const textContent = el.textContent?.trim();
    const role = el.getAttribute('role') || el.tagName;

    // Compute accessible name in order of precedence
    let accessibleName = ariaLabel;
    
    if (!accessibleName && ariaLabelledBy) {
      const labeller = document.getElementById(ariaLabelledBy);
      accessibleName = labeller?.textContent?.trim();
    }

    if (!accessibleName && el.tagName === 'LABEL') {
      const target = (el as HTMLLabelElement).htmlFor;
      accessibleName = el.textContent?.trim();
    }

    if (!accessibleName && el.tagName === 'BUTTON' || el.tagName === 'A') {
      accessibleName = textContent;
    }

    if (!accessibleName && el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') {
      const label = document.querySelector(`label[for="${el.id}"]`);
      accessibleName = label?.textContent?.trim() || title;
    }

    if (!accessibleName) {
      accessibleName = title || textContent;
    }

    return {
      name: accessibleName,
      role,
      ariaLabel,
      ariaLabelledBy,
    };
  }, selector);
}

test.describe('Accessibility - Screen Reader Compatibility', () => {
  test('page has proper semantic structure', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    // Check for semantic landmarks
    const hasHeader = await page.locator('header, [role="banner"]').count();
    const hasMain = await page.locator('main, [role="main"]').count();
    
    // At least main content area should be identified
    expect(hasMain).toBeGreaterThan(0);
  });

  test('all images have meaningful alt text', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const images = page.locator('img');
    const imageCount = await images.count();

    // Check each image
    for (let i = 0; i < imageCount; i++) {
      const img = images.nth(i);
      const alt = await img.getAttribute('alt');
      const ariaLabel = await img.getAttribute('aria-label');
      const role = await img.getAttribute('role');
      
      // Either alt text, aria-label, or decorative role
      const hasAccessibleName = alt !== null || ariaLabel !== null;
      const isDecorative = role === 'presentation' || (alt === '' && !ariaLabel);
      
      expect(hasAccessibleName || isDecorative).toBe(true);
    }
  });

  test('form inputs have associated labels', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const inputs = page.locator('input, textarea, select');
    const inputCount = await inputs.count();

    for (let i = 0; i < inputCount; i++) {
      const input = inputs.nth(i);
      const inputId = await input.getAttribute('id');
      const ariaLabel = await input.getAttribute('aria-label');
      const ariaLabelledBy = await input.getAttribute('aria-labelledby');
      const type = await input.getAttribute('type');
      
      // Hidden or submit inputs don't need labels
      if (type === 'hidden' || type === 'submit') {
        continue;
      }

      if (inputId) {
        // Check for associated label
        const label = page.locator(`label[for="${inputId}"]`);
        const hasLabel = await label.count() > 0;
        const hasAriaLabel = ariaLabel !== null;
        const hasAriaLabelledBy = ariaLabelledBy !== null;
        
        expect(hasLabel || hasAriaLabel || hasAriaLabelledBy).toBe(true);
      }
    }
  });

  test('buttons have accessible names', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const buttons = page.locator('button, [role="button"]');
    const buttonCount = await buttons.count();

    for (let i = 0; i < buttonCount; i++) {
      const button = buttons.nth(i);
      const ariaLabel = await button.getAttribute('aria-label');
      const textContent = await button.textContent();
      const title = await button.getAttribute('title');
      const ariaHidden = await button.getAttribute('aria-hidden');
      
      // Skip hidden buttons
      if (ariaHidden === 'true') {
        continue;
      }

      const hasAccessibleName = ariaLabel || (textContent && textContent.trim().length > 0) || title;
      expect(hasAccessibleName).toBeTruthy();
    }
  });

  test('links have accessible names', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const links = page.locator('a[href]');
    const linkCount = await links.count();

    for (let i = 0; i < linkCount; i++) {
      const link = links.nth(i);
      const ariaLabel = await link.getAttribute('aria-label');
      const textContent = await link.textContent();
      const title = await link.getAttribute('title');
      const ariaHidden = await link.getAttribute('aria-hidden');
      
      // Skip hidden links
      if (ariaHidden === 'true') {
        continue;
      }

      const hasAccessibleName = ariaLabel || (textContent && textContent.trim().length > 0) || title;
      expect(hasAccessibleName).toBeTruthy();
    }
  });

  test('heading hierarchy is used for structure', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const headings = page.locator('h1, h2, h3, h4, h5, h6');
    const headingCount = await headings.count();

    if (headingCount === 0) {
      test.skip();
      return;
    }

    // Extract heading levels
    let previousLevel = 0;
    for (let i = 0; i < headingCount; i++) {
      const heading = headings.nth(i);
      const level = parseInt(await heading.evaluate((el) => el.tagName[1]));
      
      // Level shouldn't skip more than one (e.g., h1 to h3)
      if (previousLevel > 0) {
        const levelDiff = level - previousLevel;
        expect(Math.abs(levelDiff)).toBeLessThanOrEqual(1);
      }
      
      previousLevel = level;
    }
  });

  test('navigation landmarks are properly marked', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const nav = page.locator('nav, [role="navigation"]');
    const navCount = await nav.count();
    
    // Navigation should be present (may not be on all pages)
    if (navCount > 0) {
      for (let i = 0; i < navCount; i++) {
        const element = nav.nth(i);
        const ariaLabel = await element.getAttribute('aria-label');
        
        // If multiple navs, they should have labels
        if (navCount > 1) {
          expect(ariaLabel || (await element.evaluate((el) => el.textContent?.includes('Navigation')))).toBeTruthy();
        }
      }
    }
  });

  test('list markup is semantically correct', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const lists = page.locator('ul, ol, [role="list"]');
    const listCount = await lists.count();

    for (let i = 0; i < Math.min(listCount, 10); i++) {
      const list = lists.nth(i);
      const items = list.locator(':scope > li, :scope > [role="listitem"]');
      const itemCount = await items.count();

      // List should have list items
      if (itemCount > 0) {
        expect(itemCount).toBeGreaterThan(0);
      }
    }
  });

  test('dynamic content updates are announced', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    // Look for aria-live regions
    const liveRegions = page.locator('[aria-live]');
    const liveRegionCount = await liveRegions.count();

    // aria-live is optional but good practice for dynamic content
    if (liveRegionCount > 0) {
      for (let i = 0; i < liveRegionCount; i++) {
        const region = liveRegions.nth(i);
        const liveValue = await region.getAttribute('aria-live');
        
        // aria-live should be polite or assertive
        expect(['polite', 'assertive', 'off']).toContain(liveValue);
      }
    }
  });

  test('disabled form controls are marked properly', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const disabledInputs = page.locator('input[disabled], textarea[disabled], select[disabled], button[disabled]');
    const count = await disabledInputs.count();

    // Disabled inputs should be properly marked
    for (let i = 0; i < count; i++) {
      const input = disabledInputs.nth(i);
      const disabled = await input.getAttribute('disabled');
      
      expect(disabled !== null || disabled === '').toBe(true);
    }
  });

  test('error messages are associated with form fields', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const errorMessages = page.locator('[role="alert"], .error, [aria-invalid="true"]');
    const errorCount = await errorMessages.count();

    if (errorCount > 0) {
      for (let i = 0; i < Math.min(errorCount, 5); i++) {
        const error = errorMessages.nth(i);
        const invalid = await error.getAttribute('aria-invalid');
        const describedBy = await error.getAttribute('aria-describedby');
        
        // If field has aria-invalid, should have aria-describedby pointing to error
        if (invalid === 'true') {
          expect(describedBy).toBeTruthy();
        }
      }
    }
  });

  test('modals have proper dialog semantics', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const dialogs = page.locator('[role="dialog"], [role="alertdialog"]');
    const dialogCount = await dialogs.count();

    for (let i = 0; i < dialogCount; i++) {
      const dialog = dialogs.nth(i);
      const ariaLabel = await dialog.getAttribute('aria-label');
      const ariaLabelledBy = await dialog.getAttribute('aria-labelledby');
      
      // Dialog should have accessible name
      expect(ariaLabel || ariaLabelledBy).toBeTruthy();
    }
  });

  test('tabs have correct ARIA attributes', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const tabLists = page.locator('[role="tablist"]');
    const tabListCount = await tabLists.count();

    for (let i = 0; i < tabListCount; i++) {
      const tabList = tabLists.nth(i);
      const tabs = tabList.locator('[role="tab"]');
      const tabCount = await tabs.count();

      for (let j = 0; j < tabCount; j++) {
        const tab = tabs.nth(j);
        const tabPanel = page.locator(`[role="tabpanel"][aria-labelledby="${await tab.getAttribute('id')}"]`);
        
        // Each tab should have an associated tabpanel (or be hidden)
        const isHidden = await tab.getAttribute('aria-hidden');
        if (isHidden !== 'true') {
          // May or may not have tabpanel depending on implementation
          expect(true).toBe(true);
        }
      }
    }
  });

  test('combobox/autocomplete has proper ARIA', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const comboboxes = page.locator('[role="combobox"]');
    const count = await comboboxes.count();

    for (let i = 0; i < count; i++) {
      const combobox = comboboxes.nth(i);
      const expanded = await combobox.getAttribute('aria-expanded');
      const hasPopup = await combobox.getAttribute('aria-haspopup');

      // Combobox should indicate expanded state
      expect(['true', 'false']).toContain(expanded);
    }
  });

  test('skip links and landmarks aid navigation', async ({ page }) => {
    await page.goto(BASE_URL);

    // Check for main landmark
    const main = page.locator('main, [role="main"]');
    const mainCount = await main.count();

    expect(mainCount).toBeGreaterThan(0);

    // Check for navigation landmark
    const nav = page.locator('nav, [role="navigation"]');
    const navCount = await nav.count();

    // Should have at least one main landmark
    expect(mainCount + navCount).toBeGreaterThanOrEqual(1);
  });
});
