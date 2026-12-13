import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

import { effectsDisabled } from '../../lib/motion';
import { createSpring, springPresets, type SpringHandle } from '../../lib/spring';

type LensAxisConfig = {
  thumbSelector: string;
  draggingClass: string;
  activeSelector: (itemSelector: string) => string;
  size: (el: HTMLElement) => number;
  offset: (el: HTMLElement) => number;
  pointerCoord: (event: PointerEvent) => number;
  matrixTranslate: (matrix: DOMMatrixReadOnly) => number;
  applySize: (thumb: HTMLElement, value: number) => void;
  restTransform: (pos: number) => string;
  dragTransform: (pos: number) => string;
};

const HORIZONTAL_AXIS: LensAxisConfig = {
  thumbSelector: '.glass-lens-thumb',
  draggingClass: 'dragging',
  activeSelector: (sel) => `${sel}[aria-selected="true"], ${sel}[data-state="checked"], ${sel}[aria-pressed="true"], ${sel}.active`,
  size: (el) => el.offsetWidth,
  offset: (el) => el.offsetLeft,
  pointerCoord: (event) => event.clientX,
  matrixTranslate: (matrix) => matrix.m41,
  applySize: (thumb, value) => { thumb.style.width = `${value}px`; },
  restTransform: (pos) => `translateX(${pos}px)`,
  // Pure translation: the drag squeeze lives on the CSS `scale` property so releasing a drag
  // never snaps the thumb when the spring takes over the transform channel.
  dragTransform: (pos) => `translateX(${pos}px)`
};

const VERTICAL_AXIS: LensAxisConfig = {
  thumbSelector: '.glass-lens-thumb-v',
  draggingClass: 'dragging-v',
  activeSelector: (sel) => `${sel}[aria-current="page"], ${sel}.active`,
  size: (el) => el.offsetHeight,
  offset: (el) => el.offsetTop,
  pointerCoord: (event) => event.clientY,
  matrixTranslate: (matrix) => matrix.m42,
  applySize: (thumb, value) => { thumb.style.height = `${value}px`; },
  restTransform: (pos) => `translateY(${pos}px)`,
  dragTransform: (pos) => `translateY(${pos}px)`
};

export type LensMotion = 'snap' | 'retarget' | 'start';

/**
 * How a lens should reach its new rest position. A reposition triggered by a relayout
 * (`animate: false`) or by the motion gate must land instantly; anything else springs, and a
 * spring already in flight is retargeted so its velocity survives a second selection mid-glide
 * (a CSS transition would restart from zero velocity and visibly hitch).
 */
export function planLensMotion({ animate, reduceMotion, running }: { animate: boolean; reduceMotion: boolean; running: boolean }): LensMotion {
  if (!animate || reduceMotion) return 'snap';
  return running ? 'retarget' : 'start';
}

const springs = new WeakMap<HTMLElement, SpringHandle>();

/** Current on-screen offset of a thumb, read back from its computed transform. */
function currentTranslate(axis: LensAxisConfig, thumb: HTMLElement, fallback: number): number {
  if (typeof DOMMatrixReadOnly !== 'function') return fallback;
  try {
    return axis.matrixTranslate(new DOMMatrixReadOnly(getComputedStyle(thumb).transform));
  } catch {
    return fallback;
  }
}

function pulseGliding(container: HTMLElement) {
  container.classList.add('gliding');
  const prev = Number(container.dataset.glideTimer || '0');
  if (prev) window.clearTimeout(prev);
  const timer = window.setTimeout(() => {
    container.classList.remove('gliding');
    delete container.dataset.glideTimer;
  }, 200);
  container.dataset.glideTimer = String(timer);
}

/** Shared crystal-clear sliding glass lens (0px blur over text, 40ms CSS follow-through, press-and-drag reading). */
function useGlassLens(
  axis: LensAxisConfig,
  containerRef: RefObject<HTMLElement | null>,
  activeKey: string,
  itemSelector: string,
  onSelectElement?: (el: HTMLElement) => void
) {
  const positionRef = useRef<((animate: boolean) => void) | null>(null);

  // Geometry + lifecycle of the lens. This effect is intentionally NOT keyed on the selected
  // item: re-running it would rebuild the ResizeObserver on every selection and stop the spring
  // that was already gliding, so each tap would restart from a dead stop.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const position = (animate: boolean) => {
      const thumb = container.querySelector<HTMLElement>(axis.thumbSelector);
      const active = container.querySelector<HTMLElement>(axis.activeSelector(itemSelector));
      if (!thumb || !active || axis.size(active) === 0) {
        if (thumb) {
          springs.get(thumb)?.stop();
          springs.delete(thumb);
          thumb.style.opacity = '0';
        }
        return;
      }
      thumb.style.opacity = '1';
      axis.applySize(thumb, axis.size(active));
      const target = axis.offset(active);
      const motion = planLensMotion({ animate, reduceMotion: effectsDisabled(), running: springs.has(thumb) });
      if (motion === 'snap') {
        springs.get(thumb)?.stop();
        springs.delete(thumb);
        thumb.style.transform = axis.restTransform(target);
        return;
      }
      pulseGliding(container);
      if (motion === 'retarget') {
        springs.get(thumb)?.retarget(target);
        return;
      }
      springs.set(thumb, createSpring({
        from: currentTranslate(axis, thumb, target),
        to: target,
        config: springPresets.snappy,
        onUpdate: (x) => { thumb.style.transform = axis.restTransform(x); },
        onComplete: (x) => {
          thumb.style.transform = axis.restTransform(x);
          // A settled spring is spent. Keeping it in the map would make the next drag think it
          // grabbed a gliding lens and quietly drop the first few px of travel.
          springs.delete(thumb);
        }
      }));
    };
    positionRef.current = position;
    const frame = requestAnimationFrame(() => position(true));
    let measured = false;
    const resize = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          // ResizeObserver always ships one initial observation for a freshly observed box.
          // Honouring it would take the snap path on the very frame the spring was born, which
          // made the lens teleport instead of glide. Only real relayouts reposition.
          if (!measured) {
            measured = true;
            return;
          }
          const live = container.querySelector<HTMLElement>(axis.thumbSelector);
          position(live ? springs.has(live) : false);
        })
      : null;
    resize?.observe(container);
    return () => {
      cancelAnimationFrame(frame);
      resize?.disconnect();
      positionRef.current = null;
      for (const thumb of container.querySelectorAll<HTMLElement>(axis.thumbSelector)) {
        springs.get(thumb)?.stop();
        springs.delete(thumb);
      }
    };
  }, [axis, containerRef, itemSelector]);

  // Reposition when the selection changes. Kept out of the geometry effect above on purpose:
  // re-running that one would tear down the ResizeObserver (and with it a spring mid-flight),
  // so every selection would start from a dead stop instead of retargeting.
  useLayoutEffect(() => {
    positionRef.current?.(true);
  }, [activeKey]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !onSelectElement) return;
    const thumb = container.querySelector<HTMLElement>(axis.thumbSelector);
    if (!thumb) return;

    const getItems = () => [...container.querySelectorAll<HTMLElement>(itemSelector)];
    let tracking = false;
    let dragged = false;
    let pointerId = -1;
    let startCoord = 0;
    let startOffset = 0;

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const items = getItems();
      const active = container.querySelector<HTMLElement>(axis.activeSelector(itemSelector)) ?? items[0];
      if (!active || axis.size(active) === 0) return;
      tracking = true;
      dragged = false;
      pointerId = event.pointerId;
      startCoord = axis.pointerCoord(event);
      startOffset = axis.offset(active);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!tracking) return;
      let delta = axis.pointerCoord(event) - startCoord;
      if (!dragged) {
        if (Math.abs(delta) < 6) return;
        dragged = true;
        const glide = springs.get(thumb);
        if (glide) {
          // Pick the lens up where it visually is, then hand the transform channel to the drag so
          // grabbing a gliding thumb never snaps it backwards to the previous item.
          startOffset = currentTranslate(axis, thumb, startOffset);
          startCoord = axis.pointerCoord(event);
          delta = 0;
          glide.stop();
          springs.delete(thumb);
        }
        container.classList.add(axis.draggingClass);
        try { container.setPointerCapture(pointerId); } catch { /* ignore */ }
      }
      const items = getItems();
      if (items.length === 0) return;
      const minPos = axis.offset(items[0]);
      const maxPos = axis.offset(items[items.length - 1]);
      const curPos = Math.max(minPos, Math.min(maxPos, startOffset + delta));
      thumb.style.transform = axis.dragTransform(curPos);
      const center = curPos + axis.size(thumb) / 2;
      for (const item of items) {
        const hit = Math.abs(center - (axis.offset(item) + axis.size(item) / 2)) < axis.size(item) * 0.55;
        item.classList.toggle('under-lens', hit);
      }
    };

    const finishDrag = () => {
      if (!tracking) return;
      tracking = false;
      container.classList.remove(axis.draggingClass);
      const items = getItems();
      for (const item of items) item.classList.remove('under-lens');
      if (dragged && items.length > 0 && typeof DOMMatrixReadOnly === 'function') {
        const matrix = new DOMMatrixReadOnly(getComputedStyle(thumb).transform);
        const center = axis.matrixTranslate(matrix) + axis.size(thumb) / 2;
        let closest = items[0];
        let bestDist = Infinity;
        for (const item of items) {
          const dist = Math.abs(center - (axis.offset(item) + axis.size(item) / 2));
          if (dist < bestDist) {
            bestDist = dist;
            closest = item;
          }
        }
        if (closest) onSelectElement(closest);
      }
    };

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', finishDrag);
    container.addEventListener('pointercancel', finishDrag);
    container.addEventListener('lostpointercapture', finishDrag);
    return () => {
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', finishDrag);
      container.removeEventListener('pointercancel', finishDrag);
      container.removeEventListener('lostpointercapture', finishDrag);
    };
  }, [axis, containerRef, itemSelector, onSelectElement]);
}

export function useHorizontalGlassLens(
  containerRef: RefObject<HTMLElement | null>,
  activeKey: string,
  itemSelector: string,
  onSelectElement?: (el: HTMLElement) => void
) {
  useGlassLens(HORIZONTAL_AXIS, containerRef, activeKey, itemSelector, onSelectElement);
}

export function useVerticalGlassLens(
  containerRef: RefObject<HTMLElement | null>,
  activeKey: string,
  itemSelector: string,
  onSelectElement?: (el: HTMLElement) => void
) {
  useGlassLens(VERTICAL_AXIS, containerRef, activeKey, itemSelector, onSelectElement);
}
