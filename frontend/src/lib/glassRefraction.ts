/* Rim refraction for liquid-glass surfaces (材质 v2).
 *
 * A glass surface bends what lies behind its rim: near the edge the backdrop is sampled from a
 * little further inside, so content sliding under the edge visibly curves, while the middle stays
 * flat. Chromium (WebView2) renders an SVG filter inside `backdrop-filter`; the filter reads a
 * per-element displacement map that this file draws as a BMP (no canvas, so it is pure and
 * testable). Everywhere else, and with glass off (glassDisabled), the surface keeps its
 * plain CSS blur or turns solid: the element only gets `data-refract` when the filter is really in use.
 *
 * Nothing animates here: the filter is rebuilt on resize only, so a glass surface at rest costs
 * nothing per frame beyond the backdrop pass it already had.
 */
import { useCallback, useEffect, useState, type RefCallback } from 'react';

import { effectsDisabled } from './motion';

export type RimSpec = { width: number; height: number; radius: number; depth: number };

/**
 * RGB per pixel, row-major from the top: R/G are the x/y displacement (128 = none, as
 * feDisplacementMap reads them), B is the rim mask (255 at the outline, 0 from `depth` inwards).
 * The profile falls off quadratically, like the edge of a convex lens.
 */
export function buildRimMap({ width, height, radius, depth }: RimSpec): Uint8Array {
  const out = new Uint8Array(width * height * 3).fill(128);
  const r = Math.min(radius, width / 2, height / 2);
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const px = i + 0.5;
      const py = j + 0.5;
      const cx = Math.min(Math.max(px, r), width - r);
      const cy = Math.min(Math.max(py, r), height - r);
      const dx = px - cx;
      const dy = py - cy;
      const dist = Math.hypot(dx, dy);
      let inset: number;
      let nx: number;
      let ny: number;
      if (dist > 0) {
        inset = r - dist;
        nx = dx / dist;
        ny = dy / dist;
      } else {
        const edges = [px - r, width - r - px, py - r, height - r - py];
        const nearest = edges.indexOf(Math.min(...edges));
        inset = r + edges[nearest];
        [nx, ny] = [[-1, 0], [1, 0], [0, -1], [0, 1]][nearest];
      }
      const o = (j * width + i) * 3;
      if (inset < 0 || inset >= depth) {
        out[o + 2] = 0;
        continue;
      }
      const t = 1 - inset / depth;
      const k = t * t;
      out[o] = Math.round(128 - nx * k * 127);
      out[o + 1] = Math.round(128 - ny * k * 127);
      out[o + 2] = Math.round(k * 255);
    }
  }
  return out;
}

/** 24-bit bottom-up BMP as a data URL; `rgb` is row-major from the top. */
export function encodeBmp(width: number, height: number, rgb: Uint8Array): string {
  const row = Math.ceil((width * 3) / 4) * 4;
  const size = 54 + row * height;
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  bytes[0] = 0x42;
  bytes[1] = 0x4d;
  view.setUint32(2, size, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, row * height, true);
  for (let y = 0; y < height; y += 1) {
    const dst = 54 + (height - 1 - y) * row;
    for (let x = 0; x < width; x += 1) {
      const src = (y * width + x) * 3;
      bytes[dst + x * 3] = rgb[src + 2];
      bytes[dst + x * 3 + 1] = rgb[src + 1];
      bytes[dst + x * 3 + 2] = rgb[src];
    }
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/bmp;base64,${btoa(binary)}`;
}

export function canRefract(env: { glassOff: boolean; chromium: boolean }): boolean {
  return !env.glassOff && env.chromium;
}

/**
 * Glass gate: `App` resolves the glass setting (state/appSettings `resolveGlass`) into
 * `<html data-glass="on"|"off">`, which wins; before that (standalone tests, the first frame)
 * glass is off when effects are or Windows has transparency effects off.
 */
export function glassDisabled(): boolean {
  const mode = document.documentElement.dataset.glass;
  if (mode === 'off') return true;
  // High contrast drops the glass in CSS whatever the setting; the refraction has to go with it.
  if (window.matchMedia('(prefers-contrast: more)').matches) return true;
  if (mode === 'on') return false;
  return effectsDisabled() || window.matchMedia('(prefers-reduced-transparency: reduce)').matches;
}

/** Re-renders when the glass gate flips. */
export function useGlassDisabled(): boolean {
  const [off, setOff] = useState(glassDisabled);
  useEffect(() => {
    setOff(glassDisabled());
    const observer = new MutationObserver(() => setOff(glassDisabled()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-glass', 'data-effects'] });
    return () => observer.disconnect();
  }, []);
  return off;
}

function isChromium(): boolean {
  const data = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData;
  return data !== undefined && data.brands.some((entry) => entry.brand === 'Chromium');
}

const SVG_NS = 'http://www.w3.org/2000/svg';
let defs: SVGSVGElement | null = null;
let nextId = 0;

function filterHost(): SVGSVGElement {
  if (defs?.isConnected) return defs;
  defs = document.createElementNS(SVG_NS, 'svg');
  defs.setAttribute('aria-hidden', 'true');
  defs.setAttribute('width', '0');
  defs.setAttribute('height', '0');
  defs.style.position = 'absolute';
  document.body.appendChild(defs);
  return defs;
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  return el;
}

export type RefractionOptions = {
  /** Corner radius of the element in px (a pill passes half its height). */
  radius: number;
  /** How far the bend reaches in from the outline, px. */
  depth: number;
  /** Largest displacement at the outline, px. */
  strength: number;
  /**
   * Frosted glass: blur the middle by `--lg-blur` while the rim stays sharp and bent. Leave it
   * off for a clear lens (tabs, thumbs), which only bends.
   */
  frost?: boolean;
};

/**
 * A ref for a glass element: while it is mounted and refraction can render, the element gets
 * `--lg-refract: url(#…)` and `data-refract`; the CSS that consumes them lives next to
 * `.surface-glass` / `.glass-lens-thumb` in app.css. A callback ref (with React 19's ref cleanup)
 * so portaled surfaces that mount on open (menus, dialogs) are picked up too.
 */
export function useGlassRefraction(options: RefractionOptions): RefCallback<HTMLElement> {
  const glassOff = useGlassDisabled();
  const { radius, depth, strength, frost = false } = options;

  return useCallback((el: HTMLElement | null) => {
    if (!el) return undefined;
    if (!canRefract({ glassOff, chromium: isChromium() })) return undefined;

    const id = `lg-refract-${(nextId += 1)}`;
    const filter = svg('filter', { id, 'color-interpolation-filters': 'sRGB', primitiveUnits: 'userSpaceOnUse' });
    const map = svg('feImage', { x: '0', y: '0', preserveAspectRatio: 'none', result: 'map' });
    const bend = svg('feDisplacementMap', {
      in: 'SourceGraphic', in2: 'map', scale: String(strength * 2), xChannelSelector: 'R', yChannelSelector: 'G', result: 'bent'
    });
    filter.append(map);
    let blur: SVGFEGaussianBlurElement | null = null;
    if (frost) {
      blur = svg('feGaussianBlur', { in: 'SourceGraphic', edgeMode: 'duplicate', result: 'frost' });
      const rim = svg('feColorMatrix', { in: 'map', type: 'matrix', values: '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0', result: 'rim' });
      const edge = svg('feComposite', { in: 'bent', in2: 'rim', operator: 'in', result: 'edge' });
      const merge = svg('feMerge', {});
      merge.append(svg('feMergeNode', { in: 'frost' }), svg('feMergeNode', { in: 'edge' }));
      filter.append(blur, bend, rim, edge, merge);
    } else {
      filter.append(bend);
    }
    filterHost().appendChild(filter);

    let drawn = '';
    const draw = () => {
      const width = Math.round(el.offsetWidth);
      const height = Math.round(el.offsetHeight);
      const key = `${width}x${height}`;
      if (width === 0 || height === 0 || key === drawn) return;
      drawn = key;
      map.setAttribute('width', String(width));
      map.setAttribute('height', String(height));
      map.setAttribute('href', encodeBmp(width, height, buildRimMap({ width, height, radius, depth })));
    };
    // `--lg-blur` is a registered <length>, so the computed value is already in px.
    // CSS blur(r) is a Gaussian with standard deviation r, so the value carries over as is.
    const frostBlur = () => { blur?.setAttribute('stdDeviation', String(parseFloat(getComputedStyle(el).getPropertyValue('--lg-blur')))); };

    draw();
    frostBlur();
    el.style.setProperty('--lg-refract', `url(#${id})`);
    el.dataset.refract = '';

    const resize = new ResizeObserver(draw);
    resize.observe(el);
    // The frost slider writes --lg-frost on <html>; follow it so the middle blur stays in step.
    const frostWatch = new MutationObserver(frostBlur);
    if (frost) frostWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });

    return () => {
      resize.disconnect();
      frostWatch.disconnect();
      filter.remove();
      el.style.removeProperty('--lg-refract');
      delete el.dataset.refract;
    };
  }, [glassOff, radius, depth, strength, frost]);
}
