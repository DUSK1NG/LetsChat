import { flushSync } from 'react-dom';

export type WavePoint = { x: number; y: number };

export type WaveTransitionOptions = {
  /** 波的原点：手动传点击坐标最准；缺省用最近一次指针位置，再缺省用视口中心。 */
  origin?: WavePoint | null;
  /** 用户显式关闭动效（data-effects=off / 减弱动态）时传 false，直接切换、不抓快照。 */
  enabled?: boolean;
};

type ViewTransitionLike = { finished?: Promise<unknown> } | undefined;
type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionLike;
};

const WAVE_ATTR = 'data-wave';
let pointerOrigin: WavePoint | null = null;
let pointerTracking = false;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * 波扩散需要点击瞬间的坐标，而 startViewTransition 的回调是异步执行的，
 * 所以必须在捕获阶段先记下指针位置，否则永远只能从视口中心扩散。
 */
export function trackWavePointer(): void {
  if (pointerTracking || typeof window === 'undefined') return;
  pointerTracking = true;
  window.addEventListener('pointerdown', (event: PointerEvent) => {
    pointerOrigin = { x: event.clientX, y: event.clientY };
  }, { capture: true, passive: true });
}

export function lastPointerOrigin(): WavePoint | null {
  return pointerOrigin;
}

export function resetWavePointerForTest(): void {
  pointerOrigin = null;
  pointerTracking = false;
}

export function centerOrigin(): WavePoint {
  const width = typeof window === 'undefined' ? 0 : window.innerWidth;
  const height = typeof window === 'undefined' ? 0 : window.innerHeight;
  return { x: width / 2, y: height / 2 };
}

/** 覆盖视口四角所需的最大半径：波必须保证结束时整屏都是新画面，否则角落会露出旧屏。 */
export function waveRadiusFrom(point: WavePoint, width: number, height: number): number {
  const dx = Math.max(point.x, Math.max(width - point.x, 0));
  const dy = Math.max(point.y, Math.max(height - point.y, 0));
  return Math.ceil(Math.hypot(dx, dy));
}

/** App 把用户的「减弱动态/关闭动效」写在 html[data-effects] 上；组件可直接读它，省掉一层 prop 传递。 */
export function documentEffectsEnabled(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.dataset.effects !== 'off';
}

export function canWaveTransition(): boolean {
  if (typeof document === 'undefined') return false;
  return typeof (document as ViewTransitionDocument).startViewTransition === 'function';
}

/**
 * 把一次状态切换包进 View Transition：新画面以点击点为圆心扩散，旧画面被向内推开。
 * 不支持 VT / 减弱动态 / 用户关闭动效时，退化成同步切换，行为与今天完全一致。
 */
export function runWaveTransition(update: () => void, options: WaveTransitionOptions = {}): void {
  const enabled = options.enabled !== false;
  if (!enabled || prefersReducedMotion() || !canWaveTransition()) {
    update();
    return;
  }
  const origin = options.origin ?? lastPointerOrigin() ?? centerOrigin();
  const width = window.innerWidth;
  const height = window.innerHeight;
  const root = document.documentElement;
  root.style.setProperty('--wave-x', `${Math.round(origin.x)}px`);
  root.style.setProperty('--wave-y', `${Math.round(origin.y)}px`);
  root.style.setProperty('--wave-r', `${waveRadiusFrom(origin, width, height)}px`);

  let applied = false;
  const apply = () => {
    if (applied) return;
    applied = true;
    flushSync(update);
  };
  try {
    const transition = (document as ViewTransitionDocument).startViewTransition?.(apply);
    root.setAttribute(WAVE_ATTR, 'on');
    const clear = () => { root.removeAttribute(WAVE_ATTR); };
    if (transition?.finished) transition.finished.then(clear, clear);
    else setTimeout(clear, 0);
  } catch {
    apply();
  }
}