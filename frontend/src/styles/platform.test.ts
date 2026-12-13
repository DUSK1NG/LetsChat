import { describe, expect, it } from 'vitest';

import css from './app.css?raw';

describe('modern CSS primitives', () => {
  it('lets the AI reasoning block open to its natural height without script', () => {
    // interpolate-size makes `block-size: auto` a transition target; ::details-content is the
    // part of <details> that folds, so the height animates in CSS and never in a resize loop.
    expect(css).toMatch(/:root\s*\{[^}]*interpolate-size:\s*allow-keywords/);
    expect(css).toMatch(/\.message-reasoning::details-content\s*\{[^}]*transition:[^;]*block-size/);
    expect(css).toMatch(/\.message-reasoning\[open\]::details-content\s*\{[^}]*block-size:\s*auto/);
  });
});
