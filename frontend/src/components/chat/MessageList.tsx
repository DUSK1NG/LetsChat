import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useVirtualizer, type Virtualizer } from '@tanstack/react-virtual';
import { easeGlide } from '../../lib/easing';
import { useGlassRefraction } from '../../lib/glassRefraction';
import { usePresence } from '../../lib/presence';
import { createSpring, springPresets } from '../../lib/spring';
import { ChevronDown, Copy, MessageCircle, QrCode } from 'lucide-react';

import { createCommand } from '../../bridge/chatBridge';
import type { BridgeState, ChatBridgeClient, MessageItem } from '../../bridge/types';
import { isRenderable, layoutMessages, type MessageLayout } from '../../lib/messageGroups';
import { cn } from '../../lib/cn';
import { isJsMotionSkipped, scaled } from '../../lib/motion';
import { useAppSettings, useResolvedEffects } from '../../state/appSettings';
import { Button } from '../ui/button';
import { EmptyState, Skeleton } from '../ui/states';
import { toast } from '../ui/toast';
import { MessageBubble, parseQuote } from './MessageBubble';

const bottomLockThresholdPx = 40;
const bottomUnlockThresholdPx = 80;
const estimatedRowPx = 54;
const highlightMs = 1000;
const enterMs = 1020;

type ActiveGlide = { stop: () => void };
const glides = new WeakMap<HTMLElement, ActiveGlide>();

function cancelGlide(element: HTMLElement | null) {
  if (!element) return;
  glides.get(element)?.stop();
  glides.delete(element);
}

/**
 * Single smooth-scroll controller (no competing native scrollTo smooth animation).
 * Interrupts immediately on wheel, touchstart, pointerdown (scrollbar drag), or upward keys.
 */
function glideToBottom(element: HTMLElement, onInterrupt: () => void, onSettled: () => void) {
  cancelGlide(element);
  const from = element.scrollTop;
  const maxScrollTop = Math.max(0, element.scrollHeight - element.clientHeight);
  const glideDuration = scaled(0.5);
  if (maxScrollTop - from < 2 || glideDuration <= 0 || isJsMotionSkipped()) {
    element.scrollTop = element.scrollHeight;
    onSettled();
    return;
  }
  let finished = false;
  let frame = 0;
  let started: number | null = null;
  const detach = () => {
    element.removeEventListener('wheel', interrupt);
    element.removeEventListener('touchstart', interrupt);
    element.removeEventListener('pointerdown', interrupt);
    element.removeEventListener('keydown', onKeyDown);
  };
  const stop = () => {
    if (finished) return;
    finished = true;
    detach();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    glides.delete(element);
  };
  const interrupt = () => {
    stop();
    onInterrupt();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'PageUp' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === ' ') {
      interrupt();
    }
  };
  element.addEventListener('wheel', interrupt, { once: true, passive: true });
  element.addEventListener('touchstart', interrupt, { once: true, passive: true });
  element.addEventListener('pointerdown', interrupt, { once: true, passive: true });
  element.addEventListener('keydown', onKeyDown, { passive: true });
  glides.set(element, { stop });
  const settle = () => {
    if (finished) return;
    finished = true;
    detach();
    frame = 0;
    glides.delete(element);
    onSettled();
  };
  // One rAF loop at the shared CSS curve: the glide reports progress every frame, so it cannot be
  // handed to a declarative CSS transition, and an animation runtime would keep a controller alive
  // per scroll.
  const tick = (time: number) => {
    frame = 0;
    if (finished) return;
    if (started === null) started = time;
    const progress = Math.min(1, (time - started) / (glideDuration * 1000));
    if (progress >= 1) {
      element.scrollTop = element.scrollHeight;
      settle();
      return;
    }
    const target = Math.max(0, element.scrollHeight - element.clientHeight);
    element.scrollTop = from + (target - from) * easeGlide(progress);
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
}

type RowPosition = { element: HTMLElement; top: number; messageTop: number; left: number; width: number };

type MessageListProps = {
  state: BridgeState;
  bridge: ChatBridgeClient;
  onQuote?: (message: MessageItem) => void;
  canRecall?: (message: MessageItem) => boolean;
  /** Unread count the conversation had when it was opened: draws 以下为新消息 and scrolls there (spec §5). */
  entryUnread?: number;
  /** Reading position restored from the UI snapshot: reopen with this message at the top instead of jumping to the bottom (spec §4). */
  restoreAnchorId?: string | null;
  /** Reports the top-most visible message — null while the reader is at the bottom — so the shell can persist a scroll anchor (spec §4). */
  onScrollAnchorChange?: (messageId: string | null) => void;
  sendAnchor?: RefObject<HTMLFormElement | null>;
  onShowJoinQr?: () => void;
  /** Heights of the glass header and composer floating over the timeline: messages scroll under them. */
  chromeInsets?: { top: number; bottom: number };
};

const NO_INSETS = { top: 0, bottom: 0 };
/** pb-3 the thread always had below the last message. */
const THREAD_TAIL_PX = 12;

export function conversationKey(state: BridgeState) {
  const conversation = state.navigation.activeConversation;
  if (!conversation) return '';
  return conversation.kind === 'dm' ? `dm:${conversation.userCode}` : `${conversation.kind}:${conversation.id}`;
}

/** Reads the scroller's client box so the virtualiser works with mocked geometry in jsdom too. */
function observeClientRect(instance: Virtualizer<HTMLDivElement, Element>, callback: (rect: { width: number; height: number }) => void) {
  const element = instance.scrollElement;
  if (!element) return undefined;
  let width = -1;
  let height = -1;
  const update = () => {
    if (element.clientWidth === width && element.clientHeight === height) return;
    width = element.clientWidth;
    height = element.clientHeight;
    callback({ width, height });
  };
  update();
  const observer = new ResizeObserver(update);
  observer.observe(element);
  // Also re-read on scroll: cheap (no layout writes) and covers hosts without ResizeObserver delivery.
  element.addEventListener('scroll', update, { passive: true });
  return () => { observer.disconnect(); element.removeEventListener('scroll', update); };
}

/**
 * Virtualised, bottom-anchored message list (spec §5, §13).
 * - few messages sit at the bottom; the reader at the bottom follows new messages
 * - a reader scrolled up stays put and gets a 回到底部 button with the new-message count
 * - 以下为新消息 marks where unread starts (on entry) or what arrived while scrolled up
 * - only messages appended after the first snapshot animate in; history never does
 */
export function MessageList({ state, bridge, onQuote, canRecall, entryUnread = 0, restoreAnchorId, onScrollAnchorChange, sendAnchor, onShowJoinQr, chromeInsets = NO_INSETS }: MessageListProps) {
  const settings = useAppSettings();
  const effectsEnabled = useResolvedEffects(settings.motionPreference, state.performance?.effectsEnabled !== false);
  const bubbleMotionEnabled = effectsEnabled && settings.chatSendEnabled;
  const smooth = settings.scrollMotion === 'smooth' && effectsEnabled;
  const key = conversationKey(state);
  const isGroupChat = state.navigation.activeConversation?.kind !== 'dm';
  const rows = useMemo(() => state.activeMessages.filter(isRenderable), [state.activeMessages]);
  // Each snapshot brings a new rows array; laying it out from the previous layout re-groups only what changed.
  const layoutRef = useRef<MessageLayout | undefined>(undefined);
  const { positions, dateLabels } = useMemo(() => {
    const layout = layoutMessages(rows, layoutRef.current);
    layoutRef.current = layout;
    return layout;
  }, [rows]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const exitsRef = useRef<HTMLDivElement>(null);
  const rowLayout = useRef({ key: '', top: 0, scrollTop: 0, rows: new Map<string, RowPosition>() });
  const pendingOpenRef = useRef<{ key: string; unread: number } | null>(null);
  const entryDividerRef = useRef<string | null>(null);
  const userScrolledOnOpenRef = useRef(false);
  const pinToBottomRef = useRef(false);
  const lastPinnedScrollHeightRef = useRef(0);
  const lastPinnedScrollTopRef = useRef(0);
  const rowAnimations = useRef(new Map<string, { stop: () => void }>());
  const atBottomRef = useRef(true);
  const followingBottomRef = useRef(false);
  const wasSmoothRef = useRef(smooth);
  const knownIdsRef = useRef<Set<string> | null>(null);
  const keyRef = useRef('');
  const lastAnchorIdRef = useRef<string | null>(null);
  const consumedRestoreRef = useRef<string | null>(null);
  const anchorFrameRef = useRef(0);
  const [atBottom, setAtBottom] = useState(true);
  // 回到底部 is a floating affordance: it may play an exit, so it stays mounted for one beat.
  const scrollButton = usePresence(!atBottom, effectsEnabled ? 120 : 0);
  // A pill floating over the messages: clear rim, frosted middle (radius = half its 40px height).
  const scrollButtonGlass = useGlassRefraction({ radius: 20, depth: 9, strength: 6, frost: true });
  const [newCount, setNewCount] = useState(0);
  const [dividerId, setDividerId] = useState<string | null>(null);
  const [entering, setEntering] = useState<ReadonlySet<string>>(() => new Set());
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [hasLayout, setHasLayout] = useState(false);
  const [botWaiting, setBotWaiting] = useState(false);

  const activeConversation = state.navigation.activeConversation;
  const activeDmSummary = activeConversation?.kind === 'dm'
    ? state.directMessages.find((item) => item.userCode.toLowerCase() === activeConversation.userCode.toLowerCase())
    : undefined;
  const isBotDm = Boolean(
    activeConversation?.kind === 'dm' && !activeConversation.selfDevice && (
      activeConversation.isBot === true
      || activeDmSummary?.isBot === true
      || (activeConversation.isBot === undefined && activeDmSummary?.isBot === undefined && !state.botPlatform
        && (/^bot/i.test(activeConversation.userCode) || /\b(ai|bot)\b|机器人/i.test(activeConversation.title)))
    )
  );
  const hasActiveStream = rows.some((row) => row.streamState === 'streaming');

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => estimatedRowPx + (dateLabels[index] ? 36 : 0),
    overscan: 10,
    getItemKey: (index) => rows[index].messageId,
    observeElementRect: observeClientRect,
    measureElement: (element) => element.getBoundingClientRect().height || estimatedRowPx,
    // The list starts below the header's room, and a row scrolled to "start" lands under it.
    scrollMargin: chromeInsets.top,
    scrollPaddingStart: chromeInsets.top,
    scrollPaddingEnd: chromeInsets.bottom
  });
  const totalVirtualSize = virtualizer.getTotalSize();

  // The composer grows (a long draft, an upload card): a reader at the bottom stays at the bottom.
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (element && atBottomRef.current) element.scrollTop = element.scrollHeight;
  }, [chromeInsets.bottom]);

  const checkLayout = useCallback(() => {
    const element = scrollRef.current;
    setHasLayout(Boolean(element && element.clientHeight > 0));
  }, []);

  const markBottom = useCallback((value: boolean) => {
    atBottomRef.current = value;
    setAtBottom(value);
    if (value) setNewCount(0);
  }, []);

  const scrollToBottom = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    if (smooth) {
      followingBottomRef.current = element.scrollTop < element.scrollHeight - element.clientHeight;
      markBottom(true);
      glideToBottom(
        element,
        () => {
          followingBottomRef.current = false;
          const distance = element.scrollHeight - element.clientHeight - element.scrollTop;
          if (distance > bottomUnlockThresholdPx) markBottom(false);
        },
        () => { followingBottomRef.current = false; }
      );
      return;
    }
    cancelGlide(element);
    followingBottomRef.current = false;
    element.scrollTop = element.scrollHeight;
    markBottom(true);
    // Dynamic row heights settle after paint; pin to the bottom once more (instant mode only).
    requestAnimationFrame(() => { if (atBottomRef.current && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; });
  }, [markBottom, smooth]);

  const pinElementToBottom = useCallback((element: HTMLElement) => {
    element.scrollTop = element.scrollHeight;
    lastPinnedScrollHeightRef.current = element.scrollHeight;
    lastPinnedScrollTopRef.current = element.scrollTop;
  }, []);

  const snapToBottom = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    cancelGlide(element);
    virtualizer.cancelScroll?.();
    followingBottomRef.current = false;
    pinToBottomRef.current = true;
    pinElementToBottom(element);
    markBottom(true);
    requestAnimationFrame(() => {
      const current = scrollRef.current;
      if (!current || !pinToBottomRef.current || userScrolledOnOpenRef.current) return;
      pinElementToBottom(current);
      requestAnimationFrame(() => {
        const latest = scrollRef.current;
        if (!latest || !pinToBottomRef.current || userScrolledOnOpenRef.current) return;
        pinElementToBottom(latest);
      });
    });
  }, [markBottom, pinElementToBottom, virtualizer]);

  // Keep bottom-pinned when virtualizer measures taller rows (images, file cards, date headers) right after opening.
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element || !pinToBottomRef.current || userScrolledOnOpenRef.current) return;
    pinElementToBottom(element);
  }, [pinElementToBottom, totalVirtualSize]);

  const scrollToMessage = useCallback((messageId: string, align: 'start' | 'center' = 'center', instant = false) => {
    const index = rows.findIndex((message) => message.messageId === messageId);
    if (index < 0) return false;
    followingBottomRef.current = false;
    const behavior = !instant && smooth ? 'smooth' : 'auto';
    if (hasLayout) virtualizer.scrollToIndex(index, { align, behavior });
    else scrollRef.current?.querySelector(`[data-testid="message-${messageId.replace(/["\\]/g, '\\$&')}"]`)?.scrollIntoView({ block: align, behavior });
    return true;
  }, [rows, hasLayout, virtualizer, smooth]);

  useLayoutEffect(() => {
    const wasSmooth = wasSmoothRef.current;
    wasSmoothRef.current = smooth;
    const element = scrollRef.current;
    if (!wasSmooth || smooth || !element) return;
    cancelGlide(element);
    const top = followingBottomRef.current ? element.scrollHeight : element.scrollTop;
    followingBottomRef.current = false;
    if (hasLayout) virtualizer.scrollToOffset(top, { behavior: 'instant' });
    else element.scrollTop = top;
  }, [hasLayout, smooth, virtualizer]);

  // Deferred one frame so the virtualiser has measured the new viewport before we read it.
  const reportAnchor = useCallback(() => {
    const element = scrollRef.current;
    if (!element || !onScrollAnchorChange) return;
    const items = virtualizer.getVirtualItems();
    if (items.length === 0) return;
    // The first message visible below the glass header, not the one blurred behind it.
    const top = items.find((item) => item.end > element.scrollTop + chromeInsets.top + 1) ?? items[items.length - 1];
    // At the bottom the reading position is "latest": an empty anchor reopens at the bottom.
    const anchorId = atBottomRef.current ? null : (rows[top.index]?.messageId ?? null);
    if (anchorId === lastAnchorIdRef.current) return;
    lastAnchorIdRef.current = anchorId;
    onScrollAnchorChange(anchorId);
  }, [onScrollAnchorChange, rows, virtualizer, chromeInsets.top]);

  const scheduleAnchorReport = useCallback(() => {
    if (anchorFrameRef.current) return;
    anchorFrameRef.current = requestAnimationFrame(() => {
      anchorFrameRef.current = 0;
      reportAnchor();
    });
  }, [reportAnchor]);

  const onScroll = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    checkLayout();
    if (pinToBottomRef.current && !userScrolledOnOpenRef.current) {
      if (
        lastPinnedScrollHeightRef.current > 0
        && element.scrollHeight > lastPinnedScrollHeightRef.current
        && element.scrollTop >= lastPinnedScrollTopRef.current - 2
      ) {
        pinElementToBottom(element);
        if (!atBottomRef.current) markBottom(true);
        return;
      }
      if (lastPinnedScrollHeightRef.current === 0 || element.scrollTop < lastPinnedScrollTopRef.current - 2) {
        pinToBottomRef.current = false;
      }
    }
    const distance = element.scrollHeight - element.clientHeight - element.scrollTop;
    if (followingBottomRef.current && distance > 1) return;
    followingBottomRef.current = false;
    // Hysteresis: < 40px locks to bottom, > 80px unlocks from bottom to eliminate boundary jitter.
    const bottom = atBottomRef.current ? distance <= bottomUnlockThresholdPx : distance <= bottomLockThresholdPx;
    if (bottom !== atBottomRef.current) markBottom(bottom);
    else if (bottom) setNewCount(0);
    scheduleAnchorReport();
  }, [checkLayout, markBottom, pinElementToBottom, scheduleAnchorReport]);

  const onScrollEnd = useCallback(() => {
    followingBottomRef.current = false;
    onScroll();
  }, [onScroll]);

  // Conversation switches, first snapshot, and appended messages.
  useLayoutEffect(() => {
    const ids = new Set(rows.map((message) => message.messageId));
    const applyOpenPosition = (unread: number) => {
      if (unread > 0 && rows.length > 0) {
        pinToBottomRef.current = false;
        const firstUnread = rows[Math.max(0, rows.length - unread)];
        entryDividerRef.current = firstUnread.messageId;
        setDividerId(firstUnread.messageId);
        markBottom(false);
        scrollToMessage(firstUnread.messageId, 'start', true);
        const frame = requestAnimationFrame(() => scrollToMessage(firstUnread.messageId, 'start', true));
        return () => cancelAnimationFrame(frame);
      }
      entryDividerRef.current = null;
      setDividerId(null);
      snapToBottom();
      return undefined;
    };

    if (keyRef.current !== key || knownIdsRef.current === null) {
      keyRef.current = key;
      knownIdsRef.current = ids;
      cancelGlide(scrollRef.current);
      followingBottomRef.current = false;
      userScrolledOnOpenRef.current = false;
      setEntering(new Set());
      setNewCount(0);
      setBotWaiting(false);
      if (rows.length === 0) {
        pendingOpenRef.current = { key, unread: entryUnread };
        entryDividerRef.current = null;
        pinToBottomRef.current = entryUnread === 0;
        setDividerId(null);
        markBottom(entryUnread === 0);
        return undefined;
      }
      pendingOpenRef.current = null;
      return applyOpenPosition(entryUnread);
    }

    if (pendingOpenRef.current?.key === key && rows.length > 0) {
      const pendingUnread = pendingOpenRef.current.unread;
      const isOwnFirstMessageInEmptyChat = pendingUnread === 0 && rows.length === 1 && rows[0].selfMessage;
      pendingOpenRef.current = null;
      if (!isOwnFirstMessageInEmptyChat) {
        knownIdsRef.current = ids;
        return applyOpenPosition(pendingUnread);
      }
    }

    const known = knownIdsRef.current;
    const firstNew = rows.findIndex((message) => !known.has(message.messageId));
    knownIdsRef.current = ids;
    if (firstNew < 0) {
      if (ids.size < known.size && atBottomRef.current) scrollToBottom();
      return;
    }
    const appended = rows.slice(firstNew);
    // Only a pure append at the tail counts as "new"; anything else is a history refresh/prepend.
    if (appended.some((message) => known.has(message.messageId))) {
      if (!userScrolledOnOpenRef.current) {
        if (entryDividerRef.current && ids.has(entryDividerRef.current)) {
          const anchorId = entryDividerRef.current;
          scrollToMessage(anchorId, 'start', true);
          const frame = requestAnimationFrame(() => scrollToMessage(anchorId, 'start', true));
          return () => cancelAnimationFrame(frame);
        }
        if (atBottomRef.current) snapToBottom();
      }
      return undefined;
    }
    if (effectsEnabled && (settings.chatSendEnabled || settings.newText === 'fade')) {
      setEntering((current) => new Set([...current, ...appended.map((message) => message.messageId)]));
    }
    const own = appended.some((message) => message.selfMessage || message.userCode === state.identity.userCode);
    const receivedNonSystem = appended.some((message) => !message.selfMessage && !message.systemMessage && message.userCode !== state.identity.userCode);
    if (receivedNonSystem) setBotWaiting(false);
    else if (own && isBotDm) setBotWaiting(true);
    if (own || atBottomRef.current) {
      scrollToBottom();
      return;
    }
    const received = appended.filter((message) => !message.systemMessage);
    if (received.length === 0) return;
    setDividerId((current) => current ?? received[0].messageId);
    setNewCount((count) => count + received.length);
  }, [key, rows, entryUnread, state.identity.userCode, effectsEnabled, settings.chatSendEnabled, settings.newText, isBotDm, scrollToBottom, snapToBottom, scrollToMessage, markBottom]);

  // Restored reading position (spec §4 状态恢复): arrives either with the first snapshot or right after it,
  // and is consumed once per conversation so later message traffic never yanks the reader back.
  useLayoutEffect(() => {
    if (!restoreAnchorId || consumedRestoreRef.current === restoreAnchorId) return undefined;
    // Unread wins: 以下为新消息 already points at the first message the reader has not seen.
    if (entryDividerRef.current) return undefined;
    if (!rows.some((message) => message.messageId === restoreAnchorId)) return undefined;
    consumedRestoreRef.current = restoreAnchorId;
    pinToBottomRef.current = false;
    userScrolledOnOpenRef.current = true;
    markBottom(false);
    scrollToMessage(restoreAnchorId, 'start', true);
    lastAnchorIdRef.current = restoreAnchorId;
    onScrollAnchorChange?.(restoreAnchorId);
    const frame = requestAnimationFrame(() => {
      if (scrollToMessage(restoreAnchorId, 'start', true)) markBottom(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [markBottom, onScrollAnchorChange, restoreAnchorId, rows, scrollToMessage]);

  useEffect(() => {
    if (!botWaiting || !isBotDm || hasActiveStream) {
      if (botWaiting && (!isBotDm || hasActiveStream)) setBotWaiting(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setBotWaiting(false), 90_000);
    return () => window.clearTimeout(timer);
  }, [botWaiting, isBotDm, hasActiveStream]);

  useLayoutEffect(() => {
    const list = listRef.current;
    const scroller = scrollRef.current;
    const exits = exitsRef.current;
    if (!list || !scroller || !exits) return;
    const previous = rowLayout.current;
    const viewport = scroller.getBoundingClientRect();
    const visible = new Map<string, RowPosition>();
    for (const element of list.querySelectorAll<HTMLElement>('[data-cirrus-row]')) {
      const rect = element.getBoundingClientRect();
      if (rect.height === 0) continue;
      const messageTop = element.querySelector('.message')!.getBoundingClientRect().top - viewport.top;
      visible.set(element.dataset.cirrusRow!, {
        element, top: rect.top - viewport.top, messageTop,
        left: rect.left - viewport.left, width: rect.width
      });
    }
    rowLayout.current = { key, top: viewport.top, scrollTop: scroller.scrollTop, rows: visible };
    if (previous.key !== key) {
      exits.replaceChildren();
      return;
    }
    if (!bubbleMotionEnabled) {
      exits.replaceChildren();
      for (const animation of rowAnimations.current.values()) animation.stop();
      rowAnimations.current.clear();
      for (const { element } of visible.values()) {
        (element.firstElementChild as HTMLElement).style.removeProperty('--cirrus-row-offset');
      }
      return;
    }

    const currentIds = new Set(rows.map((message) => message.messageId));
    const deleted = [...previous.rows].filter(([id]) => !currentIds.has(id));
    for (const [, position] of deleted) {
      const article = position.element.querySelector<HTMLElement>('.message');
      const bubble = article?.querySelector<HTMLElement>('.cirrus-bubble');
      if (!article || !bubble) continue;
      const ghost = article.cloneNode(true) as HTMLElement;
      ghost.querySelectorAll('[data-testid]').forEach((node) => node.removeAttribute('data-testid'));
      ghost.removeAttribute('data-testid');
      ghost.removeAttribute('data-entering');
      ghost.classList.add('cirrus-leaving');
      ghost.inert = true;
      Object.assign(ghost.style, { position: 'absolute', top: `${position.messageTop}px`, left: `${position.left}px`, width: `${position.width}px` });
      exits.append(ghost);
      ghost.addEventListener('animationend', () => ghost.remove(), { once: true });
      window.setTimeout(() => ghost.remove(), 450);
    }

    const distanceFromGap = deleted.length > 0 ? Math.min(...deleted.map(([, row]) => row.top)) : 0;
    let delay = .06;
    for (const [id, current] of [...visible].reverse()) {
      const prior = previous.rows.get(id);
      const inner = current.element.firstElementChild as HTMLElement;
      const scrollDelta = smooth && atBottomRef.current ? 0 : previous.scrollTop - scroller.scrollTop;
      if (!prior || Math.abs(previous.top - viewport.top) > 1) continue;
      const displacement = prior.top + scrollDelta - current.top;
      if (Math.abs(displacement) < 1) continue;
      const onScreenOffset = Number.parseFloat(inner.style.getPropertyValue('--cirrus-row-offset')) || 0;
      const initial = displacement + onScreenOffset;
      const cascade = displacement < 0 && prior.top < distanceFromGap && deleted.length > 0;
      const delayMs = cascade ? delay * 1000 : 0;
      if (cascade) delay += .055;
      rowAnimations.current.get(id)?.stop();
      inner.style.setProperty('--cirrus-row-offset', `${initial}px`);
      let timer = 0;
      let spring: ReturnType<typeof createSpring> | null = null;
      if (isJsMotionSkipped()) {
        inner.style.removeProperty('--cirrus-row-offset');
        continue;
      }
      rowAnimations.current.set(id, {
        stop: () => {
          if (timer) window.clearTimeout(timer);
          timer = 0;
          spring?.stop();
        }
      });
      const startSpring = () => {
        timer = 0;
        spring = createSpring({
          from: initial,
          to: 0,
          config: springPresets.thread,
          onUpdate: (offset) => inner.style.setProperty('--cirrus-row-offset', `${offset}px`),
          onComplete: () => {
            inner.style.removeProperty('--cirrus-row-offset');
            rowAnimations.current.delete(id);
          }
        });
      };
      if (delayMs > 0) timer = window.setTimeout(startSpring, delayMs);
      else startSpring();
    }
  }, [bubbleMotionEnabled, key, rows, smooth]);

  useEffect(() => {
    const animations = rowAnimations.current;
    const scroller = scrollRef.current;
    return () => {
      cancelGlide(scroller);
      if (anchorFrameRef.current) {
        cancelAnimationFrame(anchorFrameRef.current);
        anchorFrameRef.current = 0;
      }
      for (const animation of animations.values()) animation.stop();
      animations.clear();
    };
  }, [key]);

  // Entrance flags are one-shot: clear them so a row re-mounted by the virtualiser does not replay.
  useEffect(() => {
    if (entering.size === 0) return undefined;
    if (!effectsEnabled) {
      setEntering(new Set());
      return undefined;
    }
    const timer = window.setTimeout(() => setEntering(new Set()), enterMs);
    return () => window.clearTimeout(timer);
  }, [effectsEnabled, entering]);

  useEffect(() => {
    if (!highlightId) return undefined;
    const timer = window.setTimeout(() => setHighlightId(null), highlightMs);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  useLayoutEffect(checkLayout, [checkLayout, rows.length]);

  useLayoutEffect(() => {
    if (entering.size === 0 || !sendAnchor?.current || !listRef.current || !effectsEnabled) return;
    const anchor = sendAnchor.current.querySelector('textarea')!.getBoundingClientRect();
    const arrivals = [...listRef.current.querySelectorAll<HTMLElement>('.message--self[data-entering="true"]')]
      .filter((row) => !row.style.getPropertyValue('--send-y'))
      .map((row) => ({ row, bounds: row.getBoundingClientRect() }));
    for (const { row, bounds } of arrivals) {
      row.style.setProperty('--send-x', `${anchor.right - bounds.right}px`);
      row.style.setProperty('--send-y', `${anchor.bottom - bounds.bottom}px`);
    }
  }, [effectsEnabled, entering, hasLayout, sendAnchor]);

  const jumpToQuote = useCallback((author: string, text: string) => {
    const target = [...rows].reverse().find((message) => !message.systemMessage
      && (!author || message.displayName === author)
      && (parseQuote(message.content).body.startsWith(text) || message.content.includes(text)));
    if (target && scrollToMessage(target.messageId)) setHighlightId(target.messageId);
  }, [rows, scrollToMessage]);

  const renderRow = (message: MessageItem, index: number) => {
    const position = positions[index];
    const date = dateLabels[index];
    const divider = message.messageId === dividerId
      ? <div key="divider" role="separator" aria-label="以下为新消息" className="unseen-divider my-3 flex items-center gap-3">
          <span aria-hidden="true" className="h-px flex-1 bg-accent/35" />
          <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-0.5 text-small font-medium text-accent-text">以下为新消息</span>
          <span aria-hidden="true" className="h-px flex-1 bg-accent/35" />
        </div>
      : null;
    return (
      <>
        {date && <div data-testid="date-separator" className="pointer-events-none flex justify-center pb-1 pt-3">
          <span className="text-small font-medium text-ink-3">{date}</span>
        </div>}
        {divider}
        <MessageBubble message={message} bridge={bridge} grouped={!position.first && !divider && !date} tail={position.last}
          isGroupChat={isGroupChat} onQuote={onQuote} onJumpToQuote={jumpToQuote} canRecall={canRecall?.(message)}
          showTime={settings.showSendTime} animateEntry={entering.has(message.messageId)} highlighted={highlightId === message.messageId} />
      </>
    );
  };

  const loading = rows.length === 0 && (state.connection.phase === 'connecting' || state.connection.phase === 'reconnecting');
  const showWelcomeGuide = !loading && rows.length === 0
    && state.edition !== 'online'
    && activeConversation?.kind === 'room'
    && Boolean(state.joinCode);
  const showBotThinking = botWaiting && isBotDm && !hasActiveStream;
  const virtualItems = hasLayout ? virtualizer.getVirtualItems() : [];

  const markManualScroll = useCallback(() => {
    userScrolledOnOpenRef.current = true;
    pinToBottomRef.current = false;
  }, []);

  return (
    <div className="cirrus-timeline relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef} data-testid="message-timeline" role="log" aria-label="消息时间线" aria-live="polite"
        onScroll={onScroll} onScrollEnd={onScrollEnd} onWheel={markManualScroll} onTouchStart={markManualScroll} onPointerDown={markManualScroll}
        data-under-chrome={chromeInsets.top > 0 || chromeInsets.bottom > 0 || undefined}
        className="cirrus-history scroll-thin relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <div key={key} data-thread-enter={effectsEnabled ? 'true' : undefined}
          style={{ paddingTop: chromeInsets.top, paddingBottom: chromeInsets.bottom + THREAD_TAIL_PX }}
          className="chat-column cirrus-thread relative flex min-h-full flex-col justify-end">
          {loading ? <LoadingRows /> : showWelcomeGuide && state.joinCode && activeConversation ? (
            <EmptyRoomWelcomeCard
              roomName={activeConversation.title}
              joinCode={state.joinCode.code}
              onCopy={() => {
                bridge.dispatch(createCommand('message.copy', { text: state.joinCode!.code }));
                toast.success('已复制入房码');
              }}
              onShowQr={onShowJoinQr}
            />
          ) : rows.length === 0 ? (
            <EmptyState className="my-auto" icon={<MessageCircle />} title="这里还很安静" description="发送第一条消息开始聊天。" />
          ) : hasLayout ? (
            <div ref={listRef} className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
              {virtualItems.map((item) => (
                <div key={item.key} data-index={item.index} data-cirrus-row={rows[item.index].messageId} ref={virtualizer.measureElement}
                  className={cn('absolute left-0 top-0 w-full', positions[item.index].first ? 'pt-4' : 'pt-1')}
                  style={{ transform: `translateY(${item.start - virtualizer.options.scrollMargin}px)` }}>
                  <div className="cirrus-row-content">{renderRow(rows[item.index], item.index)}</div>
                </div>
              ))}
            </div>
          ) : (
            <div ref={listRef} className="flex w-full flex-col">
              {rows.map((message, index) => (
                <div key={message.messageId} data-cirrus-row={message.messageId} className={positions[index].first ? 'pt-2' : 'pt-1'}>
                  <div className="cirrus-row-content">{renderRow(message, index)}</div>
                </div>
              ))}
            </div>
          )}
          {showBotThinking && (
            <div data-testid="bot-thinking-indicator" className="message message--peer flex w-full justify-start pt-2">
              <div className="cirrus-bubble inline-flex items-center text-small text-ink-2">
                {settings.statusMotion === 'wash' ? (
                  <span className="fx-wash font-medium">正在思考并生成回复…</span>
                ) : (
                  <span className="fx-sweep font-medium">
                    正在思考并生成回复…
                    <span className="sweep-band" aria-hidden="true">
                      <span className="sweep-glyphs" data-text="正在思考并生成回复…" />
                    </span>
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="cirrus-exits" ref={exitsRef} aria-hidden="true" />
      {scrollButton.mounted && (
        <button type="button" onClick={scrollToBottom} data-state={scrollButton.phase}
          aria-label={newCount > 0 ? `查看 ${newCount} 条新消息` : '回到底部'} title="回到底部"
          ref={scrollButtonGlass} style={{ bottom: chromeInsets.bottom + 16 }}
          className="press cirrus-scroll-bottom surface-glass absolute right-4 z-20 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-small font-medium text-ink">
          <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-accent-text" />
          <span className="num">{newCount > 0 ? `${newCount > 99 ? '99+' : newCount} 条新消息` : '回到底部'}</span>
        </button>
      )}
    </div>
  );
}

function EmptyRoomWelcomeCard({ roomName, joinCode, onCopy, onShowQr }: {
  roomName: string; joinCode: string; onCopy: () => void; onShowQr?: () => void;
}) {
  return (
    <section data-testid="empty-room-welcome" aria-label="邀请伙伴加入"
      className="my-auto mx-auto flex w-full max-w-[380px] flex-col items-center gap-4 rounded-card border border-divider bg-sidebar p-6 text-center">
      <div className="flex flex-col gap-1">
        <h2 className="text-title font-semibold text-ink">欢迎来到 #{roomName}</h2>
        <p className="text-small text-ink-2">把下面的 4 位入房码发给局域网里的伙伴，或让他们扫码加入。</p>
      </div>
      <div className="w-full rounded-md border border-divider bg-bg px-4 py-3">
        <span className="block text-small text-ink-3">4 位入房码</span>
        <strong className="num tabular-nums mt-1 block text-[36px] font-semibold leading-tight tracking-[0.2em] text-ink">
          {joinCode}
        </strong>
      </div>
      <div className="flex w-full flex-wrap justify-center gap-2">
        <Button variant="secondary" onClick={onCopy}>
          <Copy size={16} aria-hidden="true" />复制入房码
        </Button>
        {onShowQr && (
          <Button variant="primary" onClick={onShowQr}>
            <QrCode size={16} aria-hidden="true" />显示二维码
          </Button>
        )}
      </div>
    </section>
  );
}

function LoadingRows() {
  return (
    <div aria-label="正在加载消息" className="flex flex-col gap-3 py-3">
      {[60, 40, 72, 36].map((width, index) => (
        <div key={index} className={cn('flex', index % 2 ? 'justify-end' : 'justify-start')}>
          <Skeleton className="h-12 rounded-bubble" style={{ width: `${width}%` }} />
        </div>
      ))}
    </div>
  );
}
