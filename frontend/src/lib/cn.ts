import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': ['text-body', 'text-small', 'text-title', 'text-name', 'text-message']
    }
  }
});

/** Merge class names, letting later Tailwind utilities override earlier ones without custom font sizes clobbering text colors. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
