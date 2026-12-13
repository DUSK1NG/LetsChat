import { useCallback, useRef } from 'react';
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs';
import { useHorizontalGlassLens } from '../ui/glassLens';
import { useGlassRefraction } from '../../lib/glassRefraction';

import type { ConversationFilter } from './conversations';

const tabs: { value: ConversationFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'rooms', label: '群聊' },
  { value: 'direct', label: '私聊' }
];

/** 会话筛选：清透玻璃透镜滑块（0px 模糊、支持点选与按住拖动看字）。 */
export function FilterTabs({ value, onValueChange, counts }: { value: ConversationFilter; onValueChange: (value: ConversationFilter) => void; counts?: Partial<Record<ConversationFilter, number>> }) {
  const listRef = useRef<HTMLDivElement>(null);
  const selectByEl = useCallback((el: HTMLElement) => {
    const next = el.dataset.filterValue;
    if (next) onValueChange(next as ConversationFilter);
  }, [onValueChange]);
  useHorizontalGlassLens(listRef, value, '[role="tab"]', selectByEl);
  const thumbRef = useRef<HTMLSpanElement>(null);
  useGlassRefraction(thumbRef, { radius: 12, depth: 7, strength: 5 });

  return (
    <Tabs value={value} onValueChange={(next) => onValueChange(next as ConversationFilter)}>
      <div className="mx-3 mb-2">
        <TabsList ref={listRef} aria-label="会话筛选" className="seg-pill seg-pill-grid grid-cols-3">
          <span ref={thumbRef} className="glass-lens-thumb" aria-hidden="true" />
          {tabs.map((tab) => {
            const count = counts?.[tab.value];
            return (
              <TabsTrigger key={tab.value} value={tab.value} data-filter-value={tab.value}
                className="seg-pill-item press flex h-7 cursor-pointer items-center justify-center gap-1 rounded-[12px] text-small font-medium text-ink-3 hover:text-ink-2 aria-selected:font-semibold aria-selected:text-ink">
                {tab.label}
                {count ? <span className="num text-small text-ink-3">{count}</span> : null}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </div>
    </Tabs>
  );
}
