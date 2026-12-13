import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  canWaveTransition,
  centerOrigin,
  lastPointerOrigin,
  resetWavePointerForTest,
  runWaveTransition,
  trackWavePointer,
  waveRadiusFrom,
} from './waveTransition';

function stubMatchMedia(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: () => ({ matches, media: '', onchange: null, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }),
  });
}

function stubStartViewTransition(start?: (callback: () => void) => unknown) {
  if (!start) {
    Reflect.deleteProperty(document, 'startViewTransition');
    return;
  }
  Object.defineProperty(document, 'startViewTransition', {
    configurable: true,
    writable: true,
    value: start,
  });
}

describe('waveTransition', () => {
  beforeEach(() => {
    resetWavePointerForTest();
    stubMatchMedia(false);
    stubStartViewTransition();
    document.documentElement.removeAttribute('data-wave');
    document.documentElement.style.removeProperty('--wave-x');
    document.documentElement.style.removeProperty('--wave-y');
    document.documentElement.style.removeProperty('--wave-r');
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it('covers every viewport corner from any origin', () => {
    expect(waveRadiusFrom({ x: 500, y: 300 }, 1000, 600)).toBe(584);
    expect(waveRadiusFrom({ x: 0, y: 0 }, 1000, 600)).toBe(1167);
    expect(waveRadiusFrom({ x: -40, y: 900 }, 1000, 600)).toBe(1376);
  });

  it('falls back to a plain update when the browser has no View Transition API', () => {
    const update = vi.fn();
    expect(canWaveTransition()).toBe(false);
    runWaveTransition(update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(document.documentElement.hasAttribute('data-wave')).toBe(false);
  });

  it('wraps the update in startViewTransition and publishes the wave origin', () => {
    const update = vi.fn();
    const start = vi.fn((callback: () => void) => {
      callback();
      return { finished: Promise.resolve() };
    });
    stubStartViewTransition(start);
    runWaveTransition(update, { origin: { x: 120, y: 80 } });
    expect(canWaveTransition()).toBe(true);
    expect(start).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
    const root = document.documentElement.style;
    expect(root.getPropertyValue('--wave-x')).toBe('120px');
    expect(root.getPropertyValue('--wave-y')).toBe('80px');
    // jsdom 视口 1024×768：从 (120,80) 盖住最远角 (1024,768) 需要 1137px。
    expect(root.getPropertyValue('--wave-r')).toBe('1137px');
    expect(document.documentElement.getAttribute('data-wave')).toBe('on');
  });

  it('runs the update once even if startViewTransition throws mid-flight', () => {
    const update = vi.fn();
    stubStartViewTransition((callback: () => void) => {
      callback();
      throw new Error('capture failed');
    });
    runWaveTransition(update, { origin: { x: 10, y: 10 } });
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('skips the snapshot entirely when motion is reduced or effects are off', () => {
    const update = vi.fn();
    const start = vi.fn(() => ({ finished: Promise.resolve() }));
    stubStartViewTransition(start);
    stubMatchMedia(true);
    runWaveTransition(update);
    expect(start).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(1);

    stubMatchMedia(false);
    update.mockClear();
    runWaveTransition(update, { enabled: false });
    expect(start).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('remembers the last pointer position at capture time', () => {
    trackWavePointer();
    window.dispatchEvent(new PointerEvent('pointerdown', { clientX: 33, clientY: 44 }));
    expect(lastPointerOrigin()).toEqual({ x: 33, y: 44 });
    expect(centerOrigin()).toEqual({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  });
});