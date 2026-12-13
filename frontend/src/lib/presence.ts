import { useEffect, useRef, useState } from 'react';

/* Exit choreography without an animation runtime (交互精度 §可中断动画).
 *
 * An element that fades out has to stay mounted until the CSS animation ends; React would
 * otherwise drop it in the same commit that sets `open = false` and the exit never plays. This
 * hook owns that delay, so the animation stays declarative (CSS keyframes for each
 * `[data-state]`) and the component only asks "am I still on screen?".
 */

export type PresencePhase = 'open' | 'closing' | 'closed';

export type Presence = {
  /** True while the element should be rendered (open or playing its exit). */
  mounted: boolean;
  /** Feed straight into `data-state` so the stylesheet picks the right keyframes. */
  phase: PresencePhase;
};

export function usePresence(open: boolean, exitMs: number): Presence {
  const [phase, setPhase] = useState<PresencePhase>(open ? 'open' : 'closed');
  // A ref, not the state updater: updaters are not guaranteed to run synchronously, and missing
  // that timing leaves the element stuck in `closing` with no timer to finish it.
  const mountedRef = useRef(open);

  useEffect(() => {
    if (open) {
      mountedRef.current = true;
      setPhase('open');
      return undefined;
    }
    if (!mountedRef.current) {
      setPhase('closed');
      return undefined;
    }
    if (exitMs <= 0) {
      mountedRef.current = false;
      setPhase('closed');
      return undefined;
    }
    setPhase('closing');
    const timer = window.setTimeout(() => {
      mountedRef.current = false;
      setPhase('closed');
    }, exitMs);
    return () => window.clearTimeout(timer);
  }, [exitMs, open]);

  return { mounted: phase !== 'closed', phase };
}
