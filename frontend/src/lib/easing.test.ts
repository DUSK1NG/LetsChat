import { describe, expect, it } from 'vitest';

import { cubicBezier } from './easing';

describe('cubicBezier', () => {
  it('maps the endpoints exactly', () => {
    const ease = cubicBezier(0.16, 1, 0.3, 1);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
  });

  it('is monotonic for a standard ease-out curve', () => {
    const ease = cubicBezier(0.16, 1, 0.3, 1);
    let previous = -1;
    for (let t = 0; t <= 1.0001; t += 0.02) {
      const value = ease(t);
      expect(value).toBeGreaterThanOrEqual(previous - 1e-6);
      previous = value;
    }
  });

  it('matches the linear curve for identity control points', () => {
    const linear = cubicBezier(0, 0, 1, 1);
    for (const t of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      expect(linear(t)).toBeCloseTo(t, 5);
    }
  });

  it('finishes ahead of linear for ease-out and lags for ease-in', () => {
    const out = cubicBezier(0.22, 1, 0.36, 1);
    const inCurve = cubicBezier(0.45, 0, 0.8, 0.55);
    expect(out(0.25)).toBeGreaterThan(0.25);
    expect(inCurve(0.5)).toBeLessThan(0.5);
  });

  it('clamps out-of-range progress instead of extrapolating', () => {
    const ease = cubicBezier(0.22, 1, 0.36, 1);
    expect(ease(-3)).toBe(0);
    expect(ease(7)).toBe(1);
  });
});
