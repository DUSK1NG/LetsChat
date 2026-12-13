import { useCallback, useEffect, useRef } from 'react';

import { PointerIntent, type GestureEvent } from '../lib/pointerIntent';

/** The slice of a pointer event this hook reads; keeps tests free of real DOM events. */
export type PressPointerEvent = {
  pointerType?: string;
  clientX: number;
  clientY: number;
  target?: EventTarget | null;
};

export type PressBinding = {
  onPointerDown: (event: PressPointerEvent) => void;
  onPointerMove: (event: PressPointerEvent) => void;
  onPointerUp: (event: PressPointerEvent) => void;
  onPointerCancel: () => void;
  /** Leaves the surface before the hold completes: a cancel, never a reveal. */
  onPointerLeave: () => void;
};

type LongPressOptions = {
  /** Fires once the finger has been held still for `delayMs`. */
  onLongPress: () => void;
  /** Hold threshold. Must stay below the platform's own text-selection delay. */
  delayMs?: number;
  /** Return true to leave the gesture to the platform (e.g. selectable text). */
  ignore?: (target: EventTarget | null) => boolean;
  /** Only touch and pen can long-press; a mouse already has hover. */
  enabled?: boolean;
};

const POLL_MS = 16;

/**
 * Touch-only long press built on {@link PointerIntent}, so a reveal honours the same
 * hit-slop, axis lock and cancellation rules as every other pressable surface:
 * a finger that wanders 4px still counts, and an OS-stolen pointer never reveals.
 */
export function useLongPress({ onLongPress, delayMs, ignore, enabled = true }: LongPressOptions) {
  const intentRef = useRef<PointerIntent | null>(null);
  const timerRef = useRef<number | null>(null);
  const liveRef = useRef(false);

  const stopPolling = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => () => stopPolling(), [stopPolling]);

  const consume = useCallback((events: GestureEvent[]) => {
    if (events.some((event) => event.type === 'long-press')) {
      liveRef.current = false;
      stopPolling();
      onLongPress();
    }
  }, [onLongPress, stopPolling]);

  const onPointerDown = useCallback((event: PressPointerEvent) => {
    if (!enabled || event.pointerType === 'mouse') return;
    if (ignore?.(event.target ?? null)) return;
    // Build the config lazily so an omitted delay keeps the shared default instead of
    // overwriting it with `undefined`.
    const intent = intentRef.current ?? (intentRef.current = new PointerIntent(
      typeof delayMs === 'number' ? { longPressMs: delayMs } : {}
    ));
    liveRef.current = true;
    // One clock for the whole gesture: event.timeStamp and performance.now() do not share an
    // origin in every environment (jsdom, some webviews), and a mixed pair never reaches the
    // hold threshold.
    consume(intent.down({ x: event.clientX, y: event.clientY, time: performance.now() }));
    stopPolling();
    timerRef.current = window.setInterval(() => {
      if (!liveRef.current) {
        stopPolling();
        return;
      }
      consume(intent.sweep(performance.now()));
    }, POLL_MS);
  }, [consume, delayMs, enabled, ignore, stopPolling]);

  const onPointerMove = useCallback((event: PressPointerEvent) => {
    if (!liveRef.current) return;
    consume(intentRef.current?.move({ x: event.clientX, y: event.clientY, time: performance.now() }) ?? []);
  }, [consume]);

  const onPointerUp = useCallback((event: PressPointerEvent) => {
    if (!liveRef.current) return;
    liveRef.current = false;
    stopPolling();
    consume(intentRef.current?.up({ x: event.clientX, y: event.clientY, time: performance.now() }) ?? []);
  }, [consume, stopPolling]);

  const abort = useCallback(() => {
    if (!liveRef.current) return;
    liveRef.current = false;
    stopPolling();
    intentRef.current?.cancel();
  }, [stopPolling]);

  const bind: PressBinding = { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: abort, onPointerLeave: abort };
  return { bind };
}
