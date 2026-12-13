import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, Bot, CheckCircle2, CircleOff, Lock, MoreVertical, RefreshCw, Search, ShieldCheck, SlidersHorizontal, Users, X } from 'lucide-react';

import type { BridgeState, ChatBridgeClient } from '../../bridge/types';
import { Avatar } from '../ui/avatar';
import { IconButton } from '../ui/icon-button';
import { DropdownMenu, type MenuItem } from '../ui/menu';
import { cn } from '../../lib/cn';
import { useGlassRefraction } from '../../lib/glassRefraction';
import { JoinCodeCapsule } from './JoinCodeCapsule';

type ChatHeaderProps = {
  state: BridgeState;
  infoOpen: boolean;
  onToggleInfo: () => void;
  canManage?: boolean;
  onManageRoom?: () => void;
  onConnectionApprovals?: () => void;
  onRefresh?: () => void;
  /** The owner's join code capsule needs the bridge for its commands and a way to open the QR. */
  bridge?: ChatBridgeClient;
  onShowJoinQr?: () => void;
  historyQuery?: string;
  onHistoryQueryChange?: (query: string) => void;
  searchOpen: boolean;
  onSearchOpenChange: (open: boolean) => void;
  /** Phone layout: back to the conversation list. */
  onBack?: () => void;
};

/** Chat header (spec §4): avatar · name · subtitle, then search / approvals / more. */
export function ChatHeader({ state, infoOpen, onToggleInfo, canManage = false, onManageRoom, onConnectionApprovals, onRefresh, bridge, onShowJoinQr, historyQuery = '', onHistoryQueryChange, searchOpen, onSearchOpenChange, onBack }: ChatHeaderProps) {
  const conversation = state.navigation.activeConversation;
  const onlineEdition = state.edition === 'online';
  const isRoom = conversation?.kind === 'room';
  const activeRoom = isRoom ? state.rooms.find(({ roomName }) => roomName === conversation.id) : undefined;
  const group = conversation?.kind === 'group' ? state.groups?.find(({ id }) => id === conversation.id) : undefined;
  const online = state.members.filter((member) => member.online).length;
  const peer = conversation?.kind === 'dm' ? state.members.find((member) => member.userCode === conversation.userCode) : undefined;
  const isSelfDevice = conversation?.kind === 'dm' && conversation.selfDevice === true;
  const dmSummary = conversation?.kind === 'dm'
    ? state.directMessages.find((item) => item.userCode.toLowerCase() === conversation.userCode.toLowerCase())
    : undefined;
  const formalIsBot = conversation?.kind === 'dm'
    ? (conversation.isBot ?? dmSummary?.isBot)
    : undefined;
  const isAiConversation = Boolean(
    conversation?.kind === 'dm' && !isSelfDevice && !conversation.mls && (
      formalIsBot !== undefined
        ? formalIsBot
        : !state.botPlatform && (/^bot/i.test(conversation.userCode) || /\b(ai|bot)\b|机器人/i.test(conversation.title))
    )
  );
  const showDmPresence = conversation?.kind === 'dm' && !onlineEdition && !isSelfDevice;
  const dmBio = conversation?.kind === 'dm' ? (conversation.bio ?? dmSummary?.bio ?? '').trim() : '';
  const subtitle = isRoom
    ? `${state.members.length} 名成员，${online} 人在线`
    : group ? `${group.memberCount} 名成员`
    : isSelfDevice ? '我的设备 · 跨设备互传'
    : showDmPresence ? (peer?.online ? '在线' : '离线')
    : dmBio;
  const hasSecondLine = Boolean(subtitle || activeRoom?.private || isAiConversation);
  const approvals = state.connectionApprovals?.length ?? 0;
  const searchId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const wasSearchOpen = useRef(searchOpen);
  const headerRef = useRef<HTMLElement>(null);
  useGlassRefraction(headerRef, { radius: 20, depth: 14, strength: 10, frost: true });

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
    else if (wasSearchOpen.current) searchButtonRef.current?.focus();
    wasSearchOpen.current = searchOpen;
  }, [searchOpen]);

  const closeSearch = () => {
    onHistoryQueryChange?.('');
    onSearchOpenChange(false);
  };

  const more: MenuItem[] = [
    { label: group ? '群聊信息' : onlineEdition ? '用户信息' : infoOpen ? '隐藏成员列表' : '成员列表', icon: <Users />, onSelect: onToggleInfo },
    ...(canManage && isRoom && onManageRoom ? [{ label: '频道管理', icon: <SlidersHorizontal />, onSelect: onManageRoom }] : []),
    ...(onRefresh ? [{ label: '刷新', icon: <RefreshCw />, onSelect: onRefresh }] : [])
  ];

  return (
    <header ref={headerRef} className="chat-header surface-glass mx-3 mt-2.5 flex h-[54px] shrink-0 items-center gap-2 rounded-[20px] px-3">
      {onBack && <IconButton label="返回会话列表" onClick={onBack}><ArrowLeft size={20} aria-hidden="true" /></IconButton>}
      {conversation && (
        <button type="button" aria-label="会话信息" aria-expanded={infoOpen} onClick={onToggleInfo}
          className="chat-header-conversation press flex min-w-0 flex-1 cursor-pointer items-center gap-3 overflow-hidden rounded-md px-2 py-1 text-left hover:bg-hover">
          <Avatar name={conversation.title} seed={conversation.kind === 'dm' ? conversation.userCode : conversation.id} size={40}
            online={conversation.kind === 'dm' && !onlineEdition ? peer?.online === true : undefined} />
          <span className="flex min-w-0 flex-col justify-center">
            <span className="flex min-w-0 items-baseline gap-1.5">
              <h1 aria-label={isRoom ? `# ${conversation.title}` : undefined} className="truncate text-name font-semibold text-ink">{conversation.title}</h1>
              {conversation.kind === 'dm' && (
                <span className="num shrink-0 text-small font-normal text-ink-3">#{conversation.userCode}</span>
              )}
            </span>
            {hasSecondLine && (
              <span className="flex min-w-0 items-center gap-2 text-small text-ink-2">
                {showDmPresence ? (
                  <span data-status-badge={peer?.online ? 'online' : 'offline'} className="inline-flex shrink-0 items-center gap-1">
                    {peer?.online
                      ? <CheckCircle2 size={12} aria-hidden="true" className="text-online" />
                      : <CircleOff size={12} aria-hidden="true" className="text-ink-3" />}
                    <span>{subtitle}</span>
                  </span>
                ) : subtitle ? (
                  <span className="num truncate" title={subtitle}>{subtitle}</span>
                ) : null}
                {activeRoom?.private && (
                  <span className="inline-flex shrink-0 items-center gap-1 text-warning" title="该频道为私密频道">
                    <Lock size={12} aria-hidden="true" data-icon="private-lock" />私密频道
                  </span>
                )}
                {isAiConversation && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-sm bg-hover px-1.5 py-0.5 text-small text-ink-2" title="AI 对话内容由模型服务处理，不启用端到端加密">
                    <Bot size={12} aria-hidden="true" data-icon="ai-bot" />AI 对话 · 非加密
                  </span>
                )}
              </span>
            )}
          </span>
        </button>
      )}
      {!conversation && <span className="flex-1" />}
      {state.identity.admin && state.joinCode && bridge && onShowJoinQr && (
        <JoinCodeCapsule bridge={bridge} join={state.joinCode} onShowQr={onShowJoinQr} />
      )}
      {onHistoryQueryChange && (
        <div id={searchId} data-state={searchOpen ? 'open' : 'closed'} inert={!searchOpen} aria-hidden={!searchOpen || undefined}
          className="chat-search-field h-9 w-[240px] min-w-0 shrink items-center gap-2 rounded-full border border-accent bg-input px-3">
          <Search size={16} aria-hidden="true" className="shrink-0 text-ink-3" />
          <input ref={searchRef} aria-label="搜索当前会话" placeholder="搜索消息" value={historyQuery}
            onChange={(event) => onHistoryQueryChange(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); closeSearch(); } }}
            className="min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none" />
          {historyQuery && (
            <button type="button" aria-label="清除消息搜索" onClick={() => { onHistoryQueryChange(''); searchRef.current?.focus(); }}
              className="press inline-flex cursor-pointer text-ink-3 hover:text-ink">
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {onHistoryQueryChange && (
        <IconButton ref={searchButtonRef} aria-expanded={searchOpen} aria-controls={searchId} className="chat-search-toggle"
          label={searchOpen ? '关闭消息搜索' : '搜索消息'} tooltip={searchOpen ? '关闭搜索' : '搜索消息（Ctrl+F）'}
          onClick={() => { if (searchOpen) closeSearch(); else onSearchOpenChange(true); }}>
          <Search size={20} aria-hidden="true" className="chat-search-open-icon" />
          <X size={20} aria-hidden="true" className="chat-search-close-icon" />
        </IconButton>
      )}
      {state.identity.admin && onConnectionApprovals && (
        <IconButton label="连接审批" tooltip={approvals > 0 ? `连接审批（${approvals} 条待处理）` : '连接审批'} onClick={onConnectionApprovals}
          badge={<ApprovalBadge count={approvals} />}>
          <ShieldCheck size={20} aria-hidden="true" />
        </IconButton>
      )}
      <DropdownMenu align="end" items={more}
        trigger={<IconButton label="更多"><MoreVertical size={20} aria-hidden="true" /></IconButton>} />
    </header>
  );
}

/** Red count badge that bounces once when the count goes up (spec §4). */
function ApprovalBadge({ count }: { count: number }) {
  const [last, setLast] = useState(count);
  // Re-keying remounts the badge, which restarts the CSS bump without an animation controller.
  const [bump, setBump] = useState(0);
  useEffect(() => {
    if (count > last) setBump((value) => value + 1);
    setLast(count);
  }, [count, last]);
  if (count <= 0) return null;
  return (
    <span key={bump} aria-hidden="true"
      className={cn('approval-badge num absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-danger-strong px-1 text-small font-medium leading-none text-on-accent ring-2 ring-sidebar')}>
      {count > 99 ? '99+' : count}
    </span>
  );
}
