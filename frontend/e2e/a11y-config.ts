/**
 * Accessibility testing configuration and constants
 */

export const A11Y_CONFIG = {
  /**
   * Base URL for testing (from env or default)
   */
  baseUrl: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000',

  /**
   * Timeout for accessibility scans (ms)
   */
  scanTimeout: 30000,

  /**
   * Timeout for page loads (ms)
   */
  pageLoadTimeout: 10000,

  /**
   * Timeout for dynamic content updates (ms)
   */
  dynamicContentTimeout: 2000,

  /**
   * Pages to test in full audit
   */
  pagesToTest: [
    '/',
    // Add more pages as needed
    // '/about',
    // '/contact',
    // '/markets',
    // '/bet',
  ],

  /**
   * WCAG 2.1 Standards
   */
  wcag: {
    level: 'AA',
    version: '2.1',
  },

  /**
   * Contrast ratio requirements
   */
  contrast: {
    normalTextAA: 4.5,
    largeTextAA: 3,
    normalTextAAA: 7,
    largeTextAAA: 4.5,
    largeTextMinSize: 18, // pt
    largeTextMinSizeBold: 14, // pt
  },

  /**
   * Keyboard shortcuts to test
   */
  keyboardShortcuts: {
    tabNext: 'Tab',
    tabPrevious: 'Shift+Tab',
    enter: 'Enter',
    space: ' ',
    escape: 'Escape',
    arrowRight: 'ArrowRight',
    arrowLeft: 'ArrowLeft',
    arrowDown: 'ArrowDown',
    arrowUp: 'ArrowUp',
    home: 'Home',
    end: 'End',
  },

  /**
   * Common selectors for testing
   */
  selectors: {
    focusableElements: 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    buttons: 'button, [role="button"]',
    links: 'a[href]',
    inputs: 'input, textarea, select',
    images: 'img',
    headings: 'h1, h2, h3, h4, h5, h6',
    lists: 'ul, ol, [role="list"]',
    listItems: 'li, [role="listitem"]',
    forms: 'form',
    labels: 'label',
    landmarks: 'header, nav, main, footer, [role="banner"], [role="navigation"], [role="main"], [role="contentinfo"]',
    dialogs: '[role="dialog"], [role="alertdialog"], .modal',
    tabs: '[role="tablist"]',
    menus: '[role="menu"], [role="menubar"]',
    alerts: '[role="alert"]',
    liveRegions: '[aria-live]',
  },

  /**
   * Violation severity thresholds
   */
  violations: {
    critical: {
      max: 0, // Zero tolerance
      description: 'Complete accessibility blocker',
    },
    serious: {
      max: 0, // Try to reach zero
      description: 'Major accessibility issue',
    },
    moderate: {
      max: null, // No hard limit, but should be tracked
      description: 'Noticeable impact on users',
    },
    minor: {
      max: null, // No hard limit
      description: 'Low impact issue',
    },
  },

  /**
   * Rules to focus on (disable others if needed)
   */
  enabledRules: [
    // Automated checks
    'color-contrast',
    'image-alt',
    'label',
    'button-name',
    'link-name',
    'heading-order',
    'list',
    'listitem',
    'aria-valid-attr',
    'aria-required-attr',
    'aria-required-parent',
    'aria-required-children',
    'valid-aria-role',
    'input-button-name',
    'form-field-multiple-labels',
    'duplicate-id',
    'duplicate-id-aria',
    'aria-hidden-body',
  ],

  /**
   * Rules to skip (manual review or known false positives)
   */
  disabledRules: [
    // Add rules that cause false positives or require manual review
    // 'touch-target-size', // Manual verification needed
    // 'region', // May not apply to all pages
  ],

  /**
   * Report generation settings
   */
  reporting: {
    outputDir: './a11y-reports',
    formats: ['json', 'html', 'txt'],
    includeTimestamp: true,
    maxViolationsToReport: 20,
  },

  /**
   * Test environment settings
   */
  environment: {
    headless: true,
    slowMo: 0, // Increase for debugging
    viewport: {
      width: 1280,
      height: 720,
    },
    // Test mobile viewport
    mobileViewport: {
      width: 375,
      height: 667,
    },
  },

  /**
   * Performance settings
   */
  performance: {
    maxParallelTests: 1, // Sequential for reliability
    timeout: 30000,
    retries: 0,
  },
};

/**
 * Get axe-core configuration for specific test type
 */
export function getAxeConfig(testType: 'full' | 'core' | 'wcag' = 'full') {
  const baseConfig = {
    rules: undefined as any,
  };

  switch (testType) {
    case 'wcag':
      return {
        ...baseConfig,
        runOnly: {
          type: 'tag',
          values: ['wcag2a', 'wcag2aa'],
        },
      };

    case 'core':
      return {
        ...baseConfig,
        runOnly: {
          type: 'rules',
          values: A11Y_CONFIG.enabledRules,
        },
      };

    default:
      return baseConfig;
  }
}

/**
 * Color accessibility constants
 */
export const COLORS = {
  wcagAAPasses: {
    whiteBlack: { ratio: 21, text: 'white on black' },
    blackWhite: { ratio: 21, text: 'black on white' },
    darkGrayWhite: { ratio: 7, text: 'dark gray on white' },
    mediumGrayWhite: { ratio: 4.5, text: 'medium gray on white' },
  },
  wcagAAFails: {
    lightGrayWhite: { ratio: 3, text: 'light gray on white' },
    grayGray: { ratio: 1, text: 'gray on gray' },
  },
};

/**
 * Accessibility standards reference
 */
export const WCAG_STANDARDS = {
  'perceivable': {
    '1.1': 'Text Alternatives',
    '1.3': 'Adaptable',
    '1.4': 'Distinguishable',
  },
  'operable': {
    '2.1': 'Keyboard Accessible',
    '2.2': 'Enough Time',
    '2.3': 'Seizures',
    '2.4': 'Navigable',
    '2.5': 'Input Modalities',
  },
  'understandable': {
    '3.1': 'Readable',
    '3.2': 'Predictable',
    '3.3': 'Input Assistance',
  },
  'robust': {
    '4.1': 'Compatible',
  },
};

/**
 * Common accessibility testing patterns
 */
export const A11Y_PATTERNS = {
  /**
   * Modal dialog pattern
   */
  modalDialog: {
    ariaRole: 'dialog',
    ariaLabel: true,
    focusTrap: true,
    focusRestore: true,
    escapeCloses: true,
  },

  /**
   * Tab panel pattern
   */
  tabPanel: {
    tablistRole: 'tablist',
    tabRole: 'tab',
    tabpanelRole: 'tabpanel',
    ariaSelected: true,
    ariaControls: true,
    keyboardNavigation: ['ArrowRight', 'ArrowLeft', 'Home', 'End'],
  },

  /**
   * Menu pattern
   */
  menu: {
    menuRole: 'menu',
    menuitemRole: 'menuitem',
    focusManagement: true,
    keyboardNavigation: ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', 'Escape'],
  },

  /**
   * Button pattern
   */
  button: {
    accessibleName: true,
    keyboardActivation: ['Enter', 'Space'],
    focusIndicator: true,
  },

  /**
   * Form field pattern
   */
  formField: {
    labelAssociated: true,
    errorMessages: true,
    requiredIndicated: true,
    helpText: true,
  },

  /**
   * Link pattern
   */
  link: {
    accessibleName: true,
    purposeInContext: true,
    focusIndicator: true,
  },

  /**
   * Image pattern
   */
  image: {
    altText: true,
    decorativeMarked: true,
    complexImageDescription: true,
  },
};

/**
 * Accessibility issue severity levels
 */
export const ISSUE_SEVERITY = {
  CRITICAL: {
    level: 'critical',
    priority: 1,
    action: 'Must fix before release',
    maxAllowed: 0,
  },
  SERIOUS: {
    level: 'serious',
    priority: 2,
    action: 'Fix urgently',
    maxAllowed: 0,
  },
  MODERATE: {
    level: 'moderate',
    priority: 3,
    action: 'Fix soon',
    maxAllowed: null,
  },
  MINOR: {
    level: 'minor',
    priority: 4,
    action: 'Consider fixing',
    maxAllowed: null,
  },
};

/**
 * Accessibility test report structure
 */
export const REPORT_TEMPLATE = {
  summary: {
    url: '',
    timestamp: '',
    wcagLevel: 'AA',
    complianceStatus: 'PASS',
  },
  metrics: {
    totalViolations: 0,
    criticalIssues: 0,
    seriousIssues: 0,
    moderateIssues: 0,
    minorIssues: 0,
    checksRun: 0,
    checksPassed: 0,
    focusableElements: 0,
    visibleFocusableElements: 0,
    accessibilityScore: 100,
  },
  issues: [] as any[],
  passedChecks: [] as string[],
  recommendations: [] as string[],
};
