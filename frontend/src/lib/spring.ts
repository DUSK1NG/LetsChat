/* Spring physics for interruptible, velocity-continuous motion (交互精度 §动效).
 *
 * Framer Motion's `animate(x, y, { type: 'spring' })` restarts from zero velocity when it is
 * retargeted, which is exactly the twitch this file exists to avoid: a send button caught
 * mid-recoil, a lens caught mid-glide, a panel caught mid-open. Here the state (position +
 * velocity) is ours, so `retarget()` carries the current velocity into the new target and the
 * motion stays continuous.
 *
 * Everything is pure except `createSpring`, which only owns a rAF loop.
 */

export type SpringConfig = {
  /** Hooke constant: how hard the spring pulls toward the target. */
  stiffness: number;
  /** Viscous damping: how fast motion bleeds off. */
  damping: number;
  /** Inertia. Heavier masses feel deliberative. */
  mass: number;
  /** Settle threshold in px; below it the spring is considered arrived. */
  restDelta: number;
  /** Settle threshold in px/s. */
  restSpeed: number;
};

export type SpringState = { x: number; v: number };

type SpringPreset = Omit<SpringConfig, 'restDelta' | 'restSpeed'> & Partial<Pick<SpringConfig, 'restDelta' | 'restSpeed'>>;

const restDefaults = { restDelta: 0.5, restSpeed: 8 };

/**
 * Presets, tuned by damping ratio ζ = damping / (2·√(stiffness·mass)):
 * - press   ζ≈0.73  recoil of a control under the finger
 * - snappy  ζ≈0.73  lens / thumb travel, quick and slightly alive
 * - settle  ζ≈0.90  surfaces, panels, anything carrying text
 * - gentle  ζ≈0.91  large layout shifts the eye should not chase
 */
export const springPresets = {
  press: { stiffness: 900, damping: 44, mass: 1, ...restDefaults },
  snappy: { stiffness: 420, damping: 30, mass: 1, ...restDefaults },
  settle: { stiffness: 210, damping: 26, mass: 1, ...restDefaults },
  gentle: { stiffness: 120, damping: 20, mass: 1, ...restDefaults },
  /** Row reflow after an insert/delete: the numbers the timeline used under Framer Motion (ζ≈0.88). */
  thread: { stiffness: 158, damping: 22.1, mass: 1, ...restDefaults },
} satisfies Record<string, SpringPreset>;

export type SpringPresetName = keyof typeof springPresets;

export function normalizeSpring(config: Partial<SpringConfig> & Pick<SpringConfig, 'stiffness' | 'damping' | 'mass'>): SpringConfig {
  return {
    stiffness: Math.max(1, config.stiffness),
    damping: Math.max(0, config.damping),
    mass: Math.max(0.01, config.mass),
    restDelta: config.restDelta ?? restDefaults.restDelta,
    restSpeed: config.restSpeed ?? restDefaults.restSpeed
  };
}

/** ζ < 1 overshoots, ζ = 1 has no overshoot, ζ > 1 is sluggish. */
export function dampingRatio(config: Pick<SpringConfig, 'stiffness' | 'damping' | 'mass'>): number {
  const critical = 2 * Math.sqrt(Math.max(0, config.stiffness) * Math.max(0.01, config.mass));
  return critical === 0 ? 0 : config.damping / critical;
}

/** Natural period in ms — the rhythm a spring wants before damping is accounted for. */
export function naturalPeriodMs(config: Pick<SpringConfig, 'stiffness' | 'mass'>): number {
  const omega = Math.sqrt(Math.max(1, config.stiffness) / Math.max(0.01, config.mass));
  return (2 * Math.PI * 1000) / omega;
}

const MAX_SUBSTEP_S = 1 / 240;
const MAX_FRAME_S = 1 / 15;

/**
 * One integration step (semi-implicit Euler, fixed sub-steps so a dropped frame cannot explode).
 * `dt` is clamped: after a tab wake or a long GC pause the spring resumes from where it was
 * rather than teleporting to the target in a single 800ms frame.
 */
export function stepSpring(state: SpringState, target: number, config: SpringConfig, dt: number): SpringState {
  const span = Math.min(Math.max(dt, 0), MAX_FRAME_S);
  if (span === 0) return { ...state };
  const steps = Math.max(1, Math.ceil(span / MAX_SUBSTEP_S));
  const h = span / steps;
  let { x, v } = state;
  for (let i = 0; i < steps; i += 1) {
    const acceleration = (-config.stiffness * (x - target) - config.damping * v) / config.mass;
    v += acceleration * h;
    x += v * h;
  }
  return { x, v };
}

export function isAtRest(state: SpringState, target: number, config: Pick<SpringConfig, 'restDelta' | 'restSpeed'>): boolean {
  return Math.abs(state.x - target) <= config.restDelta && Math.abs(state.v) <= config.restSpeed;
}

export type SpringHandle = {
  /** Aim at a new target without losing speed. Returns the velocity that was carried over. */
  retarget: (target: number, options?: { velocity?: number }) => number;
  /** Stop the loop where it is; `state()` still reports the interrupted position and velocity. */
  stop: () => void;
  state: () => SpringState;
  target: () => number;
};

export type SpringOptions = {
  from?: number;
  velocity?: number;
  to: number;
  config?: SpringConfig;
  onUpdate?: (x: number, v: number) => void;
  onComplete?: (x: number) => void;
  /** Injected in tests; defaults to `requestAnimationFrame`. */
  raf?: (callback: (time: number) => void) => number;
  /** Paired with `raf`; defaults to `cancelAnimationFrame`. */
  cancel?: (handle: number) => void;
};

export function createSpring(options: SpringOptions): SpringHandle {
  const config = normalizeSpring(options.config ?? springPresets.settle);
  const raf = options.raf ?? ((callback: (time: number) => void) => requestAnimationFrame(callback));
  const cancel = options.cancel ?? ((handle: number) => cancelAnimationFrame(handle));
  let state: SpringState = { x: options.from ?? 0, v: options.velocity ?? 0 };
  let target = options.to;
  let last: number | null = null;
  let frame: number | null = null;
  let stopped = false;

  const tick = (time: number) => {
    frame = null;
    if (stopped) return;
    const dt = last === null ? 1 / 60 : (time - last) / 1000;
    last = time;
    state = stepSpring(state, target, config, dt);
    options.onUpdate?.(state.x, state.v);
    if (isAtRest(state, target, config)) {
      state = { x: target, v: 0 };
      options.onComplete?.(target);
      return;
    }
    frame = raf(tick);
  };

  frame = raf(tick);

  return {
    retarget(next, retargetOptions) {
      target = next;
      if (retargetOptions?.velocity !== undefined) state = { ...state, v: retargetOptions.velocity };
      last = null;
      if (!stopped && frame === null) frame = raf(tick);
      return state.v;
    },
    stop() {
      stopped = true;
      if (frame !== null) cancel(frame);
      frame = null;
    },
    state: () => ({ ...state }),
    target: () => target
  };
}