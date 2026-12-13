import { describe, expect, it } from 'vitest';

import css from './app.css?raw';

describe('glass backdrop', () => {
  // `.view-enter` wraps whole screens. An opacity animation that keeps filling after it ends
  // makes that wrapper a backdrop root in Chromium, and the glass header and composer inside it
  // then stop blurring the messages that scroll under them (checked frame by frame in headless
  // Chrome: with the fill, text behind the header stays sharp; without it, it frosts).
  it('does not leave the screen entry animation filling after it ends', () => {
    const rule = /\.view-enter\s*\{\s*animation:\s*([^;]+);/.exec(css);
    expect(rule).not.toBeNull();
    expect(rule![1]).not.toMatch(/\b(both|forwards)\b/);
  });
});
