import { useCallback, useRef } from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';
import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';

import { cn } from '../../lib/cn';
import { useGlassRefraction } from '../../lib/glassRefraction';
import { useHorizontalGlassLens } from './glassLens';

/** shadcn/ui Switch. Renders role="switch" with aria-checked. */
export function Switch({ checked, onCheckedChange, label, disabled }: { checked: boolean; onCheckedChange: (checked: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <SwitchPrimitive.Root checked={checked} onCheckedChange={onCheckedChange} aria-label={label} disabled={disabled}
      className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-well transition-ui transition-colors data-[state=checked]:bg-accent disabled:cursor-not-allowed disabled:opacity-50">
      <SwitchPrimitive.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform transition-ui data-[state=checked]:translate-x-[22px]" />
    </SwitchPrimitive.Root>
  );
}

export type RadioOption<T extends string> = { value: T; label: string; swatch?: string };

/** shadcn/ui RadioGroup rendered as a crystal-clear glass lens segmented control (role="radiogroup" / "radio"). */
export function SegmentedRadio<T extends string>({ value, onValueChange, options, label }: { value: T; onValueChange: (value: T) => void; options: RadioOption<T>[]; label: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const selectByEl = useCallback((el: HTMLElement) => {
    const next = el.dataset.radioValue;
    if (next) onValueChange(next as T);
  }, [onValueChange]);
  useHorizontalGlassLens(rootRef, value, '[role="radio"]', selectByEl);
  const thumbRef = useGlassRefraction({ radius: 12, depth: 7, strength: 5 });

  return (
    <RadioGroupPrimitive.Root ref={rootRef} value={value} onValueChange={(next) => onValueChange(next as T)} aria-label={label}
      className="seg-pill gap-0.5">
      <span ref={thumbRef} className="glass-lens-thumb" aria-hidden="true" />
      {options.map((option) => (
        <RadioGroupPrimitive.Item key={option.value} value={option.value} data-radio-value={option.value} aria-label={option.label}
          className="seg-pill-item press inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[12px] px-3 text-small text-ink-3 hover:text-ink-2 data-[state=checked]:text-ink">
          {option.swatch && <span aria-hidden="true" className="size-3 rounded-full" style={{ background: `var(${option.swatch})` }} />}
          {option.label}
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  );
}

export type SelectOption = { value: string; label: string };

/** shadcn/ui Select (role="combobox"). */
export function Select({ value, onValueChange, options, label }: { value: string; onValueChange: (value: string) => void; options: SelectOption[]; label: string }) {
  const listGlass = useGlassRefraction({ radius: 16, depth: 10, strength: 7, frost: true });
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange}>
      <SelectPrimitive.Trigger aria-label={label}
        className="press inline-flex h-9 min-w-[160px] cursor-pointer items-center justify-between gap-2 rounded-[14px] bg-well px-3 text-body text-ink">
        <SelectPrimitive.Value />
        <SelectPrimitive.Icon><ChevronDown size={16} className="text-ink-2" aria-hidden="true" /></SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content ref={listGlass} position="popper" sideOffset={4} className="menu-surface lg-elevated z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden p-1">
          <SelectPrimitive.Viewport>
            {options.map((option) => (
              <SelectPrimitive.Item key={option.value} value={option.value}
                className={cn('relative flex h-9 cursor-pointer select-none items-center rounded-[10px] pl-8 pr-3 text-body text-ink outline-none data-[highlighted]:bg-hover')}>
                <SelectPrimitive.ItemIndicator className="absolute left-2 inline-flex"><Check size={16} className="text-accent-text" aria-hidden="true" /></SelectPrimitive.ItemIndicator>
                <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
