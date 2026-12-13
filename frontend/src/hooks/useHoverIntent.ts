/* Hover intent (悬停意图): a pointer crossing a row on its way somewhere else must not
 * detonate that row's actions. Enter is delayed, leave is delayed and reversible, and the alpha
 * channel of a mouse passing over a bubble never toggles anything. Keyboard focus has no delay —
 * a Tab press is already an intentional act.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export type HoverIntentOptions = {
  /** Delay before showing, ms. Enough to swallow a pass-through, short enough to feel instant. */
  enterDelayMs?: number;
  /** Delay before hiding, ms. Long enough to cross the gap between a bubble and its actions. */
  leaveDelayMs?: number;
  /** Off for surfaces where hover carries no hidden UI. */
  enabled?: boolean;
};

export type HoverIntentBinding = {
  onPointerEnter: (event: { pointerType?: string }) => void;
  onPointerLeave: (event: { pointerType?: string }) => void;
  onPointerCancel: () => void;
  onFocus: (event: FocusLikeEvent) => void;
  onBlur: () => void;
};

type FocusLike = { matches?: (selector: string) => boolean };
/** Focus events bubble in React, so the focused child is the real subject, not the bound node. */
type FocusLikeEvent = { target?: FocusLike; currentTarget?: FocusLike };

export function useHoverIntent(options: HoverIntentOptions = {}) {
  const { enterDelayMs = 120, leaveDelayMs = 180, enabled = true } = options;
  const [hovering, setHovering] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const schedule = useCallback((next: boolean, delay: number) => {
    clear();
    if (delay <= 0) {
      setHovering(next);
      return;
    }
    timer.current = setTimeout(() => {
      timer.current = null;
      setHovering(next);
    }, delay);
  }, [clear]);

  useEffect(() => clear, [clear]);

  const onPointerEnter = useCallback((event: { pointerType?: string }) => {
    // Touch has no hover state; treating a tap as hover would leave actions stuck open.
    if (!enabled || event.pointerType === 'touch') return;
    schedule(true, enterDelayMs);
  }, [enabled, enterDelayMs, schedule]);

  const onPointerLeave = useCallback((event: { pointerType?: string }) => {
    if (!enabled || event.pointerType === 'touch') return;
    schedule(false, leaveDelayMs);
  }, [enabled, leaveDelayMs, schedule]);

  const onPointerCancel = useCallback(() => {
    if (!enabled) return;
    schedule(false, 0);
  }, [enabled, schedule]);

  const onFocus = useCallback((event: FocusLikeEvent) => {
    if (!enabled) return;
    // Mouse clicks also focus; only a keyboard-driven (:focus-visible) focus reveals actions.
    let visible: boolean;
    try {
      visible = (event.target ?? event.currentTarget)?.matches?.(':focus-visible') ?? true;
    } catch {
      visible = true;
    }
    if (visible) schedule(true, 0);
  }, [enabled, schedule]);

  const onBlur = useCallback(() => {
    if (!enabled) return;
    schedule(false, 0);
  }, [enabled, schedule]);

  const bind: HoverIntentBinding = { onPointerEnter, onPointerLeave, onPointerCancel, onFocus, onBlur };
  return { hovering, bind, hide: () => schedule(false, 0), cancel: clear };
}
