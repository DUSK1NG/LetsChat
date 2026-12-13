import { describe, expect, it } from 'vitest';

import { planLensMotion, type LensMotion } from './glassLens';

const expected = (motion: LensMotion) => motion;

describe('planLensMotion', () => {
  it('snaps when the caller asks for a non-animated reposition (ResizeObserver relayout)', () => {
    expect(expected(planLensMotion({ animate: false, reduceMotion: false, running: true }))).toBe('snap');
  });

  it('snaps when motion is gated off, even if a spring is still flying', () => {
    expect(expected(planLensMotion({ animate: true, reduceMotion: true, running: true }))).toBe('snap');
  });

  it('retargets a spring already in flight so its velocity carries into the new target', () => {
    expect(expected(planLensMotion({ animate: true, reduceMotion: false, running: true }))).toBe('retarget');
  });

  it('starts a fresh spring from rest when nothing is in flight', () => {
    expect(expected(planLensMotion({ animate: true, reduceMotion: false, running: false }))).toBe('start');
  });
});
