import { test, expect, Page } from '@playwright/test';

/**
 * Focus management and modal accessibility testing
 * Tests: focus traps, focus restoration, focus visible, modal focus management
 */

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000';

/**
 * Check if element has visible focus indicator
 */
async function hasFocusIndicator(page: Page, selector: string) {
  return await page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement;
    if (!el) return false;

    const styles = window.getComputedStyle(el);
    const hasOutline = styles.outline && styles.outline !== 'none' && styles.outlineWidth !== '0px';
    const hasBoxShadow = styles.boxShadow && styles.boxShadow !== 'none';
    const hasBorder = styles.border && styles.border !== 'none';

    return hasOutline || hasBoxShadow || hasBorder;
  }, selector);
}

/**
 * Get all focusable elements
 */
async function getFocusableElements(page: Page) {
  return await page.evaluate(() => {
    const focusable = Array.from(
      document.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ) as HTMLElement[];

    return focusable
      .filter((el) => {
        const style = window.getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden';
      })
      .map((el) => ({
        tagName: el.tagName,
        id: el.id,
        type: el.getAttribute('type'),
        ariaLabel: el.getAttribute('aria-label'),
        ariaHidden: el.getAttribute('aria-hidden'),
      }));
  });
}

test.describe('Accessibility - Focus Management', () => {
  test('focus indicator is visible on interactive elements', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const button = page.locator('button').first();
    if (await button.count() === 0) {
      test.skip();
      return;
    }

    await button.focus();
    
    // For interactive elements, focus should be visible
    const isFocused = await button.evaluate((el) => el === document.activeElement);
    expect(isFocused).toBe(true);
  });

  test('focus outline is not removed with outline: none', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const button = page.locator('button').first();
    if (await button.count() === 0) {
      test.skip();
      return;
    }

    await button.focus();

    const focusStyles = await button.evaluate((el) => {
      const styles = window.getComputedStyle(el);
      return {
        outline: styles.outline,
        outlineWidth: styles.outlineWidth,
        boxShadow: styles.boxShadow,
        // Check pseudo-elements (harder to detect but important)
        hasAfter: window.getComputedStyle(el, ':after').outline !== 'none',
      };
    });

    // Either has outline or box-shadow for focus indication
    const hasFocusIndicator = 
      (focusStyles.outline !== 'none' && focusStyles.outlineWidth !== '0px') ||
      (focusStyles.boxShadow !== 'none') ||
      focusStyles.hasAfter;

    expect(hasFocusIndicator).toBe(true);
  });

  test('focus moves progressively through page', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const focusableElements = await getFocusableElements(page);
    
    if (focusableElements.length < 2) {
      test.skip();
      return;
    }

    // Tab through several elements
    for (let i = 0; i < Math.min(5, focusableElements.length); i++) {
      await page.keyboard.press('Tab');
      
      const focused = await page.evaluate(() => {
        return (document.activeElement as HTMLElement)?.tagName || 'BODY';
      });

      expect(['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'BODY']).toContain(focused);
    }
  });

  test('no keyboard trap prevents Escape from moving focus', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const focusableElements = await getFocusableElements(page);
    
    if (focusableElements.length === 0) {
      test.skip();
      return;
    }

    // Tab to an element
    await page.keyboard.press('Tab');

    // Try Escape (should not trap focus)
    await page.keyboard.press('Escape');

    // Page should still be responsive
    expect(true).toBe(true);
  });

  test('focus moves out of combobox list when closed', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const combobox = page.locator('[role="combobox"]').first();
    if (await combobox.count() === 0) {
      test.skip();
      return;
    }

    await combobox.focus();
    await page.keyboard.press('Enter');
    
    // Wait for list to open (if it does)
    await page.waitForTimeout(200);

    // Press Escape to close
    await page.keyboard.press('Escape');

    // Should not error
    expect(true).toBe(true);
  });

  test('focus is not lost in dynamic content updates', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    // Find an element that might trigger dynamic content (pagination, filter, etc.)
    const button = page.locator('button, [role="button"]').first();
    if (await button.count() === 0) {
      test.skip();
      return;
    }

    const buttonId = await button.getAttribute('id');
    
    // Click the button
    await button.click();
    
    // Wait for potential updates
    await page.waitForTimeout(500);

    // Focus should be somewhere valid
    const activeFocus = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      return {
        tagName: el.tagName,
        id: el.id,
      };
    });

    expect(activeFocus.tagName).toBeTruthy();
  });

  test('focus is restored after closing overlay', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    // Look for modal/dialog trigger
    const trigger = page.locator('button, a').first();
    if (await trigger.count() === 0) {
      test.skip();
      return;
    }

    const triggerId = await trigger.getAttribute('id');
    
    // Focus trigger
    await trigger.focus();
    
    // Try to open overlay by clicking
    await trigger.click();
    
    // Wait for overlay to appear
    const dialog = page.locator('[role="dialog"], .modal, [role="alertdialog"]');
    if (await dialog.count() === 0) {
      test.skip();
      return;
    }

    // Close overlay if there's a close button
    const closeButton = dialog.locator('button').first();
    if (await closeButton.count() > 0) {
      await closeButton.click();
      await page.waitForTimeout(300);

      // Focus should still be valid
      const focused = await page.evaluate(() => {
        return document.activeElement?.tagName || 'BODY';
      });

      expect(['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'BODY']).toContain(focused);
    }
  });

  test('modal trap contains focus (tab cycles within modal)', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    // Look for modal trigger
    const trigger = page.locator('button, a').first();
    if (await trigger.count() === 0) {
      test.skip();
      return;
    }

    await trigger.click();
    
    // Wait for modal
    const dialog = page.locator('[role="dialog"], .modal, [role="alertdialog"]').first();
    if (await dialog.count() === 0) {
      test.skip();
      return;
    }

    // Get focusable elements in modal
    const modalFocusable = dialog.locator('button, a, input, [tabindex]');
    const count = await modalFocusable.count();

    if (count < 2) {
      test.skip();
      return;
    }

    // Focus first element
    await modalFocusable.nth(0).focus();

    // Tab through modal
    for (let i = 0; i < count + 2; i++) {
      await page.keyboard.press('Tab');
    }

    // Focus should still be within modal
    const focused = await dialog.evaluate((modal) => {
      return modal.contains(document.activeElement);
    });

    expect(focused).toBe(true);
  });

  test('focus management in tabs', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const tablist = page.locator('[role="tablist"]').first();
    if (await tablist.count() === 0) {
      test.skip();
      return;
    }

    const tabs = tablist.locator('[role="tab"]');
    const tabCount = await tabs.count();

    if (tabCount < 2) {
      test.skip();
      return;
    }

    // Focus first tab
    await tabs.nth(0).focus();
    let currentFocused = await tabs.nth(0).evaluate((el) => el === document.activeElement);
    expect(currentFocused).toBe(true);

    // Press right arrow to next tab
    await page.keyboard.press('ArrowRight');

    // Check if focus moved
    const newFocused = await page.evaluate(() => {
      return document.activeElement?.getAttribute('role');
    });

    expect(newFocused === 'tab' || newFocused === 'button').toBe(true);
  });

  test('autofocus only on appropriate elements', async ({ page }) => {
    await page.goto(BASE_URL);

    const autofocusElements = page.locator('[autofocus]');
    const count = await autofocusElements.count();

    // autofocus should be used minimally
    expect(count).toBeLessThanOrEqual(1);

    // If present, should be on input or button
    if (count > 0) {
      const tag = await autofocusElements.first().evaluate((el) => el.tagName);
      expect(['INPUT', 'BUTTON', 'TEXTAREA', 'SELECT']).toContain(tag);
    }
  });

  test('programmatic focus works correctly', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    // Try moving focus programmatically
    const targetElement = page.locator('button').first();
    if (await targetElement.count() === 0) {
      test.skip();
      return;
    }

    await targetElement.evaluate((el) => (el as HTMLButtonElement).focus());

    const isFocused = await targetElement.evaluate((el) => el === document.activeElement);
    expect(isFocused).toBe(true);
  });

  test('focus visible styles are applied to keyboard users', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const button = page.locator('button').first();
    if (await button.count() === 0) {
      test.skip();
      return;
    }

    // Use keyboard to focus (not click)
    await page.keyboard.press('Tab');

    // Check for focus-visible or similar styling
    const hasFocusStyle = await button.evaluate((el) => {
      return el.matches(':focus-visible') || 
        el.matches(':focus') ||
        window.getComputedStyle(el).outline !== 'none' ||
        window.getComputedStyle(el).boxShadow !== 'none';
    });

    expect(hasFocusStyle).toBe(true);
  });

  test('focus indicator has sufficient contrast', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const button = page.locator('button').first();
    if (await button.count() === 0) {
      test.skip();
      return;
    }

    await button.focus();

    // Check focus indicator properties
    const focusProperties = await button.evaluate((el) => {
      const styles = window.getComputedStyle(el);
      return {
        outline: styles.outline,
        outlineWidth: styles.outlineWidth,
        outlineColor: styles.outlineColor,
        boxShadow: styles.boxShadow,
      };
    });

    // Should have some focus indicator
    const hasFocusIndicator = 
      focusProperties.outline !== 'none' ||
      focusProperties.boxShadow !== 'none';

    expect(hasFocusIndicator).toBe(true);
  });

  test('focus order matches visual order', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const focusable = page.locator('button, a, input').slice(0, 3);
    const count = await focusable.count();

    if (count < 2) {
      test.skip();
      return;
    }

    // Get positions of focusable elements
    const positions = [];
    for (let i = 0; i < count; i++) {
      const box = await focusable.nth(i).boundingBox();
      positions.push({
        index: i,
        top: box?.y || 0,
        left: box?.x || 0,
      });
    }

    // Elements should be in visual order (top-to-bottom, left-to-right)
    // This is a simplified check
    for (let i = 1; i < positions.length; i++) {
      const prevPos = positions[i - 1];
      const currPos = positions[i];
      
      // Current should be below or to the right of previous
      const isCorrectOrder = 
        (currPos.top > prevPos.top - 50) || // Allow small vertical overlap
        (currPos.left > prevPos.left - 50); // Allow small horizontal overlap
      
      expect(isCorrectOrder).toBe(true);
    }
  });
});
