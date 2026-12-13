import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import * as ContextMenuPrimitive from '@radix-ui/react-context-menu';
import type { ReactNode } from 'react';

import { cn } from '../../lib/cn';
import { useGlassRefraction } from '../../lib/glassRefraction';

/** .menu-surface is 16px round; menus float over the timeline, so their rim bends it. */
const menuGlass = { radius: 16, depth: 10, strength: 7, frost: true };
const contentClass = 'menu-surface surface-glass z-50 min-w-[200px] overflow-hidden rounded-[10px] border border-divider bg-sidebar p-1 text-ink shadow-dialog';
const itemClass = 'flex h-8 cursor-pointer select-none items-center gap-3 rounded-[6px] px-2.5 text-body outline-none data-[highlighted]:bg-hover data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 [&_svg]:size-[18px] [&_svg]:text-ink-2';

export type MenuItem = {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Shown at the item's end, e.g. a count. */
  trailing?: ReactNode;
};

function itemClasses(item: MenuItem) {
  return cn(itemClass, item.danger && 'text-danger-text [&_svg]:text-danger-text');
}

/** Dropdown menu (hamburger, header "more"). */
export function DropdownMenu({ trigger, items, align = 'start', side, onOpenChange, contentClassName }: {
  trigger: ReactNode; items: MenuItem[]; align?: 'start' | 'end';
  side?: 'top' | 'bottom';
  onOpenChange?: (open: boolean) => void; contentClassName?: string;
}) {
  const glassRef = useGlassRefraction(menuGlass);
  return (
    <DropdownMenuPrimitive.Root modal={false} onOpenChange={onOpenChange}>
      <DropdownMenuPrimitive.Trigger asChild>{trigger}</DropdownMenuPrimitive.Trigger>
      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content ref={glassRef} align={align} side={side} sideOffset={8} className={cn(contentClass, contentClassName)}>
          {items.map((item) => (
            <DropdownMenuPrimitive.Item key={item.label} disabled={item.disabled} onSelect={item.onSelect} className={itemClasses(item)}>
              {item.icon}<span className="flex-1">{item.label}</span>{item.trailing}
            </DropdownMenuPrimitive.Item>
          ))}
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    </DropdownMenuPrimitive.Root>
  );
}

/** Right-click menu with the same items as a message's hover action bar. */
export function ContextMenu({ items, children }: { items: MenuItem[]; children: ReactNode }) {
  const glassRef = useGlassRefraction(menuGlass);
  return (
    <ContextMenuPrimitive.Root modal={false}>
      <ContextMenuPrimitive.Trigger asChild>{children}</ContextMenuPrimitive.Trigger>
      <ContextMenuPrimitive.Portal>
        <ContextMenuPrimitive.Content ref={glassRef} className={contentClass}>
          {items.map((item) => (
            <ContextMenuPrimitive.Item key={item.label} disabled={item.disabled} onSelect={item.onSelect} className={itemClasses(item)}>
              {item.icon}<span className="flex-1">{item.label}</span>{item.trailing}
            </ContextMenuPrimitive.Item>
          ))}
        </ContextMenuPrimitive.Content>
      </ContextMenuPrimitive.Portal>
    </ContextMenuPrimitive.Root>
  );
}
