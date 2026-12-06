import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '../../lib/cn';
import { duration, ease, easeExit, scaled, useEffectsDisabled } from '../../lib/motion';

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

const SPRING_TRANSITION = { type: 'spring' as const, stiffness: 380, damping: 28, mass: 0.9 };

/**
 * The shared modal surface. Radix supplies focus trapping, naming and Esc handling.
 */
export function Dialog({
  open, onOpenChange, title, headerLeading, hideTitle = false, description, dismissible = true, motionPreset = 'default', className, children
}: DialogProps) {
  const reduced = useEffectsDisabled();
  const isSpring = motionPreset === 'spring';
  const block = (event: Event) => { if (!dismissible) event.preventDefault(); };

  const overlayInitial = reduced ? false : { opacity: 0 };
  const overlayExit = reduced
    ? { opacity: 0, transition: { duration: 0 } }
    : { opacity: 0, transition: { duration: scaled(duration.exit), ease: easeExit } };
  const overlayTransition = reduced
    ? { duration: 0 }
    : { duration: scaled(isSpring ? 0.22 : duration.surface), ease };

  const contentInitial = reduced
    ? false
    : isSpring
      ? { opacity: 0, y: 16, scale: 0.92 }
      : { opacity: 0, y: 12, scale: 0.97 };
  const contentExit = reduced
    ? { opacity: 0, transition: { duration: 0 } }
    : isSpring
      ? { opacity: 0, y: 10, scale: 0.96, transition: { duration: scaled(duration.exit), ease: easeExit } }
      : { opacity: 0, y: 12, scale: 0.97, transition: { duration: scaled(duration.exit), ease: easeExit } };
  const contentTransition = reduced
    ? { duration: 0 }
    : isSpring
      ? SPRING_TRANSITION
      : { duration: scaled(duration.open), ease, opacity: { duration: scaled(duration.surface), ease } };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (next || dismissible) onOpenChange(next); }}>
      <AnimatePresence>
        {open && (
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Overlay asChild forceMount>
              <motion.div
                className={cn('fixed inset-0 z-40 overflow-hidden overscroll-contain bg-overlay', isSpring && 'backdrop-blur-[6px]')}
                initial={overlayInitial} animate={{ opacity: 1 }} exit={overlayExit} transition={overlayTransition} />
            </DialogPrimitive.Overlay>
            <div className="fixed inset-0 z-50 grid place-items-center p-4 pointer-events-none">
              <DialogPrimitive.Content asChild forceMount onEscapeKeyDown={block} onPointerDownOutside={block} onInteractOutside={block}>
                <motion.section
                  data-motion-preset={reduced ? 'instant' : motionPreset}
                  className={cn('dialog-surface surface-glass pointer-events-auto relative flex max-h-[calc(100vh-64px)] w-full max-w-[440px] flex-col overflow-hidden overscroll-contain rounded-[12px] border border-divider text-ink shadow-dialog', className)}
                  initial={contentInitial} animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={contentExit} transition={contentTransition}>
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
                </motion.section>
              </DialogPrimitive.Content>
            </div>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}
