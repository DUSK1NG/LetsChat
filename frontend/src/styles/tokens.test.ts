import { describe, expect, it } from 'vitest';

import css from './tokens.css?raw';

const block = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  return css.slice(start, css.indexOf('\n}', start));
};
const hexVars = (text: string) => Object.fromEntries([...text.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2]]));
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// Colours that set small body text (text-small hints, statuses, names) must meet WCAG AA 4.5:1
// on the page and on the sidebar, in both themes.
const TEXT_TOKENS = ['text', 'text-2', 'text-3', 'accent-text', 'danger-text', 'warning'];

describe('text colour tokens', () => {
  for (const [theme, selector] of [['light', ':root'], ['dark', "html[data-theme='dark']"]] as const) {
    it(`reach AA on the ${theme} page and sidebar`, () => {
      const light = hexVars(block(':root'));
      const vars = { ...light, ...hexVars(block(selector)) };
      for (const name of TEXT_TOKENS) {
        for (const surface of ['bg', 'bg-sidebar']) {
          expect(contrast(vars[name], vars[surface]), `--${name} on --${surface}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }
});
