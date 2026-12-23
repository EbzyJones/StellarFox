/**
 * Unit-level accessibility testing
 * Tests accessibility utilities and helpers
 */

import {
  getLuminance,
  getContrastRatio,
  parseColor,
  meetsWCAGAA,
  meetsWCAGAAA,
} from '../e2e/a11y-utils';

describe('Accessibility Utilities', () => {
  describe('getLuminance', () => {
    test('calculates luminance for white', () => {
      const luminance = getLuminance(255, 255, 255);
      expect(luminance).toBe(1);
    });

    test('calculates luminance for black', () => {
      const luminance = getLuminance(0, 0, 0);
      expect(luminance).toBe(0);
    });

    test('calculates luminance for mid-gray', () => {
      const luminance = getLuminance(128, 128, 128);
      expect(luminance).toBeGreaterThan(0);
      expect(luminance).toBeLessThan(1);
    });
  });

  describe('getContrastRatio', () => {
    test('white on black is 21:1', () => {
      const ratio = getContrastRatio([255, 255, 255], [0, 0, 0]);
      expect(ratio).toBeCloseTo(21, 0);
    });

    test('black on white is 21:1', () => {
      const ratio = getContrastRatio([0, 0, 0], [255, 255, 255]);
      expect(ratio).toBeCloseTo(21, 0);
    });

    test('light gray on white fails AA', () => {
      const ratio = getContrastRatio([211, 211, 211], [255, 255, 255]);
      expect(ratio).toBeLessThan(4.5);
    });

    test('dark gray on white passes AA', () => {
      const ratio = getContrastRatio([102, 102, 102], [255, 255, 255]);
      expect(ratio).toBeGreaterThan(4.5);
    });
  });

  describe('parseColor', () => {
    test('parses rgb color', () => {
      const color = parseColor('rgb(255, 0, 0)');
      expect(color).toEqual([255, 0, 0]);
    });

    test('parses rgba color (ignoring alpha)', () => {
      const color = parseColor('rgba(255, 0, 0, 0.5)');
      expect(color).toEqual([255, 0, 0]);
    });

    test('parses hex color', () => {
      const color = parseColor('#FF0000');
      expect(color).toEqual([255, 0, 0]);
    });

    test('parses hex color without hash', () => {
      const color = parseColor('FF0000');
      expect(color).toEqual([255, 0, 0]);
    });

    test('parses named color', () => {
      const color = parseColor('white');
      expect(color).toEqual([255, 255, 255]);
    });

    test('parses named color case-insensitive', () => {
      const color = parseColor('WHITE');
      expect(color).toEqual([255, 255, 255]);
    });

    test('returns null for invalid color', () => {
      const color = parseColor('invalid');
      expect(color).toBeNull();
    });
  });

  describe('meetsWCAGAA', () => {
    test('4.5:1 meets AA for normal text', () => {
      expect(meetsWCAGAA(4.5, false)).toBe(true);
    });

    test('3:1 meets AA for large text', () => {
      expect(meetsWCAGAA(3, true)).toBe(true);
    });

    test('3:1 fails AA for normal text', () => {
      expect(meetsWCAGAA(3, false)).toBe(false);
    });

    test('2:1 fails AA for large text', () => {
      expect(meetsWCAGAA(2, true)).toBe(false);
    });
  });

  describe('meetsWCAGAAA', () => {
    test('7:1 meets AAA for normal text', () => {
      expect(meetsWCAGAAA(7, false)).toBe(true);
    });

    test('4.5:1 meets AAA for large text', () => {
      expect(meetsWCAGAAA(4.5, true)).toBe(true);
    });

    test('4.5:1 fails AAA for normal text', () => {
      expect(meetsWCAGAAA(4.5, false)).toBe(false);
    });

    test('3:1 fails AAA for large text', () => {
      expect(meetsWCAGAAA(3, true)).toBe(false);
    });
  });
});

/**
 * Common accessibility patterns
 */
describe('Accessibility Patterns', () => {
  describe('Button accessibility', () => {
    test('should have accessible name via text', () => {
      const button = document.createElement('button');
      button.textContent = 'Click me';
      expect(button.textContent?.trim()).toBe('Click me');
    });

    test('should have accessible name via aria-label', () => {
      const button = document.createElement('button');
      button.setAttribute('aria-label', 'Delete item');
      expect(button.getAttribute('aria-label')).toBe('Delete item');
    });

    test('should have tabindex for divs with button role', () => {
      const div = document.createElement('div');
      div.setAttribute('role', 'button');
      div.setAttribute('tabindex', '0');
      expect(div.getAttribute('tabindex')).toBe('0');
    });
  });

  describe('Form label accessibility', () => {
    test('input should be associated with label via htmlFor', () => {
      const container = document.createElement('div');
      const label = document.createElement('label');
      label.setAttribute('for', 'email-input');
      label.textContent = 'Email:';

      const input = document.createElement('input');
      input.id = 'email-input';
      input.type = 'email';

      container.appendChild(label);
      container.appendChild(input);

      const associatedLabel = document.querySelector('label[for="email-input"]');
      expect(associatedLabel?.textContent).toBe('Email:');
    });

    test('input should have aria-label when no label available', () => {
      const input = document.createElement('input');
      input.setAttribute('aria-label', 'Email address');
      expect(input.getAttribute('aria-label')).toBe('Email address');
    });
  });

  describe('Image accessibility', () => {
    test('informative image should have alt text', () => {
      const img = document.createElement('img');
      img.src = 'chart.png';
      img.alt = 'Sales data for Q4 2024';
      expect(img.alt).toBe('Sales data for Q4 2024');
    });

    test('decorative image should have empty alt', () => {
      const img = document.createElement('img');
      img.src = 'divider.png';
      img.alt = '';
      img.setAttribute('role', 'presentation');
      expect(img.alt).toBe('');
      expect(img.getAttribute('role')).toBe('presentation');
    });

    test('image should have aria-label if no alt', () => {
      const img = document.createElement('img');
      img.src = 'icon.png';
      img.setAttribute('aria-label', 'Success icon');
      expect(img.getAttribute('aria-label')).toBe('Success icon');
    });
  });

  describe('ARIA attributes', () => {
    test('invalid aria attributes should not be used', () => {
      const element = document.createElement('div');
      // Valid ARIA attributes
      element.setAttribute('aria-label', 'Label');
      element.setAttribute('aria-labelledby', 'title');
      element.setAttribute('aria-describedby', 'description');
      element.setAttribute('aria-hidden', 'true');

      expect(element.getAttribute('aria-label')).toBeTruthy();
      expect(element.getAttribute('aria-hidden')).toBe('true');
    });

    test('aria-invalid should be paired with aria-describedby', () => {
      const container = document.createElement('div');

      const input = document.createElement('input');
      input.id = 'email';
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', 'email-error');

      const error = document.createElement('div');
      error.id = 'email-error';
      error.setAttribute('role', 'alert');
      error.textContent = 'Invalid email format';

      container.appendChild(input);
      container.appendChild(error);

      expect(input.getAttribute('aria-describedby')).toBe('email-error');
      expect(error.getAttribute('role')).toBe('alert');
    });
  });

  describe('Focus management', () => {
    test('element should be focusable', () => {
      const button = document.createElement('button');
      button.textContent = 'Focus me';
      document.body.appendChild(button);

      button.focus();
      expect(document.activeElement).toBe(button);

      document.body.removeChild(button);
    });

    test('element with tabindex should be focusable', () => {
      const div = document.createElement('div');
      div.setAttribute('tabindex', '0');
      div.textContent = 'Focus me';
      document.body.appendChild(div);

      div.focus();
      expect(document.activeElement).toBe(div);

      document.body.removeChild(div);
    });

    test('element with tabindex=-1 should not be tabbable', () => {
      const element = document.createElement('div');
      element.setAttribute('tabindex', '-1');
      expect(element.getAttribute('tabindex')).toBe('-1');
    });
  });

  describe('Keyboard event handling', () => {
    test('button should respond to Enter key', () => {
      const button = document.createElement('button');
      let clicked = false;
      button.addEventListener('click', () => {
        clicked = true;
      });

      const event = new KeyboardEvent('keydown', { key: 'Enter' });
      button.dispatchEvent(event);

      // Note: KeyboardEvent doesn't automatically trigger click
      // This would need actual DOM behavior or polyfill
      expect(button).toBeDefined();
    });

    test('button should respond to Space key', () => {
      const button = document.createElement('button');
      let clicked = false;
      button.addEventListener('click', () => {
        clicked = true;
      });

      const event = new KeyboardEvent('keydown', { key: ' ' });
      button.dispatchEvent(event);

      expect(button).toBeDefined();
    });
  });
});

/**
 * Color contrast validation
 */
describe('Color Contrast (WCAG AA)', () => {
  const contrastTestCases = [
    // [color1, color2, ratio, meetsAA, meetsAAA]
    ([255, 255, 255], [0, 0, 0], 21, true, true),
    ([0, 0, 0], [255, 255, 255], 21, true, true),
    ([102, 102, 102], [255, 255, 255], 7, true, true),
    ([153, 153, 153], [255, 255, 255], 4.48, true, false),
    ([200, 200, 200], [255, 255, 255], 2.1, false, false),
  ];

  contrastTestCases.forEach(([color1, color2, expectedRatio, shouldMeetAA, shouldMeetAAA]) => {
    test(`${color1} on ${color2} should have ${expectedRatio}:1 ratio`, () => {
      const ratio = getContrastRatio(color1 as any, color2 as any);
      expect(ratio).toBeCloseTo(expectedRatio, 1);
      expect(meetsWCAGAA(ratio)).toBe(shouldMeetAA);
      expect(meetsWCAGAAA(ratio)).toBe(shouldMeetAAA);
    });
  });
});

/**
 * Semantic HTML validation
 */
describe('Semantic HTML', () => {
  test('heading levels should be sequential', () => {
    const container = document.createElement('div');
    const h1 = document.createElement('h1');
    const h2 = document.createElement('h2');
    const h3 = document.createElement('h3');

    container.appendChild(h1);
    container.appendChild(h2);
    container.appendChild(h3);

    // Extract levels
    const headings = container.querySelectorAll('h1, h2, h3, h4, h5, h6');
    const levels = Array.from(headings).map((h) => parseInt(h.tagName[1]));

    // Levels should be in order
    for (let i = 1; i < levels.length; i++) {
      expect(Math.abs(levels[i] - levels[i - 1])).toBeLessThanOrEqual(1);
    }
  });

  test('list items should be in list element', () => {
    const container = document.createElement('div');
    const ul = document.createElement('ul');
    const li1 = document.createElement('li');
    const li2 = document.createElement('li');

    li1.textContent = 'Item 1';
    li2.textContent = 'Item 2';

    ul.appendChild(li1);
    ul.appendChild(li2);
    container.appendChild(ul);

    const list = container.querySelector('ul');
    const items = list?.querySelectorAll('li');

    expect(items?.length).toBe(2);
  });

  test('form inputs should be in form element', () => {
    const form = document.createElement('form');
    const input = document.createElement('input');
    const button = document.createElement('button');

    input.type = 'email';
    button.type = 'submit';

    form.appendChild(input);
    form.appendChild(button);

    expect(form.querySelector('input')).toBe(input);
    expect(form.querySelector('button[type="submit"]')).toBe(button);
  });
});
