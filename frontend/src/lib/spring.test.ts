import { describe, expect, it, vi } from 'vitest';

import {
  createSpring,
  dampingRatio,
  isAtRest,
  naturalPeriodMs,
  normalizeSpring,
  springPresets,
  stepSpring,
  type SpringConfig
} from './spring';

const criticallyDamped: SpringConfig = normalizeSpring({ stiffness: 200, damping: 2 * Math.sqrt(200), mass: 1 });
const underdamped: SpringConfig = normalizeSpring({ stiffness: 200, damping: 8, mass: 1 });

function fakeRaf() {
  const queue = new Map<number, (time: number) => void>();
  let nextId = 0;
  let clock = 0;
  return {
    raf: (callback: (time: number) => void) => {
      nextId += 1;
      queue.set(nextId, callback);
      return nextId;
    },
    cancel: (handle: number) => { queue.delete(handle); },
    advance(ms: number) {
      clock += ms;
      const running = [...queue.values()];
      queue.clear();
      for (const callback of running) callback(clock);
    },
    pending: () => queue.size
  };
}

describe('spring presets', () => {
  it('keeps every preset near or below critical damping and ordered from tight to soft', () => {
    const ratios = (Object.keys(springPresets) as (keyof typeof springPresets)[]).map((name) => dampingRatio(springPresets[name]));
    for (const ratio of ratios) expect(ratio).toBeGreaterThan(0.6);
    expect(springPresets.press.stiffness).toBeGreaterThan(springPresets.snappy.stiffness);
    expect(springPresets.snappy.stiffness).toBeGreaterThan(springPresets.settle.stiffness);
    expect(springPresets.settle.stiffness).toBeGreaterThan(springPresets.gentle.stiffness);
  });

  it('derives a natural period from stiffness and mass', () => {
    const period = naturalPeriodMs({ stiffness: 100, mass: 1 });
    expect(period).toBeCloseTo(628.3, 0);
  });
});

describe('stepSpring', () => {
  const drive = (config: SpringConfig, seconds: number) => {
    let state = { x: -100, v: 0 };
    const dt = 1 / 120;
    let peak = state.x;
    for (let t = 0; t < seconds; t += dt) {
      state = stepSpring(state, 0, config, dt);
      peak = Math.max(peak, state.x);
    }
    return { state, peak };
  };

  it('approaches a critically damped target without overshoot', () => {
    const { state, peak } = drive(criticallyDamped, 2);
    expect(peak).toBeLessThanOrEqual(0.001);
    expect(Math.abs(state.x)).toBeLessThan(0.5);
  });

  it('overshoots when underdamped', () => {
    const { peak } = drive(underdamped, 2);
    expect(peak).toBeGreaterThan(5);
  });

  it('clamps a stalled frame instead of teleporting or exploding', () => {
    const rested = stepSpring({ x: -100, v: 0 }, 0, criticallyDamped, 5);
    expect(Number.isFinite(rested.x)).toBe(true);
    expect(Math.abs(rested.x)).toBeLessThanOrEqual(100);
    expect(rested.v).toBeCloseTo(stepSpring({ x: -100, v: 0 }, 0, criticallyDamped, 1 / 15).v, 5);
  });

  it('reports rest only inside both the distance and speed thresholds', () => {
    expect(isAtRest({ x: 0.2, v: 1 }, 0, { restDelta: 0.5, restSpeed: 8 })).toBe(true);
    expect(isAtRest({ x: 0.2, v: 20 }, 0, { restDelta: 0.5, restSpeed: 8 })).toBe(false);
    expect(isAtRest({ x: 4, v: 0 }, 0, { restDelta: 0.5, restSpeed: 8 })).toBe(false);
  });
});

describe('createSpring', () => {
  it('carries the live velocity into a new target instead of restarting at zero', () => {
    const clock = fakeRaf();
    const updates: number[] = [];
    const spring = createSpring({
      from: 0,
      to: 100,
      config: normalizeSpring({ stiffness: 210, damping: 26, mass: 1 }),
      raf: clock.raf, cancel: clock.cancel,
      onUpdate: (x) => updates.push(x)
    });

    clock.advance(16);
    const moving = spring.state();
    expect(moving.v).toBeGreaterThan(0);

    const carried = spring.retarget(0);
    expect(carried).toBeCloseTo(moving.v, 6);
    expect(spring.target()).toBe(0);

    clock.advance(16);
    // The spring is still travelling the old direction for a frame: that is velocity continuity.
    expect(spring.state().x).toBeGreaterThan(moving.x);
    expect(updates.length).toBeGreaterThanOrEqual(2);
  });

  it('lets a caller overrule the carried velocity', () => {
    const clock = fakeRaf();
    const spring = createSpring({ from: 0, to: 100, raf: clock.raf, cancel: clock.cancel });
    clock.advance(16);
    spring.retarget(0, { velocity: 0 });
    expect(spring.state().v).toBe(0);
  });

  it('stops scheduling after stop() and keeps the interrupted state readable', () => {
    const clock = fakeRaf();
    const onComplete = vi.fn();
    const spring = createSpring({ from: 0, to: 100, raf: clock.raf, cancel: clock.cancel, onComplete });
    clock.advance(16);
    const interrupted = spring.state();
    spring.stop();
    expect(clock.pending()).toBe(0);
    expect(spring.state()).toEqual(interrupted);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('completes exactly once when it settles, and reports the target', () => {
    const clock = fakeRaf();
    const onComplete = vi.fn();
    createSpring({
      from: 0,
      to: 12,
      config: normalizeSpring({ stiffness: 900, damping: 44, mass: 1 }),
      raf: clock.raf, cancel: clock.cancel,
      onComplete
    });
    for (let i = 0; i < 400; i += 1) clock.advance(16);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(12);
  });
});