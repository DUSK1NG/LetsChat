import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { buildRimMap, canRefract, encodeBmp, glassDisabled, useGlassRefraction } from './glassRefraction';

const at = (map: Uint8Array, width: number, x: number, y: number) => {
  const o = (y * width + x) * 3;
  return { r: map[o], g: map[o + 1], mask: map[o + 2] };
};

describe('buildRimMap', () => {
  it('bends the backdrop inward at the rim and leaves the middle untouched', () => {
    const spec = { width: 120, height: 40, radius: 20, depth: 10 };
    const map = buildRimMap(spec);
    // Middle of the pill: no displacement, no rim.
    expect(at(map, 120, 60, 20)).toEqual({ r: 128, g: 128, mask: 0 });
    // Right end: sample from the left (inside), so R < 128; left end the opposite.
    expect(at(map, 120, 119, 20).r).toBeLessThan(128);
    expect(at(map, 120, 0, 20).r).toBeGreaterThan(128);
    // Top edge: sample from below (inside), so G > 128.
    expect(at(map, 120, 60, 0).g).toBeGreaterThan(128);
    expect(at(map, 120, 60, 0).mask).toBeGreaterThan(200);
  });

  it('is neutral past the rim depth and outside the rounded corner', () => {
    const map = buildRimMap({ width: 200, height: 60, radius: 16, depth: 8 });
    expect(at(map, 200, 100, 12)).toEqual({ r: 128, g: 128, mask: 0 });
    // The very corner pixel lies outside the 16px arc.
    expect(at(map, 200, 0, 0)).toEqual({ r: 128, g: 128, mask: 0 });
  });
});

describe('encodeBmp', () => {
  it('writes a 24-bit BMP of the requested size', () => {
    const url = encodeBmp(3, 2, new Uint8Array(3 * 2 * 3).fill(128));
    expect(url.startsWith('data:image/bmp;base64,')).toBe(true);
    const bytes = Uint8Array.from(atob(url.slice(22)), (c) => c.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    expect(String.fromCharCode(bytes[0], bytes[1])).toBe('BM');
    expect(view.getInt32(18, true)).toBe(3);
    expect(view.getInt32(22, true)).toBe(2);
    expect(view.getUint16(28, true)).toBe(24);
    // Rows are padded to 4 bytes: 3 px * 3 B = 9 -> 12.
    expect(bytes.length).toBe(54 + 12 * 2);
  });
});

describe('canRefract', () => {
  it('only refracts on Chromium while glass is on', () => {
    expect(canRefract({ glassOff: false, chromium: true })).toBe(true);
    expect(canRefract({ glassOff: true, chromium: true })).toBe(false);
    expect(canRefract({ glassOff: false, chromium: false })).toBe(false);
  });

  it('follows <html data-glass> once the app has resolved it, whatever the OS transparency setting', () => {
    document.documentElement.dataset.glass = 'on';
    expect(glassDisabled()).toBe(false);
    document.documentElement.dataset.glass = 'off';
    expect(glassDisabled()).toBe(true);
    delete document.documentElement.dataset.glass;
  });
});

function Probe() {
  const ref = useGlassRefraction({ radius: 20, depth: 10, strength: 14 });
  return <div ref={ref} data-testid="glass" />;
}

describe('useGlassRefraction', () => {
  afterEach(() => { delete document.documentElement.dataset.effects; });

  it('leaves the plain blur in place when effects are off', () => {
    document.documentElement.dataset.effects = 'off';
    const { getByTestId } = render(<Probe />);
    expect(getByTestId('glass').hasAttribute('data-refract')).toBe(false);
    expect(document.querySelector('filter[id^="lg-refract-"]')).toBeNull();
  });
});
