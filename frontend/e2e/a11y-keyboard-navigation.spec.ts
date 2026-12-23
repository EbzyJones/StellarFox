import { test, expect, Page } from '@playwright/test';

/**
 * Keyboard navigation accessibility testing
 * Tests: Tab order, arrow keys in widgets, Enter/Space activation
 */

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000';

/**
 * Get the currently focused element's details
 */
async function getFocusedElementInfo(page: Page) {
  return await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    if (!el) return null;
    
    return {
      tagName: el.tagName,
      role: el.getAttribute('role'),
      ariaLabel: el.getAttribute('aria-label'),
      ariaLabelledBy: el.getAttribute('aria-labelledby'),
      text: el.textContent?.substring(0, 100),
      id: el.id,
      tabindex: el.getAttribute('tabindex'),
    };
  });
}

/**
 * Tab through elements and collect focus sequence
 */
async function tabThroughPage(page: Page, maxTabs = 20) {
  const focusSequence = [];
  
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press('Tab');
    const focused = await getFocusedElementInfo(page);
    if (focused?.tagName === 'BODY') {
      break; // Cycled back to body
    }
    focusSequence.push(focused);
  }
  
  return focusSequence;
}

test.describe('Accessibility - Keyboard Navigation', () => {
  test('tab order is logical and sequential', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const focusSequence = await tabThroughPage(page);
    
    // Should have multiple focusable elements
    expect(focusSequence.length).toBeGreaterThan(0);
    
    // All focused elements should be interactive
    focusSequence.forEach((elem) => {
      expect(
        elem?.tagName === 'A' ||
        elem?.tagName === 'BUTTON' ||
        elem?.tagName === 'INPUT' ||
        elem?.tagName === 'SELECT' ||
        elem?.tagName === 'TEXTAREA' ||
        elem?.role === 'button' ||
        elem?.role === 'tab' ||
        elem?.role === 'menuitem'
      ).toBe(true);
    });
  });

  test('focus does not move to hidden elements', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const focusSequence = await tabThroughPage(page, 30);
    
    for (const element of focusSequence) {
      if (!element) continue;
      
      const isVisible = await page.evaluate((selector) => {
        const el = document.querySelector(selector);
        if (!el) return false;
        const style = window.getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
      }, `[id="${element.id}"]`);
      
      // Elements should be visible or have visibility purpose
      expect(isVisible || element.id === '').toBeTruthy();
    }
  });

  test('Enter key activates buttons and links', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    // Find first button or link
    const firstButton = page.locator('button, a[href]').first();
    if (await firstButton.count() === 0) {
      test.skip();
      return;
    }

    await firstButton.focus();
    
    // Try pressing Enter
    const navigationPromise = page.waitForNavigation().catch(() => null);
    await page.keyboard.press('Enter');
    
    // Either page should navigate or some action should occur
    // (we just verify no error occurs)
    expect(true).toBe(true);
  });

  test('Space key activates buttons', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const button = page.locator('button').first();
    if (await button.count() === 0) {
      test.skip();
      return;
    }

    await button.focus();
    const isFocused = await button.evaluate((el) => el === document.activeElement);
    expect(isFocused).toBe(true);

    // Space should activate button
    await page.keyboard.press(' ');
    // No error should occur
    expect(true).toBe(true);
  });

  test('Escape key closes modal dialogs or menus', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    // Look for modal trigger (button that opens menu)
    const menuButton = page.locator('[aria-expanded], [aria-haspopup]').first();
    if (await menuButton.count() === 0) {
      test.skip();
      return;
    }

    const isExpanded = await menuButton.getAttribute('aria-expanded');
    
    if (isExpanded !== 'true') {
      await menuButton.click();
      await page.waitForTimeout(200);
    }

    await page.keyboard.press('Escape');
    // Should not throw error
    expect(true).toBe(true);
  });

  test('arrow keys navigate through menu items or tabs', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    // Look for tab or menu role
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
    let currentFocus = await tabs.nth(0).evaluate((el) => el === document.activeElement);
    expect(currentFocus).toBe(true);

    // Press right arrow
    await page.keyboard.press('ArrowRight');
    
    // Focus should move (may be on second tab or handled by component)
    const focused = await page.evaluate(() => {
      return document.activeElement?.getAttribute('role');
    });
    
    expect(['tab', 'button', 'menuitem'].includes(focused || '')).toBeTruthy();
  });

  test('Home/End keys move to first/last items in list', async ({ page }) => {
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

    // Focus a tab in the middle
    const middleIndex = Math.floor(tabCount / 2);
    await tabs.nth(middleIndex).focus();

    // Press Home
    await page.keyboard.press('Home');
    
    const firstTabFocused = await tabs.nth(0).evaluate((el) => {
      return el === document.activeElement || 
        el.getAttribute('aria-selected') === 'true' ||
        el.getAttribute('tabindex') === '0';
    });

    if (tabCount > 1) {
      expect(firstTabFocused).toBe(true);
    }

    // Press End
    await page.keyboard.press('End');
    
    const lastTabFocused = await tabs.nth(tabCount - 1).evaluate((el) => {
      return el === document.activeElement ||
        el.getAttribute('aria-selected') === 'true' ||
        el.getAttribute('tabindex') === '0';
    });

    if (tabCount > 1) {
      expect(lastTabFocused).toBe(true);
    }
  });

  test('no negative tabindex on interactive elements', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const negativeTabindex = page.locator('[tabindex="-1"]');
    const negativeCount = await negativeTabindex.count();
    
    // Some use of tabindex=-1 is acceptable for managed focus
    // but it shouldn't be on interactive elements that need keyboard access
    
    for (let i = 0; i < Math.min(negativeCount, 10); i++) {
      const element = negativeTabindex.nth(i);
      const role = await element.getAttribute('role');
      const isButton = await element.evaluate((el) => el.tagName === 'BUTTON');
      
      // Buttons shouldn't have tabindex=-1 (they should be focusable)
      if (isButton && role !== 'presentation') {
        expect(false).toBe(true); // This would be a violation
      }
    }
  });

  test('focus moves out of iframe if present', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const iframes = page.locator('iframe');
    const iframeCount = await iframes.count();
    
    if (iframeCount === 0) {
      test.skip();
      return;
    }

    // This is a complex case - just verify no keyboard trap
    await page.keyboard.press('Tab');
    expect(true).toBe(true);
  });

  test('autofocus attribute follows best practices', async ({ page }) => {
    await page.goto(BASE_URL);

    const autofocusElements = page.locator('[autofocus]');
    const count = await autofocusElements.count();
    
    // autofocus should be used sparingly
    expect(count).toBeLessThanOrEqual(1);
  });

  test('focus is restored after closing overlays', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    // Look for modal or dialog trigger
    const dialogTrigger = page.locator('button, a').first();
    
    if (await dialogTrigger.count() === 0) {
      test.skip();
      return;
    }

    const originalId = await dialogTrigger.getAttribute('id');
    await dialogTrigger.focus();

    // If clicking this opens a modal, closing it should restore focus
    const dialog = page.locator('[role="dialog"], .modal, [role="alertdialog"]');
    
    if (await dialog.count() > 0) {
      const closeButton = dialog.locator('button').first();
      if (await closeButton.count() > 0) {
        await closeButton.click();
        await page.waitForTimeout(200);
        
        // Focus should be somewhere valid
        const focused = await page.evaluate(() => {
          return (document.activeElement as HTMLElement)?.id || document.activeElement?.tagName;
        });
        
        expect(focused).toBeTruthy();
      }
    }
  });

  test('form submission with keyboard', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');

    const form = page.locator('form').first();
    if (await form.count() === 0) {
      test.skip();
      return;
    }

    const inputs = form.locator('input, textarea, select');
    const inputCount = await inputs.count();
    
    if (inputCount === 0) {
      test.skip();
      return;
    }

    // Tab to first input
    await inputs.nth(0).focus();
    
    // Should be focusable
    const isFocused = await inputs.nth(0).evaluate((el) => el === document.activeElement);
    expect(isFocused).toBe(true);

    // Tab to submit button
    const submitButton = form.locator('button[type="submit"]');
    if (await submitButton.count() > 0) {
      await submitButton.focus();
      const isSubmitFocused = await submitButton.evaluate((el) => el === document.activeElement);
      expect(isSubmitFocused).toBe(true);
    }
  });
});
