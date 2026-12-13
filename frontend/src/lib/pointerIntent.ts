/* Pointer intent: one tiny gesture recogniser shared by every pressable surface.
 *
 * The rules it encodes (交互精度 §操作手感):
 * - 触摸容差  a press only becomes a drag after `slopPx` of travel, so a finger that
 *   wobbles 3px still taps;
 * - 手势消歧  the first axis to lead by `hysteresisPx` owns the gesture and keeps it, so a
 *   diagonal swipe cannot flip between horizontal and vertical mid-flight;
 * - 滞回机制  the same band keeps a released-then-nudged drag from flickering states;
 * - 指针取消  `pointercancel` (OS gesture steal, palm rejection, window blur) ends the
 *   gesture as a cancel and never as a tap;
 * - 输入缓冲  a tap is held for `doubleTapMs` so the second tap of a double can upgrade it,
 *   and a tap that arrives while another gesture is live is dropped, not queued twice.
 *
 * Pure state machine: every method takes its own point and timestamp, which is what makes the
 * behaviour testable without a browser.
 */

export type IntentPoint = { x: number; y: number; time: number };

export type IntentConfig = {
  /** Travel (px) a press may wander before it is treated as a drag. */
  slopPx: number;
  /** Extra lead (px) one axis needs over the other to win the gesture. */
  hysteresisPx: number;
  /** Hold time (ms) that turns a press into a long-press. */
  longPressMs: number;
  /** Window (ms) a tap stays pending so a second tap can upgrade it. */
  doubleTapMs: number;
  /** Maximum distance (px) between the two taps of a double-tap. */
  doubleTapSlopPx: number;
};

export const intentDefaults: IntentConfig = {
  slopPx: 8,
  hysteresisPx: 6,
  longPressMs: 420,
  doubleTapMs: 280,
  doubleTapSlopPx: 24
};

export type GestureAxis = 'x' | 'y';

export type GestureEvent =
  | { type: 'press'; x: number; y: number }
  | { type: 'long-press'; x: number; y: number }
  | { type: 'drag-start'; axis: GestureAxis; x: number; y: number }
  | { type: 'drag-move'; x: number; y: number; deltaX: number; deltaY: number }
  | { type: 'drag-end'; x: number; y: number; velocityX: number; velocityY: number }
  | { type: 'tap'; x: number; y: number }
  | { type: 'double-tap'; x: number; y: number }
  | { type: 'cancel'; x: number; y: number };

type Phase = 'idle' | 'pressed' | 'dragging' | 'held';

/**
 * Hysteresis latch: turns `enter`/`exit` distances into one stable boolean.
 * Reading inside the band never changes the answer, which is what stops a reader parked exactly
 * at the bottom-follow threshold from being flipped by a 1px layout shift.
 */
export function createHysteresis(enter: number, exit: number) {
  let inside = false;
  return {
    read(distance: number): boolean {
      if (!inside && distance < enter) inside = true;
      else if (inside && distance > exit) inside = false;
      return inside;
    },
    get value() { return inside; },
    reset() { inside = false; }
  };
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export class PointerIntent {
  readonly config: IntentConfig;
  private phase: Phase = 'idle';
  private start: IntentPoint = { x: 0, y: 0, time: 0 };
  private previous: IntentPoint = { x: 0, y: 0, time: 0 };
  private axis: GestureAxis | null = null;
  private pendingTap: { x: number; y: number; time: number } | null = null;

  constructor(config: Partial<IntentConfig> = {}) {
    this.config = { ...intentDefaults, ...config };
  }

  get active(): boolean {
    return this.phase === 'pressed' || this.phase === 'dragging' || this.phase === 'held';
  }

  /** Clears any pending double-tap buffer (e.g. a new conversation was opened). */
  reset() {
    this.phase = 'idle';
    this.axis = null;
    this.pendingTap = null;
  }

  down(point: IntentPoint): GestureEvent[] {
    const events: GestureEvent[] = [];
    // A second pointerdown without a matching up means the first gesture was stolen.
    if (this.active) events.push({ type: 'cancel', x: this.start.x, y: this.start.y });
    this.phase = 'pressed';
    this.axis = null;
    this.start = { ...point };
    this.previous = { ...point };
    events.push({ type: 'press', x: point.x, y: point.y });
    return events;
  }

  move(point: IntentPoint): GestureEvent[] {
    if (this.phase === 'idle') return [];
    const events: GestureEvent[] = [];
    const travelled = distance(point, this.start);

    if (this.phase === 'pressed' && travelled > this.config.slopPx) {
      const leadX = Math.abs(point.x - this.start.x);
      const leadY = Math.abs(point.y - this.start.y);
      if (Math.abs(leadX - leadY) >= this.config.hysteresisPx) {
        this.axis = leadX > leadY ? 'x' : 'y';
        this.phase = 'dragging';
        events.push({ type: 'drag-start', axis: this.axis, x: point.x, y: point.y });
      }
      // Inside the hysteresis band the gesture stays undecided: neither tap nor drag yet.
    }

    if (this.phase === 'dragging') {
      events.push({
        type: 'drag-move',
        x: point.x,
        y: point.y,
        deltaX: point.x - this.previous.x,
        deltaY: point.y - this.previous.y
      });
    }
    this.previous = { ...point };
    return events;
  }

  up(point: IntentPoint): GestureEvent[] {
    const events: GestureEvent[] = [];
    if (this.phase === 'idle') return events;
    const travelled = distance(point, this.start);

    if (this.phase === 'dragging') {
      const elapsed = Math.max(1, point.time - this.previous.time);
      events.push({
        type: 'drag-end',
        x: point.x,
        y: point.y,
        velocityX: ((point.x - this.previous.x) / elapsed) * 1000,
        velocityY: ((point.y - this.previous.y) / elapsed) * 1000
      });
      this.phase = 'idle';
      this.axis = null;
      this.previous = { ...point };
      return events;
    }

    const held = this.phase === 'held';
    this.phase = 'idle';
    this.previous = { ...point };
    if (held) return events; // the long-press already consumed this gesture

    if (travelled > this.config.slopPx) return events; // wobbled too far to be a tap

    const pending = this.pendingTap;
    const isDouble = pending !== null
      && point.time - pending.time <= this.config.doubleTapMs
      && distance(point, pending) <= this.config.doubleTapSlopPx;
    if (isDouble) {
      this.pendingTap = null;
      events.push({ type: 'double-tap', x: point.x, y: point.y });
      return events;
    }

    this.pendingTap = { x: point.x, y: point.y, time: point.time };
    events.push({ type: 'tap', x: point.x, y: point.y });
    return events;
  }

  /** The OS took the pointer away: end as a cancel, and never synthesise a tap from it. */
  cancel(point: IntentPoint = this.previous): GestureEvent[] {
    if (!this.active) return [];
    this.phase = 'idle';
    this.axis = null;
    // A cancel rescinds the buffered tap: the user did not finish what they started.
    this.pendingTap = null;
    return [{ type: 'cancel', x: point.x, y: point.y }];
  }

  /** Call from a timer (or rAF); emits the long-press once the hold threshold passes. */
  sweep(time: number): GestureEvent[] {
    if (this.phase !== 'pressed') return [];
    if (distance(this.previous, this.start) > this.config.slopPx) return [];
    if (time - this.start.time < this.config.longPressMs) return [];
    this.phase = 'held';
    return [{ type: 'long-press', x: this.start.x, y: this.start.y }];
  }

  /** Drops a buffered tap whose double-tap window has closed. */
  expireTap(time: number): void {
    if (this.pendingTap && time - this.pendingTap.time > this.config.doubleTapMs) this.pendingTap = null;
  }
}