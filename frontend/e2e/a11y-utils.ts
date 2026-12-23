import { Page } from '@playwright/test';

/**
 * Accessibility testing utilities and helpers
 */

export interface AccessibilityViolation {
  id: string;
  impact: 'critical' | 'serious' | 'moderate' | 'minor';
  description: string;
  nodes: Array<{
    html: string;
    target: string[];
    summary?: string;
  }>;
}

export interface AccessibilityReport {
  timestamp: string;
  url: string;
  violations: AccessibilityViolation[];
  passes: number;
  incomplete: number;
  wcagLevel: string;
  criticalCount: number;
  seriousCount: number;
}

/**
 * Calculate relative luminance of a color
 * Used for contrast ratio calculations
 */
export function getLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    c = c / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/**
 * Calculate WCAG contrast ratio between two colors
 */
export function getContrastRatio(rgb1: [number, number, number], rgb2: [number, number, number]): number {
  const l1 = getLuminance(rgb1[0], rgb1[1], rgb1[2]);
  const l2 = getLuminance(rgb2[0], rgb2[1], rgb2[2]);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Parse CSS color to RGB
 */
export function parseColor(color: string): [number, number, number] | null {
  // Remove whitespace
  color = color.trim();

  // Handle rgb()
  const rgbMatch = color.match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/);
  if (rgbMatch) {
    return [parseInt(rgbMatch[1]), parseInt(rgbMatch[2]), parseInt(rgbMatch[3])];
  }

  // Handle rgba() - ignore alpha
  const rgbaMatch = color.match(/rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,/);
  if (rgbaMatch) {
    return [parseInt(rgbaMatch[1]), parseInt(rgbaMatch[2]), parseInt(rgbaMatch[3])];
  }

  // Handle hex colors
  const hexMatch = color.match(/#?([a-f\d]{6})/i);
  if (hexMatch) {
    const hex = hexMatch[1];
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }

  // Handle named colors (common ones)
  const namedColors: Record<string, [number, number, number]> = {
    white: [255, 255, 255],
    black: [0, 0, 0],
    red: [255, 0, 0],
    green: [0, 128, 0],
    blue: [0, 0, 255],
    gray: [128, 128, 128],
    grey: [128, 128, 128],
    lightgray: [211, 211, 211],
    lightgrey: [211, 211, 211],
  };

  if (namedColors[color.toLowerCase()]) {
    return namedColors[color.toLowerCase()];
  }

  return null;
}

/**
 * Check if contrast ratio meets WCAG AA standards
 * AA: 4.5:1 for normal text, 3:1 for large text
 * AAA: 7:1 for normal text, 4.5:1 for large text
 */
export function meetsWCAGAA(contrastRatio: number, isLargeText = false): boolean {
  return isLargeText ? contrastRatio >= 3 : contrastRatio >= 4.5;
}

export function meetsWCAGAAA(contrastRatio: number, isLargeText = false): boolean {
  return isLargeText ? contrastRatio >= 4.5 : contrastRatio >= 7;
}

/**
 * Get semantic role of element
 */
export async function getSemanticRole(page: Page, selector: string): Promise<string | null> {
  return await page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement;
    if (!el) return null;

    // Explicit role
    const role = el.getAttribute('role');
    if (role) return role;

    // Implicit role based on tag name
    const tagName = el.tagName.toLowerCase();
    const implicitRoles: Record<string, string> = {
      a: 'link',
      button: 'button',
      input: 'textbox',
      img: 'img',
      h1: 'heading',
      h2: 'heading',
      h3: 'heading',
      h4: 'heading',
      h5: 'heading',
      h6: 'heading',
      ul: 'list',
      ol: 'list',
      li: 'listitem',
      nav: 'navigation',
      main: 'main',
      header: 'banner',
      footer: 'contentinfo',
      form: 'form',
      table: 'table',
    };

    return implicitRoles[tagName] || null;
  }, selector);
}

/**
 * Check if element is visible to users
 */
export async function isElementVisible(page: Page, selector: string): Promise<boolean> {
  return await page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement;
    if (!el) return false;

    const style = window.getComputedStyle(el);
    const isHidden =
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.opacity === '0' ||
      el.getAttribute('aria-hidden') === 'true';

    if (isHidden) return false;

    // Check if actually in viewport or document
    const rect = el.getBoundingClientRect();
    return rect.height > 0 && rect.width > 0;
  }, selector);
}

/**
 * Get accessible name of element (computed according to ARIA spec)
 */
export async function getAccessibleName(page: Page, selector: string): Promise<string | null> {
  return await page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement;
    if (!el) return null;

    // 1. aria-label
    const ariaLabel = el.getAttribute('aria-label');
    if (ariaLabel && ariaLabel.trim()) return ariaLabel;

    // 2. aria-labelledby
    const ariaLabelledBy = el.getAttribute('aria-labelledby');
    if (ariaLabelledBy) {
      const labeller = document.getElementById(ariaLabelledBy);
      if (labeller) return labeller.textContent?.trim() || null;
    }

    // 3. Text content
    if (el.tagName === 'BUTTON' || el.tagName === 'A') {
      const text = el.textContent?.trim();
      if (text) return text;
    }

    // 4. For inputs, check associated label
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') {
      const id = el.id;
      if (id) {
        const label = document.querySelector(`label[for="${id}"]`);
        if (label) return label.textContent?.trim() || null;
      }
      return el.getAttribute('placeholder') || el.getAttribute('title') || null;
    }

    // 5. Title attribute
    return el.getAttribute('title') || null;
  }, selector);
}

/**
 * Get all focusable elements on page
 */
export async function getFocusableElements(page: Page): Promise<
  Array<{
    selector: string;
    visible: boolean;
    accessible: boolean;
  }>
> {
  return await page.evaluate(() => {
    const focusableSelector =
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const elements = Array.from(document.querySelectorAll(focusableSelector)) as HTMLElement[];

    return elements.map((el) => {
      const style = window.getComputedStyle(el);
      const isVisible = style.display !== 'none' && style.visibility !== 'hidden';
      const isAccessible = el.getAttribute('aria-hidden') !== 'true';

      return {
        selector: el.id || el.tagName,
        visible: isVisible,
        accessible: isAccessible,
      };
    });
  });
}

/**
 * Generate accessibility report summary
 */
export function generateReportSummary(report: AccessibilityReport): string {
  const lines = [
    '=== Accessibility Report ===',
    `URL: ${report.url}`,
    `Timestamp: ${report.timestamp}`,
    `WCAG Level: ${report.wcagLevel}`,
    '',
    'Issues Found:',
    `  Critical: ${report.criticalCount}`,
    `  Serious: ${report.seriousCount}`,
    `  Total Violations: ${report.violations.length}`,
    `  Checks Passed: ${report.passes}`,
    `  Incomplete: ${report.incomplete}`,
    '',
  ];

  if (report.violations.length > 0) {
    lines.push('Top Issues:');
    report.violations.slice(0, 10).forEach((v) => {
      lines.push(`  [${v.impact.toUpperCase()}] ${v.id}: ${v.description}`);
      if (v.nodes.length > 0) {
        lines.push(`    Affects: ${v.nodes.length} element(s)`);
      }
    });
  }

  return lines.join('\n');
}

/**
 * Export report to JSON
 */
export function exportReportJSON(report: AccessibilityReport): string {
  return JSON.stringify(report, null, 2);
}

/**
 * Export report to HTML
 */
export function exportReportHTML(report: AccessibilityReport): string {
  const violations = report.violations
    .map(
      (v) =>
        `
    <tr>
      <td>${v.id}</td>
      <td>${v.impact}</td>
      <td>${v.description}</td>
      <td>${v.nodes.length}</td>
    </tr>
  `
    )
    .join('');

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Accessibility Report</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 20px; }
    .summary { background: #f5f5f5; padding: 15px; border-radius: 5px; margin-bottom: 20px; }
    .critical { color: #d32f2f; }
    .serious { color: #f57c00; }
    table { border-collapse: collapse; width: 100%; margin-bottom: 20px; }
    th, td { border: 1px solid #ddd; padding: 10px; text-align: left; }
    th { background-color: #f5f5f5; }
  </style>
</head>
<body>
  <h1>Accessibility Audit Report</h1>
  
  <div class="summary">
    <p><strong>URL:</strong> ${report.url}</p>
    <p><strong>Generated:</strong> ${report.timestamp}</p>
    <p><strong>WCAG Level:</strong> ${report.wcagLevel}</p>
  </div>

  <h2>Results</h2>
  <p class="critical"><strong>Critical Issues:</strong> ${report.criticalCount}</p>
  <p class="serious"><strong>Serious Issues:</strong> ${report.seriousCount}</p>
  <p><strong>Total Violations:</strong> ${report.violations.length}</p>
  <p><strong>Checks Passed:</strong> ${report.passes}</p>

  <h2>Issues</h2>
  <table>
    <thead>
      <tr>
        <th>Issue ID</th>
        <th>Impact</th>
        <th>Description</th>
        <th>Affected Elements</th>
      </tr>
    </thead>
    <tbody>
      ${violations}
    </tbody>
  </table>
</body>
</html>
`;
}

/**
 * Wait for accessible content to load
 */
export async function waitForAccessibleContent(page: Page, selector: string, timeout = 5000): Promise<boolean> {
  try {
    await page.waitForSelector(selector, { timeout });
    return await isElementVisible(page, selector);
  } catch {
    return false;
  }
}

/**
 * Inject accessibility testing helpers into page
 */
export async function injectA11yHelpers(page: Page): Promise<void> {
  await page.evaluate(() => {
    // Store a11y testing utilities on window for debugging
    (window as any).__a11y = {
      // Count violations by severity
      countIssues: () => {
        const issues = {
          critical: 0,
          serious: 0,
          moderate: 0,
          minor: 0,
        };
        // This would be populated by axe-core when running
        return issues;
      },
      // Find elements with no accessible name
      findNoNameElements: () => {
        const selector = 'button, a, [role="button"]';
        return Array.from(document.querySelectorAll(selector)).filter((el) => {
          const text = (el as HTMLElement).textContent?.trim();
          const ariaLabel = (el as HTMLElement).getAttribute('aria-label');
          return !text && !ariaLabel;
        });
      },
      // Find elements with poor contrast
      findPoorContrast: () => {
        const elements = Array.from(document.querySelectorAll('*'));
        return elements.filter((el) => {
          const style = window.getComputedStyle(el);
          // Simple check - look for very faint text
          const opacity = parseFloat(style.opacity);
          return opacity < 0.5;
        });
      },
      // Check focus visible support
      supportsFocusVisible: () => {
        try {
          document.querySelector(':focus-visible');
          return true;
        } catch {
          return false;
        }
      },
    };
  });
}
