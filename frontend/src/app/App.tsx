import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { createCommand } from '../bridge/chatBridge';
import type { ChatBridgeClient } from '../bridge/types';
import { useBridgeState } from '../state/useBridgeState';
import { WorkspacePage } from './WorkspacePage';
// Settings (bot personas, backups, update panel, motion previews) is only opened now and then:
// its code loads on first open instead of with the chat.
const SettingsPage = lazy(() => import('./SettingsPage').then((module) => ({ default: module.SettingsPage })));
import { LanModePage, LocalHostPage, ModeSelectionPage, OnlineAccountPage, RemoteConnectionPage, type ConnectionMode } from './ConnectPages';
import { useFrameTelemetry } from '../performance/useFrameTelemetry';
import {
  REDUCED_TRANSPARENCY_QUERY, resolveGlass, saveAppSettings, useAppearanceAttributes, useAppSettings, useResolvedEffects, useResolvedTheme
} from '../state/appSettings';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { setMotionScale } from '../lib/motion';
import { useInputMotion } from '../lib/inputMotion';
import { buildNotificationRequest, shouldEmitDesktopNotification } from '../lib/desktopNotifications';
import { describeMessageScent, rememberLastMessage } from '../lib/lastMessageScent';
import { sendDesktopNotification, subscribeDesktopNotificationClick } from './runtimeBridge';
import { restoreUiSnapshot, takePendingNotificationClick, useSyncNotificationPrefs, useSyncUiSnapshot } from '../hooks/useUiSnapshot';
import { TooltipProvider } from '../components/ui/tooltip';
import { Toaster, toast } from '../components/ui/toast';
import { UpdateAvailableDialog } from '../components/dialogs/UpdateAvailableDialog';
import { ReleaseNotesCard } from '../changelog/ReleaseNotesCard';
import { currentRelease, hasSeenRelease, markReleaseSeen } from '../changelog/releaseNotes';
import { useAutoUpdateCheck } from './useAutoUpdateCheck';
import '../styles/global.css';

type AppProps = { bridge: ChatBridgeClient };
type AppPage = 'mode' | 'online' | 'lan' | 'connect' | 'host' | 'workspace' | 'settings';
const LAST_MODE_KEY = 'letschat.lastMode';

function readLastMode(): 'online' | 'lan' | null {
  try {
    const saved = localStorage.getItem(LAST_MODE_KEY);
    return saved === 'online' || saved === 'lan' ? saved : null;
  } catch {
    return null;
  }
}

function saveLastMode(mode: 'online' | 'lan') {
  try {
    localStorage.setItem(LAST_MODE_KEY, mode);
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function App({ bridge }: AppProps) {
  const state = useBridgeState(bridge);
  useFrameTelemetry(bridge);
  const settings = useAppSettings();
  const theme = useResolvedTheme(settings.theme);
  useAppearanceAttributes(settings);
  const [lastMode, setLastMode] = useState<'online' | 'lan' | null>(() => readLastMode());
  const [page, setPage] = useState<AppPage>(() => {
    if (state.navigation.page !== 'mode') return state.navigation.page;
    const saved = readLastMode();
    return saved ?? 'mode';
  });
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('remote');
  // Drafts live above the workspace so opening settings (or any other page) keeps the text.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const changeDraft = useCallback((key: string, value: string) => {
    setDrafts((current) => {
      if (value.trim()) return { ...current, [key]: value };
      const next = { ...current };
      delete next[key];
      return next;
    });
  }, []);
  // Scroll anchor (spec §4 滚动位置恢复): the shell owns it so the timeline can be remounted freely.
  const [scrollAnchor, setScrollAnchor] = useState<{ key: string; messageId: string } | null>(null);
  const [restoreAnchor, setRestoreAnchor] = useState<{ key: string; messageId: string } | null>(null);
  const hostAvailable = state.hostDefaults?.available !== false;
  const hostUnavailableReason = state.hostDefaults?.reason || state.hostDefaults?.unavailableReason || '此安装包不包含本地服务端';

  const effectiveEffects = useResolvedEffects(settings.motionPreference, state.performance?.effectsEnabled !== false);
  const systemReducedTransparency = useMediaQuery(REDUCED_TRANSPARENCY_QUERY);
  const glass = resolveGlass(settings.glass, state.performance?.effectsEnabled !== false, effectiveEffects, systemReducedTransparency);
  useInputMotion({
    animateText: effectiveEffects && settings.newText === 'fade',
    animateCaret: effectiveEffects && settings.caretMotion !== 'jump',
    clearDissolve: effectiveEffects && settings.clearDissolve
  });
  const [releaseOpen, setReleaseOpen] = useState(false);
  const closeRelease = useCallback(() => setReleaseOpen(false), []);
  const autoUpdate = useAutoUpdateCheck(settings.updateSource);
  const changeUpdateSource = useCallback((nextSource: 'github' | 'mirror') => {
    saveAppSettings({ ...settings, updateSource: nextSource });
  }, [settings]);

  useEffect(() => bridge.subscribeBridgeError((error) => {
    toast.error(error.message);
  }), [bridge]);

  useEffect(() => bridge.subscribePresence((message) => {
    toast(message);
  }), [bridge]);

  // Native Windows desktop notification click -> jump straight to the target conversation.
  const openNotificationTarget = useCallback((click: { conversationKind: 'room' | 'group' | 'dm'; conversationId: string }) => {
    setPage('workspace');
    if (click.conversationKind === 'room') {
      bridge.dispatch(createCommand('conversation.selectRoom', { room: click.conversationId }));
    } else if (click.conversationKind === 'group') {
      bridge.dispatch(createCommand('conversation.selectGroup', { groupId: click.conversationId }));
    } else if (click.conversationKind === 'dm') {
      bridge.dispatch(createCommand('conversation.selectDirect', { userCode: click.conversationId }));
    }
  }, [bridge]);

  useEffect(() => {
    const subscription = subscribeDesktopNotificationClick(openNotificationTarget);
    return () => {
      void subscription?.then((unlisten) => unlisten());
    };
  }, [openNotificationTarget]);

  // Restore drafts & pending notification route after WebView2 tray destroy/recreate.
  const sessionActive = state.connection.phase === 'connected' || state.connection.phase === 'reconnecting';
  const snapshotRestoredRef = useRef(false);
  useEffect(() => {
    if (!sessionActive || snapshotRestoredRef.current) return undefined;
    snapshotRestoredRef.current = true;
    let cancelled = false;
    void restoreUiSnapshot().then((snapshot) => {
      if (cancelled) return;
      const mergedDrafts: Record<string, string> = { ...(snapshot.drafts ?? {}) };
      if (snapshot.active_room_id && snapshot.draft_text.trim() && !mergedDrafts[snapshot.active_room_id]) {
        mergedDrafts[snapshot.active_room_id] = snapshot.draft_text;
      }
      if (Object.keys(mergedDrafts).length > 0) {
        setDrafts((current) => ({ ...mergedDrafts, ...current }));
      }
      if (snapshot.active_room_id && snapshot.scroll_anchor) {
        setRestoreAnchor({ key: snapshot.active_room_id, messageId: snapshot.scroll_anchor });
      }
    });
    void takePendingNotificationClick().then((pending) => {
      if (!cancelled && pending && pending.conversationKind && pending.conversationId) {
        openNotificationTarget(pending);
      }
    });
    return () => { cancelled = true; };
  }, [openNotificationTarget, sessionActive]);

  const activeConversation = state.navigation.activeConversation;
  const activeConversationKey = activeConversation
    ? (activeConversation.kind === 'dm' ? `dm:${activeConversation.userCode}` : `${activeConversation.kind}:${activeConversation.id}`)
    : null;
  const anchorKey = activeConversationKey;
  const handleScrollAnchorChange = useCallback((messageId: string | null) => {
    setScrollAnchor(messageId && anchorKey ? { key: anchorKey, messageId } : null);
  }, [anchorKey]);
  // Information scent: the sidebar can only show a last line for conversations the app has
  // actually read, so remember one here until the bridge publishes a summary of its own.
  useEffect(() => {
    if (!activeConversationKey) return;
    const latest = state.activeMessages.at(-1);
    if (!latest) return;
    const text = describeMessageScent(latest, { withSender: activeConversation?.kind !== 'dm' });
    if (text) rememberLastMessage(activeConversationKey, text);
  }, [activeConversationKey, activeConversation, state.activeMessages]);
  useSyncUiSnapshot({
    active_room_id: activeConversationKey,
    draft_text: activeConversationKey ? (drafts[activeConversationKey] ?? '') : '',
    scroll_anchor: scrollAnchor && scrollAnchor.key === activeConversationKey ? scrollAnchor.messageId : null,
    drafts,
    page
  }, sessionActive);
  useSyncNotificationPrefs(settings, sessionActive);

  // Emit native desktop notifications when unread increases in another conversation or when a
  // new message arrives in the active conversation while the window is unfocused/minimized.
  const prevUnreadMapRef = useRef<Map<string, number> | null>(null);
  const prevActiveLastIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (state.connection.phase !== 'connected') {
      prevUnreadMapRef.current = null;
      prevActiveLastIdRef.current = null;
      return;
    }
    const active = state.navigation.activeConversation;
    const activeKey = active ? (active.kind === 'dm' ? `dm:${active.userCode}` : `${active.kind}:${active.id}`) : '';
    const windowFocused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
    const documentHidden = document.hidden === true;

    const currentUnread = new Map<string, number>();
    for (const room of state.rooms) currentUnread.set(`room:${room.roomName}`, room.unreadCount);
    for (const group of state.groups ?? []) currentUnread.set(`group:${group.id}`, group.unreadCount);
    for (const dm of state.directMessages) currentUnread.set(`dm:${dm.userCode}`, dm.unreadCount);

    const prevUnread = prevUnreadMapRef.current;
    prevUnreadMapRef.current = currentUnread;

    if (prevUnread) {
      for (const room of state.rooms) {
        const key = `room:${room.roomName}`;
        if (room.unreadCount > (prevUnread.get(key) ?? 0) && shouldEmitDesktopNotification({
          settings, conversationKey: key, activeConversationKey: activeKey, isGroup: true, windowFocused, documentHidden
        })) {
          void sendDesktopNotification(buildNotificationRequest({
            title: `# ${room.roomName}`,
            body: `收到 ${room.unreadCount} 条未读消息`,
            senderName: room.roomName,
            senderCode: room.roomName,
            conversationKind: 'room',
            conversationId: room.roomName,
            isGroup: true,
            showPreview: settings.notifPreview
          }));
        }
      }
      for (const group of state.groups ?? []) {
        const key = `group:${group.id}`;
        if (group.unreadCount > (prevUnread.get(key) ?? 0) && shouldEmitDesktopNotification({
          settings, conversationKey: key, activeConversationKey: activeKey, isGroup: true, windowFocused, documentHidden
        })) {
          void sendDesktopNotification(buildNotificationRequest({
            title: group.name,
            body: `收到 ${group.unreadCount} 条未读消息`,
            senderName: group.name,
            senderCode: group.id,
            conversationKind: 'group',
            conversationId: group.id,
            isGroup: true,
            showPreview: settings.notifPreview
          }));
        }
      }
      for (const dm of state.directMessages) {
        const key = `dm:${dm.userCode}`;
        if (dm.unreadCount > (prevUnread.get(key) ?? 0) && shouldEmitDesktopNotification({
          settings, conversationKey: key, activeConversationKey: activeKey, isGroup: false, windowFocused, documentHidden
        })) {
          void sendDesktopNotification(buildNotificationRequest({
            title: dm.displayName,
            body: `收到 ${dm.unreadCount} 条未读私信`,
            senderName: dm.displayName,
            senderCode: dm.userCode,
            conversationKind: 'dm',
            conversationId: dm.userCode,
            isGroup: false,
            showPreview: settings.notifPreview
          }));
        }
      }
    }

    const latest = state.activeMessages.at(-1);
    const latestKey = latest ? `${activeKey}:${latest.messageId}` : null;
    const prevLatestKey = prevActiveLastIdRef.current;
    prevActiveLastIdRef.current = latestKey;
    if (
      prevLatestKey !== null
      && latest
      && latestKey !== prevLatestKey
      && !latest.selfMessage
      && !latest.systemMessage
      && active
    ) {
      const isGroup = active.kind !== 'dm';
      if (shouldEmitDesktopNotification({
        settings, conversationKey: activeKey, activeConversationKey: activeKey, isGroup, windowFocused, documentHidden
      })) {
        void sendDesktopNotification(buildNotificationRequest({
          title: isGroup ? `${active.title} · ${latest.displayName}` : latest.displayName,
          body: latest.content,
          senderName: latest.displayName,
          senderCode: latest.userCode,
          conversationKind: active.kind,
          conversationId: active.kind === 'dm' ? active.userCode : active.id,
          isGroup,
          showPreview: settings.notifPreview
        }));
      }
    }
  }, [state.connection.phase, state.navigation.activeConversation, state.rooms, state.groups, state.directMessages, state.activeMessages, settings]);

  // First launch of a new version: a non-blocking toast offers the release notes instead of a modal.
  useEffect(() => {
    if (hasSeenRelease()) return;
    markReleaseSeen();
    toast(`已更新到 LetsChat v${currentRelease.version}`, {
      id: `release-${currentRelease.version}`, description: currentRelease.date, duration: 8000,
      action: { label: '查看', onClick: () => setReleaseOpen(true) }
    });
  }, []);

  useLayoutEffect(() => {
    document.documentElement.dataset.effects = effectiveEffects ? 'on' : 'off';
    document.documentElement.dataset.glass = glass ? 'on' : 'off';
    setMotionScale(state.performance?.animationDurationScale);
  }, [effectiveEffects, glass, state.performance?.animationDurationScale]);

  /** 换屏直接切换，靠 .view-enter 轻入场。 */
  const navigate = useCallback((next: AppPage) => { setPage(next); }, []);

  const enterOnline = useCallback(() => {
    setLastMode('online');
    saveLastMode('online');
    bridge.dispatch(createCommand('session.setMode', { mode: 'online' }));
    navigate('online');
  }, [bridge, navigate]);

  const enterLan = useCallback(() => {
    setLastMode('lan');
    saveLastMode('lan');
    bridge.dispatch(createCommand('session.setMode', { mode: 'lan' }));
    navigate('lan');
  }, [bridge, navigate]);

  const openModeHub = useCallback(() => {
    if (state.connection.phase === 'connected' || state.connection.phase === 'reconnecting') {
      bridge.dispatch(createCommand('session.disconnect', {}));
    }
    navigate('mode');
  }, [bridge, navigate, state.connection.phase]);

  // A freshly connected session opens the workspace, unless the user is in settings.
  const [phase, setPhase] = useState<string | null>(null);
  if (phase !== state.connection.phase) {
    setPhase(state.connection.phase);
    if (state.connection.phase === 'connected' && page !== 'settings') {
      const activeMode = state.edition === 'lan' ? 'lan' : 'online';
      setLastMode(activeMode);
      saveLastMode(activeMode);
      setPage('workspace');
    }
  }

  let content;
  let view = page;
  if (page === 'online') {
    content = <OnlineAccountPage bridge={bridge} state={state} onBack={() => navigate('mode')} onSwitchLan={enterLan} />;
  } else if (page === 'lan') {
    content = (
      <LanModePage
        onBack={() => navigate('mode')}
        onSwitchOnline={enterOnline}
        onLocalHost={() => navigate('host')}
        onGuest={() => { setConnectionMode('guest'); navigate('connect'); }}
        hostAvailable={hostAvailable}
        hostUnavailableReason={hostUnavailableReason}
      />
    );
  } else if (page === 'connect') {
    content = <RemoteConnectionPage bridge={bridge} state={state} mode={connectionMode}
      onBack={() => navigate(connectionMode === 'guest' ? 'lan' : 'mode')} />;
  } else if (page === 'host') {
    content = <LocalHostPage bridge={bridge} state={state} onBack={() => navigate('lan')}
      onJoinGuest={() => { setConnectionMode('guest'); navigate('connect'); }}
      hostAvailable={hostAvailable} hostUnavailableReason={hostUnavailableReason} />;
  } else if (page === 'settings') {
    content = (
      <Suspense fallback={null}>
        <SettingsPage
          bridge={bridge}
          state={state}
          onBack={() => navigate('workspace')}
          onShowReleaseNotes={() => setReleaseOpen(true)}
          onManualUpdateFound={autoUpdate.openForManualUpdate}
        />
      </Suspense>
    );
  } else if (page === 'workspace' && (state.connection.phase === 'connected' || state.connection.phase === 'reconnecting')) {
    content = <WorkspacePage bridge={bridge} state={state} theme={theme} drafts={drafts} onDraftChange={changeDraft}
      restoreAnchorId={restoreAnchor && restoreAnchor.key === activeConversationKey ? restoreAnchor.messageId : null}
      onScrollAnchorChange={handleScrollAnchorChange}
      onSettings={() => navigate('settings')} onReconnect={openModeHub}
      onSwitchMode={(target) => {
        if (target === 'online') enterOnline();
        else if (target === 'lan') enterLan();
        else openModeHub();
      }} />;
  } else {
    view = 'mode';
    content = (
      <ModeSelectionPage
        onOnline={enterOnline}
        onLan={enterLan}
        onRemote={() => {
          bridge.dispatch(createCommand('session.setMode', { mode: 'lan' }));
          setConnectionMode('remote');
          navigate('connect');
        }}
        onTunnel={() => {
          bridge.dispatch(createCommand('session.setMode', { mode: 'lan' }));
          setConnectionMode('tunnel');
          navigate('connect');
        }}
        lastMode={lastMode}
      />
    );
  }

  return (
      <TooltipProvider>
        <div className="app-atmosphere h-full w-full">
          <div key={view} className="view-enter h-full w-full">{content}</div>
        </div>
        <ReleaseNotesCard open={releaseOpen} onClose={closeRelease} />
        <UpdateAvailableDialog
          open={autoUpdate.open}
          update={autoUpdate.available}
          edition={state.edition}
          source={settings.updateSource}
          onSourceChange={changeUpdateSource}
          onRecheckSource={autoUpdate.recheckSource}
          onDismiss={autoUpdate.dismiss}
          api={autoUpdate.api}
        />
        <Toaster />
      </TooltipProvider>
  );
}
