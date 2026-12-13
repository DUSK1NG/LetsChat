import type { CSSProperties, ReactNode } from 'react';

import { cn } from '../../lib/cn';

/** Skeleton block: a flat pulse at the content's real size — never a spinner (spec §10). */
export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span aria-hidden="true" style={style} className={cn('block rounded-sm bg-hover [animation:skeleton-pulse_1.4s_var(--ease)_infinite]', className)} />;
}

/** Empty state: icon + one sentence + the primary action. */
export function EmptyState({ icon, title, description, action, className }: { icon: ReactNode; title: string; description?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-2 px-6 py-8 text-center', className)}>
      <span aria-hidden="true" className="mb-2 text-ink-3 [&_svg]:size-12">{icon}</span>
      <p className="text-title font-semibold text-ink">{title}</p>
      {description && <p className="max-w-[280px] text-small text-ink-2">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
