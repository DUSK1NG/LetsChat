import { memo } from 'react';
import { Bell, BellOff, Bot, Lock, MonitorSmartphone } from 'lucide-react';

import { Avatar } from '../ui/avatar';
import { ContextMenu } from '../ui/menu';
import { cn } from '../../lib/cn';
import { useMessageScent } from '../../lib/useMessageScent';
import { entryLabel, formatUnread, type ConversationEntry } from './conversations';

type ConversationRowProps = {
  entry: ConversationEntry;
  active: boolean;
  muted?: boolean;
  onToggleMute?: (key: string) => void;
  onSelect: (entry: ConversationEntry) => void;
};

/**
 * Conversation row: avatar · name and secondary line · unread badge (spec §3).
 * Right-clicking toggles per-conversation mute (仅 @我 提醒).
 */
export const ConversationRow = memo(function ConversationRow({ entry, active, muted = false, onToggleMute, onSelect }: ConversationRowProps) {
  const label = entryLabel(entry);
  const isSelfDevice = entry.kind === 'dm' && entry.direct.selfDevice === true;
  const isAiBot = entry.kind === 'dm' && !isSelfDevice && !entry.direct.mls
    && (/^bot/i.test(entry.direct.userCode) || /\b(ai|bot)\b|机器人/i.test(entry.direct.displayName));
  const secondary = entry.kind === 'room'
    ? `${entry.room.memberCount} 人${entry.room.private ? ' · 私有' : ''}`
    : entry.kind === 'group' ? `${entry.group.memberCount} 人`
    : isSelfDevice ? '跨设备传文件与备忘' : `#${entry.direct.userCode}`;
  // Information scent (spec §信息架构): the last line of the conversation says more about
  // "is this worth opening" than a member count does, so it takes the second line when known
  // and the old line survives as the tooltip.
  // The bridge publishes it from the conversation's history (fetched on connect too); the
  // session memory covers a bridge that does not send it.
  const published = entry.kind === 'room' ? entry.room.lastMessagePreview
    : entry.kind === 'group' ? entry.group.lastMessagePreview
    : entry.direct.lastMessagePreview;
  const remembered = useMessageScent(entry.key);
  const scent = published || remembered;
  const button = (
    <button type="button" aria-label={label} aria-current={active ? 'page' : undefined} onClick={() => onSelect(entry)}
      className={cn('press group flex h-full w-full min-w-0 cursor-pointer items-center gap-2.5 overflow-hidden rounded-[14px] px-2.5 text-left',
        active ? 'bg-active' : 'hover:bg-hover')}>
      <Avatar name={entry.title} seed={entry.seed} size={32}
        online={entry.kind === 'dm' ? entry.online === true : undefined}
        ringClass={active ? 'ring-active' : 'ring-sidebar group-hover:ring-hover'} />
      <span className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <span className="flex min-w-0 items-center gap-1">
          {isSelfDevice && (
            <span role="img" aria-label="我的设备" title="我的设备 · 文件传输助手" className="inline-flex shrink-0 text-accent-text"><MonitorSmartphone size={14} aria-hidden="true" /></span>
          )}
          {entry.kind === 'room' && entry.room.private && (
            <span role="img" aria-label="私密频道" title="私密频道" className="inline-flex shrink-0 text-warning"><Lock size={14} aria-hidden="true" /></span>
          )}
          <span className="truncate text-[13px] leading-[18px] font-medium text-ink">{entry.title}</span>
          {isAiBot && (
            <span title="AI 对话 · 非加密" aria-label={`${entry.title} AI 对话`} className="inline-flex shrink-0 text-ink-3">
              <Bot size={14} aria-hidden="true" />
            </span>
          )}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-small leading-4 text-ink-3">
          <span className={cn('truncate', scent && entry.unread > 0 && 'text-ink-2')} title={scent ? secondary : undefined}>{scent ?? secondary}</span>
          {muted && (
            <span className="inline-flex shrink-0 items-center gap-0.5 text-ink-3" title="已开启免打扰，仅 @我 时提醒">
              <BellOff size={11} aria-hidden="true" data-icon="muted" />仅 @我
            </span>
          )}
        </span>
      </span>
      {entry.unread > 0 && (
        <span className={cn(
          'num inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full px-1.5 text-small font-medium leading-none',
          muted ? 'bg-muted-badge text-ink-2' : 'bg-accent-strong text-on-accent'
        )}>
          {formatUnread(entry.unread)}
        </span>
      )}
    </button>
  );

  if (!onToggleMute) return button;
  return (
    <ContextMenu items={[{
      label: muted ? '取消免打扰' : '免打扰（仅 @我 提醒）',
      icon: muted ? <Bell /> : <BellOff />,
      onSelect: () => onToggleMute(entry.key)
    }]}>
      {button}
    </ContextMenu>
  );
});
