/* Cubic-bezier easing evaluated in JS (交互精度 §响应速度).
 *
 * CSS eases are declarative and composited; JS-driven motion (a scroll glide, a spring that has to
 * report progress) cannot use them, and hand-rolled approximations drift from the visual rhythm of
 * the CSS transitions beside them. This solver reads the same four control points the CSS keywords
 * are built from, so a JS glide and a CSS panel move to the same curve.
 */

/** Solves y for a given x on the cubic-bezier(x1, y1, x2, y2) curve. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const curveX = (t: number) => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  const curveY = (t: number) => 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  // Newton-Raphson where the curve is well behaved, bisection as the safety net for flat regions.
  const solveT = (x: number) => {
    let t = x;
    for (let i = 0; i < 8; i += 1) {
      const current = curveX(t) - x;
      if (Math.abs(current) < 1e-6) return t;
      const slope = 3 * (1 - t) * (1 - t) * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t * t * (1 - x2);
      if (Math.abs(slope) < 1e-6) break;
      t -= current / slope;
    }
    let low = 0;
    let high = 1;
    t = x;
    for (let i = 0; i < 24; i += 1) {
      const value = curveX(t);
      if (Math.abs(value - x) < 1e-6) break;
      if (value < x) low = t; else high = t;
      t = (low + high) / 2;
    }
    return t;
  };
  return (progress: number) => {
    if (!Number.isFinite(progress) || progress <= 0) return 0;
    if (progress >= 1) return 1;
    return curveY(solveT(progress));
  };
}

/** The spec's entrance curve (CSS `--ease`), so JS motion matches the stylesheet. */
export const easeOutSpec = cubicBezier(0.22, 1, 0.36, 1);
/** The scroll glide curve used by the message timeline. */
export const easeGlide = cubicBezier(0.16, 1, 0.3, 1);
