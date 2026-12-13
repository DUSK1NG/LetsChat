import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '../../lib/cn';
import { useGlassRefraction } from '../../lib/glassRefraction';
import { presenceExitMs, useEffectsDisabled } from '../../lib/motion';
import { usePresence } from '../../lib/presence';

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Optional leading icon/mark placed next to the dialog title. */
  headerLeading?: ReactNode;
  /** Visually hide the title while keeping it as the dialog's accessible name. */
  hideTitle?: boolean;
  description?: ReactNode;
  /** When false the dialog cannot be dismissed with Esc, the overlay or a close button. */
  dismissible?: boolean;
  /** Entrance motion style: default surface fade/slide, or spring pop for high-priority prompts. */
  motionPreset?: 'default' | 'spring';
  className?: string;
  children: ReactNode;
};

/**
 * The shared modal surface. Radix supplies focus trapping, naming and Esc handling.
 * Entrance and exit choreography is CSS (`[data-state]` keyframes in app.css); `usePresence`
 * only keeps the portal mounted until the exit animation has played.
 */
export function Dialog({
  open, onOpenChange, title, headerLeading, hideTitle = false, description, dismissible = true, motionPreset = 'default', className, children
}: DialogProps) {
  const reduced = useEffectsDisabled();
  const presence = usePresence(open, presenceExitMs());
  const isSpring = motionPreset === 'spring';
  const closing = presence.phase === 'closing';
  const block = (event: Event) => { if (!dismissible) event.preventDefault(); };
  const glassRef = useGlassRefraction({ radius: 12, depth: 14, strength: 10, frost: true });

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (next || dismissible) onOpenChange(next); }}>
      <DialogPrimitive.Portal forceMount>
        {presence.mounted && (
          <>
            <DialogPrimitive.Overlay asChild forceMount>
              <div data-state={presence.phase} aria-hidden={closing || undefined}
                className={cn('dialog-overlay fixed inset-0 z-40 overflow-hidden overscroll-contain bg-overlay', isSpring && 'backdrop-blur-[6px]')} />
            </DialogPrimitive.Overlay>
            <div className="fixed inset-0 z-50 grid place-items-center p-4 pointer-events-none">
              <DialogPrimitive.Content asChild forceMount onEscapeKeyDown={block} onPointerDownOutside={block} onInteractOutside={block}>
                <section ref={glassRef}
                  data-motion-preset={reduced ? 'instant' : motionPreset}
                  data-state={presence.phase}
                  inert={closing || undefined}
                  className={cn('dialog-surface surface-glass pointer-events-auto relative flex max-h-[calc(100vh-64px)] w-full max-w-[440px] flex-col overflow-hidden overscroll-contain rounded-[12px] border border-divider text-ink shadow-dialog', className)}>
                  <header className={cn('flex items-center gap-3 px-6 pt-6', hideTitle && 'visually-hidden')}>
                    {headerLeading}
                    <DialogPrimitive.Title className="flex-1 text-title font-semibold">{title}</DialogPrimitive.Title>
                    {dismissible && !hideTitle && (
                      <DialogPrimitive.Close aria-label="close" className="press -mr-2 inline-flex size-8 items-center justify-center rounded-full text-ink-2 hover:bg-hover hover:text-ink cursor-pointer">
                        <X size={18} aria-hidden="true" />
                      </DialogPrimitive.Close>
                    )}
                  </header>
                  {description
                    ? <DialogPrimitive.Description className="px-6 pt-2 text-small text-ink-2">{description}</DialogPrimitive.Description>
                    : <DialogPrimitive.Description className="visually-hidden">{title}</DialogPrimitive.Description>}
                  <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6 pt-4">{children}</div>
                  {dismissible && hideTitle && (
                    <DialogPrimitive.Close aria-label="close" className="press absolute right-3 top-3 z-10 inline-flex size-8 items-center justify-center rounded-full bg-overlay text-on-accent cursor-pointer">
                      <X size={18} aria-hidden="true" />
                    </DialogPrimitive.Close>
                  )}
                </section>
              </DialogPrimitive.Content>
            </div>
          </>
        )}
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
